// Linha pessoal do WhatsApp (o número do Danilo, que ele também usa para o trabalho) — REGRAS DO FILTRO.
//
// Pedido do Danilo em 03/12/2026: o número pessoal dele entra no robô para MONITORAR as mensagens que ele recebe,
// separando o que é trabalho do que é pessoal. Ele cria os grupos de contatos na tela (Sistema › WhatsApp › Meu número)
// e diz, em cada grupo, se o robô LÊ e se ele RESPONDE. A intenção dele: fora do horário, o robô se apresenta como
// assistente, recebe o assunto (reclamação, agendamento) e avisa o Danilo, sem perturbá-lo.
//
// Este arquivo é a fonte única das regras e é usado em três lugares:
//   • a tela, para mostrar e gravar os grupos (e a prévia de quem entra em cada um);
//   • o motor do tablet (motor-zap/pessoal.js), que só manda ao banco a mensagem de contato LIBERADO;
//   • o banco (v72), que confere tudo de novo e é quem decide a resposta — a cópia das regras em SQL é a que vale.
// Sem window/document ao carregar: o motor roda no Node.
//
// O que NUNCA é configurável (vale aqui e no banco):
//   • só conversa individual (grupo, status, lista de transmissão e canal ficam fora);
//   • o número da oficina nunca é lido nem respondido (senão o robô responderia os avisos do próprio sistema, em laço);
//   • o próprio número nunca é respondido;
//   • contato que pediu PARAR (whatsapp_optout) não recebe resposta;
//   • contato fora de grupo marcado não é lido NEM guardado (é assim que a conversa de família fica fora do sistema);
//   • o robô nunca começa conversa: só responde quem escreveu para ele.

/** Chave de comparação de telefone: a MESMA da whatsapp_chave_tel do banco e da chaveTel do motor
 *  (DDD + últimos 8 dígitos; o 9 do celular às vezes falta no WhatsApp e o 55 às vezes não vem). */
export function chaveTel(tel) {
  const d = String(tel || "").replace(/\D/g, "");
  if (d.length < 10) return d.slice(-8);
  const corte = d.length === 11 || d.length === 13 ? 10 : 9;
  const i = d.length - corte - 1;
  return d.slice(i, i + 2) + d.slice(-8);
}

/** Expediente padrão: o mesmo da oficina (seg–sex 8h–18h, sábado até 12h).
 *  `pausa` é a parada do almoço, opcional ({ de, ate }): DENTRO dela a oficina está fechada, então para o robô é
 *  FORA do expediente — é quando ninguém está lá para responder, que é justamente o que incomoda o Danilo.
 *  Sem `pausa` gravada, nada muda: o expediente é uma faixa só, como era antes. */
export const HORARIO_PADRAO = { dias: [1, 2, 3, 4, 5, 6], inicio: "08:00", fim: "18:00", sabado_fim: "12:00", pausa: null };
/** Silêncio: nessa faixa o robô não responde nem avisa (madrugada). */
export const SILENCIO_PADRAO = { de: "22:00", ate: "07:00" };

export const RESPOSTA_PADRAO =
  "Olá! Eu sou o assistente do WhatsApp do Danilo, da DTCar Centro Automotivo.\n" +
  "Ele está fora do horário de atendimento agora e vai ver a sua mensagem no próximo expediente.\n" +
  "Para já adiantar, me diga por favor:\n" +
  "• a placa do carro;\n" +
  "• o que está acontecendo com ele;\n" +
  "• se você quer orçamento ou agendar.\n" +
  "Obrigado!";

/** Resposta padrão à ligação não atendida (o Danilo pode trocar o texto na tela). */
export const RESPOSTA_LIGACAO =
  "Olá! Eu sou o assistente do WhatsApp do Danilo, da DTCar Centro Automotivo.\n" +
  "Ele não conseguiu atender a sua ligação agora.\n" +
  "Me diga por favor o assunto — a placa do carro e o que está acontecendo — que ele retorna assim que puder.";

/** Ligação não atendida (pedido do Danilo em 03/12/2026): "é justamente na hora do almoço que eu quero que ele
 *  responda sozinho, ou depois do horário, ou uma ligação pelo zap que eu não atendi."
 *  - perdida (tocou e ninguém atendeu): responde na hora, em QUALQUER horário (quem ligou está acordado) — só o
 *    silêncio da madrugada segura, e `so_fora_horario` aqui começa DESLIGADO, ao contrário das mensagens;
 *  - recusada (ele apertou recusar): espera `recusada_min` minutos e, se ele não falou com a pessoa nesse meio
 *    tempo (mensagem ou reação), responde do mesmo jeito — regra ditada por ele;
 *  - mesmos filtros de sempre: só grupo marcado para ler E responder, PARAR, 1 por contato a cada 12 h, teto do dia. */
export const LIGACAO_PADRAO = { responder: true, so_fora_horario: false, recusada: true, recusada_min: 2, texto: "" };

export const PADRAO = {
  ligado: false,            // o robô da linha pessoal está ligado
  responder: false,         // ele pode responder automático (a chave geral; cada grupo ainda decide)
  so_fora_horario: true,    // responder só FORA do expediente (é o que incomoda o Danilo)
  avisar: true,             // avisar o Danilo pelo WhatsApp da oficina quando chega mensagem de trabalho
  transcrever: true,        // áudio recebido vira texto (Groq, como na linha da oficina)
  sem_resposta_h: 2,        // avisar mensagem sem resposta há mais de X horas
  espera_resposta_h: 12,    // não repetir a resposta automática para o mesmo contato antes disso
  por_dia: 40,              // teto de respostas automáticas por dia
  guardar_dias: 30,         // quanto tempo o sistema guarda as mensagens e os áudios (1 a 90 dias)
  regras: [],               // regras da Central (v78): a primeira ligada que combina decide
  idade_max_min: 30,        // mensagem mais velha que isso não é respondida (motor parado, histórico do celular)
  horario: HORARIO_PADRAO,
  silencio: SILENCIO_PADRAO,
  ligacao: LIGACAO_PADRAO,
  grupos: []
};

/** Grupo de contatos novo, do jeito que a tela cria. */
export const grupoNovo = (nome = "") => ({ id: "g" + Date.now().toString(36), nome, ler: true, responder: false,
  clientes: false, resposta: "", numeros: [] });

/** Configuração completa, com os padrões onde o Danilo não escolheu nada. */
export function cfgPessoal(cfg) {
  const p = (cfg && cfg.zapPessoal) || {};
  const h = { ...HORARIO_PADRAO, ...(p.horario || {}) };
  h.pausa = pausaParcial(h.pausa);
  const s = { ...SILENCIO_PADRAO, ...(p.silencio || {}) };
  const grupos = (Array.isArray(p.grupos) ? p.grupos : []).map((g, i) => ({
    id: String(g.id || "g" + i), nome: String(g.nome || "").slice(0, 40),
    ler: g.ler !== false, responder: !!g.responder, clientes: !!g.clientes,
    resposta: String(g.resposta || "").slice(0, 1200),
    // os números ficam como o Danilo digitou (só dígitos), para a tela mostrar direito; a COMPARAÇÃO é sempre por chaveTel
    numeros: (Array.isArray(g.numeros) ? g.numeros : []).map((n) => String(n || "").replace(/\D/g, "")).filter(Boolean)
  }));
  const num = (v, d, min, max) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : d; };
  const l0 = (p.ligacao && typeof p.ligacao === "object") ? p.ligacao : {};
  const ligacao = { responder: l0.responder !== false, so_fora_horario: !!l0.so_fora_horario,
    recusada: l0.recusada !== false, recusada_min: num(l0.recusada_min, LIGACAO_PADRAO.recusada_min, 1, 30),
    texto: String(l0.texto || "").slice(0, 1200) };
  const regras = (Array.isArray(p.regras) ? p.regras : []).filter((r) => r && typeof r === "object").map(regraLimpa);
  return { ...PADRAO, ...p, horario: h, silencio: s, ligacao, grupos, regras,
    guardar_dias: num(p.guardar_dias, PADRAO.guardar_dias, 1, 90),
    sem_resposta_h: num(p.sem_resposta_h, PADRAO.sem_resposta_h, 1, 48),
    espera_resposta_h: num(p.espera_resposta_h, PADRAO.espera_resposta_h, 1, 72),
    por_dia: num(p.por_dia, PADRAO.por_dia, 1, 200),
    idade_max_min: num(p.idade_max_min, PADRAO.idade_max_min, 5, 240) };
}

/** A pausa do jeito que ficou gravada, aceitando meio preenchida (a tela grava um campo por vez).
 *  Ela só TEM EFEITO quando passa pela pausaValida; aqui é só para não perder o que o Danilo digitou. */
export function pausaParcial(pausa) {
  if (!pausa || typeof pausa !== "object") return null;
  const hora = (x) => (/^(\d{1,2}):(\d{2})$/.test(String(x || "")) ? String(x) : "");
  const de = hora(pausa.de), ate = hora(pausa.ate);
  return de || ate ? { de, ate } : null;
}

/** Pausa que VALE: as duas horas escritas e o fim depois do começo (não atravessa a meia-noite). */
export function pausaValida(pausa) {
  if (!pausa) return null;
  const de = /^(\d{1,2}):(\d{2})$/.test(String(pausa.de || "")) ? String(pausa.de) : null;
  const ate = /^(\d{1,2}):(\d{2})$/.test(String(pausa.ate || "")) ? String(pausa.ate) : null;
  if (!de || !ate) return null;
  const m = (x) => Number(x.split(":")[0]) * 60 + Number(x.split(":")[1]);
  return m(de) < m(ate) ? { de, ate } : null;
}

const minutos = (hhmm, padrao) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  if (!m) return padrao;
  return Math.min(1439, Number(m[1]) * 60 + Number(m[2]));
};

/** Hora de Brasília (o tablet pode estar sem a tabela de fusos; aí cai em UTC−3, como no motor da oficina). */
export function agoraBrasilia(agora = new Date()) {
  try {
    const s = agora.toLocaleString("en-CA", { timeZone: "America/Sao_Paulo", hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" });
    const d = /(\d{4})-(\d{2})-(\d{2}),?\s+(\d{2}):(\d{2})/.exec(s);
    if (d) {
      const dt = new Date(Date.UTC(+d[1], +d[2] - 1, +d[3], +d[4], +d[5]));
      return { minuto: +d[4] * 60 + +d[5], dow: dt.getUTCDay(), data: `${d[1]}-${d[2]}-${d[3]}` };
    }
  } catch (_) { /* cai no cálculo abaixo */ }
  const t = new Date(agora.getTime() - 3 * 3600000);
  return { minuto: t.getUTCHours() * 60 + t.getUTCMinutes(), dow: t.getUTCDay(),
    data: t.toISOString().slice(0, 10) };
}

/** Está no expediente da oficina? (dia 0 = domingo; sábado tem fim próprio) */
export function noExpediente(cfg, agora = new Date()) {
  const c = cfgPessoal(cfg), h = c.horario, t = agoraBrasilia(agora);
  const dia = t.dow === 0 ? 7 : t.dow;                       // a tela grava 1=seg … 6=sáb, 7=dom
  if (!(h.dias || []).includes(dia)) return false;
  const fim = dia === 6 && h.sabado_fim ? minutos(h.sabado_fim, 720) : minutos(h.fim, 1080);
  if (!(t.minuto >= minutos(h.inicio, 480) && t.minuto < fim)) return false;
  const pausa = pausaValida(h.pausa);   // almoço: oficina fechada, então conta como fora do expediente
  if (pausa && t.minuto >= minutos(pausa.de, 0) && t.minuto < minutos(pausa.ate, 0)) return false;
  return true;
}

/** Está no silêncio da madrugada? (faixa que atravessa a meia-noite) */
export function noSilencio(cfg, agora = new Date()) {
  const c = cfgPessoal(cfg), t = agoraBrasilia(agora).minuto;
  const de = minutos(c.silencio.de, 1320), ate = minutos(c.silencio.ate, 420);
  return de <= ate ? t >= de && t < ate : t >= de || t < ate;
}

/** Em que grupo esse telefone cai? Devolve o grupo ou null.
 *  `ehCliente` diz se o número é de cliente do sistema (o banco é quem sabe; a tela passa o que já carregou). */
export function grupoDoTelefone(cfg, telefone, ehCliente = false) {
  const c = cfgPessoal(cfg), k = chaveTel(telefone);
  if (!k) return null;
  for (const g of c.grupos) {
    if (g.numeros.some((n) => chaveTel(n) === k)) return g;
    if (g.clientes && ehCliente) return g;
  }
  return null;
}

/** Todas as chaves de telefone que o motor pode mandar ao banco (os grupos marcados para ler).
 *  `clientes` fica em separado: o motor não tem o cadastro, então o banco manda a lista pronta no sinal. */
export function chavesLiberadas(cfg) {
  const c = cfgPessoal(cfg), fora = new Set();
  for (const g of c.grupos) if (g.ler) for (const n of g.numeros) { const k = chaveTel(n); if (k) fora.add(k); }
  return [...fora];
}

/** O robô lê (guarda e avisa) a mensagem desse contato? */
export function podeLer(cfg, telefone, ehCliente = false) {
  const c = cfgPessoal(cfg);
  if (!c.ligado) return false;
  const g = grupoDoTelefone(cfg, telefone, ehCliente);
  return !!(g && g.ler);
}

/** Texto da resposta gravada do grupo (ou a padrão, quando o grupo não tem texto próprio). */
export const textoResposta = (grupo) => (grupo && grupo.resposta ? grupo.resposta : RESPOSTA_PADRAO).slice(0, 1200);

/** O robô responde essa mensagem agora? Devolve { responder, motivo, texto }.
 *  `ctx`: { ehCliente, excluido (oficina/próprio número), optout, respondido_em (ISO da última resposta
 *  automática a esse contato), respondeu_ele_em (ISO da última mensagem que o Danilo mandou ao contato),
 *  hoje (quantas respostas automáticas já saíram hoje), em (ISO da mensagem recebida) }. */
export function decidirResposta(cfg, telefone, ctx = {}, agora = new Date()) {
  const c = cfgPessoal(cfg);
  const nao = (motivo) => ({ responder: false, motivo, texto: "" });
  if (!c.ligado) return nao("robô desligado");
  if (!c.responder) return nao("resposta automática desligada");
  if (ctx.excluido) return nao("número do sistema");
  if (ctx.optout) return nao("o contato pediu PARAR");
  const g = grupoDoTelefone(cfg, telefone, ctx.ehCliente);
  if (!g) return nao("contato fora dos grupos");
  if (!g.ler) return nao(`o grupo "${g.nome}" não é lido`);
  if (!g.responder) return nao(`o grupo "${g.nome}" não é respondido`);
  if (noSilencio(cfg, agora)) return nao("silêncio da madrugada");
  if (c.so_fora_horario && noExpediente(cfg, agora)) return nao("dentro do expediente");
  const idade = ctx.em ? (agora.getTime() - new Date(ctx.em).getTime()) / 60000 : 0;
  if (idade > c.idade_max_min) return nao("mensagem antiga");
  if (ctx.respondido_em && agora.getTime() - new Date(ctx.respondido_em).getTime() < c.espera_resposta_h * 3600000)
    return nao("já respondeu a esse contato há pouco");
  if (ctx.respondeu_ele_em && agora.getTime() - new Date(ctx.respondeu_ele_em).getTime() < c.espera_resposta_h * 3600000)
    return nao("o Danilo já respondeu esse contato");
  if (Number(ctx.hoje || 0) >= c.por_dia) return nao("teto de respostas do dia");
  return { responder: true, motivo: "", texto: textoResposta(g), grupo: g.nome };
}

/** Texto da resposta à ligação não atendida (o da tela ou o padrão). */
export const textoLigacao = (cfg) => (cfgPessoal(cfg).ligacao.texto || RESPOSTA_LIGACAO).slice(0, 1200);

/** O robô responde essa LIGAÇÃO não atendida? Devolve { responder, motivo, texto, espera_min }.
 *  `recusada = true` é a ligação que o Danilo recusou: a resposta só sai depois de `espera_min` minutos, e o banco
 *  cancela na hora do envio se ele tiver falado com a pessoa (mensagem ou reação) nesse meio tempo.
 *  `ctx` é o mesmo da decidirResposta. ESTA REGRA TEM CÓPIA EM SQL (whatsapp_pessoal_decidir_ligacao, v74):
 *  mudou uma, mude a outra. */
export function decidirLigacao(cfg, telefone, ctx = {}, agora = new Date()) {
  const c = cfgPessoal(cfg), recusada = !!ctx.recusada;
  const nao = (motivo) => ({ responder: false, motivo, texto: "", espera_min: 0 });
  if (!c.ligado) return nao("robô desligado");
  if (!c.responder) return nao("resposta automática desligada");
  if (!c.ligacao.responder) return nao("resposta a ligação desligada");
  if (ctx.excluido) return nao("número do sistema");
  if (ctx.optout) return nao("o contato pediu PARAR");
  const g = grupoDoTelefone(cfg, telefone, ctx.ehCliente);
  if (!g) return nao("contato fora dos grupos");
  if (!g.ler) return nao(`o grupo "${g.nome}" não é lido`);
  if (!g.responder) return nao(`o grupo "${g.nome}" não é respondido`);
  if (noSilencio(cfg, agora)) return nao("silêncio da madrugada");
  if (c.ligacao.so_fora_horario && noExpediente(cfg, agora)) return nao("dentro do expediente");
  const idade = ctx.em ? (agora.getTime() - new Date(ctx.em).getTime()) / 60000 : 0;
  if (idade > c.idade_max_min) return nao("ligação antiga");
  if (ctx.respondido_em && agora.getTime() - new Date(ctx.respondido_em).getTime() < c.espera_resposta_h * 3600000)
    return nao("já respondeu a esse contato há pouco");
  if (ctx.respondeu_ele_em && agora.getTime() - new Date(ctx.respondeu_ele_em).getTime() < c.espera_resposta_h * 3600000)
    return nao("o Danilo já respondeu esse contato");
  if (Number(ctx.hoje || 0) >= c.por_dia) return nao("teto de respostas do dia");
  if (recusada && !c.ligacao.recusada) return nao("ligação recusada não é respondida");
  return { responder: true, motivo: "", texto: textoLigacao(cfg), grupo: g.nome,
    espera_min: recusada ? c.ligacao.recusada_min : 0 };
}

/** Resumo em uma linha para a tela, para o Danilo ver o que está ligado sem abrir cada quadro. */
export function resumoPessoal(cfg) {
  const c = cfgPessoal(cfg);
  if (!c.ligado) return "Robô desligado: nada é lido nem guardado.";
  const lidos = c.grupos.filter((g) => g.ler), resp = c.grupos.filter((g) => g.ler && g.responder);
  if (!lidos.length) return "Robô ligado, mas nenhum grupo marcado para ler: nada é guardado.";
  const quando = !c.responder ? "não responde ninguém"
    : resp.length ? `responde ${resp.map((g) => g.nome).join(", ")}${c.so_fora_horario ? " fora do expediente" : " a qualquer hora"}`
    : "nenhum grupo marcado para responder";
  const lig = c.responder && c.ligacao.responder && resp.length ? " Responde ligação não atendida." : "";
  return `Lê ${lidos.map((g) => g.nome).join(", ")} · ${quando}.${lig}`;
}


// ---------------------------------------------------------------------------------------------------------------
// REGRAS DA CENTRAL (v78). ESTAS FUNÇÕES TÊM CÓPIA EM SQL (whatsapp_pessoal_regra_achar / _expandir / _pergunta):
// mudou uma, mude a outra. O teste teste/teste_v78.sh compara as duas.
// ---------------------------------------------------------------------------------------------------------------

export const REGRA_EVENTOS = { mensagem: "Chegou mensagem", perdida: "Ligação não atendida", recusada: "Ligação recusada" };
export const REGRA_QUANDO = { qualquer: "A qualquer hora", dentro: "Dentro do expediente", fora: "Fora do expediente",
  almoco: "No almoço", depois: "Depois do expediente", custom: "Horário personalizado" };
export const REGRA_ACOES = { responder: "Responder", coletar: "Responder e coletar", avisar: "Só avisar o Danilo", ignorar: "Ignorar" };
export const REGRA_COLETA = { placa: "A placa do carro", problema: "O que está acontecendo", intencao: "Se é orçamento ou agendamento" };

/** Regra do jeito que fica gravada (campos desconhecidos saem; valores fora da lista caem no padrão). */
export function regraLimpa(r) {
  const em = (v, lista, d) => (Object.prototype.hasOwnProperty.call(lista, v) ? v : d);
  const num = (v, d, min, max) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : d; };
  const hhmm = (v) => (/^\d{1,2}:\d{2}$/.test(String(v || "")) ? String(v) : "");
  return { id: String(r.id || "r" + Date.now().toString(36)).slice(0, 24), nome: String(r.nome || "").slice(0, 60),
    on: r.on === true, evento: em(r.evento, REGRA_EVENTOS, "mensagem"),
    grupo: r.grupo === undefined || r.grupo === null || r.grupo === "" ? "*" : String(r.grupo).slice(0, 24),
    quando: em(r.quando, REGRA_QUANDO, "qualquer"), de: hhmm(r.de), ate: hhmm(r.ate),
    palavras: String(r.palavras || "").slice(0, 300), acao: em(r.acao, REGRA_ACOES, "responder"),
    texto: String(r.texto || "").slice(0, 1200),
    col: (Array.isArray(r.col) ? r.col : []).filter((k) => Object.prototype.hasOwnProperty.call(REGRA_COLETA, k)),
    atraso: num(r.atraso, 0, 0, 600), espera: num(r.espera, 12, 1, 72) };
}

/** A primeira regra LIGADA que combina com o evento, o grupo, a hora e (nas mensagens) as palavras. Null se nenhuma.
 *  `gid` é o id do grupo do contato (sem grupo, nenhuma regra vale). */
export function regraAchar(evento, gid, texto, cfg, agora = new Date()) {
  if (!gid) return null;
  const c = cfgPessoal(cfg), h = c.horario, t = agoraBrasilia(agora);
  const dia = t.dow === 0 ? 7 : t.dow, m = t.minuto;
  const ini = minutos(h.inicio, 480);
  const fim = dia === 6 && h.sabado_fim ? minutos(h.sabado_fim, 720) : minutos(h.fim, 1080);
  const pausa = pausaValida(h.pausa), pa = pausa ? minutos(pausa.de, 0) : -1, pb = pausa ? minutos(pausa.ate, 0) : -1;
  const diasOk = (h.dias || []).includes(dia);
  const emPausa = !!pausa && m >= pa && m < pb;   // só a faixa da pausa (igual ao protótipo e ao SQL)
  const dentro = diasOk && m >= ini && m < fim && !(pausa && m >= pa && m < pb);
  const sd = minutos(c.silencio.de, 1320), sa = minutos(c.silencio.ate, 420);
  const sil = sd <= sa ? m >= sd && m < sa : m >= sd || m < sa;
  const depois = !dentro && !(pausa && diasOk && m >= pa && m < pb) && !sil && diasOk && m >= fim;
  const tx = String(texto || "").toLowerCase();
  for (const r of c.regras) {
    if (!r.on || r.evento !== evento) continue;
    if (r.grupo !== "*" && r.grupo !== gid) continue;
    let ok;
    if (r.quando === "dentro") ok = dentro;
    else if (r.quando === "fora") ok = !dentro;
    else if (r.quando === "almoco") ok = emPausa;
    else if (r.quando === "depois") ok = depois;
    else if (r.quando === "custom") {
      if (!r.de || !r.ate) ok = false;
      else { const de = minutos(r.de, -1), ate = minutos(r.ate, -1); ok = de > ate ? m >= de || m < ate : m >= de && m < ate; }
    } else ok = true;
    if (!ok) continue;
    if (evento === "mensagem" && r.palavras.trim()) {
      const tem = r.palavras.split(",").map((w) => w.trim().toLowerCase()).some((w) => w && tx.includes(w));
      if (!tem) continue;
    }
    return r;
  }
  return null;
}

/** {nome} {saudacao} {hora} {oficina}. Sem nome, a vírgula antes de {nome} some ("Oi, {nome}!" vira "Oi!"). */
export function expandirTexto(texto, nome, quando = new Date()) {
  let primeiro = String(nome || "").trim().split(/[ (]/)[0] || "";
  primeiro = /^\+?[0-9]/.test(primeiro) ? "" : primeiro.toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
  const t = agoraBrasilia(quando), hh = String(Math.floor(t.minuto / 60)).padStart(2, "0"), mm = String(t.minuto % 60).padStart(2, "0");
  const sa = t.minuto < 720 ? "Bom dia" : t.minuto < 1080 ? "Boa tarde" : "Boa noite";
  let r = String(texto || "");
  if (!primeiro) r = r.replace(/,?\s*\{nome\}/g, "").replace(/^[,\s]+/, "");
  r = r.split("{nome}").join(primeiro).split("{saudacao}").join(sa).split("{hora}").join(`${hh}:${mm}`)
    .split("{oficina}").join("DTCar Centro Automotivo");
  return r.trim().slice(0, 1200);
}

/** A pergunta que o robô faz depois do texto da regra "responder e coletar". Null se não há o que perguntar. */
export function perguntaDados(col) {
  const nomes = { placa: "a placa do carro", problema: "o que está acontecendo", intencao: "se é orçamento ou agendamento" };
  const v = [];
  for (const k of Array.isArray(col) ? col : []) if (nomes[k] && !v.includes(nomes[k])) v.push(nomes[k]);
  if (!v.length) return null;
  return "Para adiantar o seu atendimento, me diga: " + (v.length === 1 ? v[0] : v.slice(0, -1).join(", ") + " e " + v[v.length - 1]) + ".";
}

/** O que o robô faz HOJE com esse contato, escrito para a ficha da aba Conversas.
 *  `marca` = { resposta: "padrao"|"sempre"|"nunca", parar }. Devolve { tom, texto } (tom: nao | sim | so). */
export function efeitoContato(cfg, marca = {}, grupo = null) {
  const c = cfgPessoal(cfg);
  if (marca.parar) return { tom: "nao", texto: "PARAR — não responde" };
  if (marca.resposta === "nunca") return { tom: "nao", texto: "Nunca responde" };
  if (marca.resposta === "sempre") return c.responder ? { tom: "sim", texto: "Responde" } : { tom: "nao", texto: "Geral desligado" };
  return grupo && grupo.responder && c.responder ? { tom: "sim", texto: "Responde" } : { tom: "so", texto: "Só lê" };
}
