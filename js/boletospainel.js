// Painel dos boletos Sicredi (pedido do Danilo em 05/12/2026): cards por situação, sempre em ordem de vencimento.
// Regras puras (sem window/document, para a tela e os testes usarem): em que coluna cada boleto cai e as contas da régua do topo.
// Colunas: A vencer · Vence hoje · Vencido · Pago. Boleto rejeitado, baixado ou reservado pelo Claude não entra no painel
// (continua nas abas "Em aberto" e "Rejeitados e baixados").
/** Situações do boleto que ainda podem ser pagas */
export const ABERTOS = ["gerado", "enviado", "registrado", "baixa_pedida"];
/** Reserva do Claude (v41): parcela separada para emitir pela API sem resposta do Sicredi. Não é boleto para pagar. */
export const ehReserva = b => b.situacao === "gerado" && !b.linha_digitavel && /^000/.test(String(b.nosso_numero || ""));
export const COLUNAS = [
  { chave: "a_vencer", nome: "A vencer", cor: "info" },
  { chave: "hoje", nome: "Vence hoje", cor: "warn" },
  { chave: "vencido", nome: "Vencido", cor: "bad" },
  { chave: "pago", nome: "Pago", cor: "ok" },
];
const dia = iso => String(iso || "").slice(0, 10);
const mes = iso => String(iso || "").slice(0, 7);
/** Dias de a até b (datas AAAA-MM-DD), positivo quando b é depois de a */
export const diasEntre = (a, b) => Math.round((Date.UTC(+dia(b).slice(0, 4), +dia(b).slice(5, 7) - 1, +dia(b).slice(8, 10)) - Date.UTC(+dia(a).slice(0, 4), +dia(a).slice(5, 7) - 1, +dia(a).slice(8, 10))) / 864e5);
export const somaDias = (iso, n) => { const d = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) + n)); return d.toISOString().slice(0, 10); };
/** Coluna do painel em que o boleto cai (null = fora do painel) */
export function colunaDoBoleto(b, hoje) {
  if (b.situacao === "pago") return "pago";
  if (!ABERTOS.includes(b.situacao) || ehReserva(b)) return null;
  const v = dia(b.vencimento);
  return v < hoje ? "vencido" : v === hoje ? "hoje" : "a_vencer";
}
/** Sempre por vencimento, do mais antigo para o mais novo; empate pelo nosso número */
export const porVencimento = (a, b) => dia(a.vencimento).localeCompare(dia(b.vencimento)) || String(a.nosso_numero || "").localeCompare(String(b.nosso_numero || ""));
const valorDe = b => Number(b.situacao === "pago" && b.valor_pago ? b.valor_pago : b.valor) || 0;
const somar = l => Math.round(l.reduce((s, b) => s + valorDe(b), 0) * 100) / 100;
/**
 * `todos` = todos os boletos (a régua do topo não depende da busca nem do filtro de vencimento);
 * `filtrados` = os que passaram pela busca e pelo filtro (as colunas). Pago mostra só os do mês, a não ser que haja filtro de vencimento.
 */
export function montarPainel(todos, filtrados, hoje, { todosPagos = false } = {}) {
  const colunas = COLUNAS.map(c => ({ ...c, itens: [], total: 0 }));
  const por = Object.fromEntries(colunas.map(c => [c.chave, c]));
  filtrados.forEach(b => { const k = colunaDoBoleto(b, hoje); if (!k) return;
    if (k === "pago" && !todosPagos && mes(b.data_pagamento) !== mes(hoje)) return; por[k].itens.push(b); });
  colunas.forEach(c => { c.itens.sort(porVencimento); c.total = somar(c.itens); });
  const abertos = todos.filter(b => ["a_vencer", "hoje", "vencido"].includes(colunaDoBoleto(b, hoje)));
  const doMes = abertos.filter(b => mes(b.vencimento) === mes(hoje)), venc = abertos.filter(b => dia(b.vencimento) < hoje);
  const ate7 = somaDias(hoje, 7), prox = abertos.filter(b => dia(b.vencimento) >= hoje && dia(b.vencimento) <= ate7);
  const pagos = todos.filter(b => b.situacao === "pago" && mes(b.data_pagamento) === mes(hoje));
  return { colunas, kpis: {
    aReceberMes: { valor: somar(doMes), qtd: doMes.length },
    vencidos: { valor: somar(venc), qtd: venc.length, maxDias: venc.reduce((m, b) => Math.max(m, diasEntre(b.vencimento, hoje)), 0) },
    proximos7: { valor: somar(prox), qtd: prox.length, ate: ate7 },
    pagosMes: { valor: somar(pagos), qtd: pagos.length } } };
}
/** Texto da situação, sempre escrito: "Vence em 7 dias", "5 dias em atraso", "Pago em 05/12 por Pix" */
export function situacaoTexto(b, hoje, fmtData) {
  const k = colunaDoBoleto(b, hoje), n = diasEntre(hoje, b.vencimento);
  if (k === "pago") return "Pago" + (b.data_pagamento ? " em " + fmtData(b.data_pagamento) : "") + (b.forma_pagamento ? " por " + b.forma_pagamento : "");
  if (k === "hoje") return "Vence hoje";
  if (k === "vencido") return -n + (-n === 1 ? " dia em atraso" : " dias em atraso");
  return n === 1 ? "Vence amanhã" : "Vence em " + n + " dias";
}
