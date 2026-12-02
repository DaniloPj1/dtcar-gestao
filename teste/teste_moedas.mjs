// Regra pura do quadro "Dólar e outras moedas": situação do dia (cor + nome escrito) e normalização da série.
// Uso: node teste/teste_moedas.mjs
import { nivelDe, NIVEIS, normalSerie } from "../js/moedascena.js";
let ok = 0, mal = [];
const c = (n, v) => (v ? ok++ : mal.push(n));
const nome = p => nivelDe(p)[1];
c("queda abaixo de -0,05%", nome(-0.3) === "queda" && nome(-0.06) === "queda");
c("estável de -0,05% a 0,15%", nome(-0.05) === "estavel" && nome(0) === "estavel" && nome(0.15) === "estavel");
c("alta leve até 0,45%", nome(0.16) === "leve" && nome(0.45) === "leve");
c("em alta até 0,8%", nome(0.46) === "alta" && nome(0.8) === "alta");
c("alta forte até 1,5%", nome(0.85) === "forte" && nome(1.5) === "forte");
c("disparada acima de 1,5%", nome(1.51) === "disparada" && nome(25) === "disparada");
c("valor inválido cai em estável", nome(NaN) === "estavel" && nome(undefined) === "estavel");
c("todo nível tem nome escrito", NIVEIS.every(n => typeof n[2] === "string" && n[2].length > 3));
const n = normalSerie([10, 15, 20]);
c("série normalizada vai de 0 a 1", n && n[0] === 0 && n[1] === 0.5 && n[2] === 1);
c("série constante não divide por zero", normalSerie([5, 5, 5]).every(x => x === 0));
c("série curta ou inválida devolve nada", normalSerie([1]) === null && normalSerie(null) === null && normalSerie(["a", "b"]) === null);
console.log(ok + " ok, " + mal.length + " falhas", mal);
process.exit(mal.length ? 1 : 0);
