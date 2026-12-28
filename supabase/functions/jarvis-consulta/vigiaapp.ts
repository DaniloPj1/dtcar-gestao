// Alarme da vigia das câmeras para o app do S20 (v108). SEM x-jarvis-chave: cada pedido leva a prova da chave DO APARELHO
// (HMAC-SHA256 de "acao:id:ts" com o sha256 da chave dele, em hexa; ts em segundos, vale 60 s) — o mesmo esquema do player do tablet.
// Só duas ações, só leitura/“visto”: vigia_camera_alarme_pendentes (id 0) e vigia_camera_alarme_visto (id do alarme).
// Aparelho desconhecido, prova errada, vencida ou de outro aparelho = 401, sem dizer qual. A chave de servidor nunca sai da função.
// deno-lint-ignore no-explicit-any
type Db = any;
type Json = Record<string, unknown>;
export const ACOES_APP = ["vigia_camera_alarme_pendentes", "vigia_camera_alarme_visto"];
export const JANELA_S = 60;
const NAO = (st = 401) => Response.json({ ok: false, erro: "Não autorizado." }, { status: st });

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
export async function provaDe(hash: string, acao: string, id: number | string, ts: number | string): Promise<string> {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", enc.encode(hash), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(`${acao}:${id}:${ts}`)));
}
function igual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function alarmeDoApp(c: Json, adm: Db, agora = () => Date.now()): Promise<Response> {
  const acao = String(c.acao || "");
  const aparelho = c.aparelho, id = c.id, ts = c.ts, prova = c.prova;
  if (typeof aparelho !== "string" || !/^[A-Za-z0-9._-]{1,30}$/.test(aparelho)) return NAO();
  if (!Number.isInteger(id) || (id as number) < 0 || (id as number) > 9e15) return NAO();
  if (!Number.isInteger(ts) || Math.abs(Math.floor(agora() / 1000) - (ts as number)) > JANELA_S) return NAO();
  if (typeof prova !== "string" || !/^[0-9a-f]{64}$/.test(prova)) return NAO();
  if (acao === "vigia_camera_alarme_pendentes" && id !== 0) return NAO(400);
  const { data: ap, error } = await adm.from("vigia_camera_aparelho").select("chave_sha256").eq("aparelho", aparelho).maybeSingle();
  if (error) return NAO(503);
  const esperado = ap && typeof ap.chave_sha256 === "string" ? await provaDe(ap.chave_sha256, acao, id as number, ts as number) : "x".repeat(64);
  if (!ap || !igual(esperado, prova)) return NAO();   // aparelho desconhecido ou prova errada: mesma resposta
  if (acao === "vigia_camera_alarme_visto") {
    if ((id as number) < 1) return NAO(400);
    const { error: e } = await adm.rpc("vigia_camera_alarme_visto", { p_id: id });
    return e ? Response.json({ ok: false, erro: "Não consegui marcar." }, { status: 500 }) : Response.json({ ok: true });
  }
  const { data, error: e2 } = await adm.rpc("vigia_camera_alarme_pendentes");
  if (e2 || !data) return Response.json({ ok: false, erro: "Não consegui ler." }, { status: 500 });
  return Response.json({ ok: true, armada: !!(data as Json).armada, alarmes: (data as Json).alarmes || [] });
}
