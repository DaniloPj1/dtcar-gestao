// Regra de juntar a O.S. que mudou por fora (js/juntaos.js). node teste/teste_juntaos.mjs
import { juntarItens } from "../js/juntaos.js";
let ok = 0, falhas = 0; const c = (n, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { falhas++; console.log("FALHOU", n, JSON.stringify(a), JSON.stringify(b)); } };
const i = (id, v, x = {}) => ({ id, descricao: "ITEM " + id, qtd: 1, valor_unit: v, ...x }), ids = r => r.lista.map(x => x.id + ":" + x.valor_unit);
const b = [i("a", 100), i("b", 50)];
let r = juntarItens({ base: b, meus: b, servidor: b }); c("nada mudou", [ids(r), r.mudou], [["a:100", "b:50"], false]);
r = juntarItens({ base: b, meus: b, servidor: [...b, i("n", 30)] }); c("entrou por fora", [ids(r), r.entraram], [["a:100", "b:50", "n:30"], 1]);
r = juntarItens({ base: b, meus: [i("a", 120), b[1]], servidor: [i("a", 90), i("b", 60)] }); c("o meu ganha no que mexi, o de lá no resto", ids(r), ["a:120", "b:60"]);
r = juntarItens({ base: b, meus: b, servidor: [b[0]] }); c("apagado por fora some", [ids(r), r.sairam], [["a:100"], 1]);
r = juntarItens({ base: b, meus: [b[0], i("b", 70)], servidor: [b[0]] }); c("apagado por fora, mas mexi: fica", ids(r), ["a:100", "b:70"]);
r = juntarItens({ base: b, meus: [b[0]], servidor: b, removidos: ["b"] }); c("apaguei aqui: não volta", [ids(r), r.mudou], [["a:100"], false]);
r = juntarItens({ base: b, meus: [...b, i("m", 10)], servidor: [...b, i("n", 30)] }); c("um novo de cada lado", ids(r), ["a:100", "b:50", "m:10", "n:30"]);
r = juntarItens({ base: b, meus: b, servidor: [{ ...b[0], valor_unit: "100.00", posicao: 3, atualizado_em: "x" }, b[1]] }); c("número como texto e carimbo não contam", r.mudou, false);
r = juntarItens({ base: [i("a", 100, { executado: false, custo_unit: 0 })], meus: [i("a", 130, { executado: false, custo_unit: 0 })], servidor: [i("a", 100, { executado: true, custo_unit: 40 })] });
c("preço daqui + executado e custo de lá", [r.lista[0].valor_unit, r.lista[0].executado, r.lista[0].custo_unit, r.mudaram], [130, true, 40, 1]);
console.log(ok + " OK, " + falhas + " falhas"); process.exit(falhas ? 1 : 0);
