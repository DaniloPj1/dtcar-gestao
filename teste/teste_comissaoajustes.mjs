// Regra pura dos ajustes da comissão (v107). Uso: node teste/teste_comissaoajustes.mjs
import assert from "node:assert";
import { deLinhas, mudancas, juntar, paraGravar, temMudanca, VAZIO } from "../js/comissaoajustes.js";
const L = (i, o) => ({ funcionario_id: "f", item_id: i, pct: null, fora: false, puxado: false, ...o });
const s = deLinhas([L("a", { pct: "33.3333" }), L("b", { fora: true }), L("c", { puxado: true }), L("d", { pct: 0 })]);
assert.deepEqual(s, { pcts: { "f|a": "33.3333", "f|d": "0" }, fora: { "f|b": true }, puxados: ["c"] });
assert(!temMudanca(mudancas({ pcts: { "f|a": "50.0", "f|x": "" }, fora: { "f|b": false } }, { pcts: { "f|a": "50" }, fora: {} })), "mesma coisa escrita diferente não é mudança");
assert(temMudanca(mudancas({ pcts: { "f|a": "0" }, fora: {} }, VAZIO)), "zero é diferente de vazio");
// a pessoa digita em A enquanto o outro computador muda A e B: A fica o dela, B vem do outro
let j = juntar({ pcts: { "f|a": "10" }, fora: {} }, { pcts: { "f|a": "5" }, fora: { "f|z": true } }, { pcts: { "f|a": "7", "f|b": "9" }, fora: { "f|z": true, "f|y": true } });
assert.deepEqual(j, { pcts: { "f|a": "10", "f|b": "9" }, fora: { "f|y": true } });
// apagou o percentual aqui: continua apagado; o outro apagou e aqui ninguém mexeu: some
assert.deepEqual(juntar({ pcts: {}, fora: {} }, { pcts: { "f|a": "5" }, fora: {} }, { pcts: { "f|a": "5" }, fora: {} }).pcts, {});
assert.deepEqual(juntar({ pcts: { "f|a": "5" }, fora: {} }, { pcts: { "f|a": "5" }, fora: {} }, { pcts: {}, fora: {} }).pcts, {});
const t = { pcts: { "f|a": "250", "f|b": "", "f|c": "12.5" }, fora: { "f|d": true } };
assert.deepEqual(paraGravar(t, mudancas(t, { pcts: { "f|b": "4" }, fora: {} })), { pcts: [{ funcionario_id: "f", item_id: "c", pct: 12.5 }, { funcionario_id: "f", item_id: "b", pct: null }].sort((x, y) => x.item_id < y.item_id ? -1 : 1), fora: [{ funcionario_id: "f", item_id: "d", fora: true }] });
console.log("ajustes da comissão: tudo certo");
