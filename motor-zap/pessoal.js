// Motor da LINHA PESSOAL do WhatsApp da DTCar — roda no mesmo tablet do motor da oficina (Termux) ou num PC com Node 20+.
//
// Pedido do Danilo em 03/12/2026: o número pessoal dele, que ele também usa para o trabalho, entra no robô para
// MONITORAR as mensagens que ele recebe, separando trabalho de pessoal. Fora do horário, o robô se apresenta como
// assistente, pega o assunto com a pessoa e avisa ele.
//
// É um processo SEPARADO do motor da oficina de propósito: são dois números, duas sessões e duas filas. O motor da
// oficina (motor.js) não muda em nada — ele é o que fala com cliente, manda boleto, PDF e O.S., e não pode parar por
// causa desta linha. O WhatsApp do Danilo continua no celular dele: aqui ele entra como APARELHO CONECTADO, igual ao
// WhatsApp Web.
//
// Privacidade — a regra que dá sentido a tudo: o motor só manda ao banco a mensagem de contato que está na LISTA
// BRANCA (os grupos que o Danilo marcou para ler na tela, mais as chaves de telefone dos clientes quando ele marca
// "todos os clientes"). Conversa de família não sai do tablet. O banco confere o filtro de novo e descarta o que
// passar (v72). O robô nunca começa conversa: só responde quem escreveu para ele.
//
// Segurança: usa a chave publicável do site (pública) + a CHAVE DO MOTOR DA LINHA PESSOAL, gerada pelo administrador
// em Sistema › WhatsApp › Meu número. Essa chave só abre as funções whatsapp_pessoal_*, nunca os dados da oficina.
// Fica em ~/.dtcar-pessoal.json. A chave do motor da oficina não serve aqui, e nem a desta serve lá.
// Biblioteca: SOMENTE o pacote oficial "baileys" (WhiskeySockets), a mesma versão travada do package.json.
import makeWASocket, { BufferJSON, Browsers, DisconnectReason, initAuthCreds, makeCacheableSignalKeyStore, proto, downloadMediaMessage } from "baileys";
import { readFileSync } from "node:fs";
import { homedir, hostname, platform, release } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { paraGuardar, jidParaEnvio, enviarTexto, chaveTel, conversaIndividual, numeroDoSock, telefoneDaChave, conteudo, midiaParaBaixar, conferirGrupoAgora, participantesDoGrupo } from "./whats.js";
import { versaoWaWeb } from "./motor.js";
import { qrMatriz } from "../js/qr.js";

export const VERSAO = "1.7";
export const PULSO_MS = 30000;          // sinal ao banco
export const SEM_PULSO_MS = 70000;      // sem sinal aceito há isso: larga a conexão (a vez vence em 90 s)
export const CLIENTES_MS = 30 * 60000;  // de quanto em quanto tempo conferir a lista de clientes (pelo hash)
const ESPERAS = [5, 15, 30, 60, 120, 300].map((s) => s * 1000);
// Depois do clique em "Vincular meu número", o robô fica gerando QR Code novo por este tempo (o WhatsApp vence cada QR em
// 20–60 s e fecha a conexão depois de ~2 min). Passou disso sem vincular, ele para e a tela manda clicar de novo.
const JANELA_PAREAR_MS = 10 * 60 * 1000;

const hora = () => new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
const paraBanco = (v) => JSON.parse(JSON.stringify(v, BufferJSON.replacer));
const doBanco = (v) => JSON.parse(JSON.stringify(v), BufferJSON.reviver);
export const vinculado = (c) => !!(c && (c.registered || (c.me && c.me.id)));

/** QR Code em SVG, desenhado com o gerador do próprio sistema (js/qr.js, o mesmo do Pix do boleto).
 *  O motor da oficina recebe o QR da função zap; aqui quem pareia é o tablet, então ele mesmo desenha. */
export function qrSvg(texto, modulo = 4) {
  const m = qrMatriz(texto), n = m.length, borda = 2, tam = (n + borda * 2) * modulo;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x])
    d += `M${(x + borda) * modulo} ${(y + borda) * modulo}h${modulo}v${modulo}h-${modulo}z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tam} ${tam}" width="${tam}" height="${tam}">`
    + `<rect width="${tam}" height="${tam}" fill="#fff"/><path fill="#000" d="${d}"/></svg>`;
}

/** Endereço e chave publicável do site (js/config.js do repositório) + chave do motor (~/.dtcar-pessoal.json). */
export function lerConfig({ arquivo = process.env.DTCAR_PESSOAL_CONFIG || join(homedir(), ".dtcar-pessoal.json"),
                            site = join(dirname(fileURLToPath(import.meta.url)), "..", "js", "config.js") } = {}) {
  const js = readFileSync(site, "utf8");
  const url = /SUPABASE_URL:\s*"([^"]+)"/.exec(js)?.[1], publica = /SUPABASE_ANON_KEY:\s*"([^"]+)"/.exec(js)?.[1];
  const cfg = JSON.parse(readFileSync(arquivo, "utf8"));
  if (!url || !publica) throw new Error("js/config.js sem SUPABASE_URL/SUPABASE_ANON_KEY");
  if (!cfg.chave_pessoal || !/^dtp_[0-9a-f]{64}$/.test(cfg.chave_pessoal))
    throw new Error("chave do motor da linha pessoal ausente ou com formato errado em " + arquivo);
  return { url: process.env.DTCAR_SUPABASE_URL || cfg.url || url, publica: cfg.chave_publica || publica,
           chave: cfg.chave_pessoal, aparelho: cfg.aparelho || "" };
}

function registro(saida) {
  const l = { level: "error", child: () => l, trace() {}, debug() {}, info() {}, warn() {},
    error: (...a) => saida.error(hora(), "baileys", ...a.map((x) => (x && x.err ? x.err.message || x.err : x))),
    fatal: (...a) => saida.error(hora(), "baileys fatal", ...a) };
  return l;
}

export function criarMotorPessoal({ config, buscar = globalThis.fetch, criarSocket = makeWASocket, saida = console,
                                    agora = Date.now, relogio = { iniciar: setTimeout, parar: clearTimeout },
                                    versaoWa = versaoWaWeb, desenharQr = qrSvg, baixarMidia = downloadMediaMessage,
                                    esperar = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const id = randomUUID();
  // as últimas linhas do registro vão no sinal (motor_info.log), para a Central mostrar o que o tablet está vendo
  const anotar = (...a) => {
    const linha = (hora() + " " + a.map((x) => (x instanceof Error ? x.message : typeof x === "string" ? x : JSON.stringify(x))).join(" ")).slice(0, 240);
    st.logs.push(linha); if (st.logs.length > 40) st.logs.splice(0, st.logs.length - 40);
  };
  const log = (...a) => { saida.log(hora(), ...a); anotar(...a); };
  const blog = registro({ log: saida.log, error: (...a) => { saida.error(...a); anotar(...a.slice(1)); } });
  const st = { sock: null, aberto: false, conectando: false, parado: false, chaveRuim: false, pareando: false,
    ultimoPulsoOk: 0, tentativas: 0, proximaTentativa: 0, desde: null, numero: "", guarda: null,
    ligado: false, responder: false, ausente: false, ausenteSem: new Set(), chaves: new Set(), clientes: false, clientesChaves: new Set(),
    clientesHash: null, clientesEm: 0, qr: null, pedido: null, parearAte: 0,
    recebidas: 0, guardadas: 0, fora: 0, ultimaRecebida: null, enviadas: 0, erros: 0,
    // 1.5: diagnóstico à distância (o tablet não tem como ser olhado da oficina do Danilo)
    //  - recebidasOffline: as que chegaram enquanto o robô estava fora do ar e o WhatsApp entregou de uma vez ao reconectar
    //  - semConteudo: chegou mensagem individual que não deu para decifrar (sessão estragada: só vincular de novo resolve)
    //  - conexoes/ultimoFechamento: quantas vezes abriu desde que ligou e por que fechou da última vez
    //  - enviadasIds: o que ESTE robô mandou (a resposta volta como "append" e não pode virar "de mim")
    recebidasOffline: 0, semConteudo: 0, conexoes: 0, ultimoFechamento: null, enviadasIds: new Set(), logs: [],
    aGuardar: [], guardando: false, enviando: false, inicio: agora(),
    ligacoes: new Map(), ligPerdidas: 0, ligRecusadas: 0,
    // v78 (Central): áudio recebido sobe para a pasta privada do servidor (só se o banco avisar que está pronto no sinal)
    audio: false, audios: [], audiosFeitos: 0, audiosErro: 0,
    // v76: agenda do WhatsApp. Fica SÓ na memória do tablet; só sobe (nome e número, nunca mensagem) quando o Danilo
    // liga "sincronizar contatos" na tela — o banco confere de novo e ignora se estiver desligado.
    contatos: false, agenda: new Map(), agendaEnviada: new Map() };
  let fila = Promise.resolve();
  const pendentes = new Map();
  const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

  async function rpc(nome, args) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await buscar(`${config.url}/rest/v1/rpc/${nome}`, { method: "POST", signal: ctl.signal,
        headers: { apikey: config.publica, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(args) });
      const txt = await r.text(); let corpo = null; try { corpo = txt ? JSON.parse(txt) : null; } catch (_) { corpo = txt; }
      if (!r.ok) { const e = new Error((corpo && corpo.message) || `HTTP ${r.status}`); e.status = r.status; e.codigo = corpo && corpo.code; throw e; }
      return corpo;
    } catch (e) { if (e.name === "AbortError") throw new Error("o banco não respondeu a tempo"); throw e; }
    finally { clearTimeout(t); }
  }
  const base = () => ({ p_chave: config.chave, p_id: id });
  const chaveInvalida = (e) => /chave do motor/i.test(e.message || "") || e.codigo === "28000";

  function pararPorChave(e) {
    st.chaveRuim = true; st.parado = true;
    log("CHAVE DO MOTOR DA LINHA PESSOAL RECUSADA:", e.message,
      "— gere outra em Sistema › WhatsApp › Meu número e rode a instalação de novo.");
    fechar("chave recusada");
  }

  // ---------- sessão no banco ----------
  const ler = async (chaves) => {
    const r = (chaves.length ? await rpc("whatsapp_pessoal_motor_ler", { p_chave: config.chave, p_chaves: chaves }) : {}) || {};
    for (const k of chaves) if (pendentes.has(k)) { const v = pendentes.get(k); if (v === null) delete r[k]; else r[k] = v; }
    return r;
  };
  async function descarregar() {
    if (!pendentes.size) return;
    const lote = new Map(pendentes), itens = {};
    for (const [k, v] of lote) itens[k] = v;              // null apaga a chave
    await rpc("whatsapp_pessoal_motor_gravar", { p_chave: config.chave, p_itens: itens });
    for (const [k, v] of lote) if (pendentes.get(k) === v) pendentes.delete(k);
  }
  /** Grava na ordem; tenta 3 vezes. Não gravou: a mudança fica aqui e o erro volta para a biblioteca. */
  function gravar(poe, tira = []) {
    for (const k in poe) pendentes.set(k, poe[k]);
    for (const k of tira) pendentes.set(k, null);
    fila = fila.catch(() => {}).then(async () => {
      let ultimo;
      for (const e of [0, 1000, 3000]) { if (e) await dormir(e); try { await descarregar(); return; } catch (x) { ultimo = x; } }
      st.erros++; log(`não gravou a sessão (${pendentes.size} mudança(s) guardadas aqui; tenta de novo):`, ultimo.message);
      throw ultimo;
    });
    return fila;
  }

  async function carregar() {
    const r = await ler(["creds"]);
    const creds = r.creds ? doBanco(r.creds) : initAuthCreds();
    const keys = {
      get: async (tipo, ids) => {
        const r2 = await ler(ids.map((i) => `k:${tipo}:${i}`));
        return Object.fromEntries(ids.map((i) => {
          let v = r2[`k:${tipo}:${i}`]; if (v != null) v = doBanco(v);
          if (v && tipo === "app-state-sync-key") v = proto.Message.AppStateSyncKeyData.fromObject(v);
          return [i, v];
        }));
      },
      set: async (dados) => {
        const poe = {}, tira = [];
        for (const tipo in dados) for (const i in dados[tipo]) {
          const v = dados[tipo][i]; if (v == null) tira.push(`k:${tipo}:${i}`); else poe[`k:${tipo}:${i}`] = paraBanco(v);
        }
        await gravar(poe, tira);
      },
    };
    return { creds, keys, salvarCreds: () => gravar({ creds: paraBanco(creds) }).catch(() => {}) };
  }

  /** Apaga a sessão inteira (pedido "desconectar" da tela). */
  async function apagarSessao() {
    const r = await rpc("whatsapp_pessoal_motor_ler", { p_chave: config.chave, p_chaves: ["creds"] });
    pendentes.clear();
    await rpc("whatsapp_pessoal_motor_gravar", { p_chave: config.chave, p_itens: { creds: null } }).catch(() => {});
    return !!(r && r.creds);
  }

  // ---------- quem pode ser ouvido ----------
  /** A mensagem é de contato liberado? Esta é a porta: o que não passa aqui NÃO sai do tablet. */
  function liberado(telefone) {
    const k = chaveTel(telefone);
    if (!k) return false;
    if (st.chaves.has(k)) return true;
    return st.clientes && st.clientesChaves.has(k);
  }

  // 1.7 — MODO AUSENTE: enquanto o banco avisar que o modo está ligado, a conversa individual de QUALQUER contato pode
  // sair do tablet (o banco decide a resposta e a guarda para o resumo). Só enquanto ligado; o áudio continua só
  // dos contatos liberados de sempre (nada de baixar áudio de quem não está na lista) e "sem grupo de propósito" fica de fora.
  function liberadoAusente(telefone) {
    if (!st.ausente) return false;
    const k = chaveTel(telefone);
    return !!k && !st.ausenteSem.has(k);
  }

  async function conferirClientes(hash) {
    if (!st.clientes) { st.clientesChaves = new Set(); st.clientesHash = null; return; }
    if (hash && hash === st.clientesHash && agora() - st.clientesEm < CLIENTES_MS) return;
    try {
      const r = await rpc("whatsapp_pessoal_motor_clientes", { p_chave: config.chave });
      st.clientesChaves = new Set((r && r.chaves) || []);
      st.clientesHash = (r && r.hash) || null;
      st.clientesEm = agora();
    } catch (e) { if (chaveInvalida(e)) return pararPorChave(e); log("não leu a lista de clientes:", e.message); }
  }

  // ---------- conexão ----------
  function fechar(motivo) {
    const s = st.sock; st.sock = null; st.aberto = false; st.conectando = false; st.desde = null; st.pareando = false;
    if (s) { log("fechando a conexão:", motivo); try { s.end(undefined); } catch (_) { /* já fechada */ } }
  }
  function armarGuarda() {
    if (st.guarda) relogio.parar(st.guarda);
    st.guarda = relogio.iniciar(() => {
      st.guarda = null;
      if (st.sock) { st.erros++; fechar("sem confirmar a vez com o banco a tempo"); }
    }, SEM_PULSO_MS);
  }
  function desarmarGuarda() { if (st.guarda) { relogio.parar(st.guarda); st.guarda = null; } }
  function agendar() { st.proximaTentativa = agora() + ESPERAS[Math.min(st.tentativas, ESPERAS.length - 1)]; st.tentativas++; }

  async function conectar(parear = false) {
    if (st.sock || st.conectando || st.parado) return;
    st.conectando = true;
    try {
      const { creds, keys, salvarCreds } = await carregar();
      if (!st.guarda || st.parado) { st.conectando = false; return; }
      if (!vinculado(creds) && !parear && !(st.parearAte > agora())) {
        // sem celular vinculado e sem pedido de pareamento: espera o Danilo clicar em "Vincular meu número"
        st.conectando = false; st.proximaTentativa = agora() + 60000;
        if (st.parearAte) {   // a janela do QR acabou sem vincular: tira da tela o QR vencido
          st.parearAte = 0;
          await pulso("desligado", "O QR Code venceu sem ser lido. Clique em Vincular o meu número para gerar outro.", "").catch(() => {});
        }
        return;
      }
      st.pareando = !vinculado(creds);
      const versao = await versaoWa();
      const s = criarSocket({ version: versao, auth: { creds, keys: makeCacheableSignalKeyStore(keys, blog) },
        logger: blog, browser: Browsers.ubuntu("DTCar Meu Número"), printQRInTerminal: false,
        markOnlineOnConnect: false, syncFullHistory: false, shouldSyncHistoryMessage: () => false,
        connectTimeoutMs: 30000, keepAliveIntervalMs: 25000, defaultQueryTimeoutMs: 30000 });
      st.sock = s;
      s.ev.on("creds.update", () => { salvarCreds(); });
      s.ev.on("connection.update", (u) => aoMudarConexao(s, u));
      s.ev.on("contacts.upsert", (lista) => { for (const c of lista || []) anotarContato(c); });
      s.ev.on("contacts.update", (lista) => { for (const c of lista || []) anotarContato(c); });
      s.ev.on("messaging-history.set", (h) => { for (const c of (h && h.contacts) || []) anotarContato(c); });
      s.ev.on("messages.upsert", ({ messages, type }) => {
        // "notify" = chegou agora. "append" = o WhatsApp entregou de uma vez o que ficou pendente enquanto o robô
        // estava fora do ar. Até a 1.4 o "append" era descartado inteiro (como se fosse histórico do celular) — e
        // monitorar é justamente não perder o que chegou com o robô caído. O histórico do celular não vem por aqui
        // (syncFullHistory desligado). A mensagem que ESTE robô mandou também volta como "append": essa é descartada
        // pelo id (enviadasIds), para não virar "de mim". Mensagem antiga demais não é respondida — essa regra é do
        // banco (idade_max_min), não daqui.
        if (type !== "notify" && type !== "append") return;
        const offline = type === "append";
        for (const m of messages || []) {
          if (offline && m.key && m.key.fromMe && st.enviadasIds.has(m.key.id)) continue;
          // reação do PRÓPRIO Danilo numa conversa individual: vai ao banco só para o cancelamento da
          // resposta de ligação recusada enxergar que ele se manifestou (v74). Reação de outra pessoa não entra.
          const cm = conteudo(m), rx = cm && cm.reactionMessage;
          if (rx && m.key && m.key.fromMe && conversaIndividual(m.key.remoteJid)) {
            const tel = telefoneDaChave(m.key);
            // reação REMOVIDA chega com o texto vazio: não é manifestação, não conta para o cancelamento
            if (String(rx.text || "") && liberado(tel) && st.aGuardar.length < 500) {
              const ts = Number(m.messageTimestamp && (m.messageTimestamp.low ?? m.messageTimestamp)) || 0;
              st.aGuardar.push({ msg_id: m.key.id, telefone: tel, nome: "", de_mim: true,
                texto: String(rx.text || "👍").slice(0, 20), tipo: "reacao",
                em: new Date(ts ? ts * 1000 : Date.now()).toISOString() });
            }
            continue;
          }
          if (!m.key || !conversaIndividual(m.key.remoteJid)) continue;   // grupo, status, canal: nunca entram
          if (!m.key.fromMe) { st.recebidas++; st.ultimaRecebida = new Date().toISOString(); if (offline) st.recebidasOffline++; }
          const g = paraGuardar(m);       // null = aviso interno do WhatsApp ou mensagem que não deu para decifrar
          if (!g) {
            // sem conteúdo nenhum = o WhatsApp mandou cifrado e a sessão deste aparelho não abriu (fica como
            // "mensagem sem conteúdo" no diagnóstico; se virar regra, é vincular de novo)
            // só o stub CIPHERTEXT (2) é "não decifrada"; aviso interno (código de segurança mudou etc.) não conta
            if (!m.key.fromMe && !conteudo(m) && Number(m.messageStubType) === Number(proto.WebMessageInfo.StubType.CIPHERTEXT)) { st.semConteudo++; if (st.semConteudo <= 5) log("mensagem sem conteúdo (não decifrada) de", telefoneDaChave(m.key) || m.key.remoteJid, "stub", m.messageStubType || 0); }
            continue;
          }
          // A PORTA: contato fora da lista branca não sai do tablet
          const normal = liberado(g.telefone);
          if (!normal && !liberadoAusente(g.telefone)) { st.fora++; continue; }
          // áudio de contato liberado: guarda a duração junto da mensagem e põe o arquivo na fila de subida (v78)
          const md = !m.key.fromMe && normal ? midiaParaBaixar(m) : null;
          if (md && md.tipo === "audio") { g.audio_seg = md.segundos || null; if (st.audios.length < 50) st.audios.push({ ...md, m, tentativas: 0 }); }
          if (st.aGuardar.length < 500) st.aGuardar.push(g);
        }
        if (st.aGuardar.length) guardarMensagens();
      });
      // Ligação não atendida (v74, pedido do Danilo): perdida responde na hora; recusada espera os minutos da tela
      // e o BANCO cancela se ele falar com a pessoa. Aqui só se REGISTRA — quem decide é o banco, como nas mensagens.
      s.ev.on("call", (eventos) => {
        for (const ev of eventos || []) {
          if (!ev || !ev.id) continue;
          const jid = ev.chatId || ev.from;
          if (ev.isGroup || String(jid || "").endsWith("@g.us")) continue;   // ligação de grupo nunca entra
          // contato novo pode chegar como @lid (sem o telefone no jid): o evento traz o número em callerPn
          const tel = (conversaIndividual(jid) ? telefoneDaChave({ remoteJid: jid }) : "")
            || String(ev.callerPn || "").split("@")[0].replace(/\D/g, "");
          if (ev.status === "offer" || ev.status === "ringing") {
            // A PORTA vale também para ligação: contato fora da lista branca não sai do tablet
            if (!tel || !liberado(tel)) continue;
            if (st.ligacoes.size < 50) st.ligacoes.set(ev.id, { telefone: tel, em: Date.now(), gc: agora() });
            continue;
          }
          const lig = st.ligacoes.get(ev.id);
          if (!lig) continue;                 // atendida, antiga ou de contato não liberado
          if (ev.status === "accept") { st.ligacoes.delete(ev.id); continue; }
          // quem ligou e DESISTIU antes de atender chega como "terminate" (o jeito mais comum de perdida);
          // "terminate" depois de "accept" é o fim de uma ligação atendida — não cai aqui, porque o accept já apagou
          if (ev.status !== "timeout" && ev.status !== "reject" && ev.status !== "terminate") continue;
          st.ligacoes.delete(ev.id);
          const recusada = ev.status === "reject";
          if (recusada) st.ligRecusadas++; else st.ligPerdidas++;
          if (st.aGuardar.length < 500) st.aGuardar.push({
            msg_id: "lig_" + String(ev.id).slice(0, 60), telefone: lig.telefone, nome: "", de_mim: false,
            texto: recusada ? "[ligação recusada]" : "[ligação perdida]",
            tipo: recusada ? "ligacao_recusada" : "ligacao", em: new Date(lig.em).toISOString() });
        }
        // ligação que ficou pendurada (evento final perdido): esquece depois de 10 min
        for (const [id, l] of st.ligacoes) if (agora() - (l.gc ?? l.em) > 600000) st.ligacoes.delete(id);
        if (st.aGuardar.length) guardarMensagens();
      });
    } catch (e) {
      st.erros++; st.conectando = false; st.sock = null; agendar();
      if (chaveInvalida(e)) return pararPorChave(e);
      log("não conseguiu abrir a sessão:", e.message);
    }
  }

  async function aoMudarConexao(s, u) {
    if (s !== st.sock) return;
    if (u.qr) {
      st.qr = desenharQr(u.qr);
      log("QR Code novo: leia no WhatsApp do seu celular (Aparelhos conectados).");
      await pulso("pareando", "Leia o QR Code com o seu celular.").catch(() => {});
    }
    if (u.connection === "open") {
      st.aberto = true; st.conectando = false; st.tentativas = 0; st.desde = new Date().toISOString();
      st.numero = numeroDoSock(s); st.qr = ""; st.pareando = false; st.conexoes++;
      log("conectado ao WhatsApp", st.numero);
      await pulso("conectado", "Seu número está vinculado.").catch(() => {});
    }
    if (u.connection === "close") {
      const motivo = u.lastDisconnect && u.lastDisconnect.error && u.lastDisconnect.error.output
        && u.lastDisconnect.error.output.statusCode;
      // fechou no meio do pareamento (QR vencido, sem leitura): a tela não pode ficar com o QR morto — limpa e o robô
      // gera outro sozinho enquanto durar a janela do pedido (conectar() abaixo). Se o celular já leu (creds com "me"),
      // é a reconexão normal do WhatsApp depois do vínculo e nada disso vale.
      const semVinculo = st.pareando && !vinculado(s.authState && s.authState.creds);
      const texto = u.lastDisconnect && u.lastDisconnect.error && u.lastDisconnect.error.message;
      st.ultimoFechamento = { em: new Date().toISOString(), motivo: String(motivo || "sem motivo") + (texto ? " " + String(texto).slice(0, 80) : "") };
      fechar("o WhatsApp fechou (" + st.ultimoFechamento.motivo + ")");
      if (semVinculo && motivo !== DisconnectReason.loggedOut) {
        await pulso("pareando", "O QR Code venceu; gerando outro…", "").catch(() => {});
      }
      if (motivo === DisconnectReason.loggedOut) {
        log("o celular desvinculou este aparelho: apagando a sessão.");
        await apagarSessao().catch(() => {});
        await pulso("desligado", "O celular desvinculou o aparelho. Vincule de novo.", "").catch(() => {});
        return;
      }
      agendar();
    }
  }

  // ---------- guardar as recebidas ----------
  async function guardarMensagens() {
    if (st.guardando || !st.aGuardar.length) return;
    st.guardando = true;
    try {
      while (st.aGuardar.length) {
        const lote = st.aGuardar.splice(0, 20).map((m) => ({ msg_id: m.msg_id, telefone: m.telefone, nome: m.nome,
          de_mim: m.de_mim, texto: m.texto, tipo: m.tipo, em: m.em, responde_a: m.responde_a || null,
          ...(m.audio_seg ? { audio_seg: m.audio_seg } : {}) }));
        const r = await rpc("whatsapp_pessoal_motor_guardar", { ...base(), p_msgs: lote });
        st.guardadas += Number((r && r.guardadas) || 0);
        if (r && Number(r.respostas || 0) > 0) enviarFila();
      }
    } catch (e) {
      st.erros++;
      if (chaveInvalida(e)) pararPorChave(e); else log("não guardou as mensagens:", e.message);
    } finally { st.guardando = false; }
  }

  // ---------- áudio recebido (v78) ----------
  // Baixa o áudio e manda à função zap (cabeçalho x-dtcar-pessoal), que guarda na pasta PRIVADA do servidor.
  // Uma por vez, até 3 tentativas; sem o v78 no banco (st.audio falso) nada sobe e a fila não cresce além de 50.
  let subindoAudio = null;
  async function chamarZapAudio(corpo) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 120000);
    try {
      const r = await buscar(`${config.url}/functions/v1/zap`, { method: "POST", signal: ctl.signal,
        headers: { apikey: config.publica, "content-type": "application/json", "x-dtcar-pessoal": config.chave }, body: JSON.stringify(corpo) });
      const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (_) { j = null; }
      if (!r.ok) throw new Error((j && (j.erro || j.detalhe)) || `HTTP ${r.status}`);
      return j || {};
    } catch (e) { if (e.name === "AbortError") throw new Error("a função zap não respondeu a tempo"); throw e; }
    finally { clearTimeout(t); }
  }
  function subirAudios() {
    if (subindoAudio || !st.audio || !st.audios.length || st.aGuardar.length || !st.sock || !st.aberto) return subindoAudio || Promise.resolve();
    const s = st.sock;
    subindoAudio = (async () => {
      while (st.audios.length && st.sock === s && st.aberto && !st.aGuardar.length) {
        const md = st.audios[0];
        try {
          if (md.pular) { st.audios.shift(); continue; }        // áudio longo demais: fica só o texto "[áudio]"
          const buf = await baixarMidia(md.m, "buffer", {}, { logger: blog, reuploadRequest: s.updateMediaMessage });
          await chamarZapAudio({ acao: "audio", msg_id: md.msg_id, mime: md.mime, segundos: md.segundos, base64: Buffer.from(buf).toString("base64") });
          st.audios.shift(); st.audiosFeitos++;
        } catch (e) {
          if (chaveInvalida(e) || /chave do rob/i.test(e.message || "")) { st.audios.shift(); break; }
          md.tentativas++;
          log(`áudio ${md.msg_id} não subiu, tentativa ${md.tentativas}:`, e.message);
          if (md.tentativas >= 3) { st.audios.shift(); st.audiosErro++; }
          break;     // tenta de novo no próximo sinal
        }
      }
    })().finally(() => { subindoAudio = null; });
    return subindoAudio;
  }

  // ---------- fila das respostas ----------
  async function enviarFila() {
    if (st.enviando || !st.aberto || st.parado) return;
    st.enviando = true;
    try {
      for (let i = 0; i < 5; i++) {
        const prox = await rpc("whatsapp_pessoal_motor_proxima", base());
        if (!prox || !prox.tem) break;
        let ok = false, msgId = null, erro = "";
        try {
          const jid = await jidParaEnvio(st.sock, prox.telefone);
          if (!jid) throw new Error("número sem WhatsApp");
          const r = await enviarTexto(st.sock, jid, prox.texto, esperar);
          // enviarTexto devolve o id da mensagem (texto); até a 1.4 lia-se r.key.id e o id nunca chegava ao banco
          msgId = (typeof r === "string" ? r : (r && r.key && r.key.id)) || null; ok = true; st.enviadas++;
          if (msgId) { st.enviadasIds.add(msgId); if (st.enviadasIds.size > 300) st.enviadasIds.delete(st.enviadasIds.values().next().value); }
        } catch (e) { erro = e.message || String(e); log("não enviou a resposta:", erro); }
        await rpc("whatsapp_pessoal_motor_resultado", { ...base(), p_fila: prox.id, p_ok: ok, p_msg_id: msgId, p_erro: erro })
          .catch((e) => log("não gravou o resultado do envio:", e.message));
        if (!ok) break;
        await esperar(3000);
      }
    } catch (e) {
      if (chaveInvalida(e)) pararPorChave(e);
      else if (!/não está com a linha/i.test(e.message || "")) log("fila da linha pessoal:", e.message);
    } finally { st.enviando = false; }
  }

  // ---------- 1.6: ENVIO a grupo em que só o Danilo está (pedido de 22/12/2026) ----------
  // Só ENVIO, e só para grupo cujo ÚNICO participante é o número desta linha. O robô continua sem ler nem responder grupo
  // (mensagem de grupo segue descartada lá em cima). O banco só recebe a lista desses grupos "só eu"; para entrar na fila,
  // o Danilo ainda precisa liberar o grupo na Central. Na hora de enviar, os participantes são lidos DE NOVO no WhatsApp:
  // entrou alguém = a mensagem não sai (mesma conferência do envio a grupo da oficina, v65).
  async function publicarGrupos() {
    if (!st.aberto || !st.sock || typeof st.sock.groupFetchAllParticipating !== "function") return;
    if (agora() - (st.gruposPublicadosEm || 0) < 600000) return;
    st.gruposPublicadosEm = agora();
    try {
      const meu = chaveTel(st.numero || numeroDoSock(st.sock));
      if (!meu) return;
      const todos = await st.sock.groupFetchAllParticipating();
      const lista = [];
      for (const meta of Object.values(todos || {})) {
        const p = participantesDoGrupo(meta);
        // só "só eu": um participante, com número conhecido, e é este número
        if (!meta || !String(meta.id || "").endsWith("@g.us") || p.total !== 1 || p.semNumero || p.numeros.length !== 1 || chaveTel(p.numeros[0]) !== meu) continue;
        lista.push({ jid: meta.id, nome: String(meta.subject || "").slice(0, 80), ids: p.ids, numeros: p.numeros, total: p.total });
      }
      await rpc("whatsapp_pessoal_motor_grupos", { ...base(), p_lista: lista });
    } catch (e) {
      st.gruposPublicadosEm = agora() - 540000;   // tenta de novo em 1 minuto
      if (chaveInvalida(e)) pararPorChave(e);
      else if (!/function|does not exist|PGRST202/i.test(e.message || "")) log("grupos só meus (tenta de novo):", e.message);
    }
  }

  async function enviarFilaGrupos() {
    if (st.enviandoGrupo || !st.aberto || st.parado) return;
    st.enviandoGrupo = true;
    try {
      for (let i = 0; i < 3; i++) {
        const prox = await rpc("whatsapp_pessoal_motor_grupo_proxima", base());
        if (!prox || !prox.tem) break;
        let ok = false, msgId = null, erro = "";
        try {
          const c = await conferirGrupoAgora(st.sock, { jid: prox.jid, ids: prox.ids, numeros: prox.numeros }, st.numero || numeroDoSock(st.sock));
          if (!c.ok) throw new Error("grupo não conferiu: " + c.motivo);
          const r = await enviarTexto(st.sock, prox.jid, prox.texto, esperar);
          msgId = (typeof r === "string" ? r : (r && r.key && r.key.id)) || null; ok = true; st.enviadas++;
          if (msgId) { st.enviadasIds.add(msgId); if (st.enviadasIds.size > 300) st.enviadasIds.delete(st.enviadasIds.values().next().value); }
        } catch (e) { erro = e.message || String(e); log("não enviou ao grupo:", erro); }
        await rpc("whatsapp_pessoal_motor_grupo_resultado", { ...base(), p_fila: prox.id, p_ok: ok, p_msg_id: msgId, p_erro: erro })
          .catch((e) => log("não gravou o resultado do envio ao grupo:", e.message));
        if (!ok) break;
        await esperar(3000);
      }
    } catch (e) {
      if (chaveInvalida(e)) pararPorChave(e);
      else if (!/não está com a linha|function|does not exist|PGRST202/i.test(e.message || "")) log("fila de grupos da linha pessoal:", e.message);
    } finally { st.enviandoGrupo = false; }
  }

  // ---------- sinal ----------
  // Contato da agenda -> { telefone, nome }. Só vale número de telefone de verdade (o "@lid" sem número não serve).
  function anotarContato(c) {
    if (!c) return;
    const jid = [c.phoneNumber, c.id].find((j) => typeof j === "string" && /@s\.whatsapp\.net$/.test(j));
    if (!jid) return;
    const tel = jid.split("@")[0].split(":")[0].replace(/\D/g, "");
    if (tel.length < 10 || tel.length > 15) return;
    const limpar = (x) => String(x || "").replace(/\s+/g, " ").trim().slice(0, 80);
    const k = chaveTel(tel);
    if (!k) return;
    const antes = st.agenda.get(k) || { nome: "", salvo: false };
    // o nome que o Danilo salvou na agenda vale mais que o apelido que a pessoa escolheu (notify)
    const salvo = limpar(c.name);
    const apelido = limpar(c.notify || c.verifiedName);
    let nome = antes.nome, ehSalvo = antes.salvo;
    if (salvo) { nome = salvo; ehSalvo = true; }
    else if (apelido && !antes.salvo) nome = apelido;
    st.agenda.set(k, { telefone: tel, nome, salvo: ehSalvo });
    if (st.agenda.size > 20000) st.agenda.delete(st.agenda.keys().next().value);
  }

  async function enviarAgenda() {
    if (!st.contatos || !st.aberto) return;
    const lote = [];
    for (const [k, c] of st.agenda) {
      if (st.agendaEnviada.get(k) === c.nome) continue;
      lote.push([k, c]);
      if (lote.length >= 500) break;
    }
    if (!lote.length) return;
    try {
      await rpc("whatsapp_pessoal_motor_contatos", { p_chave: config.chave, p_contatos: lote.map(([, c]) => ({ telefone: c.telefone, nome: c.nome })) });
      for (const [k, c] of lote) st.agendaEnviada.set(k, c.nome);
    } catch (e) { st.erros++; log("agenda não foi enviada:", e.message); }
  }

  async function pulso(situacao = null, detalhe = null, qr = undefined) {
    const info = { versao: VERSAO, aparelho: config.aparelho || hostname(), node: process.version,
      sistema: `${platform()} ${release()}`, desde: st.desde, recebidas: st.recebidas, guardadas: st.guardadas,
      fora_do_filtro: st.fora, enviadas: st.enviadas, erros: st.erros,
      ligacoes_perdidas: st.ligPerdidas, ligacoes_recusadas: st.ligRecusadas,
      audios_feitos: st.audiosFeitos, audios_com_erro: st.audiosErro, audios_na_fila: st.audios.length,
      recebidas_offline: st.recebidasOffline, sem_conteudo: st.semConteudo, conexoes: st.conexoes,
      ultimo_fechamento: st.ultimoFechamento, ultima_recebida: st.ultimaRecebida, log: st.logs.slice(-25),
      ligado_em: new Date(st.inicio).toISOString() };
    const r = await rpc("whatsapp_pessoal_motor_pulso", { ...base(), p_info: info,
      p_situacao: situacao, p_numero: st.numero || null, p_detalhe: detalhe,
      p_qr: qr !== undefined ? qr : (st.qr === null ? null : st.qr) });
    if (st.qr) st.qr = null;        // o QR já foi para a tela; o próximo evento manda outro
    st.ultimoPulsoOk = agora();
    st.ligado = !!(r && r.ligado); st.responder = !!(r && r.responder);
    st.clientes = !!(r && r.clientes);
    st.audio = !!(r && r.audio);
    const contatosAntes = st.contatos; st.contatos = !!(r && r.contatos);
    if (st.contatos && !contatosAntes) st.agendaEnviada.clear();   // acabou de ligar: manda tudo de novo
    st.chaves = new Set(((r && r.chaves) || []).filter(Boolean));
    st.ausente = !!(r && r.ausente);
    st.ausenteSem = new Set(((r && r.ausente_nunca) || []).filter(Boolean));
    st.pedido = (r && r.pedido) || null;
    if (r && r.vez) armarGuarda(); else desarmarGuarda();
    return r;
  }

  async function volta() {
    if (st.parado) return;
    let r;
    try { r = await pulso(); }
    catch (e) {
      st.erros++;
      if (chaveInvalida(e)) return pararPorChave(e);
      log("sinal ao banco falhou:", e.message);
      if (agora() - st.ultimoPulsoOk > SEM_PULSO_MS && st.sock) fechar("o banco não confirma a vez");
      return;
    }
    if (!r.vez) { if (st.sock) fechar("a linha está com outro motor"); return; }
    await conferirClientes(r.clientes_hash);
    await enviarAgenda();
    if (st.pedido === "desconectar") {
      log("pedido da tela: desconectar.");
      fechar("pedido da tela");
      await apagarSessao().catch(() => {});
      await pulso("desligado", "Desconectado e sessão apagada.", "").catch(() => {});
      return;
    }
    if (!st.ligado) { if (st.sock) fechar("o robô do seu número está desligado na tela"); return; }
    if (st.pedido === "parear") {
      log("pedido da tela: mostrar o QR Code.");
      fechar("pareamento pedido");
      st.tentativas = 0; st.proximaTentativa = 0; st.parearAte = agora() + JANELA_PAREAR_MS;
      await conectar(true);
      return;
    }
    if (!st.sock && agora() >= st.proximaTentativa) await conectar(false);
    if (st.aberto) { await guardarMensagens(); await enviarFila(); await enviarFilaGrupos(); publicarGrupos(); subirAudios(); }
  }

  let timer = null;
  return {
    estado: st,
    async iniciar() {
      log(`Motor da linha pessoal ${VERSAO} ligado (${config.aparelho || hostname()}, Node ${process.version})`);
      await volta();
      timer = relogio.iniciar(async function tick() {
        if (st.parado) return;
        await volta().catch((e) => log("volta:", e.message));
        timer = relogio.iniciar(tick, PULSO_MS);
      }, PULSO_MS);
    },
    async parar() {
      st.parado = true; desarmarGuarda();
      if (timer) relogio.parar(timer);
      fechar("motor parado");
      try { await rpc("whatsapp_pessoal_motor_pulso", { ...base(), p_info: { versao: VERSAO, parado: true }, p_detalhe: "Motor parado." }); } catch (_) { /* fim */ }
    },
    volta, pulso, liberado, liberadoAusente, enviarFila, guardarMensagens, conferirClientes,
  };
}

async function principal() {
  const args = process.argv.slice(2);
  if (args[0] === "--versao") { console.log(VERSAO); return; }
  const config = lerConfig();
  const motor = criarMotorPessoal({ config });
  if (args[0] === "--teste") {       // confere só a chave e o banco, sem conectar ao WhatsApp
    const r = await motor.pulso(null, "Conferência da chave.");
    await motor.parar();
    console.log("Chave do motor da linha pessoal OK. Banco respondeu. A linha está com:",
      r && r.vez ? "este motor" : "outro processo", "— robô", r && r.ligado ? "ligado" : "desligado na tela");
    return;
  }
  await motor.iniciar();
  // reinicia a cada 12 h, como o motor da oficina: o iniciar_pessoal.sh liga de novo com a versão aprovada
  const reinicio = setTimeout(() => sair("reinício programado (12 h)", 0), 12 * 3600 * 1000);
  async function sair(motivo, codigo) {
    clearTimeout(reinicio); console.log(hora(), motivo); await motor.parar(); process.exit(codigo);
  }
  process.on("SIGINT", () => sair("parado (Ctrl+C)", 130));
  process.on("SIGTERM", () => sair("parado pelo sistema", 143));
  process.on("unhandledRejection", (e) => console.error(hora(), "erro não tratado:", e && e.message ? e.message : e));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  principal().catch((e) => { console.error(hora(), "não deu para ligar o motor da linha pessoal:", e.message); process.exit(1); });
