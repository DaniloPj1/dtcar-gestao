// Confere o corretor de escrita de oficina (js/corretor.js, usado pelo App DTCar no pedido de orçamento)
// contra os casos de teste/casos_corretor.json. O app do mecânico antigo (mecanico/) foi aposentado em
// 19/12/2026, então não há mais cópia para comparar: js/corretor.js é o único.
// Uso: node teste/teste_corretor.mjs
import { readFileSync } from "node:fs";
import { novoVocabulario, corrigirFrase } from "../js/corretor.js";

const casos = JSON.parse(readFileSync(new URL("./casos_corretor.json", import.meta.url)));

let ok = 0, falhas = [];
const voc = novoVocabulario([]);
for (const [entrada, esperado] of casos) {
  const a = corrigirFrase(voc, entrada);
  if (a === esperado) ok++; else falhas.push(`${entrada}: deu="${a}" esperado="${esperado}"`);
}

console.log(ok + " OK" + (falhas.length ? "\nFALHAS:\n" + falhas.join("\n") : ""));
process.exit(falhas.length ? 1 : 0);
