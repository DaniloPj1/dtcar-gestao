import { html, useState, useEffect, useMemo } from "../lib.js";
import { perfilNoApp } from "../modoapp.js";
import { api } from "../api.js";
import { erroDeRede } from "../local.js";
import { useApp, Placa, Status, Vazio, I, useVisao, TrocaVisao } from "../ui.js";
import { reais, numOS, tempoDesde, fmtData, hojeISO, norm, normPlaca, soDig, lsGet, lsSet, fmtTel, exPlaca, linkWhats } from "../util.js";
import { STATUS, ABERTOS, ETAPAS, etapaOS, situacaoOS, pode } from "../regras.js";
import { LS_NOVA } from "./entrada.js";
import { ClimaJanela, NoticiasJanela, MoedasJanela, EmailsJanela, AtalhosJanela, AtalhosFaixa } from "./casa.js";
import { PreviaOS } from "./previaos.js";
import { figuraDoCarro } from "../carfig.js";
const temPainelLado = () => typeof matchMedia === "function" && matchMedia("(min-width: 1100px)").matches;
import { ResultadoMes, FluxoCaixaMes, AnalisePeriodo } from "./painelnum.js";
import { GastosJanela } from "./painelgastos.js";
import { ServicosJanela } from "./painelservicos.js";
import { estoqueBaixo } from "./produtos.js";
import { CancelarModal, EncerrarModal, MenuOS, proximaEtapa, avancarEtapa } from "./acoesos.js";
import { situacaoParcela } from "./receber.js";
import { SemanaJanela } from "./agenda.js";

const DIA = 86400000;
const diasDesde = iso => (Date.now() - new Date(iso)) / DIA;
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const reaisCurto = v => v >= 10000 ? "R$ " + (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : reais(v);

/* ---------------- períodos ---------------- */
const PERIODOS = [["hoje", "Hoje"], ["7d", "7 dias"], ["mes", "Este mês"], ["mesant", "Mês passado"], ["ano", "Este ano"], ["12m", "12 meses"]];
function intervalo(p) {
  const agora = new Date(), hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const m = (a, mes) => new Date(a, mes, 1);
  let ini, fim = new Date(agora.getTime() + 1000), iniA, fimA, grupo = "dia", titulo;
  if (p === "hoje") { ini = hoje; iniA = new Date(hoje.getTime() - 7 * DIA); fimA = new Date(iniA.getTime() + (agora - hoje)); titulo = "mesmo dia da semana passada"; }
  else if (p === "7d") { ini = new Date(hoje.getTime() - 6 * DIA); iniA = new Date(ini.getTime() - 7 * DIA); fimA = ini; titulo = "7 dias anteriores"; }
  else if (p === "mes") { ini = m(agora.getFullYear(), agora.getMonth()); iniA = m(agora.getFullYear(), agora.getMonth() - 1); fimA = new Date(iniA.getFullYear(), iniA.getMonth(), Math.min(agora.getDate(), 28), 23, 59); titulo = "mesmo período do mês passado"; }
  else if (p === "mesant") { ini = m(agora.getFullYear(), agora.getMonth() - 1); fim = m(agora.getFullYear(), agora.getMonth()); iniA = m(agora.getFullYear(), agora.getMonth() - 2); fimA = ini; titulo = "mês anterior"; }
  else if (p === "ano") { ini = m(agora.getFullYear(), 0); iniA = m(agora.getFullYear() - 1, 0); fimA = new Date(agora.getFullYear() - 1, agora.getMonth(), agora.getDate(), 23, 59); grupo = "mes"; titulo = "mesmo período do ano passado"; }
  else { ini = m(agora.getFullYear(), agora.getMonth() - 11); iniA = m(agora.getFullYear(), agora.getMonth() - 23); fimA = ini; grupo = "mes"; titulo = "12 meses anteriores"; }
  return { ini, fim, iniA, fimA, grupo, titulo };
}
function Delta({ atual, anterior, inverso }) {
  if (!anterior) return null;
  const d = (atual - anterior) / anterior * 100; if (!isFinite(d)) return null;
  const bom = inverso ? d < 0 : d > 0;
  return html`<em class=${"delta " + (Math.abs(d) < 1 ? "" : bom ? "c-ok" : "c-bad")}>${d > 0 ? "▲" : d < 0 ? "▼" : "■"} ${Math.abs(d).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}%</em>`;
}

/* ---------------- gráfico de barras (SVG) ---------------- */
function Barras({ dados, titulo }) {
  const max = Math.max(1, ...dados.map(d => d.v));
  const passo = [1, 2, 2.5, 5, 10].map(m => m * Math.pow(10, Math.floor(Math.log10(max)))).find(x => max / x <= 4) || max;
  const topo = Math.ceil(max / passo) * passo;
  const W = 640, H = 200, ml = 54, mb = 24, mt = 8, l = (W - ml - 8) / dados.length, bw = Math.max(2, Math.min(34, l * 0.7));
  const y = v => mt + (H - mt - mb) * (1 - v / topo);
  const marcas = []; for (let v = 0; v <= topo + 0.001; v += passo) marcas.push(v);
  const cadaRot = Math.ceil(dados.length / 12);
  return html`<figure class="grafico" aria-label=${titulo}><svg viewBox=${`0 0 ${W} ${H}`} role="img">
    ${marcas.map(v => html`<g key=${v}><line x1=${ml} x2=${W - 4} y1=${y(v)} y2=${y(v)} class="g-grade" /><text x=${ml - 6} y=${y(v) + 4} class="g-eixo" text-anchor="end">${reaisCurto(v).replace("R$ ", "")}</text></g>`)}
    ${dados.map((d, i) => { const x = ml + i * l + (l - bw) / 2; return html`<g key=${i}>
      <rect x=${x} y=${y(d.v)} width=${bw} height=${Math.max(0, H - mb - y(d.v))} rx="2" class=${d.v ? "g-barra" : "g-barra vazia"}><title>${d.rot}: ${reais(d.v)}</title></rect>
      ${i % cadaRot === 0 ? html`<text x=${x + bw / 2} y=${H - 7} class="g-eixo" text-anchor="middle">${d.rot}</text>`  : null}</g>`; })}
  </svg></figure>`;
}
const chaveDia = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
function serie(pontos, ini, fim, grupo) {
  const v = new Map((pontos || []).map(p => [p.k, Number(p.v)])), out = [];
  if (grupo === "mes") for (let d = new Date(ini.getFullYear(), ini.getMonth(), 1); d < fim; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) out.push({ rot: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""), v: v.get(chaveDia(d)) || 0 });
  else for (let d = new Date(ini); d < fim; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) out.push({ rot: String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0"), v: v.get(chaveDia(d)) || 0 });
  return out;
}

/* =================== janelas do painel =================== */
// tam: colunas de 12 no computador (3 = ¼, 4 = ⅓, 6 = ½, 8 = ⅔, 12 = inteira)
export const JANELAS = {
  busca: { t: "Busca rápida", tam: 12 },
  acoes: { t: "Ações do dia a dia", tam: 12 },
  atalhos: { t: "Atalhos", tam: 12 },
  clima: { t: "Previsão do tempo — Colatina/ES", tam: 6 },
  noticias: { t: "Notícias — cidade, estado e país", tam: 8 },
  moedas: { t: "Dólar e outras moedas", tam: 4 },
  emails: { t: "E-mails recebidos", tam: 4 },
  resultado: { t: "Resultado do mês · regime de competência", tam: 12, valores: true, fin: true, obs: "O.S. entregues e balcão" },
  caixames: { t: "Fluxo de caixa · regime de caixa", tam: 12, valores: true, fin: true, obs: "o que entrou e saiu no mês" },
  analise: { t: "Análise no período · regime de caixa", tam: 12, valores: true, fin: true, obs: "mês a mês" },
  gastos: { t: "Para onde foi o dinheiro", tam: 12, valores: true, fin: true, obs: "contas pagas neste mês" },
  hoje: { t: "Oficina hoje", tam: 7 },
  patio: { t: "Pátio", tam: 5 },
  agenda: { t: "Agenda", tam: 12 },
  alertas: { t: "Precisa de atenção", tam: 8 },
  estoque: { t: "Estoque baixo", tam: 4 },
  quadro: { t: "Quadro de O.S.", tam: 12 },
  minhas: { t: "Minhas O.S.", tam: 12 },
  indicadores: { t: "Indicadores do período", tam: 12, valores: true, res: true },
  grafico: { t: "Faturamento no período", tam: 8, valores: true, res: true },
  composicao: { t: "Composição da receita", tam: 4, valores: true, res: true },
  servicos: { t: "Serviços que mais faturaram", tam: 4, valores: true, res: true },
  pecas: { t: "Peças que mais venderam", tam: 4, valores: true, res: true },
  formas: { t: "Formas de pagamento", tam: 4, valores: true, res: true },
  balcao: { t: "Vendas de balcão de hoje", tam: 4, valores: true },
  recibos: { t: "Últimos recibos", tam: 4, valores: true },
  manutencao: { t: "Manutenção programada vencendo", tam: 6, valores: true },
  recuperar: { t: "Clientes para recuperar", tam: 3, valores: true },
  aniversarios: { t: "Aniversariantes do mês", tam: 3, valores: true },
  contas: { t: "Contas a pagar", tam: 12, valores: true, fin: true },
};
export const LAYOUT_PADRAO = [["clima", 12], ["noticias", 8], ["moedas", 4], ["emails", 4], ["busca", 12], ["acoes", 12], ["resultado", 12], ["caixames", 12], ["analise", 12], ["gastos", 12], ["agenda", 12], ["contas", 12], ["alertas", 8], ["estoque", 4], ["quadro", 12], ["indicadores", 12], ["grafico", 8], ["composicao", 4],
  ["servicos", 4], ["pecas", 4], ["formas", 4], ["manutencao", 6], ["recuperar", 3], ["aniversarios", 3]].map(([k, tam]) => ({ k, tam }));
const TAMANHOS = [[3, "¼"], [4, "⅓"], [6, "½"], [8, "⅔"], [12, "Inteira"]];
// Regra do Danilo (29/11/2026): TODAS as janelas oferecem os mesmos tamanhos (¼, ⅓, ½, ⅔, inteira) e, no tamanho escolhido,
// têm a mesma largura e a mesma altura das outras da linha (o CSS da grade estica as janelas da mesma linha).
const tamDe = j => j.tam;
/** Versão 11: quadro do tempo com mais de meia tela vira meia tela e o dólar vai para o lado dele; os Indicadores que
 *  estavam entre os dois em meia tela passam a linha inteira (senão ficaria meia linha vazia). Não mexe no resto. */
/** Versão 12: o quadro do tempo vira a linha inteira e passa a trazer Oficina hoje e os atalhos; as janelas soltas saem do layout. */
export function layoutV12(salvo) {
  return salvo.filter(j => j.k !== "hoje" && j.k !== "atalhos" && j.k !== "patio").map(j => j.k === "clima" ? { ...j, tam: 12 } : j);
}
export function layoutV11(salvo) {
  const c = salvo.find(j => j.k === "clima");
  if (!c || c.tam <= 6) return salvo;
  let l = salvo.map(j => j.k === "clima" ? { ...j, tam: 6 } : j);
  const m = l.find(j => j.k === "moedas");
  if (m) { l = l.filter(j => j.k !== "moedas"); const i = l.findIndex(j => j.k === "clima"); l = [...l.slice(0, i + 1), { ...m, tam: 6 }, ...l.slice(i + 1)];
    const ind = l[i + 2]; if (ind && ind.k === "indicadores" && ind.tam === 6) l = l.map(j => j.k === "indicadores" ? { ...j, tam: 12 } : j); }
  return l;
}

/** Contas a pagar no Painel (protótipo aprovado em 02/12/2026, sem o calendário): três totais que também filtram a lista,
 *  e a lista de todas as contas em aberto por vencimento, com "Vencida" / "Vence hoje" escritos. A janela tem a altura padrão do Painel. */
function ContasJanela({ l }) {
  const { ir } = useApp();
  const [filtro, setFiltro] = useState("todas");
  if (!l) return html`<span class="dica">Carregando…</span>`;
  const hoje = hojeISO(), sete = somaDiasISO(hoje, 7), soma = x => x.reduce((s, c) => s + Number(c.valor), 0);
  const venc = l.filter(c => c.vencimento < hoje), hj = l.filter(c => c.vencimento === hoje), sem = l.filter(c => c.vencimento > hoje && c.vencimento <= sete);
  const lista = filtro === "venc" ? venc : filtro === "hoje" ? hj : filtro === "sete" ? sem : l;
  const dias = c => Math.round((new Date(hoje + "T12:00:00") - new Date(c.vencimento + "T12:00:00")) / 864e5);
  const quando = c => { const dd = fmtData(c.vencimento).slice(0, 5), n = dias(c);
    return c.vencimento < hoje ? html`<span class="qd"><b>Vencida</b> há ${n} ${n === 1 ? "dia" : "dias"} · ${dd}</span>` : c.vencimento === hoje ? html`<span class="qd"><b>Vence hoje</b></span>` : html`<span class="qd">${"Vence em " + dd}</span>`; };
  const Total = ({ k, rot, x, cls }) => html`<button type="button" class=${"cj-tot" + (cls ? " " + cls : "")} aria-pressed=${filtro === k} onClick=${() => setFiltro(f => f === k ? "todas" : k)}><span>${rot}</span><b>${reais(soma(x))}</b><small>${x.length} conta(s)</small></button>`;
  return html`<div class="cj">
    <div class="cj-tots"><${Total} k="venc" rot="Vencidas" x=${venc} cls=${venc.length ? "c-bad" : ""} /><${Total} k="hoje" rot="Hoje" x=${hj} cls=${hj.length ? "c-warn" : ""} /><${Total} k="sete" rot="Próximos 7 dias" x=${sem} /></div>
    ${lista.length ? html`<div class="cj-lista">${lista.map(c => html`<button type="button" key=${c.id} class=${"cj-it" + (c.vencimento < hoje ? " venc" : c.vencimento === hoje ? " hoje" : "")} title="Abrir contas a pagar" onClick=${() => ir("/financeiro")}>
        <span class="nm">${c.descricao}</span><span class="v">${reais(c.valor)}</span>${quando(c)}</button>`)}</div>`
      : html`<div class="cj-vazio">${l.length ? "Nenhuma conta neste filtro." : "Nenhuma conta em aberto."}</div>`}
    <div class="cj-rodape"><span>${filtro === "todas" ? "Total em aberto" : "Total do filtro"}: <b>${reais(soma(lista))}</b></span><span class="espaco"></span>
      <button type="button" class="btn btn-sm" onClick=${() => ir("/financeiro")}>Contas a pagar</button><button type="button" class="btn btn-pri btn-sm" onClick=${() => ir("/financeiro?nova=pdf")}>Lançar boleto</button></div></div>`;
}

const Ranking = ({ itens, vazio, total }) => itens && itens.length ? html`<ol class="ranking">${itens.map((t, i) => html`<li key=${i}><span>${t.nome}</span><b>${reais(t.v)}</b><small>${total ? pct(t.v, total) + "%" : t.n + "×"}</small></li>`)}</ol>` : html`<span class="dica">${vazio}</span>`;

/* ---------- Indicadores do período: UM card só, com os números em mini-cards (pedido do Danilo em 02/12/2026) ---------- */
// Situação escrita pela variação do faturamento sobre o período anterior (a cor da faixa é só reforço).
const NIV_IND = [[-15, "quedaforte", "Queda forte"], [-3, "queda", "Em queda"], [3, "estavel", "Estável"], [15, "alta", "Em alta"], [1e9, "altaforte", "Alta forte"]];
const nivInd = p => NIV_IND.find(x => p < x[0]);
const nfp = v => Math.abs(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
/** Variação escrita ("▲ 8,2% subiu"). `bomSobe` diz se subir é bom (prazo e custo: não). A palavra sempre acompanha a seta. */
const mud = (p, num, bomSobe = true) => { const s = p > 0.05, c = p < -0.05;
  return { txt: (s ? "▲ " : c ? "▼ " : "■ ") + (s || c ? num + " " : "") + (s ? "subiu" : c ? "caiu" : "igual"), cls: !s && !c ? "eq" : s === bomSobe ? "up" : "down" }; };
const mudPct = (a, b, bomSobe) => { if (!b) return null; const p = (a / b - 1) * 100; return isFinite(p) ? { p, ...mud(p, nfp(p) + "%", bomSobe) } : null; };

function Indicadores({ r, ra, iv, per, escolherPer }) {
  const { ir } = useApp(); const [sel, setSel] = useState(null);
  const n = x => Number(x) || 0, ant = ra || {}, nomePer = PERIODOS.find(p => p[0] === per)[1];
  const fat = n(r.faturamento), fatA = n(ant.faturamento), margem = fat - n(r.custo), margemA = fatA - n(ant.custo);
  const ticket = r.saidas ? n(r.faturamento_os ?? fat) / r.saidas : 0, ticketA = ant.saidas ? n(ant.faturamento_os ?? fatA) / ant.saidas : 0;
  const comp = r.composicao || {}, cobertura = n(comp.peca) ? n(comp.peca_com_custo) / n(comp.peca) : 1, duvidosa = cobertura < 0.8;
  const taxa = r.decididos ? r.aprovados / r.decididos : null, taxaA = ant.decididos ? ant.aprovados / ant.decididos : null;
  const pf = mudPct(fat, fatA), niv = pf ? nivInd(pf.p) : NIV_IND[2];
  const barras = per !== "hoje" && r.serie && r.serie.length ? serie(r.serie, iv.ini, iv.fim, iv.grupo) : [];
  const antes = barras.length ? serie(ra && ra.serie, iv.iniA, iv.fimA, iv.grupo) : [];
  const mx = Math.max(1, ...barras.map(x => x.v), ...antes.map(x => x.v));
  const achar = e => { const t = document.elementFromPoint(e.clientX, e.clientY), el = t && t.closest && t.closest(".i-b"); setSel(el ? +el.dataset.i : null); };
  const pt = sel != null && barras[sel] ? barras[sel] : null, ptM = pt && sel > 0 ? mudPct(pt.v, barras[sel - 1].v) : null;
  const ptA = ra && sel != null ? antes[sel] : null;
  const CURTO = { "Recebido em recibos": "Recebido", "Ticket médio das O.S.": "Ticket médio", "Vendas de balcão": "Balcão", "Aprovação de orçamentos": "Aprovação", "Entradas de O.S.": "Entradas O.S." };
  const cel = (rota, rot, valor, extra, m, aviso, forte) => html`<button type="button" class=${"i-cel" + (aviso ? " aviso" : "") + (forte ? " forte" : "")} key=${rot} title=${rot + " — " + extra + ". Abrir a tela."} onClick=${() => ir(rota)}>
    <span>${CURTO[rot] || rot}</span><b>${valor}</b>${m ? html`<small class=${"v " + m.cls}>${m.txt}</small>` : html`<small class="c">sem período anterior</small>`}<small class="c">${extra}</small></button>`;
  const vr = pt ? (ptM ? { ...ptM, txt: ptM.txt + " sobre o ponto anterior" } : { txt: "Primeiro ponto do período", cls: "eq" }) : pf ? { ...pf, txt: pf.txt + " sobre o período anterior" } : { txt: "Sem período anterior para comparar", cls: "eq" };
  return html`<div class="ind-caixa"><div class=${"ind e-" + niv[1]}>
    <div class="i-topo"><span class="i-tit">Indicadores do período</span>
      <div class="i-per" role="group" aria-label="Período dos indicadores">${PERIODOS.map(([p, t]) => html`<button type="button" key=${p} aria-pressed=${per === p} onClick=${() => escolherPer(p)}>${t}</button>`)}</div></div>
    <div class="i-corpo">
      <div class="i-hero"><div class="i-rot">${pt ? "Faturamento em " + pt.rot : "Faturamento · " + nomePer}</div><div class="i-val">${reais(pt ? pt.v : fat)}</div>
        <div class=${"i-var " + vr.cls}>${vr.txt}</div>
        ${pf ? html`<span class=${"i-sit " + pf.cls}>${niv[2]}</span>` : null}</div>
      <div class="i-graf">${barras.length ? html`<div class="i-barras" role="img" aria-label=${"Faturamento " + nomePer + ": " + reais(fat) + (fatA ? ", período anterior " + reais(fatA) : "")}
          onPointerMove=${achar} onPointerDown=${achar} onPointerLeave=${() => setSel(null)} onPointerUp=${e => { if (e.pointerType !== "mouse") setSel(null); }}>
          ${barras.map((x, i) => html`<div key=${i} data-i=${i} class=${"i-b" + (sel === i ? " on" : "")}>${antes[i] ? html`<u style=${{ height: antes[i].v / mx * 100 + "%" }}></u>` : null}<i style=${{ height: Math.max(x.v ? 2 : 0, x.v / mx * 100) + "%" }}></i></div>`)}</div>
        <div class="i-leg"><span>${nomePer}</span><span class="p">Período anterior: ${iv.titulo}</span>${ptA && sel != null ? html`<span class="qd">${antes[sel] ? "então: " + reais(ptA.v) : ""}</span>` : null}</div>`
        : html`<span class="dica">${per === "hoje" ? "Escolha um período maior para ver as barras do faturamento." : "Nenhuma saída neste período."}</span>`}</div></div>
    <div class="i-grade">
      ${cel("/relatorios", "Faturamento", reais(fat), iv.titulo, pf, false, true)}
      ${cel("/recibos", "Recebido em recibos", reais(r.recebido), n(r.recebido) && fat ? Math.round(n(r.recebido) / fat * 100) + "% do faturado" : "sem recibos no período", mudPct(n(r.recebido), n(ant.recebido)))}
      ${cel("/relatorios", "Margem bruta", reais(margem), duvidosa ? "Custo lançado em " + Math.round(cobertura * 100) + "% das peças: valor superestimado" : (fat ? Math.round(margem / fat * 100) : 0) + "% do faturamento", mudPct(margem, margemA), duvidosa)}
      ${cel("/ordens", "Ticket médio das O.S.", reais(ticket), r.saidas + " saídas", mudPct(ticket, ticketA))}
      ${r.balcao !== undefined ? cel("/balcao", "Vendas de balcão", reais(r.balcao), r.balcao_n + " venda(s)", mudPct(n(r.balcao), n(ant.balcao))) : null}
      ${cel("/orcamentos", "Aprovação de orçamentos", taxa === null ? "—" : Math.round(taxa * 100) + "%", r.decididos + " decididos", taxa !== null && taxaA !== null ? mud((taxa - taxaA) * 100, Math.round(Math.abs(taxa - taxaA) * 100) + " pts") : null)}
      ${cel("/ordens", "Prazo médio", r.prazo_medio ? n(r.prazo_medio).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " dias" : "—", "da entrada à entrega", r.prazo_medio && ant.prazo_medio ? mudPct(n(r.prazo_medio), n(ant.prazo_medio), false) : null)}
      ${cel("/ordens", "Entradas de O.S.", r.entradas, "no período", mudPct(n(r.entradas), n(ant.entradas)))}
    </div></div></div>`;
}

const COR_COMP = { servico: "#2f6fb5", peca: "#e8a33d", terceiro: "#6d4aa8" };
function Composicao({ r }) {
  const comp = r.composicao || {}, n = x => Number(x) || 0, tot = n(comp.servico) + n(comp.peca) + n(comp.terceiro);
  if (!tot) return html`<span class="dica">Sem itens no período.</span>`;
  const fat = [["servico", "Mão de obra"], ["peca", "Peças"], ["terceiro", "Outros"]].filter(([k]) => n(comp[k]) > 0);
  const C = 238.76; let off = 0;
  const marg = n(comp.custo_peca) ? pct(n(comp.peca_com_custo) - n(comp.custo_peca), n(comp.peca_com_custo)) : null;
  const total = tot >= 1000 ? (tot / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : String(Math.round(tot));
  return html`<div class="cr">
    <svg viewBox="0 0 100 100" role="img" aria-label="Composição da receita">
      ${fat.map(([k], i) => { const d = (n(comp[k]) / tot) * C; const el = html`<circle key=${i} cx="50" cy="50" r="38" fill="none" stroke=${COR_COMP[k]} stroke-width="16" stroke-dasharray=${d + " " + (C - d)} stroke-dashoffset=${-off} transform="rotate(-90 50 50)"></circle>`; off += d; return el; })}
      <text class="cen" x="50" y="48" text-anchor="middle">${total}</text><text class="cen2" x="50" y="61" text-anchor="middle">em itens</text></svg>
    <ul class="cr-leg">${fat.map(([k, nome]) => html`<li key=${k}><i style=${{ background: COR_COMP[k] }}></i><span>${nome}</span><b>${reais(comp[k])}</b><em>${pct(n(comp[k]), tot)}% do total</em></li>`)}</ul>
    ${marg !== null ? html`<p class="cr-mg">Margem nas peças com custo lançado: <b>${marg}%</b></p>` : null}</div>`;
}

function VendasHoje() {
  const { ir } = useApp(); const [l, setL] = useState(null);
  useEffect(() => { const ini = new Date(); ini.setHours(0, 0, 0, 0); api.vendas.listar({ de: ini.toISOString() }).then(setL).catch(() => setL([])); }, []);
  if (!l) return html`<span class="dica">Carregando…</span>`;
  const ok = l.filter(v => v.status === "concluida");
  return html`<div class="numero-grande"><b>${reais(ok.reduce((s, v) => s + Number(v.total), 0))}</b><span>${ok.length} venda(s) hoje</span></div>
    <div class="acoes"><button type="button" class="btn btn-sm btn-pri" onClick=${() => ir("/balcao")}>Nova venda</button><button type="button" class="btn btn-sm" onClick=${() => ir("/balcao?aba=historico")}>Ver vendas</button></div>`;
}
function UltimosRecibos() {
  const { ir } = useApp(); const [l, setL] = useState(null);
  useEffect(() => { const d = new Date(Date.now() - 30 * DIA); api.recibos.listar({ de: chaveDia(d) }).then(x => setL(x.slice(0, 6))).catch(() => setL([])); }, []);
  if (!l) return html`<span class="dica">Carregando…</span>`;
  return l.length ? html`<ul class="ranking">${l.map(r => html`<li key=${r.id}><span><button type="button" class="btn-link" onClick=${() => ir("/imprimir/recibo/" + r.id)}>${String(r.numero).padStart(5, "0")}</button> ${r.pagador}</span><b class=${r.cancelado ? "riscado" : ""}>${reais(r.valor)}</b></li>`)}</ul>`
    : html`<span class="dica">Nenhum recibo nos últimos 30 dias.</span>`;
}

const somaDiasISO = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return chaveDia(d); };

/** Busca rápida: placa, número da O.S., cliente ou telefone */
function BuscaRapida() {
  const { dados, ir } = useApp();
  const [q, setQ] = useState("");
  const n = norm(q), p = normPlaca(q), d = soDig(q);
  const res = useMemo(() => {
    if (q.trim().length < 2) return [];
    const os = dados.ordens.filter(o => (d && String(o.numero) === String(+d)) || (p.length >= 3 && (o.veiculo.placa || "").includes(p)) || (n.length >= 3 && norm((o.cliente && o.cliente.nome) || "").includes(n))).sort((x, y) => (ABERTOS.includes(y.status) ? 1 : 0) - (ABERTOS.includes(x.status) ? 1 : 0) || y.numero - x.numero).slice(0, 4).map(o => ({ k: "o" + o.id, t: numOS(o.numero) + " · " + (o.veiculo.placa || "") + " · " + o.cliente.nome, s: situacaoOS(o).curto, r: "/os/" + o.id }));
    const cl = n.length >= 3 ? dados.clientes.filter(c => norm(c.nome).includes(n) || (d.length >= 4 && soDig(c.telefone).includes(d))).slice(0, 4).map(c => ({ k: "c" + c.id, t: c.nome, s: c.telefone ? fmtTel(c.telefone) : "cliente", r: "/cliente/" + c.id })) : [];
    const ve = p.length >= 3 || n.length >= 3 ? dados.veiculos.filter(v => (p.length >= 3 && (v.placa || "").includes(p)) || (n.length >= 3 && norm([v.marca, v.modelo].filter(Boolean).join(" ")).includes(n))).slice(0, 3).map(v => ({ k: "v" + v.id, t: v.placa + " · " + v.marca + " " + v.modelo, s: "veículo", r: "/veiculo/" + v.id })) : [];
    const pr = n.length >= 3 ? dados.produtos.filter(x => x.ativo !== false && (norm(x.descricao).includes(n) || norm(x.referencia) === n)).slice(0, 3).map(x => ({ k: "p" + x.id, t: x.descricao, s: x.tipo === "produto" ? "estoque " + Number(x.estoque_atual).toLocaleString("pt-BR") : "serviço", r: "/cadastros?aba=produtos" })) : [];
    return [...os, ...ve, ...cl, ...pr].slice(0, 9);
  }, [q, dados.ordens, dados.clientes, dados.veiculos, dados.produtos]);
  return html`<div class="busca-rapida"><input id="busca-rapida" class="inp" type="search" autocomplete="off" placeholder="Buscar placa, nº da O.S., cliente, telefone ou produto" aria-label="Busca rápida" value=${q} onInput=${e => setQ(e.target.value)}
      onKeyDown=${e => { if (e.key === "Enter" && res[0]) ir(res[0].r); }} />
    ${res.length ? html`<div class="lista busca-res">${res.map(x => html`<button type="button" key=${x.k} class="linha" onClick=${() => ir(x.r)}><span class="meio"><strong>${x.t}</strong></span><span class="sub">${x.s}</span></button>`)}</div>` : null}</div>`;
}

export function Painel() {
  const { dados, perfil, cfg, ir, avisar, confirmar, recarregar } = useApp();
  const ver = pode(perfil, "verValores"), admin = pode(perfil, "ajustes");
  const [foco, setFoco] = useState("");
  const [verTodos, setVerTodos] = useState(false);
  const [editar, setEditar] = useState(false), [rascunho, setRascunho] = useState(null), [arrastando, setArrastando] = useState(null), [salvando, setSalvando] = useState(false);
  const [per, setPer] = useState(() => lsGet("dtcar-periodo") || "mes");
  const [r, setR] = useState(null), [ra, setRa] = useState(null), [erroRes, setErroRes] = useState("");
  const iv = useMemo(() => intervalo(per), [per]);

  // layout: definido pelo administrador (Ajustes), igual para toda a equipe; mecânico não vê janelas de valores
  const fin = pode(perfil, "financeiro");
  let salvo = Array.isArray(cfg.painel) && cfg.painel.length ? cfg.painel.filter(j => JANELAS[j.k]) : LAYOUT_PADRAO;
  // janela nova da versão 5: entra uma vez no layout já salvo, logo depois do pátio
  if (!cfg.painelV5 && !salvo.some(j => j.k === "contas")) { const i = salvo.findIndex(j => j.k === "patio"); salvo = [...salvo.slice(0, i + 1), { k: "contas", tam: 12 }, ...salvo.slice(i + 1)]; }
  // janela nova da versão 6 (agenda da semana, v54): entra uma vez no layout já salvo, logo depois do pátio
  if (!cfg.painelV6 && !salvo.some(j => j.k === "agenda")) { const i = salvo.findIndex(j => j.k === "patio"); salvo = [...salvo.slice(0, i + 1), { k: "agenda", tam: 12 }, ...salvo.slice(i + 1)]; }
  // janela nova da versão 7 (ações do dia a dia, pedido do Danilo em 22/11/2026): entra uma vez, logo depois da busca
  if (!cfg.painelV7 && !salvo.some(j => j.k === "acoes")) { const i = Math.max(0, salvo.findIndex(j => j.k === "busca")); salvo = [...salvo.slice(0, i + 1), { k: "acoes", tam: 12 }, ...salvo.slice(i + 1)]; }
  // janelas novas da versão 9 (dinheiro no painel, pedido do Danilo em 23/11/2026): clima e notícias sobem para o
  // topo e os seis blocos de dinheiro entram depois do pátio. Entra uma vez; depois o layout é de quem personalizar.
  if (!cfg.painelV9) {
    salvo = salvo.filter(j => j.k !== "clima" && j.k !== "noticias");
    salvo = [{ k: "clima", tam: 4 }, { k: "noticias", tam: 8 }, ...salvo];
    // o pátio e as ações do dia passam a viver dentro de "Oficina hoje" e das fichas de atalho:
    // saem do layout salvo para não aparecer duas vezes (continuam na lista do Personalizar).
    salvo = salvo.filter(j => j.k !== "patio" && j.k !== "acoes").map(j => j.k === "hoje" ? { ...j, tam: 12 } : j);
    const novas = [["resultado", 12], ["caixames", 12], ["analise", 12], ["gastos", 12]]
      .filter(([k]) => !salvo.some(j => j.k === k)).map(([k, tam]) => ({ k, tam }));
    // as fichas de atalho ficam logo depois de "Oficina hoje", como no protótipo
    const at = salvo.find(j => j.k === "atalhos");
    if (at) { salvo = salvo.filter(j => j.k !== "atalhos"); const i = salvo.findIndex(j => j.k === "hoje");
      const em = i < 0 ? salvo.length : i + 1; salvo = [...salvo.slice(0, em), at, ...salvo.slice(em)]; }
    if (novas.length) { const i = salvo.findIndex(j => j.k === "atalhos"); const em = i < 0 ? salvo.length : i + 1;
      salvo = [...salvo.slice(0, em), ...novas, ...salvo.slice(em)]; }
  }
  // janelas novas da versão 10 (dólar e e-mails no painel, pedido do Danilo em 25/11/2026): entram uma vez, ao lado do clima
  if (!cfg.painelV10) {
    const falta = [["moedas", 4], ["emails", 4]].filter(([k]) => !salvo.some(j => j.k === k)).map(([k, tam]) => ({ k, tam }));
    if (falta.length) { const i = Math.max(0, salvo.findIndex(j => j.k === "noticias")); salvo = [...salvo.slice(0, i + 1), ...falta, ...salvo.slice(i + 1)]; }
  }
  // janelas novas da versão 8 (atalhos, notícias e previsão do tempo, pedido do Danilo em 22/11/2026): entram uma vez
  if (!cfg.painelV8) {
    if (!salvo.some(j => j.k === "atalhos")) { const i = Math.max(0, salvo.findIndex(j => j.k === "acoes")); salvo = [...salvo.slice(0, i + 1), { k: "atalhos", tam: 12 }, ...salvo.slice(i + 1)]; }
    if (!salvo.some(j => j.k === "noticias")) { const i = Math.max(0, salvo.findIndex(j => j.k === "agenda")); salvo = [...salvo.slice(0, i + 1), { k: "noticias", tam: 8 }, { k: "clima", tam: 4 }, ...salvo.slice(i + 1)]; }
  }
  // versão 11 (pedido do Danilo em 29/11/2026: "quadro do tempo padrão como os outros"): o tempo fica em meia tela, ao lado
  // do dólar, e os Indicadores, que ficavam sobrando meia linha, ocupam a linha inteira. Entra uma vez; depois vale o Personalizar.
  if (!cfg.painelV11) salvo = layoutV11(salvo);
  // versão 12 (pedido do Danilo em 02/12/2026): Oficina hoje e atalhos entram DENTRO do quadro do tempo, que ocupa a linha inteira.
  // Entra uma vez; só mexe no layout de quem tem o quadro do tempo (sem ele, Oficina hoje e atalhos continuam onde estão).
  if (!cfg.painelV12 && salvo.some(j => j.k === "clima")) salvo = layoutV12(salvo);
  const layout = editar ? rascunho : salvo;
  let visiveis = layout.filter(j => (ver || !JANELAS[j.k].valores) && (fin || !JANELAS[j.k].fin));
  const [contasAb, setContasAb] = useState(null), [sefazNovas, setSefazNovas] = useState(0);
  useEffect(() => { if (pode(perfil, "cadastrar") && api.sefaz) api.sefaz.novas().then(setSefazNovas).catch(() => {}); }, []);
  const [sefazCfg, setSefazCfg] = useState(null);
  useEffect(() => { if (pode(perfil, "ajustes") && api.sefaz) api.sefaz.config().then(setSefazCfg).catch(() => {}); }, []);
  useEffect(() => { if (fin) api.contas.abertas().then(setContasAb).catch(() => setContasAb("sem-rede")); }, [fin]);
  if (perfil.papel === "mecanico" && !visiveis.some(j => j.k === "minhas")) visiveis = [{ k: "minhas", tam: 12 }, ...visiveis];
  const precisaRes = ver && visiveis.some(j => JANELAS[j.k].res);
  // indicadores são calculados no servidor: sem internet, avisa e recalcula sozinho quando a conexão voltar
  const [conexoes, setConexoes] = useState(0);
  useEffect(() => { const f = () => setConexoes(n => n + 1); window.addEventListener("dtcar-conectado", f); return () => window.removeEventListener("dtcar-conectado", f); }, []);
  useEffect(() => { if (!precisaRes) return; let vivo = true; setR(null); setRa(null); setErroRes("");
    Promise.all([api.painel(iv.ini.toISOString(), iv.fim.toISOString(), iv.grupo), api.painel(iv.iniA.toISOString(), iv.fimA.toISOString(), iv.grupo)])
      .then(([a, b]) => { if (vivo) { setR(a); setRa(b); } }).catch(e => vivo && setErroRes(erroDeRede(e) ? "sem-rede" : e.message));
    return () => { vivo = false; }; }, [per, precisaRes, conexoes]);
  const escolherPer = p => { setPer(p); try { localStorage.setItem("dtcar-periodo", JSON.stringify(p)); } catch (e) {} };

  // ---- dados do quadro
  const abertas = dados.ordens.filter(o => ABERTOS.includes(o.status));
  const antigas = abertas.filter(o => o.legado && diasDesde(o.criado_em) > 60);
  const ativas = abertas.filter(o => !antigas.includes(o));
  const minhas = ativas.filter(o => o.mecanico_id === perfil.id || (o.mecanico_nome && norm(o.mecanico_nome) === norm(perfil.nome)));
  const hoje = hojeISO();
  const alertas = [];
  ativas.forEach(o => {
    if (o.status === "aguardando" && o.validade_orcamento && o.validade_orcamento < hoje) alertas.push([o, "Orçamento vencido em " + fmtData(o.validade_orcamento) + " sem resposta", "warn"]);
    else if (o.status === "aguardando" && o.orcamento_enviado_em && diasDesde(o.orcamento_enviado_em) > 2) alertas.push([o, "Orçamento sem resposta há " + Math.floor(diasDesde(o.orcamento_enviado_em)) + " dias", "warn"]);
    if (o.status === "diagnostico" && diasDesde(o.criado_em) > 2) alertas.push([o, "Em diagnóstico há " + Math.floor(diasDesde(o.criado_em)) + " dias sem orçamento", "warn"]);
    if (o.status === "pronto" && diasDesde(o.atualizado_em) > 2) alertas.push([o, "Pronto há " + Math.floor(diasDesde(o.atualizado_em)) + " dias e não retirado", "bad"]);
    if (["diagnostico", "aguardando", "execucao"].includes(o.status) && o.previsao_entrega && o.previsao_entrega < hoje) alertas.push([o, "Previsão de entrega (" + fmtData(o.previsao_entrega) + ") vencida", "bad"]);
  });
  alertas.sort((a, b) => (a[2] === "bad" ? 0 : 1) - (b[2] === "bad" ? 0 : 1));
  const extras = []; // alertas que não são de O.S.
  if (fin && Array.isArray(contasAb)) { const v = contasAb.filter(c => c.vencimento < hoje), h = contasAb.filter(c => c.vencimento === hoje);
    if (v.length) extras.push({ t: v.length + " conta(s) a pagar vencida(s): " + reais(v.reduce((s, c) => s + Number(c.valor), 0)), s: "Registre o pagamento ou renegocie.", cor: "bad", r: "/financeiro" });
    if (h.length) extras.push({ t: h.length + " conta(s) vencem hoje: " + reais(h.reduce((s, c) => s + Number(c.valor), 0)), s: "Contas a pagar", cor: "warn", r: "/financeiro" }); }
  if (pode(perfil, "verValores")) { const rec = (dados.receber || []).filter(p => p.status === "aberta"), v = rec.filter(p => p.vencimento < hoje), h = rec.filter(p => p.vencimento === hoje);
    if (v.length) extras.push({ t: v.length + " parcela(s) a receber vencida(s): " + reais(v.reduce((s, p) => s + Number(p.valor), 0)), s: "Cobre o cliente ou registre o pagamento em Contas a receber.", cor: "bad", r: "/receber" });
    if (h.length) extras.push({ t: h.length + " parcela(s) a receber vencem hoje: " + reais(h.reduce((s, p) => s + Number(p.valor), 0)), s: "Contas a receber", cor: "warn", r: "/receber" }); }
  if (api.temV12 && !api.temV12() && admin) extras.push({ t: "Atualização do banco pendente (v12)", s: "Rode o arquivo supabase/v12.sql no SQL Editor do Supabase para liberar o \"receber depois\", o prazo e as parcelas.", cor: "bad", r: "/painel" });
  if (sefazCfg && sefazCfg.validade && sefazCfg.ativo && (!sefazCfg.worker_em || Date.now() - new Date(sefazCfg.worker_em) > 3 * 3600000))
    extras.push({ t: "O robô da SEFAZ está parado", s: "As notas de compra não estão sendo buscadas. Veja os detalhes em Notas da SEFAZ.", cor: "bad", r: "/sefaz" });
  if (sefazNovas) extras.push({ t: sefazNovas + " nota(s) de compra nova(s) na SEFAZ", s: "Dê entrada no estoque, lance as duplicatas ou ignore.", cor: "info", r: "/sefaz" });
  if (admin) { const u = cfg.ultimoBackup, d = u ? Math.floor((Date.now() - new Date(u.em)) / DIA) : null;
    if (d === null || d > 7) extras.push({ t: d === null ? "Nenhum backup baixado ainda" : "Último backup há " + d + " dias", s: "Baixe uma cópia dos dados e guarde fora do computador.", cor: "warn", r: "/backup" }); }
  const baixo = dados.produtos.filter(estoqueBaixo);
  const deHoje = iso => iso && new Date(iso).toDateString() === new Date().toDateString();
  const entradasHoje = dados.ordens.filter(o => deHoje(o.criado_em) && o.status !== "cancelado").length;
  const saidasHoje = dados.ordens.filter(o => o.status === "entregue" && deHoje(o.entregue_em));
  // painel por etapa: Orçamento, Em execução, Aguardando pagamento (inclui entregues a receber)
  const ET = Object.fromEntries(ETAPAS.map(([k, t, c]) => [k, { t, cor: c }]));
  const naEtapaP = k => ativas.concat(dados.ordens.filter(o => o.status === "entregue" && etapaOS(o) === "pagamento")).filter(o => etapaOS(o) === k);
  const valorDe = k => naEtapaP(k).reduce((t, o) => t + (k === "pagamento" ? Math.max(0, Number(o.total || 0) - Number(o.recebido || 0)) : Number(o.total || 0)), 0);
  const nAlerta = alertas.length + (antigas.length ? 1 : 0) + extras.length;
  // relacionamento
  const ultima = useMemo(() => { const u = new Map(); for (const o of dados.ordens) { if (!o.cliente_id || o.status === "cancelado") continue; const t = o.entregue_em || o.criado_em; if (!u.has(o.cliente_id) || t > u.get(o.cliente_id)) u.set(o.cliente_id, t); } return u; }, [dados.ordens]);
  const clientesAbertos = new Set(abertas.map(o => o.cliente_id));
  const recuperar = dados.clientes.filter(c => { const t = ultima.get(c.id); if (!t || clientesAbertos.has(c.id)) return false; const d = diasDesde(t); return d >= 180 && d <= 730 && soDig(c.telefone).length >= 10; });
  const aniv = dados.clientes.filter(c => c.nascimento && Number(c.nascimento.slice(5, 7)) - 1 === new Date().getMonth()).sort((a, b) => a.nascimento.slice(8).localeCompare(b.nascimento.slice(8)));
  const lim = d => d >= somaDiasISO(hoje, -30) && d <= somaDiasISO(hoje, 30);
  const manut = dados.veiculos.map(v => { const p = [["revisão", v.revisao_data], ["troca de óleo", v.oleo_data], ["troca de filtros", v.filtro_data]].filter(([, d]) => d && lim(d)).sort((a, b) => a[1].localeCompare(b[1]))[0];
    return p ? { v, oque: p[0], data: p[1], c: dados.clientes.find(c => c.id === v.cliente_id) } : null; }).filter(x => x && x.c && soDig(x.c.telefone).length >= 10 && !clientesAbertos.has(x.c.id)).sort((a, b) => a.data.localeCompare(b.data));
  const lembrete = x => `Olá, ${x.c.nome.split(" ")[0]}! Aqui é da ${cfg.nome}.\n\nA ${x.oque} do seu ${[x.v.marca, x.v.modelo].filter(Boolean).join(" ")} (${exPlaca(x.v.placa)}) ${x.data < hoje ? "venceu em" : "vence em"} ${fmtData(x.data)}. Quer agendar? É só responder esta mensagem.`;

  const semRes = () => erroRes === "sem-rede" ? html`<div class="vazio sub">Sem internet: estes números são calculados no servidor e aparecem sozinhos quando a conexão voltar.</div>`
    : erroRes ? html`<div class="erros">Não foi possível calcular: ${erroRes}</div>` : html`<div class="esqueleto"></div>`;
  const conteudo = {
    busca: () => html`<${BuscaRapida} />`,
    acoes: () => html`<${AcoesDia} />`,
    atalhos: () => html`<${AtalhosJanela} />`,
    clima: () => { const totPatio = ativas.reduce((x, o) => x + Number(o.total || 0), 0), vSai = saidasHoje.reduce((x, o) => x + Number(o.total || 0), 0);
      const Cartao = ({ cls = "", rot, val, mini, onClick, titulo, p }) => html`<button type="button" class=${"cmx-tl " + cls} title=${titulo} aria-pressed=${p} onClick=${onClick}><span>${rot}</span><b>${val}</b><small>${mini}</small></button>`;
      const cor = { orcamento: "#ffc14d", execucao: "#7fb8ff", pagamento: "#5be39b" };
      return html`<${ClimaJanela} extra=${html`<div class="clima-mais">
        <div class="cmx-faixa"><div class="cmx-rot">Oficina hoje</div><div class="cmx-tiles">
          <${Cartao} rot="Entradas hoje" val=${entradasHoje} mini="O.S. abertas hoje" titulo="Abrir as ordens de serviço" onClick=${() => ir("/ordens")} />
          <${Cartao} rot="Entregas hoje" val=${ver ? reaisCurto(vSai) : saidasHoje.length} mini=${saidasHoje.length + " veículo(s) entregue(s)"} titulo="Abrir as O.S. finalizadas" onClick=${() => ir("/ordens?filtro=finalizadas")} />
          <${Cartao} rot="No pátio" val=${ver ? reaisCurto(totPatio) : ativas.length} mini=${ativas.length + " O.S. em aberto"} titulo="Abrir as O.S. em aberto" onClick=${() => ir("/ordens")} />
          <${Cartao} rot="Precisa de atenção" val=${nAlerta} mini=${nAlerta ? "previsão e recebimento" : "tudo em dia"} titulo="Ver o que precisa de atenção"
            onClick=${() => { const j = document.querySelector(".j-alertas"); j ? j.scrollIntoView({ behavior: "smooth", block: "start" }) : ir("/ordens?filtro=atrasadas"); }} />
          ${["orcamento", "execucao", "pagamento"].map(k => { const l = naEtapaP(k), v = valorDe(k);
            return html`<${Cartao} key=${k} cls=${"cmx-et" + (foco === k ? " cmx-ativo" : "")} p=${foco === k} rot=${ET[k].t} val=${ver ? reaisCurto(v) : l.length}
              mini=${l.length + " · " + (k === "orcamento" ? "aguardando o cliente" : k === "execucao" ? "no box" : "a receber")} titulo="Filtrar o quadro por esta etapa" onClick=${() => setFoco(foco === k ? "" : k)} />`; }).map((el, i) => html`<span key=${i} class="cmx-cor" style=${{ "--c": cor[["orcamento", "execucao", "pagamento"][i]], display: "contents" }}>${el}</span>`)}
        </div></div>
        <${AtalhosFaixa} /></div>`} />`; },
    noticias: () => html`<${NoticiasJanela} />`,
    moedas: () => html`<${MoedasJanela} />`,
    emails: () => html`<${EmailsJanela} />`,
    resultado: () => html`<${ResultadoMes} />`,
    caixames: () => html`<${FluxoCaixaMes} />`,
    analise: () => html`<${AnalisePeriodo} />`,
    gastos: () => html`<${GastosJanela} />`,
    hoje: () => { const A = (p, txt) => html`<svg class="pn-anel" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(255,255,255,.32)" stroke-width="5"></circle>
        <circle cx="20" cy="20" r="16" fill="none" stroke="#fff" stroke-width="5" pathLength="100"
          stroke-dasharray=${Math.max(0, Math.min(100, p)) + " " + (100 - Math.max(0, Math.min(100, p)))} transform="rotate(-90 20 20)"></circle>
        <text x="20" y="24" text-anchor="middle">${txt}</text></svg>`;
      const totPatio = ativas.reduce((s, o) => s + Number(o.total || 0), 0);
      return html`<div class="hoje">
      <button type="button" class="pn-kpi pn-az6" title="Abrir as ordens de serviço" onClick=${() => ir("/ordens")}>
        ${A(Math.min(100, entradasHoje * 25), entradasHoje)}<div class="pn-tx"><span>Entradas hoje</span><b>${entradasHoje}</b><small>O.S. abertas hoje</small></div></button>
      <button type="button" class="pn-kpi pn-az7" title="Abrir as O.S. finalizadas" onClick=${() => ir("/ordens?filtro=finalizadas")}>
        ${A(Math.min(100, saidasHoje.length * 25), saidasHoje.length)}<div class="pn-tx"><span>Entregas hoje</span><b>${ver ? reaisCurto(saidasHoje.reduce((s, o) => s + Number(o.total || 0), 0)) : saidasHoje.length}</b><small>${saidasHoje.length} veículo(s) entregue(s)</small></div></button>
      <button type="button" class="pn-kpi pn-az8" title="Abrir as O.S. em aberto" onClick=${() => ir("/ordens")}>
        ${A(Math.min(100, ativas.length * 12), ativas.length)}<div class="pn-tx"><span>No pátio</span><b>${ver ? reaisCurto(totPatio) : ativas.length}</b><small>${ativas.length} O.S. em aberto</small></div></button>
      <button type="button" class=${"pn-kpi " + (nAlerta ? "pn-am" : "pn-az9")} title="Ver o que precisa de atenção"
        onClick=${() => { const j = document.querySelector(".j-alertas"); j ? j.scrollIntoView({ behavior: "smooth", block: "start" }) : ir("/ordens?filtro=atrasadas"); }}>
        ${A(Math.min(100, nAlerta * 30), nAlerta)}<div class="pn-tx"><span>Precisa de atenção</span><b>${nAlerta}</b><small>${nAlerta ? "previsão e recebimento" : "tudo em dia"}</small></div></button>
      ${conteudo.patio()}</div>`; },
    patio: () => { const tot = ["orcamento", "execucao", "pagamento"].reduce((t, s) => t + valorDe(s), 0) || 1;
      return html`<div class="patio" role="group" aria-label="Situação do pátio">
      ${["orcamento", "execucao", "pagamento"].map(s => { const l = naEtapaP(s), v = valorDe(s);
        return html`<button type="button" key=${s} class=${"patio-item t-" + ET[s].cor + (foco === s ? " ativo" : "")} aria-pressed=${foco === s} onClick=${() => setFoco(foco === s ? "" : s)}>
        <span class="pi-t"><i aria-hidden="true"></i>${ET[s].t}<em>${l.length}</em></span>
        <b>${ver ? reaisCurto(v) : l.length}</b>
        <span class="pi-bar"><i style=${{ width: Math.max(2, Math.round((v / tot) * 100)) + "%" }}></i></span>
        <small>${s === "orcamento" ? "aguardando o cliente" : s === "execucao" ? "no box" : "a receber"}</small></button>`; })}</div>`; },
    alertas: () => nAlerta ? html`<div class="lista">${extras.map((x, n) => html`<button type="button" key=${"x" + n} class="linha" onClick=${() => ir(x.r)}><span class=${"dot s-" + x.cor}></span><span class="meio"><strong>${x.t}</strong><span>${x.s}</span></span></button>`)}${(verTodos ? alertas : alertas.slice(0, 6)).map(([o, t, c], n) => html`<button type="button" key=${n} class="linha" onClick=${() => ir("/os/" + o.id)}><span class=${"dot s-" + c}></span><span class="meio"><strong>${t}</strong><span>${numOS(o.numero)} · ${exPlacaCurta(o)} · ${o.cliente.nome}</span></span></button>`)}
        ${antigas.length ? html`<button type="button" class="linha" onClick=${() => ir("/ordens?filtro=herdadas")}><span class="dot s-info"></span><span class="meio"><strong>${antigas.length} O.S. antigas do sistema anterior ainda abertas</strong><span>Revise e encerre: entregue, recuse ou cancele cada uma.</span></span></button>` : null}</div>
        ${alertas.length > 6 ? html`<button type="button" class="btn-link" onClick=${() => setVerTodos(!verTodos)}>${verTodos ? "Mostrar menos" : "Ver todos (" + alertas.length + ")"}</button>` : null}` : html`<span class="dica">Tudo em dia.</span>`,
    estoque: () => baixo.length ? html`<ul class="ranking">${baixo.slice(0, 7).map(p => html`<li key=${p.id}><span>${p.descricao}</span><b class="c-bad">${Number(p.estoque_atual).toLocaleString("pt-BR")} ${p.unidade}</b><small>mín. ${Number(p.estoque_min).toLocaleString("pt-BR")}</small></li>`)}</ul>
        <button type="button" class="btn-link" onClick=${() => ir("/cadastros?aba=produtos")}>Ver produtos</button>` : html`<span class="dica">Nenhum produto abaixo do mínimo.</span>`,
    quadro: () => html`${foco ? html`<div class="filtro-ativo">Mostrando: ${(ET[foco] || STATUS[foco] || {}).t} <button type="button" class="btn-link" onClick=${() => setFoco("")}>mostrar todas</button></div>` : null}
      <div class=${"colunas" + (foco ? " uma" : "")}>${["orcamento", "execucao", "pagamento"].filter(s => !foco || s === foco).map(s => { const l = naEtapaP(s).sort((a, b) => a.criado_em < b.criado_em ? -1 : 1);
        return html`<section class="coluna" key=${s}><div class="secao-topo"><h4>${ET[s].t}</h4><span class=${"pill p-" + ET[s].cor}>${l.length}</span></div>
          ${l.length ? html`<div class="lista">${(foco ? l : l.slice(0, 6)).map(o => html`<${LinhaOS} key=${o.id} o=${o} verValores=${ver} onClick=${() => ir("/os/" + o.id)} />`)}</div>
            ${!foco && l.length > 6 ? html`<button type="button" class="btn btn-sm" onClick=${() => setFoco(s)}>Ver todas (${l.length})</button>` : null}` : html`<span class="dica">Nenhuma.</span>`}</section>`; })}</div>`,
    minhas: () => minhas.length ? html`<div class="lista">${minhas.map(o => html`<${LinhaOS} key=${o.id} o=${o} verValores=${ver} onClick=${() => ir("/os/" + o.id)} />`)}</div>` : html`<span class="dica">Nenhuma O.S. atribuída a você.</span>`,
    indicadores: () => r ? html`<${Indicadores} r=${r} ra=${ra} iv=${iv} per=${per} escolherPer=${escolherPer} />` : semRes(),
    grafico: () => !r ? semRes() : r.serie && r.serie.length && per !== "hoje" ? html`<${Barras} dados=${serie(r.serie, iv.ini, iv.fim, iv.grupo)} titulo=${"Faturamento por " + (iv.grupo === "mes" ? "mês" : "dia")} />` : html`<span class="dica">${per === "hoje" ? "Escolha um período maior para ver o gráfico." : "Nenhuma saída neste período."}</span>`,
    composicao: () => r ? html`<${Composicao} r=${r} />` : semRes(),
    servicos: () => ver ? html`<${ServicosJanela} iv=${iv} per=${per} />` : null,
    pecas: () => r ? html`<${Ranking} itens=${r.top_pecas} vazio="Sem peças no período." />` : semRes(),
    formas: () => r ? html`<${Ranking} itens=${(r.formas || []).map(f => ({ nome: f.forma, v: f.v }))} total=${Number(r.faturamento)} vazio="Sem pagamentos no período." />${(r.formas || []).length ? html`<span class="dica">Desconte as taxas de cartão: o que entra no caixa é menor que o faturado.</span>` : null}` : semRes(),
    balcao: () => html`<${VendasHoje} />`,
    recibos: () => html`<${UltimosRecibos} />`,
    manutencao: () => manut.length ? html`<ul class="ranking">${manut.slice(0, 7).map(x => html`<li key=${x.v.id}><span>${exPlaca(x.v.placa)} · ${x.c.nome.split(" ")[0]} · ${x.oque}</span><b class=${x.data < hoje ? "c-bad" : ""}>${fmtData(x.data)}</b>
      <a class="btn btn-sm btn-whats" aria-label=${"WhatsApp para " + x.c.nome} href=${linkWhats(x.c.telefone, lembrete(x))} target="_blank" rel="noopener">${I.whats}</a></li>`)}</ul>` : html`<span class="dica">Nenhuma revisão, troca de óleo ou filtro vencendo em 30 dias.</span>`,
    recuperar: () => html`<div class="numero-grande"><b>${recuperar.length}</b><span>sem visita entre 6 meses e 2 anos</span></div>${recuperar.length ? html`<button type="button" class="btn btn-sm" onClick=${() => ir("/cadastros?filtro=recuperar")}>Chamar no WhatsApp</button>` : null}`,
    agenda: () => html`<${SemanaJanela} />`,
    contas: () => contasAb === "sem-rede" ? html`<span class="dica">Contas a pagar precisam de internet (ficam no servidor nesta etapa).</span>` : html`<${ContasJanela} l=${contasAb} />`,
    aniversarios: () => aniv.length ? html`<ul class="ranking">${aniv.slice(0, 7).map(c => html`<li key=${c.id}><span>${c.nome}</span><b>${c.nascimento.slice(8, 10)}/${c.nascimento.slice(5, 7)}</b></li>`)}</ul>` : html`<span class="dica">Nenhum neste mês.</span>`,
  };

  // ---- edição do layout (somente administrador)
  const iniciarEdicao = () => { setRascunho(salvo.map(j => ({ ...j }))); setEditar(true); };
  const mover = (i, d) => setRascunho(l => { const n = [...l], j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const soltar = (alvo) => { if (arrastando === null || arrastando === alvo) return; setRascunho(l => { const n = [...l]; const [x] = n.splice(arrastando, 1); n.splice(alvo, 0, x); return n; }); setArrastando(null); };
  const salvarLayout = async () => { setSalvando(true);
    try { await api.salvarConfig({ ...cfg, painel: rascunho, painelV5: true, painelV6: true, painelV7: true, painelV8: true, painelV9: true, painelV10: true, painelV11: true, painelV12: true }); await recarregar(["config"]); setEditar(false); avisar("Painel salvo para toda a equipe."); } catch (e) { avisar(e.message, true); } finally { setSalvando(false); } };
  const restaurar = async () => { if (await confirmar({ titulo: "Restaurar painel padrão", texto: "As janelas voltam para a organização original.", botao: "Restaurar" })) setRascunho(LAYOUT_PADRAO.map(j => ({ ...j }))); };
  // com o quadro do tempo no painel, Oficina hoje, pátio e atalhos já vivem dentro dele: não aparecem de novo na lista de adicionar
  const ocultas = Object.keys(JANELAS).filter(k => !(rascunho || []).some(j => j.k === k) && !((rascunho || []).some(j => j.k === "clima") && ["hoje", "atalhos", "patio"].includes(k)));

  const hora = new Date().getHours(), saud = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
  const rasc = lsGet(LS_NOVA), temRasc = rasc && (rasc.placa || rasc.clienteId || rasc.reclamacao);
  return html`<div class="pagina larga painel">
    <div class="painel-topo">
      <div><h1>${saud}, ${perfil.nome.split(" ")[0]}</h1><span class="sub">${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}</span></div>
      <div class="acoes">
        ${precisaRes ? html`<div class="periodo" role="group" aria-label="Período dos indicadores">${PERIODOS.map(([p, t]) => html`<button type="button" key=${p} aria-pressed=${per === p} onClick=${() => escolherPer(p)}>${t}</button>`)}</div>` : null}
        ${admin && !editar ? html`<button type="button" class="btn btn-sm" onClick=${iniciarEdicao}>${I.editar} Personalizar</button>` : null}
        ${pode(perfil, "verValores") ? html`<button type="button" class="btn" onClick=${() => ir("/balcao")}>Venda de balcão</button>` : null}
        ${pode(perfil, "entrada") ? html`<button type="button" class="btn btn-pri" onClick=${() => ir("/entrada")}>${temRasc ? "Continuar O.S." : "+ Nova O.S."}</button>` : null}
      </div></div>
    ${editar ? html`<div class="barra-edicao" role="region" aria-label="Personalizar painel">
      <div><b>Personalizando o painel</b><span class="sub">Arraste as janelas, mude o tamanho, remova ou adicione. O layout vale para toda a equipe.</span></div>
      <div class="acoes"><button type="button" class="btn btn-sm" onClick=${restaurar}>Restaurar padrão</button><button type="button" class="btn btn-sm" onClick=${() => setEditar(false)}>Cancelar</button>
        <button type="button" class="btn btn-sm btn-pri" disabled=${salvando} onClick=${salvarLayout}>${salvando ? "Salvando…" : "Salvar painel"}</button></div>
      ${ocultas.length ? html`<div class="chips adicionar-janela"><span class="sub">Adicionar janela:</span>${ocultas.map(k => html`<button type="button" key=${k} class="chip-f" onClick=${() => setRascunho(l => [...l, { k, tam: JANELAS[k].tam }])}>+ ${JANELAS[k].t}</button>`)}</div>` : null}
    </div>` : null}
    <div class=${"grade-painel" + (editar ? " editando" : "")}>
      ${visiveis.map((j, i) => { const def = JANELAS[j.k], idx = layout.indexOf(j); const semTitulo = ["busca", "acoes", "atalhos", "patio", "clima", "noticias", "moedas", "emails", "indicadores"].includes(j.k) && !editar;
        return html`<section key=${j.k} class=${"janela t" + tamDe(j) + " j-" + j.k + (semTitulo ? " sem-moldura" : "") + (arrastando === idx ? " arrastando" : "")} style=${{ "--tam": tamDe(j) }}
          draggable=${editar ? "true" : "false"} onDragStart=${e => { setArrastando(idx); e.dataTransfer.effectAllowed = "move"; }} onDragOver=${e => editar && e.preventDefault()} onDrop=${e => { e.preventDefault(); soltar(idx); }} onDragEnd=${() => setArrastando(null)}
          aria-label=${def.t}>
          ${editar ? html`<div class="janela-ctrl"><span class="pegador" aria-hidden="true">⠿</span><b>${def.t}</b>
            <select class="inp inp-curto" aria-label=${"Tamanho de " + def.t} value=${tamDe(j)} onChange=${e => setRascunho(l => l.map(x => x.k === j.k ? { ...x, tam: +e.target.value } : x))}>${TAMANHOS.map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select>
            <button type="button" class="btn btn-sm" aria-label="Mover para antes" onClick=${() => mover(idx, -1)}>↑</button><button type="button" class="btn btn-sm" aria-label="Mover para depois" onClick=${() => mover(idx, 1)}>↓</button>
            <button type="button" class="btn btn-sm btn-perigo" aria-label=${"Remover " + def.t} onClick=${() => setRascunho(l => l.filter(x => x.k !== j.k))}>Remover</button></div>`
          : !semTitulo ? html`<header class="janela-cab"><h3>${def.t}</h3>${def.res ? html`<span class="sub">${PERIODOS.find(p => p[0] === per)[1]}</span>` : def.obs ? html`<span class="sub">${def.obs}</span>` : j.k === "alertas" && nAlerta ? html`<span class="pill p-warn">${nAlerta}</span>` : null}</header>` : null}
          <div class="janela-corpo">${conteudo[j.k]()}</div></section>`; })}
    </div>
    ${ver ? html`<p class="dica rodape-painel">Faturamento não é lucro: a margem desconta só peças e terceiros. Impostos do Simples, salários, aluguel e taxas de cartão ainda saem dela.</p>` : null}
  </div>`;
}
/** Tamanho da tela no computador (pedido do Danilo em 23/11/2026): compacto junta tudo, largo usa o monitor inteiro.
 *  Fica guardado NESTE aparelho (localStorage), porque cada monitor da oficina é de um tamanho.
 *  28/11/2026: o botão saiu de dentro do Painel. Agora é um só, na barra de cima, e vale POR ABA (Proporcao em
 *  js/telas/topo.js) — antes eram dois controles na mesma tela e um anulava o outro. Esta função continua sendo quem
 *  põe o tamanho na tela; o componente Tamanho fica para quem ainda o importar. */
const TAMANHOS_TELA = [["compacto", "Compacto"], ["medio", "Médio"], ["largo", "Largo"]];
export function aplicarTamanhoTela(t) { document.documentElement.dataset.tela = t || "medio"; }
export function Tamanho() {
  const [t, setT] = useState(() => lsGet("dtcar-tela") || "medio");
  useEffect(() => { aplicarTamanhoTela(t); }, [t]);
  return html`<div class="tam-tela" role="group" aria-label="Tamanho da tela">
    ${TAMANHOS_TELA.map(([k, rot]) => html`<button type="button" key=${k} aria-pressed=${t === k ? "true" : "false"}
      onClick=${() => { setT(k); lsSet("dtcar-tela", k); aplicarTamanhoTela(k); }}>${rot}</button>`)}</div>`;
}

/** Ações do dia a dia (pedido do Danilo em 22/11/2026): os atalhos que mais se usam, em botões grandes como no app */
function AcoesDia() {
  const { ir, perfil } = useApp();
  const B = ({ rota, rot, ic, p }) => !p || pode(perfil, p) ? html`<button type="button" class="acao-dia" onClick=${() => ir(rota)}>${I[ic]}<span>${rot}</span></button>` : null;
  return html`<div class="acoes-dia">
    <${B} rota="/entrada" rot="Nova O.S." ic="mais" p="entrada" />
    <${B} rota="/orcamento/novo" rot="Novo orçamento" ic="nota" p="orcar" />
    <${B} rota="/cadastros?novo=1" rot="Novo cliente" ic="pessoas" p="cadastrar" />
    <${B} rota="/cadastros?aba=veiculos&novo=1" rot="Novo veículo" ic="carro" p="cadastrar" />
  </div>`;
}
const exPlacaCurta = o => (o.veiculo && o.veiculo.placa) || "sem placa";

/** Grade de O.S. no estilo do OS Oficina (modo balcão): abertas em amarelo, entregues em verde */
function GradeOS({ lista, ver, ir, soma, total, acoesDe, prox = {}, sel, onVer }) {
  const abrir = o => onVer ? onVer(o.id) : ir("/os/" + o.id);
  const cls = o => (o._pendente ? "g-prov" : "") + (sel === o.id ? " g-sel" : "");
  return html`<div class="grade-dados"><table><thead><tr><th>O.S.</th><th>Entrada</th><th>Hora</th><th>Previsão</th><th>Placa</th><th>Modelo</th><th>Nome do cliente</th><th>Telefone</th><th>Mecânico</th>
      ${ver ? html`<th class="num">Total</th><th class="num">Falta receber</th><th>Vence</th>` : null}<th>Situação</th><th></th></tr></thead>
    <tbody>${lista.map(o => { const d = new Date(o.criado_em); return html`<tr key=${o.id} class=${cls(o)} tabindex="0" onClick=${() => abrir(o)} onKeyDown=${e => e.key === "Enter" && abrir(o)}>
      <td class="mono">${o._provisorio || String(o.numero).padStart(5, "0")}</td><td>${d.toLocaleDateString("pt-BR")}</td><td>${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</td>
      <td class=${ABERTOS.includes(o.status) && o.status !== "pronto" && o.previsao_entrega && o.previsao_entrega < hojeISO() ? "c-bad" : ""}>${o.previsao_entrega && ABERTOS.includes(o.status) ? fmtData(o.previsao_entrega) : ""}</td>
      <td class="mono">${exPlaca(o.veiculo.placa)}</td><td>${[o.veiculo.marca, o.veiculo.modelo].filter(Boolean).join(" ")}</td><td>${o.cliente.nome}</td><td>${o.cliente.telefone ? fmtTel(o.cliente.telefone) : ""}</td><td>${o.mecanico_nome || ""}</td>
      ${ver ? html`<td class="num"><b>${Number(o.total) ? reais(o.total) : ""}</b></td><td class="num c-warn">${o.status === "entregue" && o.recebido !== undefined && !o.finalizada_em ? reais(Math.max(0, Number(o.total || 0) - Number(o.recebido || 0))) : ""}</td>
        <td class=${prox[o.id] && situacaoParcela(prox[o.id]).g === "vencida" ? "c-bad" : prox[o.id] && situacaoParcela(prox[o.id]).g === "hoje" ? "c-warn" : ""}>${prox[o.id] ? fmtData(prox[o.id].vencimento) : ""}</td>` : null}
      <td>${o._pendente ? html`<span class="pill p-warn">Aguardando número</span>` : html`<${Status} s=${o.status} o=${o} />`}${o.situacao ? html` <span class="sub">${o.situacao}</span>` : null}</td><td class="acoes-td" onClick=${e => e.stopPropagation()}>${acoesDe ? acoesDe(o) : null}</td></tr>`; })}</tbody>
    <tfoot><tr><td colspan="9">${total} O.S.${total > lista.length ? " (mostrando " + lista.length + ")" : ""}</td>${ver ? html`<td class="num">${reais(soma)}</td><td></td><td></td>` : null}<td></td><td></td></tr></tfoot></table></div>`;
}

/** O.S. em cards (só no computador): card branco com a faixa da etapa na lateral e a FIGURA DO CARRO
    (protótipo aprovado pelo Danilo em 29/11/2026), o mesmo botão de avançar etapa e o mesmo menu da lista */
const COR_ETAPA = { orcamento: "orc", execucao: "exe", pagamento: "pag", fechada: "fec", recusado: "rec", cancelado: "can" };
/* figura que não carregou (veículo sem arquivo, ou programa do Windows sem internet): some com a moldura,
   nos cards e também na visão de lista, para a linha não ficar com um buraco no lugar do carro */
const esconderFigura = e => { const f = e.target.closest(".osc-carro, .los-carro"); if (f) f.hidden = true; };
function CardsOS({ lista, ver, ir, acoesDe, prox = {}, sel, onVer, grade = false }) {
  const abrir = o => onVer ? onVer(o.id) : ir("/os/" + o.id);
  const hoje = hojeISO();
  const carta = o => {
    const e = o._pendente ? "prov" : COR_ETAPA[etapaOS(o)] || "can", st = situacaoOS(o);
    const atrasada = ["diagnostico", "aguardando", "execucao"].includes(o.status) && o.previsao_entrega && o.previsao_entrega < hoje;
    const aReceber = o.status === "entregue" && o.recebido !== undefined && !o.finalizada_em;
    const parcVencida = ver && prox[o.id] && prox[o.id].vencimento < hoje;
    const ficha = [o.veiculo.ano, o.veiculo.cor, o.km_entrada ? Number(o.km_entrada).toLocaleString("pt-BR") + " km" : ""].filter(Boolean).join(" · ");
    const quando = atrasada ? "previsão vencida" : parcVencida ? "recebimento vencido" : o.status === "entregue" && o.entregue_em ? "entregue em " + fmtData(o.entregue_em) : "há " + tempoDesde(o.criado_em);
    const fig = figuraDoCarro(o.veiculo);
    return html`<article key=${o.id} class=${"os-card e-" + e + (sel === o.id ? " os-sel" : "")}>
      <button type="button" class="botao-limpo osc-corpo" onClick=${() => abrir(o)}>
        <span class="osc-l1"><b class="osc-num">${o._provisorio || numOS(o.numero)}</b>
          <span class="osc-data">${I.calendario}Aberta em ${fmtData(o.criado_em)}</span></span>
        <span class="osc-veic">
          ${fig ? html`<span class="osc-carro"><img src=${fig} alt="" loading="lazy" onError=${esconderFigura} /></span>` : null}
          <span class="osc-mod"><strong>${[o.veiculo.marca, o.veiculo.modelo].filter(Boolean).join(" ") || "Veículo"}</strong>${ficha ? html`<span>${ficha}</span>` : null}</span>
          <${Placa} placa=${o.veiculo.placa} /></span>
        <span class="osc-li osc-cli">${I.pessoas}<b>${o.cliente.nome}</b>${o.cliente.telefone ? html`<span>${fmtTel(o.cliente.telefone)}</span>` : null}</span>
        ${o.reclamacao ? html`<span class="osc-li osc-recl">${I.chave}<span>${o.reclamacao}</span></span>` : null}
        ${o.mecanico_nome || o.box ? html`<span class="osc-meta">${[o.mecanico_nome ? "Mecânico: " + o.mecanico_nome : "", o.box ? "Box " + o.box : ""].filter(Boolean).join(", ")}</span>` : null}
        <span class="osc-pe"><span class="osc-sit"><span class="osc-etapa">${o._pendente ? "Aguardando número" : st.t}</span>
          <small class=${"osc-tempo" + (atrasada || parcVencida ? " c-bad" : "")}>${quando}</small></span>
          ${ver && Number(o.total) > 0 ? html`<b class="osc-valor">${aReceber ? "falta " + reais(faltaReceber(o)) : reais(o.total)}</b>` : null}</span>
      </button>
      ${acoesDe ? html`<div class="osc-acoes">${acoesDe(o)}</div>` : null}</article>`; };
  // 3 colunas por etapa, cada O.S. na sua (pedido do Danilo, 22/11/2026); o nome da etapa fica escrito no topo da coluna
  const COLS = [["orcamento", "Orçamento", I.nota], ["execucao", "Em execução", I.chave], ["pagamento", "Aguardando pagamento", I.dinheiro]];
  const por = { orcamento: [], execucao: [], pagamento: [] }, resto = [];
  for (const o of lista) (por[etapaOS(o)] || resto).push(o);
  /* Filtro que traz SÓ O.S. fora das etapas em aberto (Finalizadas, Fechadas, Recusadas, Canceladas): em vez de uma coluna
     só com tudo empilhado, as O.S. saem numa grade de 4 colunas, 6 linhas por vez (pedido do Danilo em 25/11/2026). */
  if (grade) return html`<div class="os-grade4">${lista.map(carta)}</div>`;
  // até 4 colunas: a quarta aparece quando o filtro traz fechadas, recusadas ou canceladas
  return html`<div class=${"os-colunas" + (resto.length ? " c4" : "")}>
    ${COLS.map(([k, t, ic]) => html`<section key=${k} class=${"os-col ec-" + COR_ETAPA[k]}><div class="col-cab">${ic}<h3>${t}</h3><span>${por[k].length}</span></div>
      <div class="os-col-lista">${por[k].length ? por[k].map(carta) : html`<p class="os-col-vazia">Nenhuma O.S. nesta etapa.</p>`}</div></section>`)}
    ${resto.length ? html`<section class="os-col ec-fec"><div class="col-cab">${I.lista}<h3>Fechadas, recusadas e canceladas</h3><span>${resto.length}</span></div>
      <div class="os-col-lista">${resto.map(carta)}</div></section>` : null}
  </div>`;
}

const ETAPAS_RESUMO = ETAPAS;
const ORDENS_OS = [["recentes", "Mais recentes"], ["antigas", "Mais antigas no pátio"], ["previsao", "Previsão de entrega"], ["valor", "Maior valor"], ["numero", "Número da O.S."]];
const naEtapa = (o, k) => etapaOS(o) === (k === "receber" ? "pagamento" : k);
const faltaReceber = o => Math.max(0, Number(o.total || 0) - Number(o.recebido || 0));
const doMes = o => { const d = o.finalizada_em || o.entregue_em; return d && d.slice(0, 7) === hojeISO().slice(0, 7); };
const dataHoraCurta = iso => { const d = new Date(iso); return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };

export function Ordens({ params = {} }) {
  const { dados, perfil: perfilReal, ir, cfg, avisar, recarregar } = useApp();
  const perfil = perfilNoApp(perfilReal); // no app do celular, só o administrador avança, recebe ou cancela O.S.
  const ver = pode(perfil, "verValores");
  const [q, setQ] = useState(""), [filtro, setFiltro] = useState(params.filtro === "receber" ? "pagamento" : params.filtro || "abertas"), [lim, setLim] = useState(60);
  const [linhas, setLinhas] = useState(6);   // grade das finalizadas: 6 linhas de 4 colunas por vez
  const [ordem, setOrdem] = useState(() => lsGet("dtcar-os-ordem") || "recentes");
  const [cancelar, setCancelar] = useState(null), [encerrar, setEncerrar] = useState(null), [ocupado, setOcupado] = useState("");
  const [visao, setVisao, largo] = useVisao("os");
  const [previa, setPrevia] = useState(null); // O.S. aberta no painel lateral (protótipo de 23/11/2026)
  const avancar = async (o, etapa) => {
    if (etapa.tipo === "abrir") return etapa.acao === "receber" || etapa.acao === "entregar" ? setEncerrar(o) : ir("/os/" + o.id + "?acao=" + etapa.acao);
    setOcupado(o.id);
    try { avisar((o._provisorio || numOS(o.numero)) + ": " + await avancarEtapa(o, etapa, { perfil, cfg })); await recarregar(["ordens", "produtos"]); }
    catch (e) { avisar(e.message, true); } finally { setOcupado(""); }
  };
  const imprimir = (o, valores) => ir(`/imprimir/os/${o.id}?vias=${cfg.impressaoVias || 1}&valores=${valores ? 1 : 0}&formato=a4`);
  const podeEncerrar = o => !o._pendente && pode(perfil, "entregar") && naEtapa(o, "pagamento");
  const infoDe = o => ({ et: proximaEtapa(o, perfil), podeCanc: pode(perfil, "aprovar") && !["entregue", "cancelado"].includes(o.status), enc: podeEncerrar(o) });
  const itensMenu = (o, { et, podeCanc, enc }) => [
    ["Abrir O.S.", () => ir("/os/" + o.id)],
    ["Imprimir O.S.", () => imprimir(o, ver)],
    ver ? ["Imprimir sem valores (mecânico)", () => imprimir(o, false)] : null,
    o.cliente.telefone ? ["WhatsApp do cliente", () => window.open(linkWhats(o.cliente.telefone, "Olá, " + (o.cliente.nome || "").split(" ")[0] + "! "), "_blank", "noopener")] : null,
    et && et.tipo === "abrir" && et.acao === "entregar" && o.status === "recusado" ? ["Registrar retirada", () => ir("/os/" + o.id + "?acao=entregar")] : null,
    enc && o.status === "pronto" ? ["Entregar sem receber (prazo)", () => ir("/os/" + o.id + "?acao=entregar")] : null,
    podeCanc ? ["Cancelar O.S.", () => setCancelar(o), true] : null,
  ];
  const acoesDe = o => {
    if (o._pendente) return null;
    const i = infoDe(o), { et, enc } = i;
    // "Entregar"/"Receber" viram o botão Encerrar; o avanço fica para as etapas sem janela
    const mostraAvanco = et && et.tipo !== "abrir";
    return html`${mostraAvanco ? html`<button type="button" class="btn btn-sm btn-avancar" title=${et.dica} disabled=${ocupado === o.id} onClick=${() => avancar(o, et)}>${ocupado === o.id ? "…" : et.rot} →</button>` : null}
      ${enc ? html`<button type="button" class="btn btn-sm btn-encerrar" title="Registrar o pagamento e fechar a O.S." onClick=${() => setEncerrar(o)}>${o.status === "entregue" ? "Receber" : "Receber e fechar"}</button>` : null}
      <${MenuOS} o=${o} itens=${itensMenu(o, i)} />`;
  };
  // Tabela: linha curta — um só botão "Opções ▾" com TODAS as ações numa janela flutuante (pedido do Danilo, 22/11/2026)
  const acoesTabela = o => {
    if (o._pendente) return null;
    const i = infoDe(o), { et, enc } = i;
    const avancos = [
      et && et.tipo !== "abrir" ? [et.rot + " →", () => avancar(o, et)] : null,
      enc ? [(o.status === "entregue" ? "Receber" : "Receber e fechar"), () => setEncerrar(o)] : null,
    ];
    return html`<${MenuOS} o=${o} rotulo="Opções ▾" itens=${[...avancos, ...itensMenu(o, i)]} />`;
  };
  // próxima parcela em aberto de cada O.S. (contas a receber)
  const prox = useMemo(() => { const m = {}; (dados.receber || []).filter(p => p.status === "aberta").forEach(p => { if (!m[p.ordem_id] || p.vencimento < m[p.ordem_id].vencimento) m[p.ordem_id] = p; }); return m; }, [dados.receber]);
  const recVencida = o => prox[o.id] && prox[o.id].vencimento < hojeISO();
  // "em aberto" = orçamento, execução e aguardando pagamento (fechadas, recusadas e canceladas ficam de fora)
  const emAberto = o => ["orcamento", "execucao", "pagamento"].includes(etapaOS(o)) && !(o.legado && o.status === "entregue" && !o.legado_receber);
  const lista = useMemo(() => { const n = norm(q), p = normPlaca(q), d = soDig(q);
    const l = dados.ordens.filter(o => (filtro === "todas" || (filtro === "abertas" ? emAberto(o) : filtro === "herdadas" ? ABERTOS.includes(o.status) && o.legado
        : ETAPAS.some(e => e[0] === filtro) ? naEtapa(o, filtro) : filtro === "rec-vencido" ? recVencida(o) : filtro === "finalizadas" ? o.status === "entregue" && !!o.finalizada_em : filtro === "atrasadas" ? ABERTOS.includes(o.status) && o.status !== "pronto" && o.previsao_entrega && o.previsao_entrega < hojeISO() : o.status === filtro))
      && (!n || norm(o.cliente.nome).includes(n) || (p.length >= 3 && (o.veiculo.placa || "").includes(p)) || norm(o.veiculo.modelo).includes(n) || (d && String(o.numero) === String(+d)) || norm(o.reclamacao).includes(n) || norm(o.mecanico_nome).includes(n)));
    const cmp = { recentes: (a, b) => (b.criado_em || "").localeCompare(a.criado_em || ""), antigas: (a, b) => (a.criado_em || "").localeCompare(b.criado_em || ""),
      previsao: (a, b) => (a.previsao_entrega || "9999").localeCompare(b.previsao_entrega || "9999"), valor: (a, b) => Number(b.total || 0) - Number(a.total || 0), numero: (a, b) => (Number(b.numero) || 0) - (Number(a.numero) || 0) }[ordem];
    return [...l].sort(cmp);
  }, [q, filtro, ordem, dados.ordens, prox]);
  useEffect(() => { setLim(60); setLinhas(6); }, [q, filtro, ordem]);
  const soma = lista.reduce((s, o) => s + Number(o.total || 0), 0);
  /* Filtro que só traz O.S. fora das etapas em aberto (Finalizadas, Fechadas, Recusadas, Canceladas): as 3 colunas de etapa
     ficariam vazias e tudo cairia numa coluna só. Nesse caso a lista vira uma GRADE de 4 colunas, 6 linhas por vez, com
     "Ver mais 6 linhas" (pedido do Danilo em 25/11/2026). Vale no PC; no celular a grade vira uma coluna, como sempre. */
  const grade = visao === "cards" && ["finalizadas", "fechada", "recusado", "cancelado"].includes(filtro) && lista.length > 0;
  const limite = linhas * 4;
  const resumo = ETAPAS_RESUMO.map(([k, t]) => { const l = dados.ordens.filter(o => naEtapa(o, k) && (k !== "fechada" || doMes(o)));
    return { k, t: k === "fechada" ? "Fechadas no mês" : t, n: l.length, v: l.reduce((s, o) => s + Number(k === "pagamento" ? faltaReceber(o) : o.total || 0), 0) }; });
  // como no sistema antigo: orçamento + execução + o que falta receber das que aguardam pagamento
  // (= soma dos três cartões de etapa; o que já foi recebido em parte não entra)
  const abertas = ver ? dados.ordens.filter(emAberto) : [];
  const totalAberto = abertas.reduce((s, o) => s + (etapaOS(o) === "pagamento" ? faltaReceber(o) : Number(o.total || 0)), 0);
  const atrasadas = dados.ordens.filter(o => ABERTOS.includes(o.status) && o.status !== "pronto" && o.previsao_entrega && o.previsao_entrega < hojeISO()).length;
  const nRecVenc = ver ? dados.ordens.filter(recVencida).length : 0;
  return html`<div class=${"pagina tela-ordens" + (visao === "tabela" ? " larga" : visao === "cards" ? " larga visao-cards" : " larga-media")}>
    <div class="os-resumo">${ver ? html`<button type="button" class=${"osr osr-total" + (filtro === "abertas" ? " ativo" : "")} onClick=${() => setFiltro("abertas")} title="Orçamento + em execução + o que falta receber das O.S. aguardando pagamento">
        <span>Total em aberto</span><b>${reais(totalAberto)}</b><small>${abertas.length} O.S.</small></button>` : null}
      ${resumo.map(r => html`<button type="button" key=${r.k} class=${"osr osr-" + r.k + (filtro === r.k ? " ativo" : "")} onClick=${() => setFiltro(filtro === r.k ? "abertas" : r.k)}>
      <span>${r.t}</span><b>${r.n}</b>${ver ? html`<small>${r.k === "pagamento" ? "a receber " : ""}${reais(r.v)}</small>` : null}</button>`)}
      ${atrasadas ? html`<button type="button" class=${"osr osr-atraso" + (filtro === "atrasadas" ? " ativo" : "")} onClick=${() => setFiltro(filtro === "atrasadas" ? "abertas" : "atrasadas")}><span>Previsão vencida</span><b>${atrasadas}</b><small>ver quais</small></button>` : null}
      ${nRecVenc ? html`<button type="button" class=${"osr osr-atraso" + (filtro === "rec-vencido" ? " ativo" : "")} onClick=${() => setFiltro(filtro === "rec-vencido" ? "abertas" : "rec-vencido")}><span>Recebimento vencido</span><b>${nRecVenc}</b><small>cobrar</small></button>` : null}</div>
    <div class="os-filtros">
      <input id="busca-os" class="inp" type="search" aria-label="Buscar O.S." placeholder="Buscar por placa, cliente, modelo, número, mecânico ou reclamação" value=${q} onInput=${e => setQ(e.target.value)} />
      <select class="inp" aria-label="Situação" value=${filtro} onChange=${e => setFiltro(e.target.value)}>
        ${[["abertas", "Todas em aberto"], ["todas", "Todas as O.S."], ...ETAPAS.map(([k, t]) => [k, t]), ["recusado", "Orçamento recusado"], ["cancelado", "Canceladas"], ["rec-vencido", "Recebimento vencido"], ["atrasadas", "Previsão vencida"], ["herdadas", "Herdadas do sistema antigo (abertas)"]].map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>
      <select class="inp" aria-label="Ordenar" value=${ordem} onChange=${e => { setOrdem(e.target.value); lsSet("dtcar-os-ordem", e.target.value); }}>${ORDENS_OS.map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>
      ${largo ? html`<${TrocaVisao} visao=${visao} onTroca=${setVisao} cards />` : null}
    </div>
    <div class=${"os-palco" + (previa ? "" : " so-lista")}>
     <div class="os-lista-col">
    <section class="card"><div class="secao-topo"><h2>${lista.length} O.S.</h2><span class="sub">${ver && soma ? reais(soma) : ""}</span>
        ${pode(perfil, "entrada") ? html`<button type="button" class="btn btn-sm btn-pri" onClick=${() => ir("/entrada")}>+ Nova O.S.</button>` : null}</div>
      ${lista.length && visao === "tabela" ? html`<${GradeOS} lista=${lista.slice(0, grade ? limite : lim)} ver=${ver} ir=${ir} onVer=${id => temPainelLado() ? setPrevia(id) : ir("/os/" + id)} soma=${soma} total=${lista.length} acoesDe=${acoesTabela} prox=${prox} sel=${previa} />`
      : lista.length && visao === "cards" ? html`<${CardsOS} lista=${lista.slice(0, grade ? limite : lim)} ver=${ver} ir=${ir} onVer=${id => temPainelLado() ? setPrevia(id) : ir("/os/" + id)} acoesDe=${acoesDe} prox=${prox} sel=${previa} grade=${grade} />`
      : lista.length ? html`<div class="lista">${lista.slice(0, lim).map(o => html`<${LinhaOS} key=${o.id} o=${o} verValores=${ver} parcela=${prox[o.id]} acoes=${acoesDe(o)} sel=${previa === o.id} onClick=${() => temPainelLado() ? setPrevia(o.id) : ir("/os/" + o.id)} />`)}</div>`
        : html`<${Vazio}>${dados.ordens.length ? "Nenhuma O.S. com esse filtro." : "Nenhuma O.S. ainda."}</${Vazio}>`}
      ${grade ? (lista.length > limite ? html`<div class="acoes os-ver-mais"><button type="button" class="btn" id="os-ver-mais" onClick=${() => setLinhas(linhas + 6)}>Ver mais 6 linhas (${lista.length - limite} ${lista.length - limite === 1 ? "O.S. restante" : "O.S. restantes"})</button></div>` : null)
      : lista.length > lim ? html`<button type="button" class="btn" onClick=${() => setLim(lim + 100)}>Mostrar mais (${lista.length - lim} restantes)</button>` : null}
    </section>
     </div>
     <${PreviaOS} id=${previa} onFechar=${() => setPrevia(null)} acoes=${o => html`<div class="pv-acao">${acoesDe(o)}</div>`} />
    </div>
    ${cancelar ? html`<${CancelarModal} o=${cancelar} onFechar=${() => setCancelar(null)} onFeito=${() => setCancelar(null)} />` : null}
    ${encerrar ? html`<${EncerrarModal} o=${encerrar} onFechar=${() => setEncerrar(null)} onFeito=${() => setEncerrar(null)} />` : null}</div>`;
}

export function LinhaOS({ o, verValores, onClick, acoes, parcela, sel }) {
  const atrasada = ["diagnostico", "aguardando", "execucao"].includes(o.status) && o.previsao_entrega && o.previsao_entrega < hojeISO();
  if (acoes) {
    const aReceber = o.status === "entregue" && o.recebido !== undefined && !o.finalizada_em;
    const info = [["Entrada", dataHoraCurta(o.criado_em)], o.previsao_entrega && ABERTOS.includes(o.status) ? ["Previsão", fmtData(o.previsao_entrega) + (o.previsao_hora ? " " + o.previsao_hora : ""), atrasada] : null,
      o.status === "entregue" && o.entregue_em ? ["Entregue", fmtData(o.entregue_em)] : null, o.mecanico_nome ? ["Mecânico", o.mecanico_nome] : null, o.box ? ["Box", o.box] : null,
      o.km_entrada ? ["KM", Number(o.km_entrada).toLocaleString("pt-BR")] : null,
      verValores && aReceber ? ["Falta receber", reais(Math.max(0, Number(o.total || 0) - Number(o.recebido || 0))), true] : null,
      verValores && parcela ? ["Vencimento", fmtData(parcela.vencimento) + (parcela.parcelas > 1 ? " (" + parcela.parcela + "/" + parcela.parcelas + ")" : "") + " · " + situacaoParcela(parcela).t.toLowerCase(), parcela.vencimento <= hojeISO()] : null,
      verValores && aReceber && !parcela && o.recebido !== undefined ? ["Prazo", "não combinado", true] : null].filter(Boolean);
    const fig = figuraDoCarro(o.veiculo);
    return html`<div class=${"linha linha-os-acoes" + (atrasada ? " atrasada" : "") + (sel ? " os-sel" : "")}><button type="button" class="botao-limpo los-corpo" onClick=${onClick}><${Placa} placa=${o.veiculo.placa} />
      ${fig ? html`<span class="los-carro"><img src=${fig} alt="" loading="lazy" onError=${esconderFigura} /></span>` : null}
      <span class="meio"><strong><span class="los-num">${o._provisorio || numOS(o.numero)}</span> ${[o.veiculo.marca, o.veiculo.modelo].filter(Boolean).join(" ") || "Veículo"}${o.veiculo.ano ? " " + o.veiculo.ano : ""}${o.situacao ? html` <em class="tag">${o.situacao}</em>` : null}</strong>
        <span>${o.cliente.nome}${o.cliente.telefone ? " · " + fmtTel(o.cliente.telefone) : ""}${o.contato ? " · contato: " + o.contato : ""}</span>
        ${o.reclamacao ? html`<span class="los-recl">${o.reclamacao}</span>` : null}
        <span class="los-info">${info.map(([r, v, alerta]) => html`<i key=${r} class=${alerta ? "alerta" : ""}><em>${r}</em> ${v}</i>`)}</span></span>
      <span class="dir">${verValores && Number(o.total) > 0 ? html`<b>${reais(o.total)}</b>` : null}<${Status} s=${o.status} o=${o} />
        <small class=${atrasada ? "c-bad" : ""}>${o.status === "entregue" ? fmtData(o.entregue_em) : atrasada ? "previsão vencida" : "há " + tempoDesde(o.criado_em)}</small></span></button>
      <span class="los-acoes">${acoes}</span></div>`;
  }
  return html`<button type="button" class="linha" onClick=${onClick}><${Placa} placa=${o.veiculo.placa} />
    <span class="meio"><strong>${o.veiculo.marca} ${o.veiculo.modelo}${o.situacao ? html` <em class="tag">${o.situacao}</em>` : null}</strong><span>${numOS(o.numero)} · ${o.cliente.nome}${o.mecanico_nome ? " · " + o.mecanico_nome : ""}${o.box ? " · box " + o.box : ""}</span></span>
    <span class="dir">${verValores && Number(o.total) > 0 ? html`<b>${reais(o.total)}</b>` : null}<${Status} s=${o.status} o=${o} />
      <small class=${atrasada ? "c-bad" : ""}>${o.status === "entregue" ? fmtData(o.entregue_em) : atrasada ? "previsão vencida" : tempoDesde(o.criado_em)}</small></span></button>`;
}
