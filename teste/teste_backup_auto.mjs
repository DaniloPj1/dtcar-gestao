// Backup automático: monta, guarda, confere, não repete no dia, não guarda pela metade e apaga os antigos certos. node teste/teste_backup_auto.mjs
import { gunzipSync } from "node:zlib"; import { fazer, apagar, nomeDe } from "../worker/backup.mjs"; import { TABELAS } from "../js/backuptabelas.js";
let ok = 0, falhas = 0; const c = (n, a) => { if (a) ok++; else { falhas++; console.log("FALHOU", n); } };
const dados = { config: [{ id: 1, dados: { a: 1 } }], perfis: [{ id: "p" }], ordens: Array.from({ length: 2345 }, (_, i) => ({ id: String(i).padStart(5, "0") })), os_itens: [{ id: "i" }], clientes: [{ id: "c" }], estoque_reserva: [{ item_id: "r" }] };
const pasta = new Map(); let quebra = "", estraga = false;
const db = { from: t => { let k = "id", gt = null, n = 1e9; const q = { select: () => q, order: x => (k = x, q), limit: x => (n = x, q), gt: (_, v) => (gt = v, q), eq: () => q, single: async () => ({ data: dados[t][0] }),
    then: r => r(t === quebra ? { error: { message: "timeout", code: "57014" } } : t === "comissoes" ? { error: { message: "relation public.comissoes does not exist" } } : { data: (dados[t] || []).filter(x => gt === null || x[k] > gt).slice(0, n) }) }; return q; },
  storage: { from: () => ({ list: async () => ({ data: [...pasta.keys()].map(name => ({ name })) }), upload: async (n, b) => (pasta.set(n, b), {}), download: async n => ({ data: estraga ? new Blob(["x"]) : pasta.get(n) }), remove: async l => l.forEach(n => pasta.delete(n)) }) } };
const dia = new Date("2026-12-24T01:00:00Z"); // 23/12, 22h em Brasília
let r = await fazer(db, { agora: dia }); c("nome no dia de Brasília", r.nome === "dtcar-backup-2026-12-23.json.gz");
const b = JSON.parse(gunzipSync(Buffer.from(await pasta.get(r.nome).arrayBuffer()))); c("todas as tabelas da tela", TABELAS.every(([t]) => Array.isArray(b.tabelas[t])) && b.sistema === "dtcar-gestao" && b.config.a === 1);
c("passa de 1000 linhas", b.tabelas.ordens.length === 2345 && new Set(b.tabelas.ordens.map(x => x.id)).size === 2345);
c("não repete no mesmo dia", (await fazer(db, { agora: dia })).pulou === true);
const falha = async f => { try { await f(); return ""; } catch (e) { return e.message; } }; const amanha = new Date("2026-12-24T22:00:00Z");
quebra = "recibos"; c("tabela falhou: não guarda", /recibos/.test(await falha(() => fazer(db, { agora: amanha }))) && !pasta.has(nomeDe(amanha))); quebra = "";
const os = dados.ordens; dados.ordens = []; c("sem O.S.: não guarda", /sem O.S./.test(await falha(() => fazer(db, { agora: amanha }))) && pasta.size === 1); dados.ordens = os;
estraga = true; c("arquivo guardado estragado: acusa", /diferente/.test(await falha(() => fazer(db, { agora: amanha })))); estraga = false;
const dias = []; for (let d = new Date("2026-03-10T15:00:00Z"); d <= new Date("2026-12-23T15:00:00Z"); d = new Date(+d + 864e5)) dias.push(nomeDe(d));
const fica = dias.filter(n => !apagar([...dias, "outro.zip"]).includes(n)); c("7 dias + 6 meses", fica.length === 13 && fica.includes("dtcar-backup-2026-12-17.json.gz") && fica.includes("dtcar-backup-2026-07-01.json.gz") && !fica.includes("dtcar-backup-2026-06-01.json.gz")); c("não apaga outro arquivo", !apagar([...dias, "outro.zip"]).includes("outro.zip"));
console.log(ok + " OK, " + falhas + " falhas"); process.exit(falhas ? 1 : 0);
