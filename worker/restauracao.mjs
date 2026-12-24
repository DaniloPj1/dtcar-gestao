// Prova de restauração: abre o backup mais novo, restaura num banco vazio (Postgres de teste, nunca o de produção) pela mesma função da tela
// (restaurar_tabela) e compara linha por linha. Só mostra tabela, quantidade e nome de coluna: o registro do GitHub é público.
// Uso: PGHOST=… PGUSER=… PGDATABASE=<banco montado com teste/montar_banco.sh> node worker/restauracao.mjs [arquivo.json.gz]
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import pg from "pg";
import { TABELAS } from "../js/backuptabelas.js";
const IGNORA = new Set(["atualizado_em"]);
const norm = v => v === null || v === undefined ? null : typeof v === "object" ? JSON.stringify(ordenar(v)) : String(v);
const ordenar = v => Array.isArray(v) ? v.map(ordenar) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])])) : v;
let etapa = "abrir o arquivo";
try {
  if (/supabase\.co/.test(process.env.PGHOST || "")) throw new Error("este teste nunca roda no banco da oficina");
  let bytes; if (process.argv[2]) bytes = readFileSync(process.argv[2]); else {
    const { cliente, PASTA } = await import("./backup.mjs"); const st = cliente().storage.from(PASTA), l = await st.list("", { limit: 1000 });
    const n = l.data.map(a => a.name).filter(x => x.startsWith("dtcar-backup-")).sort().pop(); console.log("arquivo:", n); bytes = Buffer.from(await (await st.download(n)).data.arrayBuffer()); }
  const b = JSON.parse(gunzipSync(bytes)), db = new pg.Client(); await db.connect();
  etapa = "equipe"; const adm = b.perfis.find(p => p.papel === "admin" && p.ativo);
  for (const p of b.perfis) { await db.query("insert into auth.users (id, email) values ($1, $2) on conflict do nothing", [p.id, p.id + "@teste"]); }
  await db.query("alter table public.perfis disable trigger user");
  await db.query("insert into public.perfis select * from jsonb_populate_recordset(null::public.perfis, $1) on conflict (id) do update set papel = excluded.papel, ativo = excluded.ativo", [JSON.stringify(b.perfis)]);
  await db.query("alter table public.perfis enable trigger user");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [adm.id]);
  // o banco de teste nasce com alguns cadastros de exemplo dos SQL: esvazia antes, como um banco novo
  etapa = "esvaziar"; await db.query("set session_replication_role = replica"); for (const [t] of TABELAS) await db.query(`delete from public.${t}`); await db.query("set session_replication_role = default");
  let ruins = 0;
  for (const [t] of TABELAS) { etapa = "restaurar " + t; const l = b.tabelas[t] || []; let inc = 0, err = 0;
    for (let i = 0; i < l.length; i += 300) { const r = (await db.query("select public.restaurar_tabela($1, $2) r", [t, JSON.stringify(l.slice(i, i + 300))])).rows[0].r; inc += r.incluidos; err += r.erros; }
    if (err) { ruins++; console.log(`  ${t}: ${err} linha(s) recusada(s)`); } }
  for (const [t] of TABELAS) { etapa = "conferir " + t; const l = b.tabelas[t] || [], k = t === "estoque_reserva" ? "item_id" : "id";
    const tem = new Map((await db.query(`select to_jsonb(x) j from public.${t} x`)).rows.map(r => [String(r.j[k]), r.j])); let faltam = 0; const dif = {};
    for (const x of l) { const y = tem.get(String(x[k])); if (!y) { faltam++; continue; } for (const c of Object.keys(x)) if (!IGNORA.has(c) && norm(x[c]) !== norm(y[c])) { const [p, q] = [norm(x[c]), norm(y[c])]; if (p !== null && q !== null && !Number.isNaN(Date.parse(p)) && Date.parse(p) === Date.parse(q)) continue; dif[c] = (dif[c] || 0) + 1; } }
    const sobra = tem.size - (l.length - faltam), mal = faltam || sobra || Object.keys(dif).length; if (mal) ruins++;
    if (l.length || mal) console.log(`${mal ? "✗" : "✓"} ${t}: ${l.length} no arquivo` + (faltam ? `, ${faltam} não voltaram` : "") + (sobra ? `, ${sobra} a mais` : "") + (Object.keys(dif).length ? ", diferentes: " + JSON.stringify(dif) : "")); }
  await db.end(); console.log(ruins ? ruins + " problema(s) na restauração" : "restauração conferida: tudo voltou igual"); process.exit(ruins ? 1 : 0);
} catch (e) { console.error("FALHOU em:", etapa, "(" + (e.code || (e instanceof TypeError ? "erro no programa" : "sem código")) + ")"); if (process.env.MOSTRAR) console.error(e); process.exit(1); }
