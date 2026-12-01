// Teste do motor do WhatsApp (motor-zap/motor.js) sem rede: banco e WhatsApp simulados.
// Rodar: (cd motor-zap && npm ci) && node teste/teste_motor.js
import { criarMotor, vinculado, lerConfig } from "../motor-zap/motor.js";
import { paraGuardar, grupoParaGuardar, variacoes, jidParaEnvio, enviarTexto, midiaParaBaixar, pdfConfere, chaveTel, participantesDoGrupo, grupoLiberado, grupoIgualAoEscolhido, listarGrupos, conferirGrupoAgora } from "../motor-zap/whats.js";
import { readFileSync } from "node:fs";
import { DisconnectReason } from "../motor-zap/node_modules/baileys/lib/index.js";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ok = [], falhas = [];
const confere = (n, c, x = "") => (c ? ok : falhas).push(n + (x ? ` (${x})` : ""));
const CHAVE = "dtm_" + "a".repeat(64);

// ---------- banco simulado com as mesmas regras do v24 ----------
function banco() {
  const b = { sessao: new Map(), con: { situacao: "conectado", numero: "", dono: "", dono_id: null, dono_ate: 0, pedido: null, detalhe: "" },
    chamadas: [], pdfs: {}, fora: false, chaveValida: CHAVE, agora: 1e6, sessaoEm: 0, fila: [], resultados: [], intervalos: false, proximo: 0, msgs: [], entregas: [], midias: [], semV28: false, zapFalha: 0, robo: [], emailFalha: false };
  const erro = (msg, code) => ({ ok: false, status: 400, text: async () => JSON.stringify({ message: msg, code }) });
  const resp = (v) => ({ ok: true, status: 200, text: async () => (v === undefined ? "" : JSON.stringify(v)) });
  b.buscar = async (url, op) => {
    if (url.endsWith("/functions/v1/zap")) { // v32: mídia recebida (função zap, com a chave do motor no cabeçalho)
      const a = JSON.parse(op.body); b.chamadas.push("zap:" + a.acao);
      if (op.headers.apikey !== "pub" || op.headers["x-dtcar-motor"] !== b.chaveValida) return { ok: false, status: 401, text: async () => '{"erro":"chave"}' };
      if (b.zapFalha > 0) { b.zapFalha--; return { ok: false, status: 500, text: async () => '{"erro":"falhou"}' }; }
      if (a.acao === "arquivo") { // v34: link temporário do PDF, só da mensagem "enviando"
        const f = b.fila.find((x) => x.id === a.fila_id);
        if (!f || f.status !== "enviando" || !f.arquivo) return { ok: false, status: 403, text: async () => '{"erro":"não está sendo enviada"}' };
        return resp({ url: "https://pasta.teste/" + f.arquivo.path, nome: f.arquivo.nome, tipo: "application/pdf", bytes: f.arquivo.bytes });
      }
      b.midias.push(a); return resp({ ok: true });
    }
    if (url.endsWith("/functions/v1/email")) { // v64: pulso do robô do e-mail (mesma chave do motor)
      const a = JSON.parse(op.body); b.chamadas.push("email:" + a.acao);
      if (op.headers.apikey !== "pub" || op.headers["x-dtcar-motor"] !== b.chaveValida) return { ok: false, status: 401, text: async () => '{"erro":"chave"}' };
      if (b.emailFalha) return { ok: false, status: 502, text: async () => '{"erro":"e-mail não conectado"}' };
      b.robo.push(a); return resp({ origem: "motor", olhados: 2, novos: 1, avisados: 1, pendencias: 1 });
    }
    if (url.startsWith("https://pasta.teste/")) { // v34: download do PDF pelo link temporário
      b.chamadas.push("pdf"); const x = b.pdfs[url.slice(20)];
      return x ? { ok: true, status: 200, arrayBuffer: async () => x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) } : { ok: false, status: 404 };
    }
    const nome = url.split("/rpc/")[1]; const a = JSON.parse(op.body); b.chamadas.push(nome);
    if (op.headers.apikey !== "pub" || op.headers.authorization) return erro("cabeçalho errado");
    if (b.fora) throw new TypeError("fetch failed");
    if (a.p_chave !== b.chaveValida) return erro("Chave do motor inválida ou revogada.", "28000");
    const comVez = () => b.con.dono === "android" && b.con.dono_id === a.p_id && b.con.dono_ate > b.agora;
    if (nome === "whatsapp_motor_pulso") {
      b.info = a.p_info;
      const c = b.sessao.has("creds") ? JSON.parse(b.sessao.get("creds")) : null;
      const vinculado = !!(c && ((c.me && c.me.id) || c.registered));
      if (!vinculado) { if (b.con.dono_id === a.p_id) b.con.dono_ate = 0; return resp({ vez: false, vinculado, dono: b.con.dono }); }
      const continua = b.con.dono === "android" && b.con.dono_id === a.p_id && b.con.dono_ate > b.agora;
      const vez = !b.con.dono_ate || b.con.dono_ate < b.agora || b.con.dono_id === a.p_id;
      if (vez) Object.assign(b.con, { dono: "android", dono_id: a.p_id, dono_ate: b.agora + 90000 });
      return resp({ vez, continua: vez && continua, sessao_em: new Date(b.sessaoEm).toISOString(), vinculado, pedido: vez ? b.con.pedido : null, dono: b.con.dono, situacao: b.con.situacao });
    }
    if (nome === "whatsapp_motor_avisos") { b.avisosPedidos = (b.avisosPedidos || 0) + 1; return resp(0); }
    if (nome === "whatsapp_motor_mensagens") { for (const x of a.p_msgs) if (!b.msgs.some((y) => y.msg_id === x.msg_id)) b.msgs.push(x); return resp(a.p_msgs.length); }
    if (nome === "whatsapp_motor_grupos_ler") { if (b.semV68) return erro("Could not find the function public.whatsapp_motor_grupos_ler", "PGRST202"); return resp(b.gruposLer || []); }
    if (nome === "whatsapp_motor_grupo_mensagens") { b.grupoMsgs = b.grupoMsgs || []; if (b.grupoForaDoAr) return { ok: false, status: 503, text: async () => "{}" }; for (const x of a.p_msgs) if (!b.grupoMsgs.some((y) => y.msg_id === x.msg_id)) b.grupoMsgs.push(x); return resp(a.p_msgs.length); }
    if (nome === "whatsapp_motor_entrega") { if (b.semV28) return erro("Could not find the function public.whatsapp_motor_entrega", "PGRST202"); b.entregas.push(...a.p_lista); return resp(a.p_lista.length); }
    if (nome === "whatsapp_motor_resultado") {
      b.resultados.push(a); const f = b.fila.find((x) => x.id === a.p_fila_id); if (f) f.status = a.p_ok ? "enviada" : "erro";
      // b.intervalos (v38): o banco marca o intervalo — 3 s se a próxima é do mesmo número (pacote), senão o normal
      if (b.intervalos && f) { const p = b.fila.find((x) => x.status === "pendente"); b.proximo = b.agora + (a.p_ok && p && p.telefone === f.telefone ? 3000 : 40000); }
      return resp();
    }
    if (nome === "whatsapp_motor_soltar") { if (b.con.dono_id === a.p_id) b.con.dono_ate = 0; return resp(); }
    if (!comVez()) return erro("O motor não está com a vez da conexão.", "55000");
    if (nome === "whatsapp_motor_proxima" && b.proximo > b.agora) return resp({ motivo: "intervalo", proximo_envio: new Date(b.proximo).toISOString() });
    if (nome === "whatsapp_motor_proxima") { const f = b.fila.find((x) => x.status === "pendente"); if (!f) return resp({ motivo: "fila vazia" }); f.status = "enviando"; return resp({ mensagem: { id: f.id, telefone: f.telefone, texto: f.texto, arquivo: f.arquivo || null } }); }
    if (nome === "whatsapp_motor_ler") return resp(Object.fromEntries(a.p_chaves.filter((k) => b.sessao.has(k)).map((k) => [k, JSON.parse(b.sessao.get(k))])));
    if (nome === "whatsapp_motor_gravar") { for (const k in a.p_poe) b.sessao.set(k, JSON.stringify(a.p_poe[k])); for (const k of a.p_tira) b.sessao.delete(k); b.sessaoEm = b.agora; return resp(new Date(b.agora).toISOString()); }
    if (nome === "whatsapp_motor_apagar_sessao") { b.sessao.clear(); if (a.p_detalhe != null) Object.assign(b.con, { situacao: "desligado", numero: "", pedido: null, detalhe: a.p_detalhe }); return resp(); }
    if (nome === "whatsapp_motor_situacao") {
      Object.assign(b.con, { situacao: a.p_situacao, detalhe: a.p_detalhe }); if (a.p_numero != null) b.con.numero = a.p_numero;
      if (a.p_limpar_pedido) b.con.pedido = null; return resp();
    }
    return erro("função desconhecida " + nome);
  };
  return b;
}

// ---------- WhatsApp simulado ----------
function fabrica() {
  const f = { sockets: [] };
  f.criar = (opcoes) => {
    const ouvintes = {};
    const s = { opcoes, fechado: false, saiu: false, user: { id: "5527992470140:7@s.whatsapp.net" },
      ev: { on: (n, fn) => { (ouvintes[n] ||= []).push(fn); } },
      emitir: async (n, v) => { for (const fn of ouvintes[n] || []) await fn(v); },
      end: () => { s.fechado = true; }, logout: async () => { s.saiu = true; },
      enviadas: [], presencas: [], semWhats: new Set(), so8: new Set(),
      onWhatsApp: async (n) => [{ exists: !s.semWhats.has(n) && !(s.so8.has(n.slice(0, 4) + "9" + n.slice(4)) === false && s.so8.size && !s.so8.has(n)), jid: n + "@s.whatsapp.net" }],
      presenceSubscribe: async () => {}, sendPresenceUpdate: async (p, j) => { s.presencas.push(p); },
      sendMessage: async (jid, c) => { if (s.falhaEnvio || (c.document && s.falhaDoc)) throw new Error("sem rede");
        s.enviadas.push({ jid, texto: c.text, doc: c.document ? { nome: c.fileName, tipo: c.mimetype, n: c.document.length } : null }); return { key: { id: "M" + s.enviadas.length } }; } };
    f.sockets.push(s); return s;
  };
  return f;
}
const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const silencioso = { log() {}, error() {} };
const fechamento = (codigo) => ({ connection: "close", lastDisconnect: { error: Object.assign(new Error("caiu " + codigo), { output: { statusCode: codigo } }) } });

function novo(b, f, extra = {}) {
  return criarMotor({ config: { url: "https://x.supabase.co", publica: "pub", chave: CHAVE, aparelho: "Galaxy A15" }, buscar: (u, o) => b.buscar(u, o), criarSocket: f.criar, saida: silencioso, agora: () => b.agora, esperasGravar: [0, 0, 0], esperarDigitando: async () => {}, versaoWa: async () => [2, 3000, 1], ...extra });
}
// sessão vinculada pelo QR (só creds.me), com bytes no formato do conversor da biblioteca
function sessaoVinculada(b) {
  b.sessao.set("creds", JSON.stringify({ me: { id: "5527992470140:7@s.whatsapp.net" }, registered: false,
    noiseKey: { private: { type: "Buffer", data: "AQID" }, public: { type: "Buffer", data: "BAUG" } }, signedIdentityKey: { private: { type: "Buffer", data: "AQID" }, public: { type: "Buffer", data: "BAUG" } },
    signedPreKey: { keyPair: { private: { type: "Buffer", data: "AQID" }, public: { type: "Buffer", data: "BAUG" } }, signature: { type: "Buffer", data: "AQID" }, keyId: 1 },
    registrationId: 1, advSecretKey: "x", processedHistoryMessages: [], nextPreKeyId: 1, firstUnuploadedPreKeyId: 1, accountSyncCounter: 0, accountSettings: { unarchiveChats: false } }));
}

// 1) conecta, grava situação, sessão vai e volta com bytes
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.pulso(); await espera();
  confere("pulso pega a vez e abre a conexão", f.sockets.length === 1 && b.con.dono === "android");
  const s = f.sockets[0];
  confere("não fica 'online' (o celular continua recebendo notificação)", s.opcoes.markOnlineOnConnect === false && s.opcoes.syncFullHistory === false);
  confere("credenciais carregadas com bytes", Buffer.isBuffer(s.opcoes.auth.creds.noiseKey.public) && s.opcoes.auth.creds.noiseKey.public.toString("hex") === "040506");
  await s.emitir("connection.update", { connection: "open" }); await espera();
  confere("aberto: situação conectado com o número", b.con.situacao === "conectado" && b.con.numero === "5527992470140" && m.st.aberto);
  await s.opcoes.auth.keys.set({ session: { "abc": Buffer.from([9, 8, 7]) }, "pre-key": { "1": null } }); await espera();
  confere("chave gravada no banco no formato do conversor", JSON.parse(b.sessao.get("k:session:abc")).type === "Buffer");
  s.opcoes.auth.creds.me.name = "DTCar"; await s.emitir("creds.update", {}); await espera();
  confere("creds.update grava as credenciais", JSON.parse(b.sessao.get("creds")).me.name === "DTCar");
  await s.emitir("messages.upsert", { type: "notify", messages: [{ key: { fromMe: false } }, { key: { fromMe: true } }, { key: { fromMe: false } }] });
  await s.emitir("messages.upsert", { type: "append", messages: [{ key: { fromMe: false } }] });
  await m.pulso();
  confere("conta só as recebidas novas e manda no pulso", b.info.recebidas === 2 && b.info.conectado === true && b.info.aparelho === "Galaxy A15", JSON.stringify(b.info));
  await m.pulso(); confere("pulso com conexão aberta não abre outra", f.sockets.length === 1);

  // perde a vez (ex.: revogaram e o zap pegou): fecha
  Object.assign(b.con, { dono: "supabase", dono_id: "z", dono_ate: b.agora + 60000 });
  await m.pulso();
  confere("perdeu a vez: fecha a conexão", s.fechado && !m.st.sock);

  // vez de volta + pedido de desconectar
  b.con.dono_ate = 0; await m.pulso(); await espera(); const s2 = f.sockets[1];
  await s2.emitir("connection.update", { connection: "open" }); await espera();
  b.con.pedido = "desconectar"; await m.pulso(); await espera();
  confere("pedido de desconectar: logout, sessão apagada, pedido limpo", s2.saiu && b.sessao.size === 0 && b.con.situacao === "desligado" && b.con.pedido === null);
  b.agora += 120000; await m.pulso();
  confere("sem sessão: não pega a vez nem abre conexão", f.sockets.length === 2 && m.st.semVinculo && b.con.dono_ate === 0);
  await m.encerrar(); confere("encerrar solta a vez", b.chamadas.at(-1) === "whatsapp_motor_soltar" && b.con.dono_ate === 0);
}

// 1b) pedido de desconectar com falha ao apagar a sessão: mantém o pedido e tenta de novo, sem reconectar
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.pulso(); await espera(); await f.sockets[0].emitir("connection.update", { connection: "open" }); await espera();
  b.con.pedido = "desconectar"; const original = b.buscar;
  b.buscar = async (url, op) => (url.endsWith("whatsapp_motor_apagar_sessao") ? { ok: false, status: 503, text: async () => '{"message":"indisponível"}' } : original(url, op));
  await m.pulso(); await espera();
  confere("falha ao apagar: pedido mantido e sessão continua no banco", b.con.pedido === "desconectar" && b.sessao.has("creds") && b.con.situacao !== "desligado");
  b.agora += 61000; await m.pulso(); await espera();
  confere("falha ao apagar: não reabre a sessão", f.sockets.length === 1);
  b.buscar = original; await m.pulso(); await espera();
  confere("apagar voltou: sessão apagada e pedido limpo", !b.sessao.has("creds") && b.con.pedido === null && b.con.situacao === "desligado");
}

// 1c) gravação da sessão recusada: a mudança fica pendente, a biblioteca recebe o erro, e o sinal manda de novo
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.pulso(); await espera(); const s = f.sockets[0]; await s.emitir("connection.update", { connection: "open" }); await espera();
  const original = b.buscar;
  b.buscar = async (url, op) => (url.endsWith("whatsapp_motor_gravar") ? { ok: false, status: 503, text: async () => '{"message":"indisponível"}' } : original(url, op));
  let erro = null; try { await s.opcoes.auth.keys.set({ session: { "xyz": Buffer.from([1, 2]) } }); } catch (e) { erro = e; }
  confere("gravação recusada: a biblioteca recebe o erro", !!erro && m.pendentes.size === 1 && !b.sessao.has("k:session:xyz"));
  const lido = await s.opcoes.auth.keys.get("session", ["xyz"]);
  confere("gravação recusada: leitura usa a mudança pendente", Buffer.isBuffer(lido.xyz) && lido.xyz[1] === 2);
  await m.pulso(); confere("banco ainda recusando: continua pendente", m.pendentes.size === 1);
  b.buscar = original; await m.pulso();
  confere("banco voltou: o sinal grava a pendente", m.pendentes.size === 0 && JSON.parse(b.sessao.get("k:session:xyz")).type === "Buffer");
  // pendente quando a vez passa para o Supabase: descarta (não sobrescreve a sessão que ele avançou)
  b.buscar = async (url, op) => (url.endsWith("whatsapp_motor_gravar") ? { ok: false, status: 503, text: async () => "{}" } : original(url, op));
  try { await s.opcoes.auth.keys.set({ session: { "abc": Buffer.from([3]) } }); } catch (_) { /* esperado */ }
  b.buscar = original; Object.assign(b.con, { dono: "supabase", dono_id: "z", dono_ate: b.agora + 60000 }); await m.pulso();
  confere("vez passou para o Supabase: descarta as pendentes", m.pendentes.size === 0 && !b.sessao.has("k:session:abc"));
}

// 1d) vez interrompida e retomada: pendentes só vão se ninguém mexeu na sessão no meio
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.pulso(); await espera(); const s = f.sockets[0]; await s.emitir("connection.update", { connection: "open" }); await espera();
  await s.opcoes.auth.keys.set({ session: { "ok1": Buffer.from([1]) } }); // gravação normal: guarda a hora do banco
  const original = b.buscar;
  b.buscar = async (url, op) => (url.endsWith("whatsapp_motor_gravar") ? { ok: false, status: 503, text: async () => "{}" } : original(url, op));
  try { await s.opcoes.auth.keys.set({ session: { "velha": Buffer.from([7]) } }); } catch (_) { /* esperado */ }
  b.buscar = original;
  // a vez venceu; o zap assumiu, gravou a sessão e soltou antes do próximo sinal do motor
  b.agora += 100000; b.sessao.set("k:session:velha", JSON.stringify({ type: "Buffer", data: "CQ==" })); b.sessaoEm = b.agora; b.con.dono_ate = 0;
  await m.pulso();
  confere("vez retomada depois que o zap mexeu: descarta pendentes antigas", m.pendentes.size === 0 && JSON.parse(b.sessao.get("k:session:velha")).data === "CQ==");
  // sem ninguém mexer no meio: a pendente vai
  b.buscar = async (url, op) => (url.endsWith("whatsapp_motor_gravar") ? { ok: false, status: 503, text: async () => "{}" } : original(url, op));
  await m.pulso(); await espera(); const s2 = f.sockets.at(-1); await s2.emitir("connection.update", { connection: "open" }); await espera();
  try { await s2.opcoes.auth.keys.set({ session: { "nova": Buffer.from([5]) } }); } catch (_) { /* esperado */ }
  b.buscar = original; b.agora += 100000; b.con.dono_ate = 0; await m.pulso();
  confere("vez retomada sem ninguém mexer: grava a pendente", m.pendentes.size === 0 && b.sessao.has("k:session:nova"));
  await m.encerrar();
}

// 1e) a guarda venceu enquanto carregava a sessão: não abre a conexão
{
  const b = banco(), f = fabrica(); sessaoVinculada(b);
  const timers = []; const relogio = { iniciar: (fn, ms) => { const t = { fn, ms, ativo: true }; timers.push(t); return t; }, parar: (t) => { t.ativo = false; } };
  const original = b.buscar;
  b.buscar = async (url, op) => { if (url.endsWith("whatsapp_motor_ler")) { const t = timers.find((x) => x.ativo); if (t) { t.ativo = false; t.fn(); } } return original(url, op); };
  const m = novo(b, f, { relogio });
  await m.pulso(); await espera();
  confere("guarda venceu durante o carregamento: não abre a conexão", f.sockets.length === 0 && !m.st.sock && !m.st.conectando);
  b.buscar = original; await m.pulso(); await espera();
  confere("próximo sinal confirma a vez: abre", f.sockets.length === 1);
  await m.encerrar();
}

// 1f) fila (v25): envia uma por sinal, com "digitando", grava o resultado; número sem WhatsApp vira erro
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  b.fila.push({ id: 1, telefone: "5527999112233", texto: "Seu carro está pronto", status: "pendente" }, { id: 2, telefone: "5527988887777", texto: "Orçamento", status: "pendente" });
  await m.pulso(); await espera(); const s = f.sockets[0]; s.semWhats.add("5527988887777"); s.semWhats.add("552788887777");
  await m.pulso(); confere("fila: sem conexão aberta não envia", s.enviadas.length === 0 && b.fila[0].status === "pendente");
  await s.emitir("connection.update", { connection: "open" }); await espera();
  await m.pulso();
  confere("fila: envia a primeira com digitando", s.enviadas.length === 1 && s.enviadas[0].jid === "5527999112233@s.whatsapp.net" && s.presencas.includes("composing") && s.presencas.includes("paused"));
  confere("fila: resultado gravado com o id da mensagem", b.resultados[0].p_ok === true && b.resultados[0].p_msg_id === "M1" && b.fila[0].status === "enviada");
  await m.pulso();
  confere("fila: número sem WhatsApp vira erro", s.enviadas.length === 1 && b.resultados[1].p_ok === false && /sem WhatsApp/.test(b.resultados[1].p_erro));
  b.fila.push({ id: 3, telefone: "5527999112233", texto: "x", status: "pendente" }); s.falhaEnvio = true; await m.pulso();
  confere("fila: falha ao enviar vira erro (não repete sozinha)", b.resultados[2].p_ok === false && /Falha ao enviar/.test(b.resultados[2].p_erro));
  // resultado não gravado (banco fora na hora): tenta de novo no próximo sinal
  s.falhaEnvio = false; b.fila.push({ id: 4, telefone: "5527999112233", texto: "y", status: "pendente" });
  const original = b.buscar; b.buscar = async (url, op) => (url.endsWith("whatsapp_motor_resultado") ? { ok: false, status: 503, text: async () => "{}" } : original(url, op));
  await m.pulso(); confere("fila: resultado não gravado fica guardado", m.st.resultados.length === 1);
  b.fila.push({ id: 5, telefone: "5527999112233", texto: "z", status: "pendente" }); const antes = s.enviadas.length; await m.pulso();
  confere("fila: com resultado pendente não envia outra", s.enviadas.length === antes && b.fila.find((x) => x.id === 5).status === "pendente");
  b.buscar = original; await m.pulso(); confere("fila: resultado guardado vai no próximo sinal (e a seguinte sai)", m.st.resultados.length === 0 && b.resultados.some((x) => x.p_fila_id === 4) && b.fila.find((x) => x.id === 5).status === "enviada");
  // recebidas: guarda as individuais, ignora grupo
  await s.emitir("messages.upsert", { type: "notify", messages: [
    { key: { id: "R1", remoteJid: "5527999112233@s.whatsapp.net" }, pushName: "Cliente", messageTimestamp: 1793736000, message: { conversation: "Obrigado!" } },
    { key: { id: "G1", remoteJid: "1203@g.us" }, message: { conversation: "grupo" } }] });
  await espera();
  confere("recebidas: guarda a individual e ignora grupo", b.msgs.length === 1 && b.msgs[0].texto === "Obrigado!" && b.msgs[0].telefone === "5527999112233");
  confere("recebidas: depois de gravar, pede o tratamento dos avisos (v36)", b.avisosPedidos >= 1, b.avisosPedidos);
  b.buscar = async (url, op) => (url.endsWith("whatsapp_motor_mensagens") ? { ok: false, status: 503, text: async () => "{}" } : original(url, op));
  await s.emitir("messages.upsert", { type: "notify", messages: [{ key: { id: "R2", remoteJid: "5527999112233@s.whatsapp.net" }, message: { conversation: "Outra" } }] }); await espera();
  confere("recebidas: banco fora, ficam aqui", m.st.aGuardar.length === 1);
  b.fila.push({ id: 6, telefone: "5527999112233", texto: "w", status: "pendente" }); const env = s.enviadas.length; await m.pulso();
  confere("recebidas não gravadas (pode ter PARAR): não envia", s.enviadas.length === env && b.fila.find((x) => x.id === 6).status === "pendente");
  b.buscar = original; await m.pulso(); await espera();
  confere("recebidas: vão no próximo sinal", m.st.aGuardar.length === 0 && b.msgs.some((x) => x.msg_id === "R2"));
  await m.encerrar();
}

// 1f2) v68 (motor 3.9): mensagens do grupo escolhido na tela são guardadas; qualquer outro grupo é ignorado
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  b.gruposLer = [{ apelido: "servicos", jid: "120363000000000002@g.us" }];
  await m.pulso(); await espera(); const s = f.sockets[0]; await s.emitir("connection.update", { connection: "open" }); await espera();
  await m.pulso(); await espera(); // o sinal renova a lista de grupos a ouvir
  confere("grupo: motor pediu a lista de grupos escolhidos", m.st.gruposOuvidos.length === 1 && m.st.gruposOuvidos[0].jid === "120363000000000002@g.us", JSON.stringify(m.st.gruposOuvidos));
  await s.emitir("messages.upsert", { type: "notify", messages: [
    { key: { id: "GA1", remoteJid: "120363000000000002@g.us", participant: "5527999674855@s.whatsapp.net" }, pushName: "Tiago", messageTimestamp: 1793736000, message: { conversation: "Agendamento placa ABC1D23 sexta" } },
    { key: { id: "GB1", remoteJid: "120363000000000009@g.us", participant: "5527911112222@s.whatsapp.net" }, message: { conversation: "outro grupo" } },
    { key: { id: "RI1", remoteJid: "5527999112233@s.whatsapp.net" }, message: { conversation: "individual" } }] });
  await espera();
  confere("grupo: guarda a do grupo escolhido, com quem escreveu", (b.grupoMsgs || []).length === 1 && b.grupoMsgs[0].msg_id === "GA1" && b.grupoMsgs[0].remetente_tel === "5527999674855" && b.grupoMsgs[0].remetente_nome === "Tiago", JSON.stringify(b.grupoMsgs));
  confere("grupo: outro grupo não é guardado nem vai ao banco", !(b.grupoMsgs || []).some((x) => x.msg_id === "GB1"));
  confere("grupo: a individual continua indo só para as conversas de cliente", b.msgs.length === 1 && b.msgs[0].msg_id === "RI1" && !(b.grupoMsgs || []).some((x) => x.msg_id === "RI1"));
  // minha própria mensagem no grupo (fromMe)
  await s.emitir("messages.upsert", { type: "notify", messages: [{ key: { id: "GA2", remoteJid: "120363000000000002@g.us", fromMe: true }, message: { conversation: "Resumo do agendamento" } }] }); await espera();
  confere("grupo: mensagem da oficina no grupo também é guardada (de_mim)", b.grupoMsgs.some((x) => x.msg_id === "GA2" && x.de_mim === true));
  // banco fora: fica aqui e vai no próximo sinal
  b.grupoForaDoAr = true;
  await s.emitir("messages.upsert", { type: "notify", messages: [{ key: { id: "GA3", remoteJid: "120363000000000002@g.us", participant: "5527999674855@s.whatsapp.net" }, message: { conversation: "Contato do cliente" } }] }); await espera();
  confere("grupo: banco fora, a mensagem fica guardada no motor", m.st.aGuardarGrupo.length === 1 && !b.grupoMsgs.some((x) => x.msg_id === "GA3"));
  b.grupoForaDoAr = false; await m.pulso(); await espera();
  confere("grupo: vai no próximo sinal", m.st.aGuardarGrupo.length === 0 && b.grupoMsgs.some((x) => x.msg_id === "GA3"));
  await m.encerrar();
}
{ // sem o v68 no banco: nenhum grupo é ouvido e o motor segue normal
  const b = banco(), f = fabrica(); sessaoVinculada(b); b.semV68 = true; const m = novo(b, f);
  await m.pulso(); await espera(); const s = f.sockets[0]; await s.emitir("connection.update", { connection: "open" }); await espera(); await m.pulso(); await espera();
  await s.emitir("messages.upsert", { type: "notify", messages: [{ key: { id: "GZ1", remoteJid: "120363000000000002@g.us" }, message: { conversation: "oi" } }] }); await espera();
  confere("grupo: sem o v68 no banco não ouve grupo nenhum", m.st.gruposOuvidos.length === 0 && m.st.aGuardarGrupo.length === 0);
  await m.encerrar();
}

// 1g) v38 (motor 3.4): pacote — mensagens seguidas para o mesmo número saem no mesmo sinal; outro número espera o intervalo
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); b.intervalos = true; const esperas = [];
  const m = novo(b, f, { esperarPacote: async (ms) => { esperas.push(ms); b.agora += ms; } });
  const tel = "5527997976646";
  b.fila.push({ id: 1, telefone: tel, texto: "O.S. 1897", status: "pendente" }, { id: 2, telefone: tel, texto: "NF-e 21", status: "pendente" },
              { id: 3, telefone: tel, texto: "NFS-e 134", status: "pendente" }, { id: 4, telefone: "5527988887777", texto: "Outro cliente", status: "pendente" });
  await m.pulso(); await espera(); const s = f.sockets[0];
  await s.emitir("connection.update", { connection: "open" }); await espera(); await m.pulso();
  confere("pacote: as 3 do mesmo número saem no mesmo sinal, na ordem", s.enviadas.map((x) => x.texto).join("|") === "O.S. 1897|NF-e 21|NFS-e 134", JSON.stringify(s.enviadas.map((x) => x.texto)));
  confere("pacote: espera só o intervalo curto entre elas", esperas.length === 2 && esperas.every((x) => x <= 5000), JSON.stringify(esperas));
  confere("pacote: outro número não sai junto (intervalo normal)", b.fila.find((x) => x.id === 4).status === "pendente");
  await m.pulso(); confere("pacote: outro número continua esperando no sinal seguinte", b.fila.find((x) => x.id === 4).status === "pendente");
  b.agora += 41000; await m.pulso(); confere("pacote: depois do intervalo, sai o outro número", b.fila.find((x) => x.id === 4).status === "enviada");
  // falha no meio: para o pacote (o banco marca o intervalo normal)
  b.fila.push({ id: 5, telefone: tel, texto: "a", status: "pendente" }, { id: 6, telefone: tel, texto: "b", status: "pendente" });
  b.agora += 41000; s.falhaEnvio = true; const antes = s.enviadas.length; await m.pulso(); s.falhaEnvio = false;
  confere("pacote: falha no meio não emenda a seguinte", b.fila.find((x) => x.id === 6).status === "pendente" && s.enviadas.length === antes);
  // sinal antigo (perto de vencer a vez): não começa outra mensagem do pacote
  b.agora += 41000; b.fila.find((x) => x.id === 6).status = "cancelada"; b.fila.push({ id: 7, telefone: tel, texto: "c", status: "pendente" }, { id: 8, telefone: tel, texto: "d", status: "pendente" });
  const m2esperas = esperas.length; const velho = m.st.ultimoPulsoOk;
  const orig = b.buscar; b.buscar = async (u, o) => { const r = await orig(u, o); if (u.endsWith("whatsapp_motor_resultado")) b.agora += 25000; return r; };
  await m.pulso(); b.buscar = orig;
  confere("pacote: passou do tempo do sinal, a seguinte fica para o próximo sinal", b.fila.find((x) => x.id === 7).status === "enviada" && b.fila.find((x) => x.id === 8).status === "pendente" && esperas.length === m2esperas, velho);
  b.agora += 1000; await m.pulso(); confere("pacote: o sinal seguinte continua o pacote", b.fila.find((x) => x.id === 8).status === "enviada");
  // a espera curta atravessa o prazo do sinal: não começa outro envio depois dela
  b.agora += 41000; b.fila.push({ id: 9, telefone: tel, texto: "e", status: "pendente" }, { id: 10, telefone: tel, texto: "f", status: "pendente" });
  const orig2 = b.buscar; b.buscar = async (u, o) => { if (u.endsWith("whatsapp_motor_resultado")) b.agora += 18000; return orig2(u, o); };
  const m3 = esperas.length; await m.pulso(); b.buscar = orig2;
  confere("pacote: espera que passa do prazo não emenda outro envio", b.fila.find((x) => x.id === 9).status === "enviada" && b.fila.find((x) => x.id === 10).status === "pendente" && esperas.length === m3 + 1, JSON.stringify(esperas.slice(m3)));
  await m.encerrar();
}

// 1h) v32: tiques das enviadas e mídia recebida (áudio para transcrever, foto para guardar)
{
  const b = banco(), f = fabrica(); sessaoVinculada(b);
  const baixados = []; let falhaBaixar = 0;
  const m = novo(b, f, { baixarMidia: async (msg) => { if (falhaBaixar > 0) { falhaBaixar--; throw new Error("sem rede"); } baixados.push(msg.key.id); return Buffer.from("ARQ-" + msg.key.id); } });
  await m.pulso(); await espera(); const s = f.sockets[0]; await s.emitir("connection.update", { connection: "open" }); await espera();
  await s.emitir("messages.update", [{ key: { id: "M1", fromMe: true }, update: { status: 3 } }, { key: { id: "M1", fromMe: true }, update: { status: 4 } },
    { key: { id: "X9", fromMe: false }, update: { status: 4 } }, { key: { id: "M2", fromMe: true }, update: { starred: true } }]);
  await m.pulso();
  confere("tiques: manda só os das enviadas pela oficina", b.entregas.length === 2 && b.entregas.every((x) => x.msg_id === "M1") && b.entregas[1].status === 4, JSON.stringify(b.entregas));
  confere("tiques: fila esvazia depois de gravar", m.st.entregas.length === 0);
  b.semV28 = true; await s.emitir("messages.update", [{ key: { id: "M3", fromMe: true }, update: { status: 3 } }]); await m.pulso();
  confere("tiques: sem o v32 no banco, descarta sem travar", m.st.entregas.length === 0 && m.st.semEntregaNoBanco);
  b.semV28 = false;
  await s.emitir("messages.upsert", { type: "notify", messages: [
    { key: { id: "AU1", remoteJid: "5527999112233@s.whatsapp.net" }, messageTimestamp: 1793736000, message: { audioMessage: { seconds: 12, mimetype: "audio/ogg; codecs=opus" } } },
    { key: { id: "FO1", remoteJid: "5527999112233@s.whatsapp.net" }, messageTimestamp: 1793736000, message: { imageMessage: { caption: "painel", mimetype: "image/jpeg" } } },
    { key: { id: "AU2", remoteJid: "5527999112233@s.whatsapp.net" }, messageTimestamp: 1793736000, message: { audioMessage: { seconds: 900 } } },
    { key: { id: "AU3", remoteJid: "5527999112233@s.whatsapp.net", fromMe: true }, messageTimestamp: 1793736000, message: { audioMessage: { seconds: 5 } } },
    { key: { id: "GR1", remoteJid: "1203@g.us" }, message: { audioMessage: { seconds: 5 } } }] });
  await espera();
  confere("mídia: guarda as mensagens antes de mandar a mídia", ["AU1", "FO1", "AU2"].every((id) => b.msgs.some((x) => x.msg_id === id)));
  await m.pulso(); await espera(50); await espera();
  confere("mídia: áudio e foto recebidos vão para a função zap; enviada pela oficina e grupo não", b.midias.length === 3 && !b.midias.some((x) => x.msg_id === "AU3" || x.msg_id === "GR1"), JSON.stringify(b.midias.map((x) => x.msg_id)));
  const au = b.midias.find((x) => x.msg_id === "AU1"), fo = b.midias.find((x) => x.msg_id === "FO1"), lg = b.midias.find((x) => x.msg_id === "AU2");
  confere("mídia: áudio vai em base64 com tipo e duração", au && au.acao === "midia" && au.tipo === "audio" && au.mime === "audio/ogg" && au.segundos === 12 && Buffer.from(au.base64, "base64").toString() === "ARQ-AU1");
  confere("mídia: foto vai como imagem", fo && fo.tipo === "imagem" && fo.mime === "image/jpeg" && !!fo.base64);
  confere("mídia: áudio longo não é baixado, só registra o motivo", lg && !lg.base64 && /longo/.test(lg.erro) && !baixados.includes("AU2"));
  // falha ao baixar: tenta de novo no próximo sinal; depois de 3, desiste e registra o erro
  falhaBaixar = 3;
  await s.emitir("messages.upsert", { type: "notify", messages: [{ key: { id: "AU4", remoteJid: "5527999112233@s.whatsapp.net" }, message: { audioMessage: { seconds: 3 } } }] }); await espera();
  await m.pulso(); await espera(50); confere("mídia: falha ao baixar fica para a próxima", m.st.midias.length === 1 && m.st.midias[0].tentativas === 1, JSON.stringify(m.st.midias.map((x) => [x.msg_id, x.tentativas])));
  await m.pulso(); await espera(50); await m.pulso(); await espera(50); await espera();
  const a4 = b.midias.find((x) => x.msg_id === "AU4");
  confere("mídia: depois de 3 falhas desiste e registra o erro", m.st.midias.length === 0 && a4 && /Não deu/.test(a4.erro) && m.st.midiasErro === 1);
  // função zap fora: tenta de novo
  b.zapFalha = 1;
  await s.emitir("messages.upsert", { type: "notify", messages: [{ key: { id: "FO2", remoteJid: "5527999112233@s.whatsapp.net" }, message: { imageMessage: {} } }] }); await espera();
  await m.pulso(); await espera(50); confere("mídia: função zap fora, tenta de novo", m.st.midias.length === 1, JSON.stringify(m.st.midias.map((x) => [x.msg_id, x.tentativas])) + b.zapFalha);
  await m.pulso(); await espera(50); confere("mídia: função zap voltou, vai", m.st.midias.length === 0 && b.midias.some((x) => x.msg_id === "FO2"));
  await m.pulso(); confere("info do motor mostra a mídia processada", b.info.midias_feitas >= 4 && b.info.midias_com_erro === 1, JSON.stringify(b.info));
  await m.encerrar();
}

// 1g) funções comuns (mesmos casos do teste da função zap)
{
  const casos = JSON.parse(readFileSync(new URL("./casos_whats.json", import.meta.url), "utf8"));
  for (const c of casos.paraGuardar) {
    const r = paraGuardar(c.m);
    const certo = c.esperado === null ? r === null : r && Object.entries(c.esperado).every(([k, v]) => r[k] === v);
    confere("paraGuardar: " + c.nome, certo, JSON.stringify(r));
  }
  { // v68: grupoParaGuardar
    const gr = [{ apelido: "servicos", jid: "120363000000000002@g.us" }];
    const ok = grupoParaGuardar({ key: { id: "Q1", remoteJid: "120363000000000002@g.us", participant: "111@lid", participantAlt: "5527999674855@s.whatsapp.net" }, pushName: "Tiago", messageTimestamp: 1793736000, message: { extendedTextMessage: { text: "oi" } } }, gr);
    confere("grupoParaGuardar: número vem do participantAlt quando o participante é @lid", ok && ok.remetente_tel === "5527999674855" && ok.grupo_jid === "120363000000000002@g.us" && ok.texto === "oi", JSON.stringify(ok));
    confere("grupoParaGuardar: grupo fora da lista = null", grupoParaGuardar({ key: { id: "Q2", remoteJid: "1@g.us" }, message: { conversation: "x" } }, gr) === null);
    confere("grupoParaGuardar: conversa individual = null", grupoParaGuardar({ key: { id: "Q3", remoteJid: "5527999112233@s.whatsapp.net" }, message: { conversation: "x" } }, gr) === null);
    confere("grupoParaGuardar: mensagem sem conteúdo (aviso interno) = null", grupoParaGuardar({ key: { id: "Q4", remoteJid: "120363000000000002@g.us" }, message: { protocolMessage: {} } }, gr) === null);
    confere("grupoParaGuardar: contato vira tipo contato", (grupoParaGuardar({ key: { id: "Q5", remoteJid: "120363000000000002@g.us" }, message: { contactMessage: { displayName: "Maria", vcard: "BEGIN:VCARD" } } }, gr) || {}).tipo === "contato");
    // v69 (motor 3.10): o telefone do contato vem só dentro do vCard
    const cc = grupoParaGuardar({ key: { id: "Q6", remoteJid: "120363000000000002@g.us" }, message: { contactMessage: { displayName: "João Silva", vcard: "BEGIN:VCARD\nVERSION:3.0\nFN:João Silva\nTEL;type=CELL;type=VOICE;waid=5527998881234:+55 27 99888-1234\nEND:VCARD" } } }, gr);
    confere("grupoParaGuardar: contato leva nome e telefone do vCard", cc && cc.texto === "[contato] João Silva: 5527998881234", JSON.stringify(cc));
    const c2 = grupoParaGuardar({ key: { id: "Q7", remoteJid: "120363000000000002@g.us" }, message: { contactsArrayMessage: { contacts: [{ displayName: "Ana", vcard: "BEGIN:VCARD\nTEL:(27) 3722-1000\nEND:VCARD" }, { displayName: "Sem fone", vcard: "BEGIN:VCARD\nEND:VCARD" }] } } }, gr);
    const c3 = grupoParaGuardar({ key: { id: "Q8", remoteJid: "120363000000000002@g.us" }, message: { contactMessage: { displayName: "Rita", vcard: "BEGIN:VCARD\nitem1.TEL;waid=5527988887777:+55 27 98888-7777\nitem1.X-ABLabel:celular\nEND:VCARD" } } }, gr);
    confere("grupoParaGuardar: vCard do iPhone (item1.TEL) também vale", c3 && c3.texto === "[contato] Rita: 5527988887777", JSON.stringify(c3));
    confere("grupoParaGuardar: vários contatos, sem waid usa os dígitos; sem telefone é ignorado", c2 && c2.texto === "[contato] Ana: 2737221000", JSON.stringify(c2));
  }
  for (const c of casos.midiaParaBaixar || []) {
    const r = midiaParaBaixar(c.m);
    const certo = c.esperado === null ? r === null : r && Object.entries(c.esperado).every(([k, v]) => (k === "pular" ? (v ? !!r.pular : !r.pular) : r[k] === v));
    confere("midiaParaBaixar: " + c.nome, certo, JSON.stringify(r));
  }
  for (const c of casos.variacoes) confere("variações do número " + c.tel, JSON.stringify(variacoes(c.tel)) === JSON.stringify(c.esperado), JSON.stringify(variacoes(c.tel)));
  const sock = { onWhatsApp: async (n) => [{ exists: n === "552799112233", jid: n + "@s.whatsapp.net" }] };
  confere("jid: conta antiga sem o 9 é achada", (await jidParaEnvio(sock, "5527999112233")) === "552799112233@s.whatsapp.net");
  confere("jid: número sem WhatsApp devolve null", (await jidParaEnvio({ onWhatsApp: async () => [] }, "5527999112233")) === null);
  // v65: grupo (mesmos casos do teste da função zap)
  for (const c of casos.chaveTel) confere("chave do telefone " + (c.tel || "(vazio)"), chaveTel(c.tel) === c.esperado, chaveTel(c.tel));
  for (const c of casos.grupos) {
    const pp = participantesDoGrupo(c.meta);
    const r = grupoLiberado({ participantes: pp, autorizados: c.autorizados, meuNumero: c.meu });
    confere("grupo: " + c.nome, r.ok === c.ok && (!c.motivo || r.motivo.includes(c.motivo)), r.motivo);
  }
  for (const c of casos.grupoIgual) {
    const r = grupoIgualAoEscolhido({ ids: c.agora }, c.escolhidos);
    confere("grupo igual ao escolhido: " + c.nome, r.ok === c.ok, r.motivo);
  }
  {
    const meta = {
      "123@g.us": { subject: "Financeiro", participants: [{ id: "5527988881111@s.whatsapp.net" }, { id: "5527997696545@s.whatsapp.net" }] },
      "456@g.us": { subject: "Clientes", participants: [{ id: "5527988881111@s.whatsapp.net" }, { id: "5527991234567@s.whatsapp.net" }] },
    };
    const sock = { groupFetchAllParticipating: async () => meta, groupMetadata: async (j) => meta[j], user: { id: "5527988881111:1@s.whatsapp.net" } };
    const lista = await listarGrupos(sock, ["5527997696545"], "5527988881111");
    confere("lista de grupos: autorizado primeiro, grupo com cliente barrado",
      lista.length === 2 && lista[0].autorizado === true && lista[1].autorizado === false, JSON.stringify(lista.map(g => [g.nome, g.autorizado])));
    const mudou = await conferirGrupoAgora(sock, { jid: "123@g.us", ids: ["5527988881111@s.whatsapp.net"], numeros: ["5527997696545"] }, "5527988881111");
    confere("envio: grupo que mudou de participantes não recebe", mudou.ok === false && mudou.motivo.includes("mudou de participantes"), mudou.motivo);
  }
}

// 2) quedas
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.pulso(); await espera(); let s = f.sockets[0];
  await s.emitir("connection.update", fechamento(500)); await espera();
  await m.pulso();
  confere("queda comum: espera antes de reconectar", f.sockets.length === 1 && m.st.proximaTentativa > b.agora);
  b.agora += 6000; await m.pulso(); await espera();
  confere("depois da espera: reconecta", f.sockets.length === 2);
  s = f.sockets[1]; await s.emitir("connection.update", fechamento(DisconnectReason.restartRequired)); await m.pulso(); await espera();
  confere("restartRequired: reconecta na hora", f.sockets.length === 3);
  s = f.sockets[2]; await s.emitir("connection.update", fechamento(DisconnectReason.loggedOut)); await espera();
  confere("celular desvinculou: apaga a sessão e marca desligado", b.sessao.size === 0 && b.con.situacao === "desligado" && b.con.numero === "");
}

// 3) banco fora do ar com conexão aberta: larga a conexão antes da vez vencer
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.pulso(); await espera(); await f.sockets[0].emitir("connection.update", { connection: "open" }); await espera();
  b.fora = true; b.agora += 30000; await m.pulso();
  confere("banco fora por 30 s: mantém a conexão", !f.sockets[0].fechado);
  b.agora += 45000; await m.pulso();
  confere("banco fora por 75 s: larga a conexão (a vez vence em 90 s)", f.sockets[0].fechado && !m.st.sock);
  b.fora = false; b.agora += 1000; await m.pulso(); await espera();
  confere("banco voltou: pega a vez e reconecta", f.sockets.length === 2);
}

// 4) chave revogada
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.pulso(); await espera(); await f.sockets[0].emitir("connection.update", { connection: "open" }); await espera();
  b.chaveValida = "outra"; await m.pulso();
  confere("chave revogada: fecha e para", f.sockets[0].fechado && m.st.chaveRuim);
  await m.pulso(); confere("chave revogada: não tenta conectar", f.sockets.length === 1);
}

// 4b) guarda independente do pulso: sem confirmação nova em 70 s, fecha mesmo com a chamada pendurada
{
  const b = banco(), f = fabrica(); sessaoVinculada(b);
  const timers = []; const relogio = { iniciar: (fn, ms) => { const t = { fn, ms, ativo: true }; timers.push(t); return t; }, parar: (t) => { t.ativo = false; } };
  const m = novo(b, f, { relogio });
  await m.pulso(); await espera(); await f.sockets[0].emitir("connection.update", { connection: "open" }); await espera();
  const ativos = () => timers.filter((t) => t.ativo);
  confere("guarda armada com 70 s depois da confirmação", ativos().length === 1 && ativos()[0].ms === 70000);
  await m.pulso();
  confere("nova confirmação troca a guarda (só uma ativa)", ativos().length === 1 && timers.length === 2);
  const venceu = ativos()[0]; venceu.ativo = false; venceu.fn(); // passou o prazo sem nova confirmação (ex.: chamada pendurada)
  confere("guarda vence: fecha a conexão antes da vez vencer", f.sockets[0].fechado && !m.st.sock);
  await m.pulso(); confere("confirmação nova arma a guarda de novo", ativos().length === 1);
  await m.encerrar(); confere("encerrar desarma a guarda", ativos().length === 0);
}

// 4c) chave trocada: o motor relê o arquivo e volta sozinho
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); let arquivo = { chave: CHAVE };
  const m = novo(b, f, { recarregar: () => arquivo });
  await m.pulso(); await espera();
  b.chaveValida = "dtm_" + "d".repeat(64); await m.pulso();
  confere("chave revogada: para", m.st.chaveRuim && !m.st.sock);
  arquivo = { chave: b.chaveValida }; b.con.dono_ate = 0; await m.pulso(); await espera();
  confere("chave nova no arquivo: volta a funcionar sem reiniciar", !m.st.chaveRuim && f.sockets.length === 2);
  await m.encerrar();
}

// 4d) v34: mensagem com PDF — baixa pelo link da zap, confere, manda o texto e logo depois o documento
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  const pdf = new TextEncoder().encode("%PDF-1.4 orçamento da O.S. 1887");
  b.pdfs["2026/11/a.pdf"] = pdf; b.pdfs["2026/11/b.pdf"] = pdf; b.pdfs["2026/11/ruim.pdf"] = new TextEncoder().encode("<html>erro</html>");
  const arq = (path, n = pdf.length) => ({ path, nome: "Orcamento_01887_ABC1D23.pdf", tipo: "application/pdf", bytes: n });
  b.fila.push({ id: 1, telefone: "5527999112233", texto: "Segue o orçamento.", arquivo: arq("2026/11/a.pdf"), status: "pendente" });
  await m.pulso(); await espera(); const s = f.sockets[0];
  await s.emitir("connection.update", { connection: "open" }); await espera(); await m.pulso();
  confere("PDF: texto e depois o documento (nome e tipo certos)", s.enviadas.length === 2 && s.enviadas[0].texto === "Segue o orçamento." && !s.enviadas[0].doc
    && s.enviadas[1].doc && s.enviadas[1].doc.nome === "Orcamento_01887_ABC1D23.pdf" && s.enviadas[1].doc.tipo === "application/pdf" && s.enviadas[1].doc.n === pdf.length, JSON.stringify(s.enviadas));
  confere("PDF: resultado com o id do texto", b.resultados.at(-1).p_ok === true && b.resultados.at(-1).p_msg_id === "M1" && b.chamadas.includes("zap:arquivo") && b.chamadas.includes("pdf"));
  b.fila.push({ id: 2, telefone: "5527999112233", texto: "", arquivo: arq("2026/11/b.pdf"), status: "pendente" }); await m.pulso();
  confere("só o PDF: sai o documento e o id é dele", s.enviadas.length === 3 && s.enviadas[2].doc && b.resultados.at(-1).p_ok && b.resultados.at(-1).p_msg_id === "M3");
  b.fila.push({ id: 3, telefone: "5527999112233", texto: "x", arquivo: arq("2026/11/ruim.pdf"), status: "pendente" }); await m.pulso();
  confere("arquivo que não é PDF: nada é enviado, vira erro", s.enviadas.length === 3 && b.resultados.at(-1).p_ok === false && /nada foi enviado/.test(b.resultados.at(-1).p_erro), b.resultados.at(-1).p_erro);
  b.fila.push({ id: 4, telefone: "5527999112233", texto: "x", arquivo: arq("2026/11/a.pdf", 999), status: "pendente" }); await m.pulso();
  confere("PDF de tamanho diferente: nada é enviado", s.enviadas.length === 3 && /tamanho diferente/.test(b.resultados.at(-1).p_erro));
  b.fila.push({ id: 5, telefone: "5527999112233", texto: "x", arquivo: arq("2026/11/sumiu.pdf"), status: "pendente" }); await m.pulso();
  confere("PDF que sumiu da pasta: nada é enviado", s.enviadas.length === 3 && /HTTP 404/.test(b.resultados.at(-1).p_erro), b.resultados.at(-1).p_erro);
  s.falhaDoc = true; b.fila.push({ id: 6, telefone: "5527999112233", texto: "Texto que sai", arquivo: arq("2026/11/a.pdf"), status: "pendente" }); await m.pulso();
  const r = b.resultados.at(-1);
  confere("texto saiu e o PDF não: erro com o id do texto (não reenvia)", s.enviadas.length === 4 && r.p_ok === false && r.p_msg_id === "M4" && /O texto saiu, mas o PDF não/.test(r.p_erro), JSON.stringify(r));
  confere("pdfConfere", pdfConfere(pdf, { bytes: pdf.length }) === "" && /não é um PDF/.test(pdfConfere(new Uint8Array([1, 2, 3, 4, 5]), {})) && /vazio/.test(pdfConfere(new Uint8Array(), {})));
  await m.encerrar();
}

// 5) configuração
{
  const d = mkdtempSync(join(tmpdir(), "motor-"));
  const arq = join(d, "c.json"); writeFileSync(arq, JSON.stringify({ chave_motor: CHAVE, aparelho: "A15" }));
  const site = new URL("../js/config.js", import.meta.url).pathname;
  const c = lerConfig({ arquivo: arq, site });
  confere("config: endereço e chave publicável do site + chave do motor", c.url.includes("supabase.co") && c.publica.startsWith("sb_publishable_") && c.chave === CHAVE);
  writeFileSync(arq, JSON.stringify({ chave_motor: "errada" }));
  let erro = ""; try { lerConfig({ arquivo: arq, site }); } catch (e) { erro = e.message; }
  confere("config: chave com formato errado é recusada", /formato/.test(erro), erro);
  confere("vinculado pelo QR (me) e pelo código (registered)", vinculado({ me: { id: "x" } }) && vinculado({ registered: true }) && !vinculado({}));
}

// ---------- robô do e-mail (v64): o mesmo motor dá o pulso, isolado do WhatsApp ----------
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.pulso();
  confere("robô do e-mail: o pulso do motor chama a função email", b.chamadas.includes("email:robo"), b.chamadas);
  confere("robô do e-mail: vai com a chave do motor, sem segredo de servidor", b.robo.length === 1 && b.robo[0].acao === "robo", b.robo);
  const antes = b.chamadas.filter((c) => c === "email:robo").length;
  await m.pulso();
  confere("robô do e-mail: não chama a cada pulso de 30 s (espera o intervalo)",
    b.chamadas.filter((c) => c === "email:robo").length === antes, b.chamadas);
  b.agora += 6 * 60000;
  await m.pulso();
  confere("robô do e-mail: chama de novo depois do intervalo",
    b.chamadas.filter((c) => c === "email:robo").length === antes + 1, b.chamadas);
  await m.encerrar("fim");
}
{
  // e-mail com problema (função não publicada, caixa desconectada) não pode derrubar o WhatsApp
  const b = banco(), f = fabrica(); sessaoVinculada(b); b.emailFalha = true; const m = novo(b, f);
  await m.pulso();
  confere("robô do e-mail: erro no e-mail não impede o pulso do WhatsApp",
    b.chamadas.includes("whatsapp_motor_pulso"), b.chamadas);
  await m.encerrar("fim");
}

console.log(ok.map((x) => "OK " + x).join("\n")); console.log("FALHAS", JSON.stringify(falhas));
process.exit(falhas.length ? 1 : 0);
