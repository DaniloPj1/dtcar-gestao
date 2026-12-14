// Janela "Composição da receita" do Painel (pedido do Danilo em 03/12/2026, protótipo aprovado).
// Rosca da receita do período (serviços, peças, terceiros), quanto SOBROU em cada fatia, comparação com o período anterior,
// os itens que mais pesam (clicar mostra as últimas O.S. do item) e os últimos meses. SÓ LEITURA.
// Contas dos itens em js/composicaoreceita.js. O desenho muda pela LARGURA DA JANELA (padrão de tamanho do Painel): estreita vira abas.
import { html, useState, useEffect, useRef, useMemo } from "../lib.js";
import { api } from "../api.js";
import { useApp } from "../ui.js";
import { reais, numOS } from "../util.js";
import { composicaoDoMes } from "../numeros.js";
import { useNumeros } from "./painelnum.js";
import { agruparOS, faturadas } from "./relatorios.js";
import { detalharComposicao, variacao, avisoCusto, ultimosMeses, LIMITE_CUSTO } from "../composicaoreceita.js";

const FATIAS = [["servico", "Mão de obra", "#2f6fb5", "Serviços que mais faturaram"], ["peca", "Peças", "#e8a33d", "Peças que mais venderam"], ["terceiro", "Outros", "#6d4aa8", "Terceiros que mais pesaram"]];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const num = v => Number(v) || 0;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const curto = v => (v >= 1000 ? (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : String(Math.round(v)));

export function useLargura(ref) {
  const [w, setW] = useState(900);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ler = () => setW(Math.round(el.getBoundingClientRect().width));
    ler();
    if (typeof ResizeObserver !== "function") { window.addEventListener("resize", ler); return () => window.removeEventListener("resize", ler); }
    const ro = new ResizeObserver(ler); ro.observe(el); return () => ro.disconnect();
  }, []);
  return w;
}

const Abas = ({ lista, atual, set }) => html`<div class="cr-abas" role="tablist">${lista.map(([k, t]) => html`<button type="button" role="tab" key=${k} aria-selected=${atual === k} onClick=${() => set(k)}>${t}</button>`)}</div>`;

export function ComposicaoJanela({ r, ra, iv, per }) {
  const { ir } = useApp();
  const ref = useRef(null), w = useLargura(ref), modo = w >= 900 ? "l" : w >= 560 ? "m" : "s";
  const d = useNumeros();
  const comp = (r && r.composicao) || {}, ant = (ra && ra.composicao) || {};
  const [det, setDet] = useState(null);   // contas dos itens (precisa do relatório do período)
  const [erroDet, setErroDet] = useState(false), [tentar, setTentar] = useState(0);
  const [sel, setSel] = useState(null), [item, setItem] = useState(null), [aba, setAba] = useState("itens"), [abaS, setAbaS] = useState("res");
  useEffect(() => {
    let vivo = true; setDet(null); setErroDet(false); setItem(null);
    api.relatorioItens(iv.ini.toISOString(), iv.fim.toISOString(), "entrega")
      .then(l => { if (vivo) setDet(detalharComposicao(faturadas(agruparOS(l)))); })
      .catch(() => { if (vivo) setErroDet(true); });
    return () => { vivo = false; };
  }, [per, tentar]);
  useEffect(() => { const f = () => setTentar(x => x + 1); window.addEventListener("dtcar-conectado", f); return () => window.removeEventListener("dtcar-conectado", f); }, []);

  const meses = useMemo(() => (d ? ultimosMeses(d, new Date().getMonth(), composicaoDoMes) : null), [d]);
  const fat = FATIAS.map(([k, nome, cor, rot]) => ({ k, nome, cor, rot, v: num(comp[k]), ant: num(ant[k]) })).filter(f => f.v > 0);
  const tot = fat.reduce((s, f) => s + f.v, 0);
  if (!tot) return html`<div class="cr" ref=${ref}><span class="dica">Sem itens no período.</span></div>`;
  const atual = fat.find(f => f.k === sel) || fat.slice().sort((a, b) => b.v - a.v)[0];

  const C = 238.76; let off = 0;
  const rosca = html`<svg viewBox="0 0 100 100" role="img" aria-label="Composição da receita">
    ${fat.map(f => { const x = (f.v / tot) * C; const el = html`<circle key=${f.k} cx="50" cy="50" r="38" fill="none" stroke=${f.cor} stroke-width="16" stroke-dasharray=${x + " " + (C - x)} stroke-dashoffset=${-off} transform="rotate(-90 50 50)"></circle>`; off += x; return el; })}
    <text class="cen" x="50" y="48" text-anchor="middle">${curto(tot)}</text><text class="cen2" x="50" y="61" text-anchor="middle">faturado</text></svg>`;

  const legenda = html`<div class="cr-fat">${fat.map(f => { const dt = det && det[f.k], v = variacao(f.v, f.ant);
    const sob = !dt ? (erroDet ? "" : "calculando…") : dt.vCom > 0 ? "sobrou " + reais(dt.sobrou) + " (" + dt.sobrouPct + "%" + (dt.cobertura < LIMITE_CUSTO ? "*" : "") + ")" : "custo não lançado";
    return html`<button type="button" key=${f.k} aria-pressed=${atual.k === f.k} onClick=${() => { setSel(f.k); setItem(null); }}>
      <i style=${{ background: f.cor }}></i><span class="n">${f.nome}</span><span class="v">${reais(f.v)}</span>
      <em>${modo === "l" ? html`<span>${pct(f.v, tot)}% do total</span>` : null}<span class="sb">${sob}</span>${modo === "l" && v !== null ? html`<span class="m" title="contra o período anterior">${v > 0 ? "▲" : v < 0 ? "▼" : "="} ${Math.abs(v)}%</span>` : null}</em></button>`; })}</div>`;
  const aviso = !det ? null : avisoCusto(det) ? html`<p class="cr-aviso"><b>Margem incompleta:</b> ${avisoCusto(det)}.</p>`
    : det.peca.vCom > 0 ? html`<p class="cr-mg">Margem nas peças com custo lançado: <b>${det.peca.sobrouPct}%</b></p>` : null;
  const bal = num(r && r.balcao) > 0 ? html`<p class="cr-mg">Itens e margem são só das O.S.; o balcão (${reais(r.balcao)}) entra na rosca.</p>` : null;
  const resumo = html`<div class="cr-rec">${rosca}${legenda}</div>${aviso}${bal}`;

  const nI = w >= 900 ? 5 : w >= 560 ? 4 : w >= 340 ? 3 : 2;
  const itens = () => {
    if (!det) return html`<p class="cr-sem">${erroDet ? "Sem internet: os itens aparecem quando a conexão voltar." : "Calculando os itens…"}</p>`;
    const l = det[atual.k].lista;
    if (item != null && l[item]) { const x = l[item];
      return html`<button type="button" class="cr-vt" onClick=${() => setItem(null)}>← Voltar</button><p class="cr-rot">${x.nome} <em>últimas O.S.</em></p>
        ${x.oss.slice(0, w >= 340 ? 3 : 2).map(o => html`<button type="button" class="cr-os" key=${o.id} onClick=${() => ir("/os/" + o.id)}><b>${numOS(o.numero)}</b><span>${[o.veiculo, o.placa].filter(Boolean).join(" · ") || o.cliente}</span><b>${reais(o.v)}</b></button>`)}`; }
    if (!l.length) return html`<p class="cr-rot">${atual.rot} <em>${atual.nome}</em></p><p class="cr-sem">Nenhum item lançado neste período.</p>`;
    const max = l[0].v;
    return html`<p class="cr-rot">${atual.rot} <em>${atual.nome}</em></p>${l.slice(0, nI).map((x, i) => html`<button type="button" class="cr-it" key=${i} onClick=${() => setItem(i)} aria-label=${"Ver as últimas O.S. de " + x.nome}>
      <span title=${x.nome}>${x.nome}</span><b>${reais(x.v)}</b><u>›</u><div class="t"><i style=${{ width: (x.v / max) * 100 + "%", background: atual.cor }}></i></div></button>`)}`;
  };
  const evo = () => {
    if (d === false) return html`<p class="cr-sem">Sem internet: os meses aparecem quando a conexão voltar.</p>`;
    if (!meses) return html`<p class="cr-sem">Somando os meses…</p>`;
    const max = Math.max(...meses.map(m => m.total)) || 1, h = modo === "l" ? 98 : 70, vis = meses.filter(m => m.total > 0);
    const seg = (m, k) => (m.total ? (m[k] / m.total) * 100 : 0) + "%";
    const a = vis[0], z = vis[vis.length - 1];
    const nota = vis.length >= 2 ? html`<p class="cr-evn">Peças: <b>${pct(a.pec, a.total)}%</b> da receita em ${MESES[a.mes]}, <b>${pct(z.pec, z.total)}%</b> em ${MESES[z.mes]}. Mão de obra: <b>${pct(a.serv, a.total)}%</b> → <b>${pct(z.serv, z.total)}%</b>.</p>` : null;
    return html`<p class="cr-rot">Últimos meses <em>faturado</em></p><div class="cr-evo" role="img" aria-label="Composição da receita nos últimos meses">${meses.map((m, i) => html`<div key=${m.mes} class=${i === meses.length - 1 ? "at" : ""}>
      <div class="col" title=${reais(m.total)} style=${{ height: (m.total / max) * h + "px" }}><i style=${{ height: seg(m, "serv"), background: "#2f6fb5" }}></i><i style=${{ height: seg(m, "pec"), background: "#e8a33d" }}></i><i style=${{ height: seg(m, "ter"), background: "#6d4aa8" }}></i></div>
      <small>${MESES[m.mes][0].toUpperCase() + MESES[m.mes].slice(1)}</small></div>`)}</div>${nota}`;
  };

  let corpo;
  if (modo === "l") corpo = html`<div class="cr-3"><div>${resumo}</div><div>${evo()}</div><div>${itens()}</div></div>`;
  else if (modo === "m") corpo = html`<div class="cr-2"><div>${resumo}</div><div><${Abas} lista=${[["itens", "O que pesa"], ["evo", "Meses"]]} atual=${aba} set=${setAba} />${aba === "itens" ? itens() : evo()}</div></div>`;
  else corpo = html`<${Abas} lista=${[["res", "Resumo"], ["itens", "O que pesa"], ["evo", "Meses"]]} atual=${abaS} set=${setAbaS} />${abaS === "res" ? resumo : abaS === "itens" ? itens() : evo()}`;
  return html`<div class=${"cr cr-" + modo} ref=${ref}>${corpo}</div>`;
}
