// Regras do painel de boletos Sicredi (js/boletospainel.js): coluna de cada boleto, ordem por vencimento e a régua do topo.
// Uso: node teste/teste_boletos_painel.mjs
import { colunaDoBoleto, montarPainel, situacaoTexto, diasEntre, somaDias, ehReserva } from "../js/boletospainel.js";
let falhas = 0, ok = 0;
const chk = (nome, c, extra) => { if (c) ok++; else { falhas++; console.log("FALHOU:", nome, extra ?? ""); } };
const HOJE = "2026-12-05";
let n = 0;
const b = (venc, sit = "registrado", extra = {}) => ({ id: "b" + (++n), pagador_nome: "CLIENTE " + n, os_numero: 1800 + n, valor: 100, vencimento: venc, situacao: sit, nosso_numero: String(260000000 + n), linha_digitavel: "x", ...extra });
chk("dias entre datas", diasEntre("2026-12-05", "2026-12-12") === 7 && diasEntre("2026-12-05", "2026-11-30") === -5 && diasEntre("2026-12-31", "2027-01-01") === 1);
chk("soma de dias vira o mês", somaDias("2026-12-28", 7) === "2027-01-04");
chk("a vencer", colunaDoBoleto(b("2026-12-06"), HOJE) === "a_vencer");
chk("vence hoje", colunaDoBoleto(b("2026-12-05"), HOJE) === "hoje");
chk("vencido", colunaDoBoleto(b("2026-12-04"), HOJE) === "vencido");
chk("aguardando o banco também entra", colunaDoBoleto(b("2026-12-20", "gerado"), HOJE) === "a_vencer");
chk("baixa pedida ainda é boleto em aberto", colunaDoBoleto(b("2026-12-20", "baixa_pedida"), HOJE) === "a_vencer");
chk("pago vai para Pago", colunaDoBoleto(b("2026-11-01", "pago"), HOJE) === "pago");
chk("rejeitado e baixado ficam de fora", colunaDoBoleto(b("2026-12-20", "rejeitado"), HOJE) === null && colunaDoBoleto(b("2026-12-20", "baixado"), HOJE) === null);
const reserva = b("2026-12-20", "gerado", { linha_digitavel: "", nosso_numero: "000000123" });
chk("reserva do Claude fica de fora", ehReserva(reserva) && colunaDoBoleto(reserva, HOJE) === null);

// ordem por vencimento (embaralhada de propósito) e empate pelo nosso número
const todos = [b("2026-12-18"), b("2026-12-08"), b("2027-01-11"), b("2026-12-12"), b("2026-12-05"), b("2026-12-05"), b("2026-11-30"), b("2026-12-01"),
  b("2026-12-04", "pago", { data_pagamento: "2026-12-04", forma_pagamento: "Pix", valor_pago: 105 }), b("2026-12-02", "pago", { data_pagamento: "2026-12-02", forma_pagamento: "Boleto" }),
  b("2026-10-02", "pago", { data_pagamento: "2026-10-05" }), b("2026-12-30", "rejeitado"), reserva];
const p = montarPainel(todos, todos, HOJE);
const col = k => p.colunas.find(c => c.chave === k);
const datas = k => col(k).itens.map(x => x.vencimento);
const ordenado = l => l.every((v, i) => !i || l[i - 1] <= v);
chk("quatro colunas na ordem A vencer, Vence hoje, Vencido, Pago", p.colunas.map(c => c.nome).join("|") === "A vencer|Vence hoje|Vencido|Pago");
chk("a vencer em ordem de vencimento", datas("a_vencer").join() === "2026-12-08,2026-12-12,2026-12-18,2027-01-11", datas("a_vencer"));
chk("vencido em ordem de vencimento (o mais antigo primeiro)", datas("vencido").join() === "2026-11-30,2026-12-01", datas("vencido"));
chk("pago em ordem de vencimento", ordenado(datas("pago")));
chk("empate de vencimento sai pelo nosso número", col("hoje").itens.length === 2 && col("hoje").itens[0].nosso_numero < col("hoje").itens[1].nosso_numero);
chk("pago mostra só os do mês", col("pago").itens.length === 2);
chk("com filtro de vencimento o pago do mês passado aparece", montarPainel(todos, todos, HOJE, { todosPagos: true }).colunas.find(c => c.chave === "pago").itens.length === 3);
chk("total do pago usa o valor realmente pago (com juros)", col("pago").total === 205, col("pago").total);
chk("total de cada coluna", col("a_vencer").total === 400 && col("vencido").total === 200);
// régua do topo
const k = p.kpis;
chk("a receber no mês: em aberto que vence em dezembro (inclui vencido de dezembro)", k.aReceberMes.qtd === 6 && k.aReceberMes.valor === 600, k.aReceberMes);
chk("vencidos: quantidade, valor e maior atraso", k.vencidos.qtd === 2 && k.vencidos.valor === 200 && k.vencidos.maxDias === 5, k.vencidos);
chk("próximos 7 dias inclui hoje e termina no dia 12", k.proximos7.qtd === 4 && k.proximos7.ate === "2026-12-12", k.proximos7);
chk("pagos no mês soma o valor pago", k.pagosMes.qtd === 2 && k.pagosMes.valor === 205, k.pagosMes);
// a régua não depende da busca; as colunas dependem
const so = montarPainel(todos, todos.filter(x => x.id === todos[0].id), HOJE);
chk("busca esvazia as colunas mas não a régua", so.colunas.reduce((s, c) => s + c.itens.length, 0) === 1 && so.kpis.vencidos.qtd === 2);
// texto da situação, sempre escrito
const f = d => d.slice(8, 10) + "/" + d.slice(5, 7);
chk("texto: amanhã", situacaoTexto(b("2026-12-06"), HOJE, f) === "Vence amanhã");
chk("texto: em N dias", situacaoTexto(b("2026-12-12"), HOJE, f) === "Vence em 7 dias");
chk("texto: hoje", situacaoTexto(b("2026-12-05"), HOJE, f) === "Vence hoje");
chk("texto: 1 dia em atraso", situacaoTexto(b("2026-12-04"), HOJE, f) === "1 dia em atraso");
chk("texto: 5 dias em atraso", situacaoTexto(b("2026-11-30"), HOJE, f) === "5 dias em atraso");
chk("texto: pago por Pix", situacaoTexto(b("2026-12-01", "pago", { data_pagamento: "2026-12-04", forma_pagamento: "Pix" }), HOJE, f) === "Pago em 04/12 por Pix");
console.log("OK", ok, falhas ? "FALHAS " + falhas : "sem falhas");
process.exit(falhas ? 1 : 0);
