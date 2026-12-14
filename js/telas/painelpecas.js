// Janela "Peças, estoque e pagamentos" do Painel (pedido do Danilo em 03/12/2026, protótipo aprovado):
// junta as antigas "Peças que mais venderam", "Estoque baixo" e "Formas de pagamento" numa janela só.
// Peças e pagamentos seguem o período do Painel; o estoque é o de agora. Clicar numa peça abre o detalhe
// (vendeu, sobrou, últimas O.S.); o estoque monta a lista de compra pronta para copiar; o "Não informado"
// dos pagamentos vira aviso escrito. SÓ LEITURA. O desenho muda pela LARGURA DA JANELA e a altura não cresce.
import { html, useState, useEffect, useRef } from "../lib.js";
import { api } from "../api.js";
import { erroDeRede } from "../local.js";
import { useApp, Vazio } from "../ui.js";
import { reais, numOS } from "../util.js";
import { agruparOS, faturadas } from "./relatorios.js";
import { estoqueBaixo } from "./produtos.js";
import { detalharComposicao } from "../composicaoreceita.js";
import { useLargura } from "./painelcomposicao.js";

const num = v => Number(v) || 0;
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const qtd = v => num(v).toLocaleString("pt-BR");

/** Texto da lista de compra: os produtos abaixo do mínimo com a quantidade que falta, pronto para o WhatsApp do fornecedor. */
export function textoListaCompra(baixo) {
  const l = (baixo || []).filter(p => num(p.estoque_min) - num(p.estoque_atual) > 0);
  if (!l.length) return "";
  return "Bom dia! Preciso de cotação:\n" + l.map(p => "• " + p.descricao + " — " + qtd(num(p.estoque_min) - num(p.estoque_atual)) + " " + (p.unidade || "UN")).join("\n");
}

const Abas = ({ lista, atual, set }) => html`<div class="pep-abas" role="tablist">${lista.map(([k, t]) => html`<button type="button" role="tab" key=${k} aria-selected=${atual === k} onClick=${() => set(k)}>${t}</button>`)}</div>`;
const Rot = ({ t, em }) => html`<p class="pep-rot">${t} ${em ? html`<em>${em}</em>` : null}</p>`;

export function PecasJanela({ r, erroRes, iv, per }) {
  const { dados, ir } = useApp();
  const ref = useRef(null), w = useLargura(ref), modo = w >= 900 ? "l" : w >= 560 ? "m" : "s";
  const [det, setDet] = useState(null), [erroDet, setErroDet] = useState(false), [tentar, setTentar] = useState(0);
  const [peca, setPeca] = useState(null), [zap, setZap] = useState(false), [copiado, setCopiado] = useState(false);
  const [aba, setAba] = useState("pec"), [abaD, setAbaD] = useState("est");
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    let vivo = true; setDet(null); setErroDet(false); setPeca(null); setZap(false);
    api.relatorioItens(iv.ini.toISOString(), iv.fim.toISOString(), "entrega")
      .then(l => { if (vivo) setDet(detalharComposicao(faturadas(agruparOS(l)))); })
      .catch(() => { if (vivo) setErroDet(true); });
    return () => { vivo = false; };
  }, [per, tentar]);
  useEffect(() => { const f = () => setTentar(x => x + 1); window.addEventListener("dtcar-conectado", f); return () => window.removeEventListener("dtcar-conectado", f); }, []);
  const baixo = (dados.produtos || []).filter(estoqueBaixo);
  const faltam = baixo.filter(p => num(p.estoque_min) - num(p.estoque_atual) > 0);

  const sPecas = n => {
    if (!det) return html`<${Rot} t="Peças que mais venderam" em="no período" /><p class="pep-sem">${erroDet ? "Sem internet: as peças aparecem quando a conexão voltar." : "Calculando as peças…"}</p>`;
    const l = det.peca.lista;
    if (peca != null && l[peca]) { const p = l[peca];
      return html`<button type="button" class="pep-vt" onClick=${() => setPeca(null)}>← Voltar</button><${Rot} t=${p.nome} />
        <div class="pep-kpi"><div><small>Vendeu</small><b>${reais(p.v)}</b></div><div><small>Sobrou</small><b>${p.vCom > 0 ? reais(p.sobrou) + " (" + p.sobrouPct + "%)" : "custo não lançado"}</b></div></div>
        <${Rot} t="Últimas O.S." em=${p.n + "×"} />${p.oss.slice(0, w >= 340 ? 3 : 2).map(o => html`<button type="button" class="pep-os" key=${o.id} onClick=${() => ir("/os/" + o.id)}><b>${numOS(o.numero)}</b><span>${[o.veiculo, o.placa].filter(Boolean).join(" · ") || o.cliente}</span><b>${reais(o.v)}</b></button>`)}`; }
    if (!l.length) return html`<${Rot} t="Peças que mais venderam" em="no período" /><p class="pep-sem">Sem peças em O.S. no período.</p>`;
    const max = l[0].v;
    return html`<${Rot} t="Peças que mais venderam" em="no período" />${l.slice(0, n).map((x, i) => html`<button type="button" class="pep-it" key=${i} onClick=${() => setPeca(i)} aria-label=${"Ver detalhes de " + x.nome}>
      <span class="i">${i + 1}º</span><span class="n" title=${x.nome}>${x.nome}</span><span class="v">${reais(x.v)}</span><u>›</u><div class="t"><i style=${{ width: (x.v / max) * 100 + "%" }}></i></div></button>`)}`;
  };

  const copiar = async txt => {
    try { await navigator.clipboard.writeText(txt); } catch (e) {
      const ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    setCopiado(true); clearTimeout(timer.current); timer.current = setTimeout(() => setCopiado(false), 2000);
  };
  const sEstoque = n => {
    if (!baixo.length) return html`<${Rot} t="Estoque baixo" em="agora" /><p class="pep-sem">Nenhum produto abaixo do mínimo.</p>`;
    if (zap && faltam.length) { const txt = textoListaCompra(baixo);
      return html`<button type="button" class="pep-vt" onClick=${() => setZap(false)}>← Voltar</button><${Rot} t="Lista de compra" em="pronta para o zap" />
        <pre class="pep-zap">${txt}</pre><button type="button" class="pep-acao" onClick=${() => copiar(txt)}>${copiado ? "Copiada!" : "Copiar lista"}</button>`; }
    return html`<${Rot} t="Estoque baixo" em="agora" />${baixo.slice(0, n).map(p => { const f = num(p.estoque_min) - num(p.estoque_atual);
      return html`<div class="pep-eb" key=${p.id}><span class="n" title=${p.descricao}>${p.descricao}</span><b>${qtd(p.estoque_atual)} ${p.unidade || "UN"}</b><span class="falta">${f > 0 ? "faltam " + qtd(f) : "no mínimo"}</span></div>`; })}
      <p class="pep-res"><b>${baixo.length} ${baixo.length === 1 ? "produto" : "produtos"}</b> no mínimo ou abaixo<button type="button" class="btn-link" onClick=${() => ir("/cadastros?aba=produtos")}>Ver produtos</button></p>
      ${faltam.length ? html`<button type="button" class="pep-acao" onClick=${() => setZap(true)}>Montar lista de compra</button>` : null}`;
  };

  const sFormas = n => {
    if (!r) return html`<${Rot} t="Formas de pagamento" em="no período" /><p class="pep-sem">${erroRes === "sem-rede" ? "Sem internet: estes números aparecem quando a conexão voltar." : erroRes ? "Não foi possível calcular: " + erroRes : "Calculando os números…"}</p>`;
    const formas = (r.formas || []).map(f => ({ nome: f.forma, v: num(f.v) }));
    if (!formas.length) return html`<${Rot} t="Formas de pagamento" em="no período" /><p class="pep-sem">Sem pagamentos no período.</p>`;
    const max = formas[0].v || 1, tot = num(r.faturamento), ni = formas.find(f => /não informad/i.test(f.nome));
    return html`<${Rot} t="Formas de pagamento" em="no período" />${formas.slice(0, n).map((f, i) => html`<div class="pep-fp" key=${i}>
      <span class="n">${f.nome}</span><span class="v">${reais(f.v)}</span><span class="p">${pct(f.v, tot)}%</span><div class="t"><i style=${{ width: (f.v / max) * 100 + "%", background: /não informad/i.test(f.nome) ? "var(--warn)" : "#34b37e" }}></i></div></div>`)}
      ${ni ? html`<p class="pep-aviso"><b>${reais(ni.v)} sem forma informada</b> — abra as O.S. e marque como foram pagas.</p>` : null}
      <p class="pep-nota">Desconte as taxas de cartão: o que entra no caixa é menor que o faturado.</p>`;
  };

  const cab = modo !== "s" ? html`<div class="pep-nums">
    <div><small>Peças vendidas</small><b>${det ? reais(det.peca.v) : "…"}</b></div>
    <div><small>No mínimo ou abaixo</small><b class=${baixo.length ? "ruim" : ""}>${baixo.length} ${baixo.length === 1 ? "produto" : "produtos"}</b></div>
    ${r && (r.formas || []).some(f => /não informad/i.test(f.forma)) ? html`<div><small>Sem forma informada</small><b class="ruim">${pct((r.formas.find(f => /não informad/i.test(f.forma)) || {}).v, r.faturamento)}%</b></div>` : null}</div>` : null;

  let corpo;
  if (modo === "l") corpo = html`${cab}<div class="pep-3"><div>${sPecas(5)}</div><div>${sEstoque(5)}</div><div>${sFormas(6)}</div></div>`;
  else if (modo === "m") corpo = html`${cab}<div class="pep-2"><div>${sPecas(5)}</div><div><${Abas} lista=${[["est", "Estoque baixo"], ["for", "Pagamentos"]]} atual=${abaD} set=${setAbaD} />${abaD === "est" ? sEstoque(5) : sFormas(5)}</div></div>`;
  else corpo = html`<${Abas} lista=${[["pec", "Peças"], ["est", "Estoque baixo"], ["for", "Pagamentos"]]} atual=${aba} set=${setAba} />${aba === "pec" ? sPecas(7) : aba === "est" ? sEstoque(6) : sFormas(w >= 340 ? 5 : 4)}`;
  return html`<div class=${"pep pep-" + modo} ref=${ref}>${corpo}</div>`;
}
