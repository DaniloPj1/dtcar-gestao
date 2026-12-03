// Janela "Para onde foi o dinheiro" do Painel (pedido do Danilo em 03/12/2026, protótipo aprovado).
// UMA janela só: "De onde veio" (composição do faturamento do mês: serviços, peças, terceiros) e
// "Para onde foi" (contas pagas por categoria; clicar numa categoria mostra quem recebeu; peças por fornecedor).
// SÓ LEITURA, nos mesmos números das janelas anteriores (js/numeros.js). O desenho muda pela LARGURA DA JANELA e a altura
// não cresce quando ela fica estreita: o que não cabe vira abas.
import { html, useState, useRef } from "../lib.js";
import { useApp, Vazio } from "../ui.js";
import { reais } from "../util.js";
import { gastosDoMes, composicaoDoMes, porMes, n } from "../numeros.js";
import { nomeFavorecido } from "./financeiro.js";
import { useNumeros } from "./painelnum.js";
import { useModo } from "./painelservicos.js";

const MESES_EXT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const CORES = ["#e8a33d", "#2f6fb5", "#e2645c", "#6d4aa8", "#34b37e", "#9aa1ab"];
const COR_REC = { Serviços: "#2f6fb5", Peças: "#e8a33d", Terceiros: "#6d4aa8" };
const pos = v => Math.max(0, n(v));
const curto = v => { const x = Math.abs(n(v)); return x >= 1000 ? "R$ " + (n(v) / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : reais(v); };
const pct = (a, b) => (n(b) ? Math.round((n(a) / n(b)) * 100) : 0);

function Barras({ itens, cor, cores }) {
  const max = Math.max(...itens.map(i => pos(i.v))) || 1;
  return html`<div class="gp-bq">${itens.map((i, k) => html`<div key=${k}><span title=${i.nome}>${i.nome}</span><b>${reais(i.v)}</b>
    <div class="t"><i style=${{ width: Math.max(2, (pos(i.v) / max) * 100) + "%", background: cores ? cores[k % cores.length] : cor }}></i></div></div>`)}</div>`;
}

const Abas = ({ lista, atual, set, cls }) => html`<div class=${cls} role="tablist">${lista.map(([k, t]) => html`<button type="button" role="tab" key=${k} aria-selected=${atual === k} onClick=${() => set(k)}>${t}</button>`)}</div>`;

export function GastosJanela() {
  const { dados } = useApp();
  const d = useNumeros();
  const ref = useRef(null), modo = useModo(ref);
  const [sel, setSel] = useState(0), [aba, setAba] = useState("cat"), [sub, setSub] = useState("q");
  let corpo;
  if (d === false) corpo = html`<${Vazio}>Não deu para somar os números agora (precisa de internet).<//>`;
  else if (!d) corpo = html`<span class="dica">Somando os números do ano…</span>`;
  else {
    const mes = new Date().getMonth();
    const g = gastosDoMes(d.pagas, (dados && dados.fornecedores) || [], mes, nomeFavorecido);
    const rec = composicaoDoMes(d, mes), fat = porMes(d).fat[mes];   // faturado = o mesmo número do card Resultado do mês
    const cat = g.categorias.slice(0, 6), s = Math.min(sel, Math.max(0, cat.length - 1));
    const quem = (g.subcategorias.find(c => cat[s] && c.nome === cat[s].nome) || { itens: [] }).itens.slice(0, 5);
    const pecas = g.pecasPorFornecedor.slice(0, 5);

    const rosca = () => { let off = 0; const C = 238.76;
      return html`<svg viewBox="0 0 100 100" role="img" aria-label="Composição do faturamento">
        ${rec.fatias.map((f, i) => { const dd = (f.v / rec.total) * C; const el = html`<circle key=${i} cx="50" cy="50" r="38" fill="none" stroke=${COR_REC[f.nome]} stroke-width="16" stroke-dasharray=${dd + " " + (C - dd)} stroke-dashoffset=${-off} transform="rotate(-90 50 50)"></circle>`; off += dd; return el; })}
        <text class="cen" x="50" y="48" text-anchor="middle">${curto(rec.total).replace("R$ ", "")}</text><text class="cen2" x="50" y="61" text-anchor="middle">faturado</text></svg>`; };
    const sRec = () => !rec.fatias.length ? html`<p class="gp-rot">De onde veio <em>faturamento</em></p><${Vazio}>Nada faturado neste mês ainda.<//>`
      : html`<p class="gp-rot">De onde veio <em>faturamento</em></p>
        <div class="gp-rec">${rosca()}<div class="gp-leg">${rec.fatias.map((f, i) => html`<div key=${i}><i style=${{ background: COR_REC[f.nome] }}></i><span>${f.nome}</span><b>${curto(f.v)}</b><em>${pct(f.v, rec.total)}% do faturado</em></div>`)}</div></div>
        <p class="gp-dif">Faturado menos pago: <b>${reais(fat - g.total)}</b></p>`;
    const sCat = () => !cat.length ? html`<p class="gp-rot">Para onde foi <em>pago no mês</em></p><${Vazio}>Nenhuma conta paga neste mês.<//>`
      : html`<p class="gp-rot">Para onde foi <em>pago no mês</em></p>
        <div class="gp-faixa" role="img" aria-label="Divisão do pago por categoria">${cat.map((x, i) => html`<i key=${i} style=${{ flex: pos(x.v) || 0.0001, background: CORES[i] }} title=${x.nome}></i>`)}</div>
        ${cat.map((x, i) => html`<button type="button" key=${i} class="gp-cat" aria-pressed=${i === s} onClick=${() => setSel(i)}>
          <i class="sw" style=${{ background: CORES[i] }}></i><span class="n">${x.nome}</span><span class="p">${pct(x.v, g.total)}%</span><span class="v">${reais(x.v)}</span>
          <span class="t"><i style=${{ width: (cat[0].v > 0 ? (pos(x.v) / cat[0].v) * 100 : 0) + "%", background: CORES[i] }}></i></span></button>`)}`;
    const sQ = () => html`<p class="gp-rot">Quem recebeu <em>${cat[s] ? cat[s].nome : ""}</em></p>${quem.length ? html`<${Barras} itens=${quem} cor=${CORES[s]} />` : html`<${Vazio}>Nenhuma conta paga neste mês.<//>`}`;
    const sP = () => html`<p class="gp-rot">Peças por fornecedor</p>${pecas.length ? html`<${Barras} itens=${pecas} cor=${CORES[0]} />` : html`<${Vazio}>Nenhuma compra de peça paga neste mês.<//>`}
      ${g.totalPecas ? html`<p class="gp-pe"><b>${reais(g.totalPecas)}</b> em peças, insumos e terceiros no mês</p>` : null}`;
    const sC3 = () => html`<${Abas} cls="gp-sub" lista=${[["q", "Quem recebeu"], ["p", "Peças"]]} atual=${sub} set=${setSub} />${sub === "q" ? sQ() : sP()}`;

    const cab = html`<div class="gp-cab"><span>${MESES_EXT[mes][0].toUpperCase() + MESES_EXT[mes].slice(1)} · o que entrou e o que saiu</span>
      <div class="gp-nums"><div><small>Faturado</small><b>${reais(fat)}</b></div><div><small>Pago no mês</small><b>${reais(g.total)}</b></div></div></div>`;
    if (modo === "l") corpo = html`${cab}<div class="gp-corpo"><div class="gp-col">${sRec()}</div><div class="gp-col">${sCat()}</div><div class="gp-col">${sC3()}</div></div>`;
    else if (modo === "m") { const a = aba === "rec" ? "cat" : aba;
      corpo = html`${cab}<${Abas} cls="gp-abas" lista=${[["cat", "Categorias"], ["q", "Quem recebeu"], ["p", "Peças"]]} atual=${a} set=${setAba} />
        <div class="gp-corpo gp-2"><div class="gp-col">${sRec()}</div><div class="gp-col">${a === "cat" ? sCat() : a === "q" ? sQ() : sP()}</div></div>`; }
    else corpo = html`${cab}<${Abas} cls="gp-abas" lista=${[["rec", "Receita"], ["cat", "Gastos"], ["q", "Quem recebeu"], ["p", "Peças"]]} atual=${aba} set=${setAba} />
        <div class="gp-corpo gp-1"><div class="gp-col">${aba === "rec" ? sRec() : aba === "cat" ? sCat() : aba === "q" ? sQ() : sP()}</div></div>`;
  }
  return html`<div class=${"gp gp-" + modo} ref=${ref}>${corpo}</div>`;
}
