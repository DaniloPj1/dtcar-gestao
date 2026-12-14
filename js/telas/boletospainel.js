// Boletos Sicredi › Painel (pedido do Danilo em 05/12/2026): quatro colunas por situação (A vencer, Vence hoje, Vencido, Pago),
// sempre em ordem de vencimento. O card mostra só o nome, o valor e o número da O.S.; o resto abre num quadro ao clicar.
import { html, useState } from "../lib.js";
import { Modal, Vazio } from "../ui.js";
import { reais, fmtData, exPlaca } from "../util.js";
import { nossoNumeroFmt } from "../cnab.js";
import { situacaoTexto, diasEntre } from "../boletospainel.js";

const ATIVO = ["gerado", "enviado", "registrado", "baixa_pedida"];
const pega = (b, re) => { const m = re.exec(b.descricao || ""); return m ? m[1] : ""; };

/** Régua do topo: rótulo pequeno em cima, valor grande embaixo */
function Regua({ k, hoje }) {
  const itens = [
    ["A receber em " + new Date(hoje + "T12:00:00").toLocaleDateString("pt-BR", { month: "long" }), reais(k.aReceberMes.valor), k.aReceberMes.qtd + " boleto(s) em aberto no mês", ""],
    ["Vencidos", reais(k.vencidos.valor), k.vencidos.qtd ? k.vencidos.qtd + " boleto(s), até " + k.vencidos.maxDias + " dia(s) em atraso" : "nenhum boleto vencido", k.vencidos.qtd ? "bp-kpi-bad" : ""],
    ["Próximos 7 dias", reais(k.proximos7.valor), k.proximos7.qtd + " boleto(s) até " + fmtData(k.proximos7.ate), ""],
    ["Pagos no mês", reais(k.pagosMes.valor), k.pagosMes.qtd + " boleto(s) liquidado(s)", "bp-kpi-ok"]];
  return html`<div class="bp-kpis">${itens.map(([r, v, s, c]) => html`<div class=${"bp-kpi " + c} key=${r}><span>${r}</span><b>${v}</b><small>${s}</small></div>`)}</div>`;
}

export function PainelBoletos({ painel, hoje, vazioMsg, tel, acoes, ocupado }) {
  const [aberto, setAberto] = useState(null);
  const todos = painel.colunas.flatMap(c => c.itens.map(b => [c, b]));
  // lista corrida (PC): em aberto por vencimento, depois os pagos (também por vencimento)
  const corrida = [...todos].sort((a, b) => (a[0].chave === "pago") - (b[0].chave === "pago") || a[1].vencimento.slice(0, 10).localeCompare(b[1].vencimento.slice(0, 10)) || String(a[1].nosso_numero || "").localeCompare(String(b[1].nosso_numero || "")));
  const sel = aberto && todos.find(([, b]) => b.id === aberto);
  const placaDe = b => { const o = acoes.ordem(b); return o && o.veiculo && o.veiculo.placa ? exPlaca(o.veiculo.placa) : ""; };
  return html`<div class="bp">
    <${Regua} k=${painel.kpis} hoje=${hoje} />
    <div class="bp-corrida" role="list" aria-label="Boletos por vencimento">${corrida.length ? corrida.map(([c, b]) => html`<button type="button" role="listitem" class=${"bp-lin bp-lin-" + c.cor} key=${b.id} onClick=${() => setAberto(b.id)}>
        <span class="bp-lin-sit">${c.nome}</span>
        <span class="bp-lin-nome">${b.pagador_nome}</span>
        <span class="bp-lin-os">${b.os_numero ? "O.S. " + b.os_numero : "sem O.S."}</span>
        <span class="bp-lin-venc"><b>${fmtData(b.vencimento)}</b><small>${situacaoTexto(b, hoje, fmtData)}</small></span>
        <b class="bp-lin-valor">${reais(b.situacao === "pago" && b.valor_pago ? b.valor_pago : b.valor)}</b>
      </button>`) : html`<${Vazio}>${vazioMsg}</${Vazio}>`}</div>
    <div class="bp-colunas">${painel.colunas.map(c => html`<section class=${"bp-col bp-col-" + c.cor} key=${c.chave} aria-label=${c.nome}>
      <header><span class="bp-marca" aria-hidden="true"></span><h3>${c.nome}</h3><span class="bp-qtd">${c.itens.length}</span><b class="bp-total">${reais(c.total)}</b></header>
      <div class="bp-lista">${c.itens.length ? c.itens.map(b => html`<button type="button" class="bp-card" key=${b.id} onClick=${() => setAberto(b.id)}>
          <span class="bp-nome">${b.pagador_nome}</span>
          <span class="bp-linha"><b class="bp-valor">${reais(b.situacao === "pago" && b.valor_pago ? b.valor_pago : b.valor)}</b><span class="bp-os">${b.os_numero ? "O.S. " + b.os_numero : "sem O.S."}</span></span>
        </button>`) : html`<${Vazio}>${vazioMsg}</${Vazio}>`}</div></section>`)}</div>
    ${sel ? html`<${Modal} titulo=${sel[1].pagador_nome} onFechar=${() => setAberto(null)}>
      <div class="bp-det">
        <div class=${"bp-det-sit p-" + sel[0].cor}>${sel[0].nome} · ${situacaoTexto(sel[1], hoje, fmtData)}</div>
        <div class="bp-det-valor">${reais(sel[1].situacao === "pago" && sel[1].valor_pago ? sel[1].valor_pago : sel[1].valor)}</div>
        <dl class="bp-det-grade">
          <div><dt>O.S.</dt><dd>${sel[1].os_numero || "—"}</dd></div>
          <div><dt>NF</dt><dd>${pega(sel[1], /NF ([^\s·]+)/) || "—"}</dd></div>
          <div><dt>Parcela</dt><dd>${pega(sel[1], /parcela (\d+\/\d+)/) || "—"}</dd></div>
          <div><dt>Vencimento</dt><dd>${fmtData(sel[1].vencimento)}</dd></div>
          <div><dt>Placa</dt><dd>${placaDe(sel[1]) || "—"}</dd></div>
          <div><dt>Nosso nº</dt><dd>${nossoNumeroFmt(sel[1].nosso_numero)}</dd></div>
        </dl>
        ${sel[1].ocorrencia ? html`<p class="sub">${sel[1].ocorrencia}</p>` : null}
        <div class="acoes bp-acoes">
          ${ATIVO.includes(sel[1].situacao) && sel[1].linha_digitavel ? html`<button type="button" class="btn btn-pri" onClick=${() => acoes.copiar(sel[1])}>${sel[1].qr_url ? "Copiar Pix" : "Copiar linha"}</button>` : null}
          ${sel[1].situacao !== "rejeitado" ? html`<button type="button" class="btn" onClick=${() => acoes.pdf(sel[1])}>Baixar PDF</button>` : null}
          ${ATIVO.includes(sel[1].situacao) && tel(sel[1]) ? html`<a class="btn" href=${acoes.zap(sel[1])} target="_blank" rel="noopener">WhatsApp</a>` : null}
          ${sel[1].ordem_id ? html`<button type="button" class="btn" onClick=${() => acoes.os(sel[1])}>Abrir a O.S.</button>` : null}
          ${sel[1].situacao === "pago" ? html`<button type="button" class="btn" onClick=${() => acoes.recibos()}>Ver recibos</button>` : null}
          ${["registrado", "gerado", "enviado"].includes(sel[1].situacao) ? html`<button type="button" class="btn btn-perigo" disabled=${!!ocupado} onClick=${() => { setAberto(null); acoes.baixa(sel[1]); }}>Pedir baixa</button>` : null}
        </div>
      </div>
    </${Modal}>` : null}
  </div>`;
}
