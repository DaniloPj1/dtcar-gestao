// Teste da LINHA PESSOAL do WhatsApp (js/zappessoal.js + motor-zap/pessoal.js) sem rede: banco e WhatsApp simulados.
// Rodar: (cd motor-zap && npm ci) && node teste/teste_pessoal.mjs
//
// O que mais importa aqui: o que NÃO passa pelo filtro não sai do tablet. Conversa de família não pode virar linha no
// banco por descuido, e o robô não pode responder os avisos do próprio sistema (laço de robô com robô).
import {
  pausaValida, decidirLigacao, textoLigacao, cfgPessoal, chaveTel, chavesLiberadas, decidirResposta, grupoDoTelefone, noExpediente, noSilencio,
         podeLer, resumoPessoal, textoResposta, RESPOSTA_PADRAO, PADRAO, grupoNovo } from "../js/zappessoal.js";
import { criarMotorPessoal, qrSvg, vinculado, VERSAO } from "../motor-zap/pessoal.js";
import { qrMatriz } from "../js/qr.js";

const ok = [], falhas = [];
const confere = (n, c, x = "") => (c ? ok : falhas).push(n + (x ? ` (${x})` : ""));
const CHAVE = "dtp_" + "a".repeat(64);
const espera = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const silencioso = { log() {}, error() {} };

// ---------------------------------------------------------------- regras do filtro
{
  const cfg = { zapPessoal: { ligado: true, responder: true, grupos: [
    { id: "g1", nome: "Clientes", ler: true, responder: true, clientes: true, resposta: "Oi, sou o assistente.", numeros: ["27933334444"] },
    { id: "g2", nome: "Fornecedores", ler: true, responder: false, numeros: ["(27) 95555-6666"] },
    { id: "g3", nome: "Antigos", ler: false, responder: true, numeros: ["27944443333"] }] } };

  confere("chaveTel é a mesma regra do banco (DDD + 8 dígitos)",
    chaveTel("5527999674855") === chaveTel("27999674855") && chaveTel("5527999674855") === chaveTel("+55 (27) 99967-4855")
    && chaveTel("5527999674855") === "2799674855", chaveTel("5527999674855"));
  confere("grupo pelo número, com o telefone escrito de qualquer jeito",
    (grupoDoTelefone(cfg, "5527955556666") || {}).nome === "Fornecedores");
  confere("número de fora não cai em grupo nenhum", grupoDoTelefone(cfg, "5527911112222") === null);
  confere("grupo marcado 'clientes' pega o cliente do cadastro",
    (grupoDoTelefone(cfg, "5527988887777", true) || {}).nome === "Clientes");
  confere("sem ser cliente, o mesmo número não entra", grupoDoTelefone(cfg, "5527988887777", false) === null);
  confere("lista branca do motor só leva os grupos marcados para ler",
    chavesLiberadas(cfg).includes(chaveTel("27933334444")) && chavesLiberadas(cfg).includes(chaveTel("27955556666"))
    && !chavesLiberadas(cfg).includes(chaveTel("27944443333")), JSON.stringify(chavesLiberadas(cfg)));
  confere("grupo não marcado para ler não é lido", !podeLer(cfg, "27944443333"));
  confere("robô desligado não lê ninguém", !podeLer({ zapPessoal: { ...cfg.zapPessoal, ligado: false } }, "27933334444"));
  confere("texto da resposta: o do grupo, ou o padrão", textoResposta({ resposta: "x" }) === "x" && textoResposta({}) === RESPOSTA_PADRAO);
  confere("configuração sem nada vem com os padrões (e nada ligado)",
    cfgPessoal({}).ligado === false && cfgPessoal({}).responder === false && cfgPessoal({}).grupos.length === 0
    && cfgPessoal({}).sem_resposta_h === 2);
  confere("número fora de faixa volta ao padrão",
    cfgPessoal({ zapPessoal: { por_dia: 9999, sem_resposta_h: 0 } }).por_dia === PADRAO.por_dia
    && cfgPessoal({ zapPessoal: { sem_resposta_h: 0 } }).sem_resposta_h === 2);
  confere("grupo novo nasce lendo e sem responder", grupoNovo("X").ler === true && grupoNovo("X").responder === false);
  confere("resumo da tela diz o que está ligado",
    resumoPessoal({}) .startsWith("Robô desligado") && resumoPessoal(cfg).includes("responde Clientes"), resumoPessoal(cfg));

  // horário: quinta-feira 10h (expediente) e 21h (fora), domingo (fora)
  const qui10 = new Date("2026-12-03T13:00:00Z");   // 10h de Brasília
  const qui21 = new Date("2026-12-04T00:00:00Z");   // 21h de Brasília (quinta)
  const qui02 = new Date("2026-12-03T05:00:00Z");   // 2h da manhã (silêncio)
  const dom10 = new Date("2026-12-06T13:00:00Z");   // domingo
  const sab14 = new Date("2026-12-05T17:00:00Z");   // sábado 14h (passou do meio-dia)
  confere("expediente: quinta 10h está dentro", noExpediente(cfg, qui10));
  confere("expediente: quinta 21h está fora", !noExpediente(cfg, qui21));
  confere("expediente: domingo está fora", !noExpediente(cfg, dom10));
  confere("expediente: sábado 14h está fora (sábado vai até 12h)", !noExpediente(cfg, sab14));
  confere("silêncio: 2h da manhã está dentro", noSilencio(cfg, qui02) && !noSilencio(cfg, qui10));

  const d1 = decidirResposta(cfg, "27933334444", { em: qui21.toISOString() }, qui21);
  confere("responde fora do expediente, com o texto do grupo", d1.responder && d1.texto === "Oi, sou o assistente.", JSON.stringify(d1));
  confere("não responde dentro do expediente",
    decidirResposta(cfg, "27933334444", { em: qui10.toISOString() }, qui10).motivo === "dentro do expediente");
  confere("não responde na madrugada",
    decidirResposta(cfg, "27933334444", { em: qui02.toISOString() }, qui02).motivo === "silêncio da madrugada");
  confere("grupo sem responder não recebe resposta",
    decidirResposta(cfg, "27955556666", { em: qui21.toISOString() }, qui21).motivo.includes("não é respondido"));
  confere("contato de fora não recebe resposta",
    decidirResposta(cfg, "27911112222", { em: qui21.toISOString() }, qui21).motivo === "contato fora dos grupos");
  confere("número do sistema nunca é respondido",
    decidirResposta(cfg, "27933334444", { em: qui21.toISOString(), excluido: true }, qui21).motivo === "número do sistema");
  confere("quem pediu PARAR não recebe resposta",
    decidirResposta(cfg, "27933334444", { em: qui21.toISOString(), optout: true }, qui21).motivo === "o contato pediu PARAR");
  confere("mensagem antiga não é respondida (motor parado, histórico do celular)",
    decidirResposta(cfg, "27933334444", { em: new Date(qui21.getTime() - 3600000).toISOString() }, qui21).motivo === "mensagem antiga");
  confere("não repete a resposta para o mesmo contato",
    decidirResposta(cfg, "27933334444", { em: qui21.toISOString(), respondido_em: new Date(qui21.getTime() - 3600000).toISOString() }, qui21)
      .motivo === "já respondeu a esse contato há pouco");
  confere("o Danilo respondendo impede o robô",
    decidirResposta(cfg, "27933334444", { em: qui21.toISOString(), respondeu_ele_em: new Date(qui21.getTime() - 60000).toISOString() }, qui21)
      .motivo === "o Danilo já respondeu esse contato");
  confere("teto do dia respeitado",
    decidirResposta(cfg, "27933334444", { em: qui21.toISOString(), hoje: 999 }, qui21).motivo === "teto de respostas do dia");
  confere("com so_fora_horario desligado, responde também no expediente",
    decidirResposta({ zapPessoal: { ...cfg.zapPessoal, so_fora_horario: false } }, "27933334444",
      { em: qui10.toISOString() }, qui10).responder);
  confere("chave geral de resposta desligada: só lê",
    decidirResposta({ zapPessoal: { ...cfg.zapPessoal, responder: false } }, "27933334444", { em: qui21.toISOString() }, qui21)
      .motivo === "resposta automática desligada");
}

// ---------------------------------------------------------------- QR Code desenhado no tablet
{
  const texto = "2@" + "x".repeat(200) + ",abc/def+ghi=";
  const svg = qrSvg(texto);
  const n = qrMatriz(texto).length;
  confere("QR Code sai em SVG do tamanho certo", svg.startsWith("<svg") && svg.includes('viewBox="0 0 ' + (n + 4) * 4),
    svg.slice(0, 60));
  confere("QR Code tem módulos escuros desenhados", (svg.match(/M\d+ \d+h/g) || []).length > 100);
}

// ---------------------------------------------------------------- banco simulado (as mesmas regras do v72)
function banco() {
  const b = { sessao: new Map(), con: { situacao: "desligado", numero: "", dono_id: null, dono_ate: 0, pedido: null, detalhe: "", qr: null },
    chamadas: [], agora: 1e6, chaveValida: CHAVE, ligado: true, responder: true, clientes: false,
    chaves: [chaveTel("27933334444")], clientesChaves: [chaveTel("27988887777")], clientesHash: "h1",
    guardadas: [], fila: [], resultados: [], fora: false, info: null };
  const erro = (msg, code) => ({ ok: false, status: 400, text: async () => JSON.stringify({ message: msg, code }) });
  const resp = (v) => ({ ok: true, status: 200, text: async () => (v === undefined ? "" : JSON.stringify(v)) });
  b.audiosSubidos = [];
  b.buscar = async (url, op) => {
    if (/\/functions\/v1\/zap$/.test(url)) {       // v78: o áudio sobe pela função zap com o cabeçalho x-dtcar-pessoal
      const c = JSON.parse(op.body); b.chamadas.push("zap:" + c.acao);
      if (op.headers["x-dtcar-pessoal"] !== b.chaveValida) return { ok: false, status: 401, text: async () => JSON.stringify({ erro: "Chave inválida" }) };
      if (b.zapFalha) return { ok: false, status: 500, text: async () => JSON.stringify({ erro: "falhou" }) };
      b.audiosSubidos.push(c); return resp({ ok: true });
    }
    const nome = url.split("/rpc/")[1]; const a = JSON.parse(op.body); b.chamadas.push(nome);
    if (op.headers.apikey !== "pub" || op.headers.authorization) return erro("cabeçalho errado");
    if (b.fora) throw new TypeError("fetch failed");
    if (a.p_chave !== b.chaveValida) return erro("Chave do motor da linha pessoal inválida ou revogada.", "28000");
    const comVez = () => b.con.dono_id === a.p_id && b.con.dono_ate > b.agora;
    if (nome === "whatsapp_pessoal_motor_pulso") {
      b.info = a.p_info;
      const vez = !b.con.dono_ate || b.con.dono_ate < b.agora || b.con.dono_id === a.p_id;
      if (vez) { b.con.dono_id = a.p_id; b.con.dono_ate = b.agora + 90000; }
      if (vez) {
        if (a.p_situacao) b.con.situacao = a.p_situacao;
        if (a.p_numero) b.con.numero = a.p_numero;
        if (a.p_detalhe) b.con.detalhe = a.p_detalhe;
        if (a.p_qr === "") b.con.qr = null; else if (a.p_qr) b.con.qr = a.p_qr;
      }
      const pedido = vez ? b.con.pedido : null;
      if (vez && b.con.pedido) b.con.pedido = null;
      return resp({ vez, pedido, ligado: b.ligado, responder: b.responder, transcrever: true, audio: b.audio !== false,
        chaves: b.chaves, clientes: b.clientes, contatos: !!b.contatos, clientes_hash: b.clientes ? b.clientesHash : null,
        ausente: !!b.ausente, ausente_nunca: b.ausenteNunca || [] });
    }
    if (nome === "whatsapp_pessoal_motor_contatos") {
      if (!b.contatos) return resp(0);
      b.agenda = (b.agenda || []).concat(a.p_contatos); return resp(a.p_contatos.length);
    }
    if (nome === "whatsapp_pessoal_motor_clientes")
      return resp({ chaves: b.clientes ? b.clientesChaves : [], hash: b.clientes ? b.clientesHash : "" });
    if (nome === "whatsapp_pessoal_motor_ler")
      return resp(Object.fromEntries(a.p_chaves.filter((k) => b.sessao.has(k)).map((k) => [k, JSON.parse(b.sessao.get(k))])));
    if (nome === "whatsapp_pessoal_motor_gravar") {
      let n = 0;
      for (const k in a.p_itens) { n++; if (a.p_itens[k] === null) b.sessao.delete(k); else b.sessao.set(k, JSON.stringify(a.p_itens[k])); }
      return resp(n);
    }
    if (nome === "whatsapp_pessoal_motor_guardar") {
      let g = 0, r = 0;
      for (const m of a.p_msgs) {
        if (b.guardadas.some((x) => x.msg_id === m.msg_id)) continue;
        b.guardadas.push(m); g++;
        if (!m.de_mim && b.responder) { b.fila.push({ id: b.fila.length + 1, telefone: m.telefone, texto: "resposta do assistente", situacao: "pendente" }); r++; }
      }
      return resp({ guardadas: g, fora: 0, respostas: r });
    }
    if (nome === "whatsapp_pessoal_motor_proxima") {
      if (!comVez()) return erro("O motor não está com a linha pessoal.", "55000");
      if (b.fila.some((f) => f.situacao === "enviando")) return resp({ tem: false, motivo: "uma resposta já está saindo" });
      const f = b.fila.find((x) => x.situacao === "pendente");
      if (!f) return resp({ tem: false });
      f.situacao = "enviando";
      return resp({ tem: true, id: f.id, telefone: f.telefone, texto: f.texto });
    }
    if (nome === "whatsapp_pessoal_motor_resultado") {
      const f = b.fila.find((x) => x.id === a.p_fila);
      if (f) f.situacao = a.p_ok ? "enviada" : "erro";
      b.resultados.push(a); return resp();
    }
    if (nome === "whatsapp_pessoal_motor_grupos") { b.gruposPublicados = a.p_lista; return resp(a.p_lista.length); }
    if (nome === "whatsapp_pessoal_motor_grupo_proxima") {
      if (!comVez()) return erro("O motor não está com a linha pessoal.", "55000");
      const f = (b.filaGrupo || []).find((x) => x.situacao === "pendente");
      if (!f || (b.filaGrupo || []).some((x) => x.situacao === "enviando")) return resp({ tem: false });
      f.situacao = "enviando";
      return resp({ tem: true, id: f.id, jid: f.jid, texto: f.texto, ids: f.ids, numeros: f.numeros });
    }
    if (nome === "whatsapp_pessoal_motor_grupo_resultado") {
      const f = (b.filaGrupo || []).find((x) => x.id === a.p_fila);
      if (f) { f.situacao = a.p_ok ? "enviada" : "erro"; f.erro = a.p_erro; }
      return resp();
    }
    return erro("função desconhecida: " + nome);
  };
  return b;
}
function fabrica() {
  const f = { sockets: [] };
  f.criar = (opcoes) => {
    const ouvintes = {};
    const s = { opcoes, fechado: false, user: { id: "5527997696545:3@s.whatsapp.net" },
      ev: { on: (n, fn) => { (ouvintes[n] ||= []).push(fn); } },
      emitir: async (n, v) => { for (const fn of ouvintes[n] || []) await fn(v); },
      end: () => { s.fechado = true; }, enviadas: [], presencas: [],
      onWhatsApp: async (n) => [{ exists: true, jid: n + "@s.whatsapp.net" }],
      grupos: {}, groupFetchAllParticipating: async () => s.grupos, groupMetadata: async (jid) => { if (!s.grupos[jid]) throw new Error("grupo não existe"); return s.grupos[jid]; },
      presenceSubscribe: async () => {}, sendPresenceUpdate: async (p) => { s.presencas.push(p); },
      sendMessage: async (jid, c) => { if (s.falhaEnvio) throw new Error("sem rede");
        s.enviadas.push({ jid, texto: c.text }); return { key: { id: "M" + (s.enviadas.length) } }; } };
    f.sockets.push(s); return s;
  };
  return f;
}
const novo = (b, f, extra = {}) => criarMotorPessoal({
  config: { url: "https://x.supabase.co", publica: "pub", chave: CHAVE, aparelho: "Tablet da oficina" },
  buscar: (u, o) => b.buscar(u, o), criarSocket: f.criar, saida: silencioso, agora: () => b.agora,
  versaoWa: async () => [2, 3000, 1], desenharQr: () => "<svg>qr</svg>", esperar: async () => {}, ...extra });
function sessaoVinculada(b) {
  b.sessao.set("creds", JSON.stringify({ me: { id: "5527997696545:3@s.whatsapp.net" }, registered: false,
    noiseKey: { private: { type: "Buffer", data: "AQID" }, public: { type: "Buffer", data: "BAUG" } },
    signedIdentityKey: { private: { type: "Buffer", data: "AQID" }, public: { type: "Buffer", data: "BAUG" } },
    signedPreKey: { keyPair: { private: { type: "Buffer", data: "AQID" }, public: { type: "Buffer", data: "BAUG" } }, signature: { type: "Buffer", data: "AQID" }, keyId: 1 },
    registrationId: 1, advSecretKey: "x", processedHistoryMessages: [], nextPreKeyId: 1, firstUnuploadedPreKeyId: 1,
    accountSyncCounter: 0, accountSettings: { unarchiveChats: false } }));
}
const recebida = (id, tel, texto = "oi", extra = {}) => ({
  key: { id, remoteJid: tel + "@s.whatsapp.net", remoteJidAlt: tel + "@s.whatsapp.net", fromMe: false, ...extra },
  pushName: "Contato", messageTimestamp: 1764700000, message: { conversation: texto } });

// 1) liga, conecta, e o filtro barra no tablet quem está fora da lista branca
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  confere("o motor pega a linha e abre a conexão", f.sockets.length === 1 && b.con.dono_id);
  const s = f.sockets[0];
  confere("não fica 'online' (o celular dele continua recebendo notificação)",
    s.opcoes.markOnlineOnConnect === false && s.opcoes.syncFullHistory === false);
  confere("o aparelho aparece como DTCar Meu Número (separado do da oficina)",
    JSON.stringify(s.opcoes.browser).includes("DTCar Meu N"));
  await s.emitir("connection.update", { connection: "open" }); await espera();
  confere("conectado: grava a situação e o número", b.con.situacao === "conectado" && b.con.numero === "5527997696545");

  await s.emitir("messages.upsert", { type: "notify", messages: [
    recebida("A1", "5527933334444", "meu carro está falhando"),
    recebida("A2", "5527911112222", "almoço domingo?")] });
  await espera(60);
  confere("só o contato liberado é mandado ao banco",
    b.guardadas.length === 1 && b.guardadas[0].msg_id === "A1", JSON.stringify(b.guardadas.map((x) => x.msg_id)));
  confere("a mensagem de fora do filtro não sai do tablet (nem o texto)",
    !JSON.stringify(b.guardadas).includes("almoço"), JSON.stringify(b.guardadas));
  confere("conta as que ficaram de fora para o Danilo ver na tela", m.estado.fora === 1);

  // 1.5: o que o WhatsApp entregou de uma vez ao reconectar (type append) ENTRA — é o que chegou com o robô fora do ar.
  // Se é antiga demais para responder, quem decide é o banco; aqui ela é guardada para o Danilo ver na Central.
  await s.emitir("messages.upsert", { type: "append", messages: [
    recebida("A3", "5527933334444", "mandei enquanto o robô estava fora"),
    recebida("A3b", "5527911112222", "almoço de sábado?")] });
  await espera(40);
  confere("mensagem entregue ao reconectar entra (não é histórico)", b.guardadas.some((x) => x.msg_id === "A3"));
  confere("…mas o filtro do tablet vale igual para ela", !JSON.stringify(b.guardadas).includes("sábado") && m.estado.fora === 2);
  confere("conta separado quantas chegaram com o robô fora do ar", m.estado.recebidasOffline === 2 && m.estado.recebidas === 4,
    m.estado.recebidasOffline + "/" + m.estado.recebidas);

  // mensagem individual que chegou cifrada e não abriu (sessão estragada): não vira linha, mas é contada no diagnóstico
  await s.emitir("messages.upsert", { type: "notify", messages: [{
    key: { id: "A3c", remoteJid: "5527933334444@s.whatsapp.net", fromMe: false }, messageTimestamp: 1764700000, messageStubType: 2 }] });
  await espera(40);
  confere("mensagem sem conteúdo não entra e é contada", !b.guardadas.some((x) => x.msg_id === "A3c") && m.estado.semConteudo === 1
    && m.estado.recebidas === 5 && m.estado.logs.some((l) => l.includes("sem conteúdo")));

  // grupo do WhatsApp nunca entra nesta linha
  await s.emitir("messages.upsert", { type: "notify", messages: [{
    key: { id: "A4", remoteJid: "120363000000000002@g.us", fromMe: false }, pushName: "Grupo",
    messageTimestamp: 1764700000, message: { conversation: "mensagem de grupo" } }] });
  await espera(40);
  confere("mensagem de grupo não entra na linha pessoal", !b.guardadas.some((x) => x.msg_id === "A4"));
  await m.parar();
}

// 2) resposta automática: sai pela fila, uma por vez, e o resultado volta ao banco
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  const s = f.sockets[0];
  await s.emitir("connection.update", { connection: "open" }); await espera();
  await s.emitir("messages.upsert", { type: "notify", messages: [recebida("B1", "5527933334444", "está aberto?")] });
  await espera(80);
  confere("a resposta gravada sai pelo WhatsApp", s.enviadas.length === 1 && s.enviadas[0].texto === "resposta do assistente",
    JSON.stringify(s.enviadas));
  confere("o resultado do envio volta ao banco", b.resultados.length === 1 && b.resultados[0].p_ok === true);
  confere("a fila fica marcada como enviada", b.fila[0].situacao === "enviada");
  // 1.5: a resposta que o PRÓPRIO robô mandou volta pelo WhatsApp como "append" (fromMe): não pode virar "de mim" no banco,
  // senão o sistema acharia que o Danilo respondeu e pararia de responder aquele contato
  const antes = b.guardadas.length;
  await s.emitir("messages.upsert", { type: "append", messages: [{
    key: { id: "M1", remoteJid: "5527933334444@s.whatsapp.net", fromMe: true }, messageTimestamp: 1764700100,
    message: { conversation: "resposta do assistente" } }] });
  // já a mensagem que o Danilo mandou do CELULAR dele enquanto o robô estava fora entra como "de mim"
  await s.emitir("messages.upsert", { type: "append", messages: [{
    key: { id: "D1", remoteJid: "5527933334444@s.whatsapp.net", fromMe: true }, messageTimestamp: 1764700200,
    message: { conversation: "já estou indo" } }] });
  await espera(60);
  confere("a resposta do próprio robô não volta como 'de mim'", !b.guardadas.some((x) => x.msg_id === "M1"));
  confere("a mensagem do celular do Danilo que chegou atrasada entra como 'de mim'",
    b.guardadas.some((x) => x.msg_id === "D1" && x.de_mim === true) && b.guardadas.length === antes + 1);
  await m.parar();
}

// 3) envio que falha não é reenviado sozinho
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  const s = f.sockets[0]; s.falhaEnvio = true;
  await s.emitir("connection.update", { connection: "open" }); await espera();
  await s.emitir("messages.upsert", { type: "notify", messages: [recebida("C1", "5527933334444")] });
  await espera(80);
  confere("envio que falhou vira erro no banco, sem reenviar",
    b.resultados.length === 1 && b.resultados[0].p_ok === false && b.fila[0].situacao === "erro" && s.enviadas.length === 0);
  await m.parar();
}

// 4) grupo "todos os clientes": o motor busca as chaves e guarda no aparelho
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); b.clientes = true; const m = novo(b, f);
  await m.volta(); await espera();
  const s = f.sockets[0];
  await s.emitir("connection.update", { connection: "open" }); await espera();
  confere("pediu a lista de clientes ao banco", b.chamadas.includes("whatsapp_pessoal_motor_clientes"));
  confere("cliente do cadastro passa a ser liberado", m.liberado("5527988887777") && !m.liberado("5527911112222"));
  const antes = b.chamadas.filter((c) => c === "whatsapp_pessoal_motor_clientes").length;
  await m.volta(); await espera();
  confere("com o mesmo resumo (hash), não pede a lista de novo",
    b.chamadas.filter((c) => c === "whatsapp_pessoal_motor_clientes").length === antes);
  b.clientesHash = "h2"; b.clientesChaves = [chaveTel("27977778888")];
  await m.volta(); await espera();
  confere("mudou o cadastro: pede a lista nova",
    m.liberado("5527977778888") && !m.liberado("5527988887777"));
  await m.parar();
}

// 5) robô desligado na tela: fecha a conexão e não guarda nada
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  const s = f.sockets[0];
  await s.emitir("connection.update", { connection: "open" }); await espera();
  b.ligado = false;
  await m.volta(); await espera();
  confere("robô desligado na tela fecha a conexão do número pessoal", s.fechado && !m.estado.aberto);
  await m.volta(); await espera();
  confere("desligado, não abre outra conexão", f.sockets.length === 1);
  await m.parar();
}

// 6) pedido da tela: pareamento mostra o QR e desconectar apaga a sessão
{
  const b = banco(), f = fabrica(); const m = novo(b, f);   // sem sessão: nada de celular vinculado
  await m.volta(); await espera();
  confere("sem o número vinculado, não conecta sozinho (espera o Danilo pedir)", f.sockets.length === 0);
  b.con.pedido = "parear";
  await m.volta(); await espera();
  confere("pedido 'parear' abre a conexão para o QR Code", f.sockets.length === 1);
  const s = f.sockets[0];
  await s.emitir("connection.update", { qr: "2@qrcode-do-whatsapp" }); await espera();
  confere("o QR Code vai para a tela", b.con.qr === "<svg>qr</svg>" && b.con.situacao === "pareando", b.con.situacao);
  await s.emitir("connection.update", { connection: "open" }); await espera();
  confere("vinculado: o QR sai da tela", b.con.qr === null && b.con.situacao === "conectado");

  await m.parar();
}

// 6b) QR vencido sem leitura: a tela não fica com o QR morto e o robô gera outro sozinho (janela de 10 min)
{
  const b = banco(), f = fabrica(); const m = novo(b, f);
  b.con.pedido = "parear";
  await m.volta(); await espera();
  const s1 = f.sockets[0];
  await s1.emitir("connection.update", { qr: "2@primeiro" }); await espera();
  confere("6b: primeiro QR na tela", b.con.qr === "<svg>qr</svg>");
  await s1.emitir("connection.update", { connection: "close", lastDisconnect: { error: { output: { statusCode: 408 } } } }); await espera();
  confere("6b: QR vencido sai da tela", b.con.qr === null && b.con.situacao === "pareando", String(b.con.qr) + " " + b.con.situacao);
  b.agora += 6000; await m.volta(); await espera();
  confere("6b: o robô abre outra conexão sozinho, sem novo clique", f.sockets.length === 2, String(f.sockets.length));
  await f.sockets[1].emitir("connection.update", { qr: "2@segundo" }); await espera();
  confere("6b: QR novo na tela", b.con.qr === "<svg>qr</svg>");
  await f.sockets[1].emitir("connection.update", { connection: "close", lastDisconnect: { error: { output: { statusCode: 408 } } } }); await espera();
  b.agora += 11 * 60 * 1000; await m.volta(); await espera();
  confere("6b: passou a janela sem vincular: para e pede novo clique", f.sockets.length === 2 && b.con.qr === null && b.con.situacao === "desligado" && /Vincular/.test(b.con.detalhe), b.con.situacao + " " + b.con.detalhe);
  await m.parar();
}

// 6c) pedido da tela: desconectar apaga a sessão
{
  const b = banco(), f = fabrica(); const m = novo(b, f);
  sessaoVinculada(b);
  b.con.pedido = "desconectar";
  await m.volta(); await espera();
  confere("pedido 'desconectar' apaga a sessão e desliga", !b.sessao.has("creds") && b.con.situacao === "desligado");
  await m.parar();
}

// 7) celular desvinculou o aparelho: apaga a sessão e avisa a tela
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  const s = f.sockets[0];
  await s.emitir("connection.update", { connection: "open" }); await espera();
  await s.emitir("connection.update", { connection: "close",
    lastDisconnect: { error: Object.assign(new Error("saiu"), { output: { statusCode: 401 } }) } });
  await espera(40);
  confere("desvinculado pelo celular: sessão apagada e tela avisada",
    !b.sessao.has("creds") && b.con.situacao === "desligado" && b.con.detalhe.includes("desvinculou"), b.con.detalhe);
  await m.parar();
}

// 8) chave recusada: o motor para e não fica batendo no banco
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); b.chaveValida = "outra"; const m = novo(b, f);
  await m.volta(); await espera();
  confere("chave recusada: o motor para e não conecta", m.estado.parado && f.sockets.length === 0);
  const antes = b.chamadas.length;
  await m.volta();
  confere("parado, não chama mais o banco", b.chamadas.length === antes);
}

// 9) outro processo com a linha: este não conecta (nunca duas conexões na mesma sessão)
{
  const b = banco(), f = fabrica(); sessaoVinculada(b);
  b.con.dono_id = "outro"; b.con.dono_ate = b.agora + 90000;
  const m = novo(b, f);
  await m.volta(); await espera();
  confere("sem a vez, não abre a conexão", f.sockets.length === 0);
  await m.parar();
}

// 10) banco fora do ar não derruba nada nem perde a sessão
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  const s = f.sockets[0];
  await s.emitir("connection.update", { connection: "open" }); await espera();
  b.fora = true;
  await m.volta(); await espera();
  confere("banco fora do ar: segue conectado e não quebra", m.estado.aberto && !m.estado.parado);
  b.fora = false;
  await s.emitir("messages.upsert", { type: "notify", messages: [recebida("D1", "5527933334444")] });
  await espera(60);
  confere("quando o banco volta, as mensagens entram", b.guardadas.some((x) => x.msg_id === "D1"));
  await m.parar();
}

// 11) informação no sinal: versão, aparelho e contadores (é o que a tela mostra)
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  confere("o sinal leva versão, aparelho e contadores",
    b.info && b.info.versao === VERSAO && b.info.aparelho === "Tablet da oficina" && "fora_do_filtro" in b.info
    && "recebidas_offline" in b.info && "sem_conteudo" in b.info && Array.isArray(b.info.log) && typeof b.info.conexoes === "number",
    JSON.stringify(b.info));
  confere("vinculado() reconhece a sessão feita por QR Code",
    vinculado({ me: { id: "x" } }) && !vinculado({}) && !vinculado(null));
  await m.parar();
}

// ---- ligação não atendida (v74): o motor registra; quem decide é o banco ----
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  const s = f.sockets[0];
  await s.emitir("connection.update", { connection: "open" }); await espera();

  // perdida de contato liberado: vira registro tipo "ligacao" com o id da chamada
  await s.emitir("call", [{ id: "c1", chatId: "5527933334444@s.whatsapp.net", status: "offer" }]); await espera();
  confere("ligação tocando ainda não sai do tablet", !b.guardadas.some((x) => x.msg_id === "lig_c1"));
  await s.emitir("call", [{ id: "c1", chatId: "5527933334444@s.whatsapp.net", status: "timeout" }]); await espera();
  const lig = b.guardadas.find((x) => x.msg_id === "lig_c1");
  confere("perdida registrada no banco", !!lig && lig.tipo === "ligacao" && lig.texto === "[ligação perdida]",
    JSON.stringify(lig));
  confere("a perdida leva o telefone certo", lig && lig.telefone === "5527933334444");

  // atendida: nada
  await s.emitir("call", [{ id: "c2", chatId: "5527933334444@s.whatsapp.net", status: "offer" },
                          { id: "c2", chatId: "5527933334444@s.whatsapp.net", status: "accept" }]); await espera();
  confere("ligação atendida não registra nada", !b.guardadas.some((x) => x.msg_id === "lig_c2"));

  // recusada: tipo próprio
  await s.emitir("call", [{ id: "c3", chatId: "5527933334444@s.whatsapp.net", status: "offer" }]);
  await s.emitir("call", [{ id: "c3", chatId: "5527933334444@s.whatsapp.net", status: "reject" }]); await espera();
  const rec = b.guardadas.find((x) => x.msg_id === "lig_c3");
  confere("recusada registrada com o tipo próprio", !!rec && rec.tipo === "ligacao_recusada", JSON.stringify(rec));

  // A PORTA vale para ligação: contato fora da lista branca NÃO sai do tablet
  await s.emitir("call", [{ id: "c4", chatId: "5527911112222@s.whatsapp.net", status: "offer" },
                          { id: "c4", chatId: "5527911112222@s.whatsapp.net", status: "timeout" }]); await espera();
  confere("ligação de contato fora da lista não sai do tablet", !b.guardadas.some((x) => x.msg_id === "lig_c4"));

  // ligação de grupo nunca entra
  await s.emitir("call", [{ id: "c5", chatId: "123456@g.us", isGroup: true, status: "offer" },
                          { id: "c5", chatId: "123456@g.us", isGroup: true, status: "timeout" }]); await espera();
  confere("ligação de grupo não entra", !b.guardadas.some((x) => x.msg_id === "lig_c5"));

  // quem ligou e DESISTIU antes de atender chega como "terminate": é a perdida mais comum
  await s.emitir("call", [{ id: "c6", chatId: "5527933334444@s.whatsapp.net", status: "offer" }]);
  await s.emitir("call", [{ id: "c6", chatId: "5527933334444@s.whatsapp.net", status: "terminate" }]); await espera();
  const des = b.guardadas.find((x) => x.msg_id === "lig_c6");
  confere("quem desistiu da ligação conta como perdida", !!des && des.tipo === "ligacao", JSON.stringify(des));

  // "terminate" DEPOIS de atendida é só o fim da conversa: nada é registrado
  await s.emitir("call", [{ id: "c7", chatId: "5527933334444@s.whatsapp.net", status: "offer" },
                          { id: "c7", chatId: "5527933334444@s.whatsapp.net", status: "accept" },
                          { id: "c7", chatId: "5527933334444@s.whatsapp.net", status: "terminate" }]); await espera();
  confere("terminate depois de atendida não registra nada", !b.guardadas.some((x) => x.msg_id === "lig_c7"));

  // contato que chega como @lid (sem o telefone no jid): vale o callerPn do evento
  await s.emitir("call", [{ id: "c8", chatId: "98765@lid", callerPn: "5527933334444@s.whatsapp.net", status: "offer" },
                          { id: "c8", chatId: "98765@lid", callerPn: "5527933334444@s.whatsapp.net", status: "timeout" }]); await espera();
  const lid = b.guardadas.find((x) => x.msg_id === "lig_c8");
  confere("ligação de contato @lid usa o telefone do callerPn", !!lid && lid.telefone === "5527933334444", JSON.stringify(lid));

  // a REAÇÃO do próprio Danilo vai ao banco (é o que cancela a resposta da recusada); a de outra pessoa não
  await s.emitir("messages.upsert", { type: "notify", messages: [{
    key: { id: "RX1", remoteJid: "5527933334444@s.whatsapp.net", fromMe: true },
    messageTimestamp: Math.floor(Date.now() / 1000), message: { reactionMessage: { text: "👍", key: { id: "A1" } } } }] });
  await espera();
  const rx = b.guardadas.find((x) => x.msg_id === "RX1");
  confere("a reação do Danilo vai ao banco como tipo reacao", !!rx && rx.tipo === "reacao" && rx.de_mim === true,
    JSON.stringify(rx));
  await s.emitir("messages.upsert", { type: "notify", messages: [{
    key: { id: "RX2", remoteJid: "5527933334444@s.whatsapp.net", fromMe: false },
    messageTimestamp: Math.floor(Date.now() / 1000), message: { reactionMessage: { text: "👍", key: { id: "A1" } } } }] });
  await espera();
  confere("a reação de OUTRA pessoa não vira registro", !b.guardadas.some((x) => x.msg_id === "RX2"));
  // tirar a reação chega com o texto vazio: não é manifestação, não pode cancelar a resposta
  await s.emitir("messages.upsert", { type: "notify", messages: [{
    key: { id: "RX3", remoteJid: "5527933334444@s.whatsapp.net", fromMe: true },
    messageTimestamp: Math.floor(Date.now() / 1000), message: { reactionMessage: { text: "", key: { id: "A1" } } } }] });
  await espera();
  confere("reação removida (texto vazio) não vira registro", !b.guardadas.some((x) => x.msg_id === "RX3"));
  await m.parar();
}

// ---- decidirLigacao: as regras puras (cópia da SQL whatsapp_pessoal_decidir_ligacao) ----
{
  const cfg = { zapPessoal: { ligado: true, responder: true, so_fora_horario: true,
    horario: { dias: [1, 2, 3, 4, 5, 6, 7], inicio: "00:00", fim: "23:59", sabado_fim: "23:59" },
    silencio: { de: "03:00", ate: "03:01" },
    grupos: [{ id: "g1", nome: "Clientes", ler: true, responder: true, numeros: ["27933334444"] }] } };
  const agora = new Date("2026-12-03T17:00:00Z");   // quinta 14h de Brasília, DENTRO do expediente
  const d1 = decidirLigacao(cfg, "5527933334444", { em: agora.toISOString() }, agora);
  confere("a perdida responde mesmo dentro do expediente", d1.responder === true && d1.espera_min === 0, d1.motivo);
  confere("a mensagem no mesmo horário NÃO responde (continua só fora do expediente)",
    decidirResposta(cfg, "27933334444", { em: agora.toISOString() }, agora).motivo === "dentro do expediente");
  const d2 = decidirLigacao(cfg, "5527933334444", { em: agora.toISOString(), recusada: true }, agora);
  confere("a recusada espera 2 minutos por padrão", d2.responder === true && d2.espera_min === 2);
  const cfgLig = (lig) => ({ zapPessoal: { ...cfg.zapPessoal, ligacao: lig } });
  confere("recusada desligada na tela", decidirLigacao(cfgLig({ recusada: false }), "5527933334444",
    { em: agora.toISOString(), recusada: true }, agora).motivo === "ligação recusada não é respondida");
  confere("chave da ligação desligada", decidirLigacao(cfgLig({ responder: false }), "5527933334444",
    { em: agora.toISOString() }, agora).motivo === "resposta a ligação desligada");
  confere("'só fora do expediente' da ligação segura dentro do horário",
    decidirLigacao(cfgLig({ so_fora_horario: true }), "5527933334444", { em: agora.toISOString() }, agora).motivo === "dentro do expediente");
  confere("minutos da recusada valem o que a tela gravar", decidirLigacao(cfgLig({ recusada_min: 7 }), "5527933334444",
    { em: agora.toISOString(), recusada: true }, agora).espera_min === 7);
  confere("minutos fora da faixa voltam ao padrão", cfgPessoal(cfgLig({ recusada_min: 999 })).ligacao.recusada_min === 2);
  const noite = new Date("2026-12-04T02:30:00Z");   // 23h30 de Brasília
  const cfgSil = { zapPessoal: { ...cfg.zapPessoal, silencio: { de: "22:00", ate: "07:00" } } };
  confere("a madrugada segura até a ligação",
    decidirLigacao(cfgSil, "5527933334444", { em: noite.toISOString() }, noite).motivo === "silêncio da madrugada");
  confere("ligação antiga não é respondida",
    decidirLigacao(cfg, "5527933334444", { em: new Date(agora - 7200000).toISOString() }, agora).motivo === "ligação antiga");
  confere("fora dos grupos fica mudo", decidirLigacao(cfg, "5527900001111", { em: agora.toISOString() }, agora).motivo === "contato fora dos grupos");
  confere("texto padrão da ligação", textoLigacao(cfg).includes("não conseguiu atender a sua ligação"));
  confere("texto da tela vence o padrão", textoLigacao(cfgLig({ texto: "Oi! Vi sua ligação." })) === "Oi! Vi sua ligação.");
  confere("o resumo da tela cita a ligação", resumoPessoal(cfg).includes("ligação não atendida"));
}

// ---- pausa do almoço (v73): no almoço a oficina está fechada, então conta como FORA do expediente ----
{
  const H = { dias: [1, 2, 3, 4, 5, 6], inicio: "08:00", fim: "18:00", sabado_fim: "12:00", pausa: { de: "11:00", ate: "13:00" } };
  // 03/12/2026 é quinta; Brasília é UTC-3
  const em = (hhmm) => new Date(`2026-12-03T${String(Number(hhmm.split(":")[0]) + 3).padStart(2, "0")}:${hhmm.split(":")[1]}:00Z`);
  const cfgH = (h) => ({ zapPessoal: { horario: h } });
  confere("pausa: 10h está no expediente", noExpediente(cfgH(H), em("10:00")) === true);
  confere("pausa: 11h em ponto já é almoço", noExpediente(cfgH(H), em("11:00")) === false);
  confere("pausa: 11h30 (almoço) fica fora do expediente", noExpediente(cfgH(H), em("11:30")) === false);
  confere("pausa: 12h59 ainda é almoço", noExpediente(cfgH(H), em("12:59")) === false);
  confere("pausa: 13h em ponto volta ao expediente", noExpediente(cfgH(H), em("13:00")) === true);
  confere("pausa: 21h continua fora", noExpediente(cfgH(H), em("21:00")) === false);
  confere("sem pausa: 11h30 segue no expediente", noExpediente(cfgH({ ...H, pausa: null }), em("11:30")) === true);
  confere("pausa não ressuscita dia desmarcado", noExpediente(cfgH({ ...H, dias: [] }), em("11:30")) === false);
  for (const ruim of [{ de: "13:00", ate: "11:00" }, { de: "onze", ate: "13:00" }, { de: "11:00" }, { ate: "13:00" }, "almoço", 0])
    confere("pausa inválida é ignorada: " + JSON.stringify(ruim), pausaValida(ruim) === null);
  confere("pausa válida é aceita", JSON.stringify(pausaValida({ de: "11:00", ate: "13:00" })) === '{"de":"11:00","ate":"13:00"}');
  confere("pausa inválida não fica gravada na cfg", cfgPessoal(cfgH({ ...H, pausa: { de: "x", ate: "y" } })).horario.pausa === null);
  confere("pausa válida fica na cfg", (cfgPessoal(cfgH(H)).horario.pausa || {}).ate === "13:00");
  confere("pausa inválida não derruba o expediente", noExpediente(cfgH({ ...H, pausa: { de: "x", ate: "y" } }), em("11:30")) === true);

  // a decisão de responder acompanha a pausa
  const cfg = { zapPessoal: { ligado: true, responder: true, so_fora_horario: true, horario: H,
    silencio: { de: "22:00", ate: "07:00" },
    grupos: [{ id: "g1", nome: "Clientes", ler: true, responder: true, resposta: "Oi, sou o assistente.", numeros: ["27933334444"] }] } };
  const noAlmoco = decidirResposta(cfg, "27933334444", { em: em("11:30").toISOString() }, em("11:30"));
  confere("no almoço o robô responde", noAlmoco.responder === true, noAlmoco.motivo);
  confere("às 10h continua calado",
    decidirResposta(cfg, "27933334444", { em: em("10:00").toISOString() }, em("10:00")).motivo === "dentro do expediente");
  const semPausa = { zapPessoal: { ...cfg.zapPessoal, horario: { ...H, pausa: null } } };
  confere("sem pausa, às 11h30 continua calado",
    decidirResposta(semPausa, "27933334444", { em: em("11:30").toISOString() }, em("11:30")).motivo === "dentro do expediente");
}

// 3) agenda do WhatsApp (v76, motor 1.3): só sobe com a chave ligada na tela; só nome e número; sem número de verdade não vale
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  const s = f.sockets[0];
  await s.emitir("connection.update", { connection: "open" }); await espera();
  await s.emitir("contacts.upsert", [
    { id: "5527911112222@s.whatsapp.net", name: "Maria Souza", notify: "mari" },
    { id: "999@lid", phoneNumber: "5527922223333@s.whatsapp.net", notify: "Pedro" },
    { id: "888@lid" },                                   // sem número: não serve
    { id: "123@s.whatsapp.net", name: "Curto" },        // número curto demais
    { id: "120363000@g.us", name: "Grupo" }]);          // grupo nunca
  await s.emitir("contacts.update", [{ id: "5527911112222@s.whatsapp.net", notify: "Mari" }]);   // sem nome salvo: não apaga o nome
  await m.volta(); await espera();
  confere("agenda desligada na tela: nada sobe", !(b.agenda || []).length && !b.chamadas.includes("whatsapp_pessoal_motor_contatos"));
  b.contatos = true;
  await m.volta(); await espera();
  const ag = b.agenda || [];
  confere("ligada: sobem os 2 contatos com número de telefone", ag.length === 2, JSON.stringify(ag));
  confere("o nome salvo vale mais que o apelido", (ag.find((x) => x.telefone === "5527911112222") || {}).nome === "Maria Souza");
  confere("o número vem do phoneNumber quando o id é @lid", ag.some((x) => x.telefone === "5527922223333" && x.nome === "Pedro"));
  confere("só vai nome e número", ag.every((x) => Object.keys(x).sort().join() === "nome,telefone"));
  const n = ag.length; await m.volta(); await espera();
  confere("não manda de novo o que já mandou", (b.agenda || []).length === n);
  await s.emitir("contacts.update", [{ id: "5527911112222@s.whatsapp.net", name: "Maria S. Oficina" }]); await m.volta(); await espera();
  confere("nome mudou: manda só esse", (b.agenda || []).length === n + 1 && b.agenda[n].nome === "Maria S. Oficina");
  b.contatos = false; await m.volta(); b.contatos = true; await m.volta(); await espera();
  confere("desligou e ligou de novo: manda tudo outra vez", (b.agenda || []).length === n + 1 + 2);
}

// 3) v78: áudio recebido sobe pela função zap (pasta privada do servidor); só de contato liberado; duração vai junto do texto
{
  const b = banco(), f = fabrica(); sessaoVinculada(b);
  const m = novo(b, f, { baixarMidia: async () => Buffer.from("OggS-audio-de-teste") });
  await m.volta(); await espera();
  const s = f.sockets[0];
  await s.emitir("connection.update", { connection: "open" }); await espera();
  const audio = (id, tel, seg = 12, extra = {}) => ({ key: { id, remoteJid: tel + "@s.whatsapp.net", fromMe: false, ...extra }, pushName: "Contato",
    messageTimestamp: 1764700000, message: { audioMessage: { mimetype: "audio/ogg; codecs=opus", seconds: seg, fileLength: 20000, ptt: true } } });
  await s.emitir("messages.upsert", { type: "notify", messages: [audio("AU1", "5527933334444"), audio("AU2", "5527911112222")] });
  await espera(60); await m.volta(); await espera(60);
  confere("áudio de contato liberado sobe com o id, o tipo e o arquivo em base64",
    b.audiosSubidos.length === 1 && b.audiosSubidos[0].msg_id === "AU1" && b.audiosSubidos[0].acao === "audio"
    && Buffer.from(b.audiosSubidos[0].base64, "base64").toString() === "OggS-audio-de-teste" && b.audiosSubidos[0].mime === "audio/ogg", JSON.stringify(b.audiosSubidos.map((x) => x.msg_id)));
  confere("áudio de contato FORA do filtro não sai do tablet", !JSON.stringify(b.audiosSubidos).includes("AU2") && !b.guardadas.some((x) => x.msg_id === "AU2"));
  confere("a duração do áudio vai junto da mensagem para o banco", (b.guardadas.find((x) => x.msg_id === "AU1") || {}).audio_seg === 12, JSON.stringify(b.guardadas));
  confere("a mensagem do próprio Danilo (de_mim) não sobe como áudio do contato", (await (async () => {
    const antes = b.audiosSubidos.length;
    await s.emitir("messages.upsert", { type: "notify", messages: [audio("AU3", "5527933334444", 5, { fromMe: true })] }); await espera(60); await m.volta(); await espera(40);
    return b.audiosSubidos.length === antes; })()));
  // sem o v78 no banco (o sinal não traz "audio"): nada sobe e a fila não passa de 50
  const b2 = banco(), f2 = fabrica(); sessaoVinculada(b2); b2.audio = false;
  const m2 = novo(b2, f2, { baixarMidia: async () => Buffer.from("x") });
  await m2.volta(); await espera(); const s2 = f2.sockets[0];
  await s2.emitir("connection.update", { connection: "open" }); await espera();
  await s2.emitir("messages.upsert", { type: "notify", messages: [audio("AU9", "5527933334444")] }); await espera(60); await m2.volta(); await espera(40);
  confere("sem o v78 no banco nenhum áudio sobe (e a mensagem continua guardada)", b2.audiosSubidos.length === 0 && b2.guardadas.length === 1);
  // falha do servidor: tenta de novo no próximo sinal, até 3 vezes, e desiste sem travar o resto
  const b3 = banco(), f3 = fabrica(); sessaoVinculada(b3); b3.zapFalha = true;
  const m3 = novo(b3, f3, { baixarMidia: async () => Buffer.from("x") });
  await m3.volta(); await espera(); const s3 = f3.sockets[0];
  await s3.emitir("connection.update", { connection: "open" }); await espera();
  await s3.emitir("messages.upsert", { type: "notify", messages: [audio("AU7", "5527933334444")] }); await espera(60);
  for (let i = 0; i < 4; i++) { await m3.volta(); await espera(40); }
  confere("servidor falhando: 3 tentativas e desiste (fila vazia, erro contado)", m3.estado.audios.length === 0 && m3.estado.audiosErro === 1
    && b3.chamadas.filter((c) => c === "zap:audio").length === 3, JSON.stringify([m3.estado.audios.length, m3.estado.audiosErro, b3.chamadas.filter((c) => c === "zap:audio").length]));
}

// 1.6) ENVIO a grupo em que só o Danilo está: publica só esses grupos; envia só se continuar só ele; nunca lê grupo
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  const s = f.sockets[0]; await s.emitir("connection.update", { connection: "open" }); await espera();
  const EU = "5527997696545@s.whatsapp.net";
  s.grupos = {
    "111@g.us": { id: "111@g.us", subject: "Link", participants: [{ id: EU, phoneNumber: EU }] },
    "222@g.us": { id: "222@g.us", subject: "Família", participants: [{ id: EU, phoneNumber: EU }, { id: "5527911112222@s.whatsapp.net" }] },
    "333@g.us": { id: "333@g.us", subject: "Sem número", participants: [{ id: "99999@lid" }] } };
  m.estado.gruposPublicadosEm = 0; await m.volta(); await espera(40);
  confere("publica só o grupo em que o único participante é o número da linha", (b.gruposPublicados || []).length === 1 && b.gruposPublicados[0].jid === "111@g.us" && b.gruposPublicados[0].nome === "Link",
    JSON.stringify(b.gruposPublicados));
  b.filaGrupo = [{ id: 1, jid: "111@g.us", texto: "Teste do Jarvis, pode ignorar", situacao: "pendente", ids: [EU], numeros: ["5527997696545"] }];
  m.estado.aberto = true; await m.volta(); await espera(60);
  confere("envia ao grupo quando continua só o número da linha", s.enviadas.some((x) => x.jid === "111@g.us" && /Teste do Jarvis/.test(x.texto)) && b.filaGrupo[0].situacao === "enviada",
    JSON.stringify(s.enviadas) + b.filaGrupo[0].situacao);
  // entrou alguém no grupo depois de liberado: NÃO envia
  s.enviadas.length = 0;
  s.grupos["111@g.us"].participants.push({ id: "5527911112222@s.whatsapp.net", phoneNumber: "5527911112222@s.whatsapp.net" });
  b.filaGrupo.push({ id: 2, jid: "111@g.us", texto: "não pode sair", situacao: "pendente", ids: [EU], numeros: ["5527997696545"] });
  await m.volta(); await espera(60);
  confere("entrou alguém no grupo: a mensagem não sai e a fila marca erro", s.enviadas.length === 0 && b.filaGrupo[1].situacao === "erro" && /não conferiu/.test(b.filaGrupo[1].erro), b.filaGrupo[1].erro);
  // grupo continua sem ser lido
  await s.emitir("messages.upsert", { type: "notify", messages: [{ key: { id: "G1", remoteJid: "111@g.us", fromMe: false }, pushName: "x", messageTimestamp: 1764700000, message: { conversation: "oi grupo" } }] });
  await espera(40);
  confere("mensagem de grupo segue sem entrar", !b.guardadas.some((x) => x.msg_id === "G1"));
  await m.parar();
}

// 1.7) MODO AUSENTE: com o banco avisando "ausente", mensagem de contato FORA da lista branca sai do tablet; sem o aviso, não.
// O áudio de quem não é liberado nunca é baixado, e "sem grupo de propósito" continua de fora.
{
  const b = banco(), f = fabrica(); sessaoVinculada(b); const m = novo(b, f);
  await m.volta(); await espera();
  const s = f.sockets[0]; await s.emitir("connection.update", { connection: "open" }); await espera();
  const msg = (id, tel, texto) => ({ key: { id, remoteJid: tel + "@s.whatsapp.net", fromMe: false }, pushName: "Fulano", messageTimestamp: 1764700000, message: { conversation: texto } });
  await s.emitir("messages.upsert", { type: "notify", messages: [msg("AU0", "5527955550000", "oi, desconhecido")] }); await espera(40);
  confere("sem o modo ausente, desconhecido não sai do tablet", !b.guardadas.some((x) => x.msg_id === "AU0"));
  b.ausente = true; b.ausenteNunca = [chaveTel("27944440000")]; await m.volta(); await espera(40);
  confere("o sinal do banco liga o modo no robô", m.estado.ausente === true && m.liberadoAusente("5527955550000") === true);
  await s.emitir("messages.upsert", { type: "notify", messages: [msg("AU1", "5527955550000", "oi, estou chamando")] }); await espera(40);
  confere("com o modo ausente, desconhecido sai do tablet", b.guardadas.some((x) => x.msg_id === "AU1"));
  await s.emitir("messages.upsert", { type: "notify", messages: [msg("AU2", "5527944440000", "contato sem grupo de propósito")] }); await espera(40);
  confere("'sem grupo de propósito' segue de fora", !b.guardadas.some((x) => x.msg_id === "AU2"));
  await s.emitir("messages.upsert", { type: "notify", messages: [{ key: { id: "AU3", remoteJid: "111@g.us", fromMe: false }, pushName: "x", messageTimestamp: 1764700000, message: { conversation: "grupo" } }] }); await espera(40);
  confere("grupo segue sem entrar no modo ausente", !b.guardadas.some((x) => x.msg_id === "AU3"));
  b.ausente = false; await m.volta(); await espera(40);
  await s.emitir("messages.upsert", { type: "notify", messages: [msg("AU4", "5527955550000", "depois do modo")] }); await espera(40);
  confere("terminou o modo: volta a segurar o desconhecido", m.estado.ausente === false && !b.guardadas.some((x) => x.msg_id === "AU4"));
  await m.parar();
}

console.log(ok.map((x) => "OK " + x).join("\n"));
console.log("FALHAS", JSON.stringify(falhas));
process.exit(falhas.length ? 1 : 0);
