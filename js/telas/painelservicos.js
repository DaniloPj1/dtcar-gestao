// Janela "Serviços que mais faturaram" do Painel (pedido do Danilo em 03/12/2026, protótipo aprovado).
// Lista com posição escrita, faixa de participação, barra por serviço; ao clicar, o detalhe do serviço:
// valores, modelos de carro que mais fazem o serviço e as últimas O.S. (cada uma abre a O.S.).
// SÓ LEITURA. As contas estão em js/servicosfaturam.js. O desenho muda pela LARGURA DA JANELA (não da tela) e a altura
// não cresce quando ela fica estreita: o que não cabe sai (padrão de tamanho do Painel).
import { html, useState, useEffect, useRef, useMemo } from "../lib.js";
import { api } from "../api.js";
import { erroDeRede } from "../local.js";
import { useApp, Vazio } from "../ui.js";
import { reais, numOS, fmtData } from "../util.js";
import { agruparOS, faturadas } from "./relatorios.js";
import { agruparServicos, SEM_MODELO } from "../servicosfaturam.js";

const TONS = ["#174f94", "#2f6fb5", "#5b8fca", "#8fb2db", "#bcd1e8"];
const tom = i => (i < TONS.length ? TONS[i] : TONS[TONS.length - 1]);
const inteiro = v => reais(v).replace(/,00$/, "");
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/** Largura da janela em três faixas: "l" (≥ 900), "m" (560 a 899) e "s" (< 560). */
export function useModo(ref) {
  const [modo, setModo] = useState("l");
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ler = () => { const w = el.getBoundingClientRect().width; setModo(w >= 900 ? "l" : w >= 560 ? "m" : "s"); };
    ler();
    if (typeof ResizeObserver !== "function") { window.addEventListener("resize", ler); return () => window.removeEventListener("resize", ler); }
    const ro = new ResizeObserver(ler); ro.observe(el); return () => ro.disconnect();
  }, []);
  return modo;
}

export function ServicosJanela({ iv, per }) {
  const { ir } = useApp();
  const ref = useRef(null), modo = useModo(ref);
  const [res, setRes] = useState(null), [erro, setErro] = useState(""), [aberto, setAberto] = useState(null), [tentar, setTentar] = useState(0);
  useEffect(() => {
    let vivo = true; setRes(null); setErro(""); setAberto(null);
    api.relatorioItens(iv.ini.toISOString(), iv.fim.toISOString(), "entrega")
      .then(l => { if (vivo) setRes(agruparServicos(faturadas(agruparOS(l)))); })
      .catch(e => { if (vivo) setErro(erroDeRede(e) ? "sem-rede" : e.message || "erro"); });
    return () => { vivo = false; };
  }, [per, tentar]);
  useEffect(() => { const f = () => setTentar(x => x + 1); window.addEventListener("dtcar-conectado", f); return () => window.removeEventListener("dtcar-conectado", f); }, []);

  let corpo;
  if (erro) corpo = erro === "sem-rede"
    ? html`<div class="vazio sub">Sem internet: estes números aparecem sozinhos quando a conexão voltar.</div>`
    : html`<div class="erros">Não foi possível calcular: ${erro}</div>`;
  else if (!res) corpo = html`<div class="esqueleto"></div>`;
  else if (!res.lista.length) corpo = html`<${Vazio}>Sem serviços no período.<//>`;
  else if (aberto != null && res.lista[aberto]) corpo = html`<${Detalhe} s=${res.lista[aberto]} pos=${aberto} res=${res} modo=${modo} voltar=${() => setAberto(null)} ir=${ir} />`;
  else corpo = html`<${Lista} res=${res} modo=${modo} abrir=${setAberto} />`;
  return html`<div class=${"sv sv-" + modo} ref=${ref}>${corpo}</div>`;
}

function Lista({ res, modo, abrir }) {
  const qtd = modo === "l" ? 10 : modo === "m" ? 8 : 5;
  const l = res.lista.slice(0, qtd), max = l[0].v, meio = modo === "s" ? l.length : modo === "m" ? 4 : 5;
  const top5 = res.lista.slice(0, 5).reduce((s, x) => s + x.v, 0);
  const item = (x, i) => html`<li key=${i}><button type="button" class=${"sv-it" + (i === 0 ? " lider" : "")} onClick=${() => abrir(i)} aria-label=${"Ver detalhes de " + x.nome}>
    <span class="sv-pos">${i + 1}º</span>
    <span class="sv-n" title=${x.nome}>${x.nome}${i === 0 ? html`<span class="sv-tag">Mais faturou</span>` : null}</span>
    <span class="sv-v">${reais(x.v)}</span>
    <span class="sv-t"><span class="sv-bar"><i style=${{ width: Math.max(2, (x.v / max) * 100) + "%", background: tom(i) }}></i></span>
      <span class="sv-m">${pct(x.v, res.total)}% · ${x.n}×${modo !== "m" ? " · médio " + inteiro(x.v / x.n) : ""}</span></span></button></li>`;
  const faixa = html`<div class="sv-part"><div class="sv-fx" role="img" aria-label="Participação dos 5 primeiros serviços">
    ${res.lista.slice(0, 5).map((x, i) => html`<i key=${i} style=${{ flex: x.v, background: tom(i) }} title=${x.nome}></i>`)}
    ${res.total > top5 ? html`<i style=${{ flex: res.total - top5, background: "var(--line)" }} title="Demais serviços"></i>` : null}</div></div>`;
  return html`<div class="sv-lista">
    <div class="sv-cab"><div class="sv-tot"><small>Em serviços</small><b>${reais(res.total)}</b></div>${modo === "l" ? faixa : null}</div>
    ${modo !== "l" ? faixa : null}
    <div class="sv-corpo"><ol class="sv-ol">${l.slice(0, meio).map((x, i) => item(x, i))}</ol>
      ${modo !== "s" && l.length > meio ? html`<ol class="sv-ol">${l.slice(meio).map((x, i) => item(x, i + meio))}</ol>` : null}</div>
    <p class="sv-pe">Os 5 primeiros somam <b>${pct(top5, res.total)}%</b> · <b>${res.quantidade}</b> serviços no período · médio <b>${reais(res.total / res.quantidade)}</b></p></div>`;
}

function Detalhe({ s, pos, res, modo, voltar, ir }) {
  const mods = s.modelos.slice(0, modo === "s" ? 4 : 5), maxM = mods[0] ? mods[0].n : 1;
  const oss = s.oss.slice(0, modo === "s" ? 2 : 4);
  return html`<div class="sv-det">
    <div class="sv-dcab"><button type="button" class="sv-volta" onClick=${voltar}>← Voltar</button>
      <div><b>${s.nome}</b><small>${pos + 1}º entre os serviços</small></div></div>
    <div class="sv-dt">
      <div class="sv-d1"><div class="sv-kp"><div class="gr"><small>Faturou no período</small><b>${reais(s.v)}</b><em>${pct(s.v, res.total)}% dos serviços</em></div>
        <div><small>Feito</small><b>${s.n}×</b></div><div><small>Valor médio</small><b>${inteiro(s.v / s.n)}</b></div>
        <div class="so-l"><small>Maior</small><b>${inteiro(s.maior)}</b></div><div class="so-l"><small>Menor</small><b>${inteiro(s.menor)}</b></div></div></div>
      <div class="sv-d2"><p class="sv-rot">Modelos que mais fazem <em>por nº de vezes</em></p>
        <ul class="sv-md">${mods.map((m, k) => html`<li key=${k}><span class="mn" title=${m.nome}>${m.nome}</span><span class="mb"><i style=${{ width: (m.n / maxM) * 100 + "%", background: tom(k) }}></i></span><span class="mq">${m.n}×</span></li>`)}</ul>
        ${mods.some(m => m.nome === SEM_MODELO) ? html`<small class="dica">Preencha marca e modelo no cadastro do veículo para melhorar esta lista.</small>` : null}</div>
      <div class="sv-d3"><p class="sv-rot">Últimas O.S. <em>toque para abrir</em></p>
        <ul class="sv-os">${oss.map(o => html`<li key=${o.id}><button type="button" onClick=${() => ir("/os/" + o.id)}>
          <span class="no">${numOS(o.numero)}</span><span class="cl">${o.cliente}<small>${o.placa ? o.placa + " · " : ""}${o.quando ? fmtData(o.quando) : ""}</small></span><span class="vl">${reais(o.v)}</span></button></li>`)}</ul></div>
    </div></div>`;
}
