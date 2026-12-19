// Confere que a cópia em JS das regras da Central (js/zappessoal.js) dá o mesmo resultado que a do banco (v78).
// Uso: node teste/teste_regras_js_sql.mjs <banco>   (PGHOST/PGUSER do ambiente)
// Exige o banco montado antes (não roda sozinho): PGHOST=127.0.0.1 PGUSER=postgres bash teste/montar_banco.sh dtcar_teste_v78 78
// — ou rode tudo de uma vez com bash teste/teste_v78.sh, que monta o banco e chama este teste.
import { execFileSync } from "node:child_process";
import { regraAchar, expandirTexto, perguntaDados } from "../js/zappessoal.js";

const banco = process.argv[2] || "dtcar_teste_v78";
const psql = (sql) => execFileSync("psql", ["-X", "-A", "-t", "-d", banco, "-c", sql], { encoding: "utf8" }).trim();
const lit = (s) => "'" + String(s).replace(/'/g, "''") + "'";

const zap = {
  horario: { dias: [1, 2, 3, 4, 5, 6], inicio: "08:00", fim: "18:00", sabado_fim: "12:00", pausa: { de: "11:00", ate: "13:00" } },
  silencio: { de: "22:00", ate: "07:00" },
  regras: [
    { id: "r1", nome: "Urgente", on: true, evento: "mensagem", grupo: "*", quando: "qualquer", palavras: "urgente, guincho", acao: "avisar" },
    { id: "r2", nome: "Almoço", on: true, evento: "mensagem", grupo: "g1", quando: "almoco", palavras: "", acao: "coletar" },
    { id: "r3", nome: "Depois", on: true, evento: "mensagem", grupo: "g1", quando: "depois", palavras: "", acao: "responder" },
    { id: "r4", nome: "Desligada", on: false, evento: "mensagem", grupo: "*", quando: "qualquer", palavras: "", acao: "ignorar" },
    { id: "r5", nome: "Perdida", on: true, evento: "perdida", grupo: "*", quando: "dentro", acao: "responder" },
    { id: "r6", nome: "Custom", on: true, evento: "recusada", grupo: "*", quando: "custom", de: "22:00", ate: "06:00", acao: "responder" },
    { id: "r7", nome: "Fora", on: true, evento: "mensagem", grupo: "g2", quando: "fora", palavras: "", acao: "responder" },
    { id: "r8", nome: "Dentro", on: true, evento: "mensagem", grupo: "*", quando: "dentro", palavras: "preço", acao: "responder" }
  ]
};
const cfgSql = { ...zap }; // o banco recebe o mesmo JSON (a cfg() dele completa o resto)

let falhas = 0, n = 0;
const dias = ["2026-12-07", "2026-12-08", "2026-12-12", "2026-12-13"];       // seg, ter, sáb, dom
const horas = ["00:30", "06:59", "07:00", "08:00", "10:59", "11:00", "12:59", "13:00", "17:59", "18:00", "21:59", "22:00", "23:30"];
const casos = [["mensagem", "g1", "oi"], ["mensagem", "g2", "Qual o PREÇO?"], ["mensagem", "g1", "urgente!"], ["perdida", "g1", ""], ["recusada", "g2", ""], ["mensagem", null, "oi"]];
for (const d of dias) for (const h of horas) for (const [ev, gid, tx] of casos) {
  const instante = new Date(`${d}T${h}:00-03:00`);
  const js = regraAchar(ev, gid, tx, { zapPessoal: cfgSql }, instante);
  const sqlCfg = JSON.stringify({ ...cfgSql, horario: cfgSql.horario });
  const sql = psql(`select coalesce(public.whatsapp_pessoal_regra_achar(${lit(ev)}, ${gid ? lit(gid) : "null"}, ${lit(tx)}, ${lit(sqlCfg)}::jsonb, ${lit(instante.toISOString())}::timestamptz) ->> 'id', '')`);
  n++;
  if ((js ? js.id : "") !== sql) { falhas++; console.log(`DIFERE ${d} ${h} ${ev} ${gid} "${tx}": js=${js ? js.id : "-"} sql=${sql || "-"}`); }
}
for (const [t, nome, q] of [["{saudacao}, {nome}! {oficina} {hora}", "MARCOS AURELIO (peças)", "2026-12-07T15:30:00Z"], ["Oi, {nome}! Vi que ligou.", "", "2026-12-07T10:00:00Z"],
  ["Oi, {nome}", "+55 27 9999", "2026-12-07T23:00:00Z"], ["{nome} - {saudacao}", "joão da silva", "2026-12-07T09:00:00Z"]]) {
  const sql = psql(`select public.whatsapp_pessoal_expandir(${lit(t)}, ${lit(nome)}, ${lit(q)}::timestamptz)`);
  const js = expandirTexto(t, nome, new Date(q)); n++;
  if (js !== sql) { falhas++; console.log(`DIFERE expandir ${JSON.stringify(t)}: js=${js} sql=${sql}`); }
}
for (const col of [["placa"], ["placa", "problema"], ["intencao", "placa", "problema"], [], ["x"], ["placa", "placa"]]) {
  const sql = psql(`select coalesce(public.whatsapp_pessoal_pergunta(${lit(JSON.stringify(col))}::jsonb), '')`);
  const js = perguntaDados(col) || ""; n++;
  if (js !== sql) { falhas++; console.log(`DIFERE pergunta ${JSON.stringify(col)}: js=${js} sql=${sql}`); }
}
console.log(falhas ? `FALHOU: ${falhas} diferenças em ${n} casos` : `JS x SQL OK — ${n} casos iguais`);
process.exit(falhas ? 1 : 0);
