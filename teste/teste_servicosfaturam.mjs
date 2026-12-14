// Contas de "Serviços que mais faturaram" (js/servicosfaturam.js): soma por descrição, ignora o que não conta, modelos e últimas O.S.
import { agruparServicos, SEM_MODELO } from "../js/servicosfaturam.js";
let falhas = 0; const ok = (n, c) => { if (!c) { falhas++; console.log("  X", n); } else console.log("  ok", n); };
const it = (tipo, d, q, v, extra = {}) => ({ tipo, descricao: d, qtd: q, valor_unit: v, desconto: 0, aprovado: true, ...extra });
const oss = [
  { id: "a", numero: 1, cliente: "A", placa: "AAA1A11", veiculo: "Fiat Uno", entregue_em: "2026-12-01T10:00:00-03:00", itens: [it("servico", " Revisão ", 1, 500), it("peca", "Filtro", 1, 90), it("servico", "Alinhamento", 1, 100, { desconto: 20 })] },
  { id: "b", numero: 2, cliente: "B", placa: "BBB2B22", veiculo: "Fiat Uno", entregue_em: "2026-12-02T10:00:00-03:00", itens: [it("servico", "REVISÃO", 2, 400), it("servico", "Sem aprovar", 1, 999, { aprovado: false }), it("servico", "Do cliente", 1, 300, { fornecida_cliente: true })] },
  { id: "c", numero: 3, cliente: "C", placa: "", veiculo: "", entregue_em: "2026-12-03T10:00:00-03:00", itens: [it("servico", "revisão", 1, 300)] },
];
const r = agruparServicos(oss), rev = r.lista[0];
ok("junta pela descrição sem ligar para caixa e espaços", rev.n === 3 && rev.v === 500 + 800 + 300);
ok("o maior valor vem primeiro", r.lista[0].nome === "Revisão" && r.lista[1].nome === "Alinhamento");
ok("desconto abate; peça, não aprovado e peça do cliente ficam de fora", r.lista.length === 2 && r.lista[1].v === 80 && r.total === 1680 && r.quantidade === 4);
ok("maior e menor valor por vez", rev.maior === 800 && rev.menor === 300);
ok("modelos: o que mais faz primeiro, sem modelo é dito", rev.modelos[0].nome === "Fiat Uno" && rev.modelos[0].n === 2 && rev.modelos.some(m => m.nome === SEM_MODELO && m.n === 1));
ok("últimas O.S. da mais nova para a mais antiga", rev.oss.map(o => o.numero).join() === "3,2,1");
ok("vazio não quebra", agruparServicos([]).lista.length === 0 && agruparServicos(null).total === 0);
console.log(falhas ? falhas + " falha(s)" : "tudo certo"); process.exit(falhas ? 1 : 0);
