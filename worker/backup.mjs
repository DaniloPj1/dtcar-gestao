// DTCar Gestão — backup que restaura, automático (v106, 23/12/2026). Roda no GitHub Actions todo dia às 18h30.
// Gera o MESMO arquivo da tela Sistema › Backup (.json.gz), guarda na pasta privada "backup-restauravel" e confere o que guardou.
// Ficam os 7 últimos dias e o primeiro de cada um dos 6 últimos meses. O registro do GitHub é público: aqui só saem tabela e quantidade,
// nunca dado de cliente nem mensagem do banco.
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { TABELAS, OPCIONAIS } from "../js/backuptabelas.js";

export const PASTA = "backup-restauravel";
const DIAS = 7, MESES = 6;
const chaveDe = t => t === "estoque_reserva" ? "item_id" : "id";
const naoExiste = e => /does not exist|schema cache|could not find|relation .* not/i.test(e.message || "");

async function tabela(db, t) {
  const k = chaveDe(t), out = [];
  for (;;) {
    let q = db.from(t).select("*").order(k).limit(1000); if (out.length) q = q.gt(k, out[out.length - 1][k]);
    const { data, error } = await q; if (error) throw error;
    if (!data.length) return out; out.push(...data);
  }
}
/** o arquivo da tela Backup, lido direto do servidor. Falhou uma tabela: para, nunca guarda um backup pela metade */
export async function montar(db, agora = new Date()) {
  const cfg = await db.from("config").select("dados").eq("id", 1).single(); if (cfg.error) throw new Error("config: não deu para ler");
  const out = { sistema: "dtcar-gestao", versao: 5, gerado_em: agora.toISOString(), gerado_por: "Backup automático", config: cfg.data.dados, perfis: null, tabelas: {} };
  for (const [t] of [["perfis"], ...TABELAS]) {
    let l; try { l = await tabela(db, t); } catch (e) { if (t !== "perfis" && OPCIONAIS(t) && naoExiste(e)) l = []; else throw new Error(t + ": não deu para ler (" + (e.code || "sem código") + ")"); }
    if (t === "perfis") out.perfis = l; else out.tabelas[t] = l;
  }
  return out;
}
const local = d => new Date(d.getTime() - 3 * 3600000).toISOString(); // Brasília, sem horário de verão
export const nomeDe = d => "dtcar-backup-" + local(d).slice(0, 10) + ".json.gz";
/** quais apagar: fora dos 7 dias mais novos e do primeiro de cada um dos 6 meses mais novos */
export function apagar(nomes) {
  const l = nomes.filter(n => /^dtcar-backup-\d{4}-\d\d-\d\d\.json\.gz$/.test(n)).sort(), fica = new Set(l.slice(-DIAS)), meses = new Map();
  for (const n of l) if (!meses.has(n.slice(13, 20))) meses.set(n.slice(13, 20), n);
  for (const n of [...meses.values()].slice(-MESES)) fica.add(n);
  return l.filter(n => !fica.has(n));
}
const quantos = b => Object.values(b.tabelas).reduce((s, l) => s + l.length, 0);
export function conferir(b) { if (!b || b.sistema !== "dtcar-gestao" || !b.tabelas.ordens.length || !b.tabelas.os_itens.length || !b.tabelas.clientes.length) throw new Error("o arquivo saiu sem O.S., itens ou clientes: não foi guardado"); }
const sha = b => createHash("sha256").update(b).digest("hex");

export async function fazer(db, { agora = new Date(), forcar = false } = {}) {
  const st = db.storage.from(PASTA), nome = nomeDe(agora);
  const antes = await st.list("", { limit: 1000 }); if (antes.error) throw new Error("não deu para abrir a pasta do backup");
  if (!forcar && antes.data.some(a => a.name === nome)) return { nome, pulou: true };
  const b = await montar(db, agora); conferir(b);
  const bytes = gzipSync(JSON.stringify(b), { level: 9 });
  const up = await st.upload(nome, new Blob([bytes], { type: "application/gzip" }), { upsert: true, contentType: "application/gzip" }); if (up.error) throw new Error("não deu para guardar o arquivo");
  // lê de volta: o que ficou guardado tem de ser igual e abrir
  const v = await st.download(nome); if (v.error) throw new Error("guardou, mas não abriu na conferência");
  const lido = Buffer.from(await v.data.arrayBuffer()); if (sha(lido) !== sha(bytes) || quantos(JSON.parse(gunzipSync(lido))) !== quantos(b)) throw new Error("o arquivo guardado saiu diferente do gerado");
  const velhos = apagar([...new Set([...antes.data.map(a => a.name), nome])]); if (velhos.length) await st.remove(velhos);
  return { nome, registros: quantos(b), bytes: bytes.length, tabelas: Object.fromEntries(Object.entries(b.tabelas).map(([t, l]) => [t, l.length])), apagados: velhos.length };
}
export const cliente = () => createClient((process.env.SUPABASE_URL || "").trim(), (process.env.SUPABASE_SECRET_KEY || "").replace(/\s+/g, ""), { auth: { persistSession: false } });
if (process.argv[1] && import.meta.url.endsWith("/" + process.argv[1].split("/").pop())) {
  try { const r = await fazer(cliente(), { forcar: process.argv.includes("--forcar") });
    console.log(r.pulou ? "o backup de hoje já está guardado: " + r.nome : `guardado e conferido: ${r.nome}, ${r.registros} registros, ${(r.bytes / 1048576).toFixed(1)} MB, ${r.apagados} antigo(s) apagado(s)`); if (r.tabelas) console.log(JSON.stringify(r.tabelas)); }
  catch (e) { console.error("FALHOU:", e.message); process.exit(1); }
}
