// DTCar Gestão — função "jarvis-consulta": a porta restrita do Jarvis (programa do PC do Danilo) no sistema. Pedido do Danilo em 08/12/2026.
// O Jarvis NÃO tem login no sistema (o CPF exige administrador, e administrador vê tudo): ele entra aqui com uma chave própria,
// que só abre estas ações (qualquer outra devolve 403). Autenticação: cabeçalho "x-jarvis-chave" = segredo JARVIS_CONSULTA_CHAVE.
// Sem o cabeçalho, com chave errada ou sem o segredo na função: 401 (conferência em tempo constante).
// REVOGAR: apagar o segredo JARVIS_CONSULTA_CHAVE da função (ou trocar o valor) — na hora tudo vira 401.
//
// CONSULTAS (POST):
//   { acao: "placa", placa }   — consulta BÁSICA (nunca a completa, nunca o saldo, nunca forcar).
//   { acao: "cpf",   cpf }     — nome e data de nascimento.
//   REGRA DO DANILO: só vai à API paga quando o sistema ainda não tem os dados (cadastro, depois a cópia das consultas, depois a API);
//   reaproveita a lógica das funções "placa" e "cpf" (executar), sem copiar. A resposta é a mesma delas.
//   Trava própria: no máximo JARVIS_LIMITE_DIA consultas PAGAS por dia (padrão 10), contadas em jarvis_consultas (supabase/v79.sql);
//   a vaga é reservada antes de chamar a API paga.
// GRAVAÇÕES (ver gravacoes.ts): agendar, orcamento_buscar, orcamento_salvar (só enquanto é orçamento), minhas_gravacoes, salvar_cadastro (só criar, v89).
//   Com confirmar=false devolve a prévia e não grava. Cada gravação fica em agente_acoes (ferramenta "jarvis:…").
// ENVIOS (ver envios.ts): preparar_envio -> aprovar_envio (código só na tela do Danilo) -> enviar. WhatsApp e e-mail, com prévia, hash e limite JARVIS_ENVIOS_DIA (padrão 20).
// LINHA PESSOAL DO WHATSAPP (zappessoal.ts): zap_pessoal_resumo, zap_pessoal_ler {telefone, limite}, zap_pessoal_enviar {telefone, texto, confirmar}.
// E-MAIL (vigia do Jarvis): email_buscar (só leitura da caixa da oficina ou da pessoal, conta 2; email_conectar liga a pessoal; lista já filtrada, até 15 dias; nada é marcado, movido nem apagado).
//   NÃO existe aqui: aprovar/recusar/excluir orçamento, enviar a cliente, escrever em O.S., estoque, dinheiro, boleto, WhatsApp, e-mail.
//
// Usa a chave de servidor do Supabase só para as leituras das funções originais, a cópia da consulta de placa (placa_consultas),
// o contador (jarvis_consultas), o agendamento, o histórico (agente_acoes) e a função jarvis_orcamento_salvar (v79).
//
// Segredos (Supabase › Edge Functions › Secrets; nunca no repositório):
//   JARVIS_CONSULTA_CHAVE   a chave do Jarvis (mínimo 24 caracteres; menor que isso a função fica desligada)
//   JARVIS_LIMITE_DIA       opcional (número, padrão 10)
//   (as chaves das APIs são as de sempre: API_PLACAS_TOKEN, e a do CPF em Ajustes ou API_CPF_TOKEN)
// Publicar com "Verify JWT" desligado (a função confere a chave do Jarvis; está em supabase/config.toml).
import { createClient } from "npm:@supabase/supabase-js@2";
import * as placa from "../placa/index.ts";
import { ACOES_APP, alarmeDoApp } from "./vigiaapp.ts";
import * as cpf from "../cpf/index.ts";
import { aprovarEnvio, bancoEnvio, enviar, prepararEnvio, type ChamarEnvio } from "./envios.ts";
import { zapPessoal } from "./zappessoal.ts";
import { agendar, cadastro, chamarDoConector, chamarFerramenta, classificar, minhasGravacoes, orcamentoBuscar, orcamentoSalvar, osAbrir, osCancelar, osCusto, osLancar, osReceber, osTecnico, osTirarItens, PedidoRuim, Proibido, reciboCancelar, whatsappSituacao, type Chamar } from "./gravacoes.ts";

// deno-lint-ignore no-explicit-any
type Db = any;
type Json = Record<string, unknown>;
const json = (corpo: unknown, status = 200) => Response.json(corpo, { status });

/** Compara duas chaves em tempo constante (compara os resumos SHA-256, que têm sempre o mesmo tamanho) */
export async function chaveConfere(recebida: string, esperada: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(recebida)), crypto.subtle.digest("SHA-256", enc.encode(esperada))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
/** O segredo está no lugar e tem cara de chave? Sem isso a função fica desligada (todo pedido dá 401) */
export const segredoValido = (s: string | undefined) => typeof s === "string" && s.length >= 24;

export type DepsJarvis = {
  fetch: typeof fetch;
  tokenPlaca: string | undefined;
  tokenCpf: string | undefined;
  limiteDia: number;
  /** consultas pagas do Jarvis hoje (tabela jarvis_consultas) */
  contar: () => Promise<number>;
  /** reserva uma vaga antes de chamar a API paga */
  reservar: (acao: "placa" | "cpf") => Promise<void>;
  /** as mesmas leituras/gravações da função "placa" (cadastro de veículos, cópia, guardar) */
  placaBanco: Pick<placa.Deps, "cadastro" | "copia" | "guardar">;
  /** as mesmas leituras da função "cpf" (chave da API e cadastro de clientes) */
  cpfBanco: Pick<cpf.Deps, "chave" | "cadastro">;
  agora?: () => Date;
};

/** Pedido já conferido por classificar → resposta igual à da função original */
export async function executarJarvis(corpo: Json, deps: DepsJarvis): Promise<Json> {
  let bateuLimite = false;
  // toda chamada à API PAGA passa por aqui: confere a trava do Jarvis e reserva a vaga. A rota /saldo da placa não é paga.
  const fetchContado = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const paga = (u.startsWith(placa.BASE + "/") && !u.endsWith("/saldo")) || u.startsWith(cpf.BASE + "/api/consulta?cpf=");
    if (paga) {
      if ((await deps.contar()) >= deps.limiteDia) { bateuLimite = true; return new Response("{}", { status: 429 }); }
      await deps.reservar(u.startsWith(cpf.BASE) ? "cpf" : "placa");
    }
    return deps.fetch(url, init);
  }) as typeof fetch;

  if (corpo.acao === "placa") {
    return await placa.executar({ acao: "basico", placa: corpo.placa }, {
      papel: { membro: true, gestor: false, admin: false }, usuario: null, token: deps.tokenPlaca, limiteDia: deps.limiteDia,
      ...deps.placaBanco, pagasHoje: deps.contar, fetch: fetchContado, agora: deps.agora,
    });
  }
  const r = await cpf.executar({ acao: "consultar", cpf: corpo.cpf }, {
    admin: true, token: deps.tokenCpf, ...deps.cpfBanco, fetch: fetchContado, agora: deps.agora,
    gravarChave: () => Promise.reject(new Error("não permitido")),   // nunca é chamada: a ação gravar_chave não existe aqui
  });
  if (bateuLimite) return { ok: false, cpf: r.cpf, erro: `Limite de ${deps.limiteDia} consultas pagas por dia do Jarvis atingido (proteção do saldo). Amanhã volta a funcionar.` };
  return r;
}

const chaveServidor = () => {
  const legado = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"); if (legado) return legado;
  try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); return (k.default || Object.values(k)[0] || "") as string; } catch (_) { return ""; }
};
const semTabela = (e: { code?: string; message?: string }) => e.code === "PGRST205" || e.code === "42P01" || (/jarvis_consultas/.test(e.message || "") && /does not exist|schema cache|find the table/i.test(e.message || ""));

/** Banco com a chave de servidor: as mesmas leituras que "placa" e "cpf" fazem, mais o contador do Jarvis */
export function depsDoBanco(adm: Db, agora = () => new Date()): Pick<DepsJarvis, "contar" | "reservar" | "placaBanco" | "cpfBanco"> {
  return {
    contar: async () => {
      const inicio = new Date(agora().getTime() - 3 * 36e5); inicio.setUTCHours(0, 0, 0, 0);   // meia-noite de Brasília (UTC−3)…
      const { count, error } = await adm.from("jarvis_consultas").select("id", { count: "exact", head: true }).gte("em", new Date(inicio.getTime() + 3 * 36e5).toISOString());   // …em UTC
      if (error) { if (semTabela(error)) throw new placa.Desligada("A consulta do Jarvis ainda não foi ligada: falta rodar o supabase/v79.sql no SQL Editor do Supabase."); throw new Error("Falha ao conferir o limite do dia."); }
      return count || 0;
    },
    reservar: async (acao) => {
      const { error } = await adm.from("jarvis_consultas").insert({ acao });
      if (error) throw new Error("Falha ao reservar a consulta do dia.");   // sem reserva não chama a API paga
    },
    placaBanco: (({ cadastro, copia, guardar }) => ({ cadastro, copia, guardar }))(placa.depsDoBanco(adm, adm, agora)),
    cpfBanco: {
      chave: async () => {
        const { data, error } = await adm.from("segredos").select("valor,atualizado_em").eq("chave", "api_cpf").maybeSingle();
        if (error) throw new Error("Falha ao ler a chave da API CPF.");
        return data && data.valor ? { valor: String(data.valor), em: data.atualizado_em || null } : null;
      },
      cadastro: async (doc) => {
        const { data, error } = await adm.from("clientes").select("id,codigo,nome,nascimento").eq("doc", doc).limit(1);
        if (error) throw new Error("Falha ao ler o cadastro de clientes.");
        return (data && data[0]) || null;
      },
    },
  };
}

export type DepsAtender = { chamar?: Chamar; chamarEnvio?: ChamarEnvio; adm?: Db; consulta?: Omit<DepsJarvis, "fetch" | "tokenPlaca" | "tokenCpf" | "limiteDia"> };

/** Sessão de administrador só dentro desta função (nunca sai dela): as funções "email" e a fila do WhatsApp exigem login de administrador.
 *  Gera um link de acesso do primeiro administrador ativo SEM mandar e-mail e troca por uma sessão. Só serve às ferramentas de envio de bancoEnvio(). */
async function sessaoAdmin(adm: Db): Promise<Db> {
  const { data: p } = await adm.from("perfis").select("email").eq("papel", "admin").eq("ativo", true).order("criado_em").limit(1).maybeSingle();
  if (!p || !p.email) throw new Error("Não há administrador ativo para os envios.");
  const { data: l, error: e1 } = await adm.auth.admin.generateLink({ type: "magiclink", email: p.email });
  if (e1 || !l?.properties?.hashed_token) throw new Error("Não consegui abrir a sessão interna dos envios.");
  const chaves = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
  const publica = Deno.env.get("SUPABASE_ANON_KEY") || chaves.default || (Object.values(chaves)[0] as string) || "";
  const anon = createClient(Deno.env.get("SUPABASE_URL")!, publica, { auth: { persistSession: false } });
  const { data: s, error: e2 } = await anon.auth.verifyOtp({ token_hash: l.properties.hashed_token, type: "magiclink" });
  if (e2 || !s?.session) throw new Error("Não consegui abrir a sessão interna dos envios.");
  return createClient(Deno.env.get("SUPABASE_URL")!, publica, { auth: { persistSession: false }, global: { headers: { Authorization: "Bearer " + s.session.access_token } } });
}
const chamarEnvioDoConector = (adm: Db): ChamarEnvio => async (ferramenta, args) => chamarFerramenta(bancoEnvio(await sessaoAdmin(adm)), ferramenta, args, ["whatsapp_enviar", "email_enviar"]);

export async function atender(req: Request, injetar: DepsAtender = {}): Promise<Response> {
  if (req.method !== "POST") return json({ ok: false, erro: "Não autorizado." }, req.method === "OPTIONS" ? 401 : 405);
  const corpo = await req.json().catch(() => null);
  if (corpo && typeof corpo === "object" && ACOES_APP.includes((corpo as Json).acao as string)) {   // app do S20: sem chave de servidor, com a prova da chave do aparelho (v110)
    return alarmeDoApp(corpo as Json, injetar.adm || createClient(Deno.env.get("SUPABASE_URL")!, chaveServidor(), { auth: { persistSession: false } }) as Db);
  }
  const esperada = Deno.env.get("JARVIS_CONSULTA_CHAVE");
  if (!segredoValido(esperada) || !(await chaveConfere(req.headers.get("x-jarvis-chave") || "", esperada!))) return json({ ok: false, erro: "Não autorizado." }, 401);
  let tipo;
  try { tipo = classificar(corpo); } catch (e) {
    if (e instanceof Proibido) return json({ ok: false, erro: e.message }, 403);
    return json({ ok: false, erro: (e as Error).message }, 400);
  }
  const c = corpo as Json;
  try {
    const adm = injetar.adm || createClient(Deno.env.get("SUPABASE_URL")!, chaveServidor(), { auth: { persistSession: false } }) as Db;
    if (tipo === "placa" || tipo === "cpf") {
      const limite = Number(Deno.env.get("JARVIS_LIMITE_DIA") || 10);
      return json(await executarJarvis(c, {
        fetch, limiteDia: limite > 0 ? Math.floor(limite) : 10,
        tokenPlaca: (Deno.env.get("API_PLACAS_TOKEN") || "").trim() || undefined, tokenCpf: (Deno.env.get("API_CPF_TOKEN") || "").trim() || undefined,
        ...depsDoBanco(adm), ...(injetar.consulta || {}),
      }));
    }
    const d = { adm, chamar: injetar.chamar || chamarDoConector(adm) };
    if (tipo === "vigia_camera_pulso") {   // só o sinal de vida; o aviso de queda sai do banco (vigia_camera_vigiar, v106)
      const info: Json = {};
      for (const k of ["manual", "vigiando", "camera_ok", "camera_sem_s", "instancia"]) if (c[k] !== undefined) info[k] = c[k];
      const { error } = await adm.rpc("vigia_camera_pulso_gravar", { p_origem: "pc", p_info: info });
      return json(error ? { ok: false, erro: "Não consegui gravar o sinal de vida." } : { ok: true });
    }
    if (tipo === "vigia_camera_vez") {   // revezamento da vigia entre aparelhos (v109): pega/renova a vez ou solta
      const { data, error } = c.soltar
        ? await adm.rpc("vigia_camera_vez_soltar", { p_id: c.id })
        : await adm.rpc("vigia_camera_vez_pegar", { p_id: c.id, p_nome: c.nome, p_prio: c.prio, p_seg: c.seg ?? 90 });
      return json(error ? { ok: false, erro: "Não consegui falar com o revezamento da vigia." } : { ok: true, ...(data as Json) });
    }
    if (tipo === "vigia_camera_alarme") {   // quem vigia grava o alarme de pessoa para o app do S20 pegar pela nuvem (v110)
      const { data, error } = await adm.rpc("vigia_camera_alarme_gravar", { p_camera: c.camera, p_texto: String(c.texto).trim() });
      return json(error || !data ? { ok: false, erro: "Não consegui gravar o alarme." } : { ok: true, id: data });
    }
    if (tipo === "vigia_camera_aviso") {   // alarme da vigia pelo WhatsApp da oficina, só para o telefone de alertas (v106); sai também fora do horário
      let arquivo: Json | null = null, path = "";
      if (typeof c.pdf_b64 === "string" && c.pdf_b64) {
        let bytes: Uint8Array;
        try { bytes = Uint8Array.from(atob(String(c.pdf_b64).replace(/\s+/g, "")), (ch) => ch.charCodeAt(0)); } catch { return json({ ok: false, erro: "pdf_b64 inválido." }, 400); }
        if (bytes.length < 200 || bytes.length > 1_500_000 || String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") return json({ ok: false, erro: "Só PDF de até 1,5 MB." }, 400);
        const agora = new Date();
        path = agora.getUTCFullYear() + "/" + String(agora.getUTCMonth() + 1).padStart(2, "0") + "/" + crypto.randomUUID() + ".pdf";
        const nome = String(c.nome || "vigia-fotos").replace(/\.pdf$/i, "").slice(0, 50) + ".pdf";
        const { error } = await adm.storage.from("whatsapp-envio").upload(path, bytes, { contentType: "application/pdf", upsert: false });
        if (error) { path = ""; } else arquivo = { path, nome, tipo: "application/pdf", bytes: bytes.length, origem: "vigia" };
      }
      const { data, error } = await adm.rpc("vigia_camera_alerta_na_fila", { p_texto: String(c.texto).trim(), p_arquivo: arquivo });
      if (error || !data) {
        if (path) await adm.storage.from("whatsapp-envio").remove([path]).catch(() => {});
        return json({ ok: false, erro: "Não consegui pôr o aviso na fila do WhatsApp." });
      }
      return json({ ok: true, fila_id: data, com_pdf: !!arquivo });
    }
    if (tipo === "zap_pessoal") return json(await zapPessoal(c, { adm, admin: () => sessaoAdmin(adm), enviosLigados: !!injetar.chamarEnvio || Deno.env.get("JARVIS_ENVIOS_LIGADO") === "1" }));
    if (tipo === "email_conectar") {   // só o endereço de login da caixa pessoal (conta 2, só leitura); a autorização é do Danilo, na Microsoft
      const { data, error } = await bancoEnvio(await sessaoAdmin(adm)).functions.invoke("email", { body: { acao: "conectar", conta: 2 } });
      if (error || !data?.url) return json({ ok: false, erro: "Não consegui preparar a conexão da caixa pessoal." });
      return json({ ok: true, url: data.url, validade_min: data.validade_min });
    }
    if (tipo === "email_buscar") {   // só leitura: a ferramenta email_buscar do conector, com a sessão interna de administrador (igual aos envios)
      const args = { dias: c.dias ?? 2, limite: c.limite ?? 50, incluir: c.incluir ?? "importantes", conta: c.conta ?? 1 };
      const r = injetar.chamarEnvio
        ? await injetar.chamarEnvio("email_buscar", args)
        : await chamarFerramenta(bancoEnvio(await sessaoAdmin(adm)), "email_buscar", args, ["email_buscar"]);
      return json(r.ok ? { ok: true, ...(r.dados || {}) } : { ok: false, erro: r.erro || "Falha ao ler o e-mail." });
    }
    if (tipo === "preparar_envio" || tipo === "aprovar_envio" || tipo === "enviar") {
      // Os envios só ligam com o segredo JARVIS_ENVIOS_LIGADO=1 (depois que a tela do botão "Enviar" estiver pronta e testada).
      if (!injetar.chamarEnvio && Deno.env.get("JARVIS_ENVIOS_LIGADO") !== "1") return json({ ok: false, erro: "Os envios do Jarvis ainda estão desligados." }, 403);
      const limite = Number(Deno.env.get("JARVIS_ENVIOS_DIA") || 20);
      const de = { adm, limiteDia: limite > 0 ? Math.floor(limite) : 20, chamar: injetar.chamarEnvio || chamarEnvioDoConector(adm) };
      return json(tipo === "preparar_envio" ? await prepararEnvio(c, de) : tipo === "aprovar_envio" ? await aprovarEnvio(c, de) : await enviar(c, de));
    }
    if (tipo === "agendar") return json(await agendar(c, d));
    if (tipo === "orcamento_buscar") return json(await orcamentoBuscar(c, d));
    if (tipo === "orcamento_salvar") return json(await orcamentoSalvar(c, d));
    if (tipo === "os_abrir") return json(await osAbrir(c, d));
    if (tipo === "os_lancar") return json(await osLancar(c, d));
    if (tipo === "os_tecnico") return json(await osTecnico(c, d));
    if (tipo === "os_custo") return json(await osCusto(c, d));
    if (tipo === "os_receber") return json(await osReceber(c, d));
    if (tipo === "recibo_cancelar") return json(await reciboCancelar(c, d));
    if (tipo === "os_cancelar") return json(await osCancelar(c, d));
    if (tipo === "os_tirar_itens") return json(await osTirarItens(c, d));
    if (tipo === "whatsapp_situacao") return json(await whatsappSituacao(c, d));
    if (tipo === "cadastro") return json(await cadastro(c, d));
    return json(await minhasGravacoes(c, d));
  } catch (e) {
    if (e instanceof Proibido) return json({ ok: false, erro: e.message }, 403);
    if (e instanceof PedidoRuim || e instanceof placa.ErroUso || e instanceof cpf.ErroUso) return json({ ok: false, erro: (e as Error).message }, 400);
    if (e instanceof placa.Desligada) return json({ ok: false, desligada: true, erro: e.message }, 200);
    console.error("jarvis-consulta", c.acao, (e as Error).message);   // sem placa, CPF nem chave no registro
    return json({ ok: false, erro: (e as Error).message || "Falha na consulta." }, 200);
  }
}

if (import.meta.main) Deno.serve((req) => atender(req));
