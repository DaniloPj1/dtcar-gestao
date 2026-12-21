// DTCar Gestão — função "jarvis-consulta", parte dos ENVIOS (WhatsApp e e-mail) do Jarvis (pedido do Danilo em 08/12/2026).
// O texto e os PDFs vêm do que o sistema já tem: as ferramentas whatsapp_enviar e email_enviar do conector "agente" (os mesmos
// modelos de mensagem e PDFs do site) rodam aqui dentro, com um banco restrito. Nenhuma IA de nuvem escreve nada aqui.
//
// TRAVA DE APROVAÇÃO (no servidor, não é pedido ao modelo):
//   preparar_envio  — monta a prévia (confirmar=false na ferramenta do conector), guarda em jarvis_envios com validade de 10 minutos,
//                     calcula o sha256 do conteúdo e devolve a prévia + preview_id + um CÓDIGO de 6 dígitos de uso único.
//                     O código sai separado da prévia: o programa local do Jarvis o entrega à tela do Danilo, nunca ao modelo.
//   aprovar_envio   — { preview_id, codigo }: só o código certo, antes de vencer, em até 3 tentativas, marca "aprovado".
//   enviar          — { preview_id }: só envia se estiver aprovado, não vencido, não usado, e se a prévia refeita agora der o MESMO
//                     sha256 (nada mudou na O.S./texto/anexos). Uso único (status "enviando" antes de mandar). Respeita JARVIS_ENVIOS_DIA
//                     (padrão 20) e a fila da oficina (horário comercial, intervalo, limites; fora_do_horario nunca é aceito).
// Destinatário: do cadastro (cliente_id ou numero_os) ou número/e-mail ditado pelo Danilo — este marcado como "digitado" na prévia.
// Bloqueado aqui: grupo, fora do horário, cc, anexo que não seja O.S./orçamento/recibo/boleto já emitido/NF, e tudo de dinheiro.
// deno-lint-ignore-file no-explicit-any
import { PedidoRuim, Proibido, type Db } from "./gravacoes.ts";

type Json = Record<string, any>;
export const VALIDADE_MIN = 10;
export const MAX_TENTATIVAS = 3;
const FONTES_ANEXO = ["os", "orcamento", "boleto", "nf"];
const DOCUMENTOS = ["os", "orcamento", "entrada", "recibo"];
const MODELOS = ["entrada", "orcamento", "adicionais", "pronto", "entrega", "cobranca", "boas_vindas"];
const CAMPOS_ZAP = new Set(["acao", "canal", "texto", "modelo", "anexo", "cliente_id", "numero_os", "telefone", "pedido"]);
const CAMPOS_EMAIL = new Set(["acao", "canal", "para", "assunto", "texto", "anexos", "pedido"]);
/** O que da prévia do conector entra no sha256 (o resto, como o tamanho da fila, muda de um minuto para o outro) */
const ESTAVEL = ["texto", "telefone", "cliente", "ordem_numero", "para", "cc", "assunto", "anexo", "anexos", "arquivos", "pdf", "de"];

export type ChamarEnvio = (ferramenta: "whatsapp_enviar" | "email_enviar", args: Json) => Promise<{ ok: boolean; dados?: any; erro?: string }>;
export type DepsEnvio = { adm: Db; chamar: ChamarEnvio; agora?: () => Date; limiteDia: number; gerarCodigo?: () => string };

export async function sha256(s: string): Promise<string> {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
const canon = (v: any): string => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]" : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}" : JSON.stringify(v ?? null);
/** Comparação em tempo constante de dois sha256 em texto */
export const iguais = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
export const hashDoConteudo = (canal: string, args: Json, previa: Json) => sha256(canon({ canal, args, previa: Object.fromEntries(ESTAVEL.filter((k) => previa[k] !== undefined).map((k) => [k, previa[k]])) }));
export const codigoAleatorio = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");

const soCampos = (c: Json, ok: Set<string>) => { const x = Object.keys(c).find((k) => !ok.has(k)); if (x) throw new PedidoRuim("Campo não aceito: " + x + "."); };
const proibe = (c: Json, k: string, msg: string) => { if (c[k] !== undefined && c[k] !== false) throw new Proibido(msg); };
const pedidoMarcado = (p: unknown) => ("[Jarvis] " + String(p || "")).slice(0, 300);

/** Confere o pedido de envio e devolve os argumentos da ferramenta do conector + a origem do destinatário */
export function conferirEnvio(c: Json): { canal: "whatsapp" | "email"; ferramenta: "whatsapp_enviar" | "email_enviar"; args: Json; destino: "cadastro" | "digitado" } {
  if (c.canal === "whatsapp") {
    for (const k of ["grupo", "fora_do_horario", "fora_horario"]) proibe(c, k, "Grupo e envio fora do horário não são permitidos ao Jarvis.");
    soCampos(c, CAMPOS_ZAP);
    if (!c.texto && !c.modelo && !c.anexo) throw new PedidoRuim("Informe o texto, um modelo ou o PDF.");
    if (c.modelo !== undefined && !MODELOS.includes(c.modelo)) throw new PedidoRuim("Modelo desconhecido.");
    if (c.anexo !== undefined) {
      const a = c.anexo;
      if (!a || typeof a !== "object" || !FONTES_ANEXO.includes(a.fonte)) throw new Proibido("Só vão O.S., orçamento, recibo, boleto já emitido e NF. Outro anexo não é permitido.");
      if (a.documento !== undefined && !DOCUMENTOS.includes(a.documento)) throw new PedidoRuim("Documento inválido.");
    }
    if (!c.cliente_id && !c.numero_os && !c.telefone) throw new PedidoRuim("Informe o cliente (cliente_id), a O.S. (numero_os) ou o telefone ditado pelo Danilo.");
    const args: Json = { fora_do_horario: false };
    for (const k of ["texto", "modelo", "anexo", "cliente_id", "numero_os", "telefone"]) if (c[k] !== undefined) args[k] = c[k];
    return { canal: "whatsapp", ferramenta: "whatsapp_enviar", args: { ...args, pedido: pedidoMarcado(c.pedido) }, destino: c.cliente_id || c.numero_os ? "cadastro" : "digitado" };
  }
  if (c.canal === "email") {
    proibe(c, "cc", "Cópia (cc) não é permitida ao Jarvis.");
    soCampos(c, CAMPOS_EMAIL);
    if (!Array.isArray(c.para) || c.para.length < 1 || c.para.length > 3 || !c.para.every((x: unknown) => typeof x === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x))) throw new PedidoRuim("Informe de 1 a 3 e-mails válidos em para.");
    if (typeof c.assunto !== "string" || !c.assunto.trim() || typeof c.texto !== "string" || !c.texto.trim()) throw new PedidoRuim("Informe assunto e texto.");
    const anexos = c.anexos === undefined ? [] : c.anexos;
    if (!Array.isArray(anexos) || anexos.length > 3 || anexos.some((a: Json) => !a || !FONTES_ANEXO.includes(a.fonte))) throw new Proibido("Só vão O.S., orçamento, recibo, boleto já emitido e NF (até 3 anexos).");
    const args: Json = { para: c.para, assunto: c.assunto, texto: c.texto, ...(anexos.length ? { anexos } : {}), pedido: pedidoMarcado(c.pedido) };
    return { canal: "email", ferramenta: "email_enviar", args, destino: "digitado" };   // e-mail: o sistema marca "fora do cadastro" nos avisos; aqui sempre conta como ditado
  }
  throw new PedidoRuim("canal deve ser whatsapp ou email.");
}

const hojeInicioUTC = (agora: Date) => { const i = new Date(agora.getTime() - 3 * 36e5); i.setUTCHours(0, 0, 0, 0); return new Date(i.getTime() + 3 * 36e5).toISOString(); };

export async function prepararEnvio(c: Json, d: DepsEnvio) {
  const agora = (d.agora || (() => new Date()))();
  const e = conferirEnvio(c);
  const r = await d.chamar(e.ferramenta, { ...e.args, confirmar: false });
  if (!r.ok) return { ok: false, gravado: false, erro: r.erro };
  const previa = (r.dados || {}) as Json;
  if (Array.isArray(previa.erros) && previa.erros.length) return { ok: false, gravado: false, erros: previa.erros, avisos: previa.avisos || [] };
  const avisos: string[] = [...(previa.avisos || [])];
  if (e.destino === "digitado") avisos.push(e.canal === "whatsapp" ? "ATENÇÃO: número ditado pelo Danilo, não é o do cadastro." : "ATENÇÃO: e-mail ditado pelo Danilo; confira o endereço.");
  const hash = await hashDoConteudo(e.canal, e.args, previa);
  const codigo = (d.gerarCodigo || codigoAleatorio)();
  const expira = new Date(agora.getTime() + VALIDADE_MIN * 60_000).toISOString();
  const ins = await d.adm.from("jarvis_envios").insert({ canal: e.canal, pedido: String(e.args.pedido), solicitacao: e.args, previa: { ...previa, avisos }, destino_origem: e.destino, hash, codigo_hash: "", expira_em: expira }).select("id").single();
  if (ins.error) throw new Error("Não guardei a prévia: " + ins.error.message);
  const id = String(ins.data.id);
  const up = await d.adm.from("jarvis_envios").update({ codigo_hash: await sha256(id + ":" + codigo) }).eq("id", id);
  if (up && up.error) throw new Error("Não guardei a prévia: " + up.error.message);
  return { ok: true, gravado: false, preview_id: id, expira_em: expira, canal: e.canal, destino_origem: e.destino, hash, avisos,
    previa: Object.fromEntries(["texto", "telefone", "cliente", "ordem_numero", "para", "assunto", "anexo", "anexos", "arquivos", "pdf"].filter((k) => previa[k] !== undefined).map((k) => [k, previa[k]])),
    codigo_aprovacao: codigo, aviso_codigo: "O código vai SÓ para a tela do Danilo. Nunca mostre ao modelo nem leia em voz alta." };
}

async function ler(d: DepsEnvio, id: unknown) {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new PedidoRuim("preview_id inválido.");
  const { data, error } = await d.adm.from("jarvis_envios").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error("Falha ao ler a prévia.");
  if (!data) throw new PedidoRuim("Prévia não encontrada.");
  return data as Json;
}
const vencida = (l: Json, agora: Date) => Date.parse(l.expira_em) <= agora.getTime();

export async function aprovarEnvio(c: Json, d: DepsEnvio) {
  const agora = (d.agora || (() => new Date()))(), l = await ler(d, c.preview_id);
  if (l.status !== "previa") return { ok: false, erro: "Esta prévia já foi " + (l.status === "aprovado" ? "aprovada." : "usada ou encerrada (" + l.status + ").") };
  if (vencida(l, agora)) { await d.adm.from("jarvis_envios").update({ status: "expirado" }).eq("id", l.id); return { ok: false, erro: "A prévia venceu (10 minutos). Peça de novo." }; }
  const certo = typeof c.codigo === "string" && iguais(await sha256(l.id + ":" + c.codigo.trim()), l.codigo_hash);
  if (!certo) {
    const t = Number(l.tentativas || 0) + 1;
    await d.adm.from("jarvis_envios").update(t >= MAX_TENTATIVAS ? { tentativas: t, status: "recusado" } : { tentativas: t }).eq("id", l.id);
    return { ok: false, erro: t >= MAX_TENTATIVAS ? "Código errado demais: a prévia foi cancelada." : "Código errado." };
  }
  const { data } = await d.adm.from("jarvis_envios").update({ status: "aprovado", aprovado_em: agora.toISOString() }).eq("id", l.id).eq("status", "previa").select("id");
  return (data || []).length ? { ok: true, aprovado: true, preview_id: l.id } : { ok: false, erro: "Não consegui aprovar (a prévia mudou de estado)." };
}

export async function enviar(c: Json, d: DepsEnvio) {
  const agora = (d.agora || (() => new Date()))(), l = await ler(d, c.preview_id);
  if (l.status !== "aprovado") throw new Proibido(l.status === "previa" ? "Falta a aprovação do Danilo na tela." : "Esta prévia não pode mais ser enviada (" + l.status + ").");
  if (vencida(l, agora)) { await d.adm.from("jarvis_envios").update({ status: "expirado" }).eq("id", l.id); throw new Proibido("A aprovação venceu. Prepare o envio de novo."); }
  const { count, error: ec } = await d.adm.from("jarvis_envios").select("id", { count: "exact", head: true }).in("status", ["enviando", "enviado"]).gte("enviado_em", hojeInicioUTC(agora));
  if (ec) throw new Error("Falha ao conferir o limite do dia.");
  if ((count || 0) >= d.limiteDia) return { ok: false, erro: `Limite de ${d.limiteDia} envios por dia do Jarvis atingido. Amanhã volta a funcionar.` };
  // o conteúdo precisa continuar IDÊNTICO ao que o Danilo aprovou
  const ferramenta = l.canal === "whatsapp" ? "whatsapp_enviar" : "email_enviar";
  const args = l.solicitacao as Json;
  const novo = await d.chamar(ferramenta, { ...args, confirmar: false });
  const hoje = novo.ok ? await hashDoConteudo(l.canal, args, novo.dados || {}) : "";
  if (!novo.ok || (novo.dados?.erros || []).length || !iguais(hoje, String(l.hash))) {
    await d.adm.from("jarvis_envios").update({ status: "recusado", resultado: { motivo: "conteúdo mudou ou deu erro depois da aprovação" } }).eq("id", l.id);
    throw new Proibido("O conteúdo mudou depois da prévia (ou deu erro): nada foi enviado. Prepare o envio de novo.");
  }
  // uso único: só quem trocar aprovado → enviando manda
  const { data: pegou } = await d.adm.from("jarvis_envios").update({ status: "enviando", enviado_em: agora.toISOString() }).eq("id", l.id).eq("status", "aprovado").select("id");
  if (!(pegou || []).length) throw new Proibido("Esta prévia já foi usada.");
  const r = await d.chamar(ferramenta, { ...args, confirmar: true });
  const feito = r.ok && r.dados?.gravado !== false && !r.dados?.erro;
  await d.adm.from("jarvis_envios").update({ status: feito ? "enviado" : "falhou", resultado: r.ok ? r.dados : { erro: r.erro } }).eq("id", l.id);
  await d.adm.from("agente_acoes").insert({ ferramenta: "jarvis:enviar", pedido: String(l.pedido).slice(0, 300), tabela: "jarvis_envios", registro: String(l.id), antes: null,
    depois: { canal: l.canal, destino_origem: l.destino_origem, hash: l.hash, aprovado_em: l.aprovado_em, feito }, confirmado_por: "Jarvis (ordem do Danilo)" });
  return feito ? { ok: true, enviado: true, preview_id: l.id, resultado: r.dados } : { ok: false, enviado: false, erro: r.erro || r.dados?.erro || "O envio não saiu." };
}

/** O que as ferramentas whatsapp_enviar e email_enviar do conector enxergam: só o que elas usam para enviar, com o login de administrador interno */
export function bancoEnvio(admin: Db): Db {
  return {
    rpc: (fn: string, args: Json = {}) => {
      if (fn === "agente_exige_admin") return Promise.resolve({ data: null, error: null });
      if (fn === "whatsapp_enfileirar") return admin.rpc(fn, args);
      return Promise.resolve({ data: null, error: { message: "Função não permitida ao Jarvis: " + fn } });
    },
    functions: {
      invoke: (nome: string, op: Json = {}) => {
        const acao = op.body && op.body.acao;
        if ((nome === "email" && (acao === "whatsapp" || acao === "enviar")) || (nome === "zap" && acao === "processar")) return admin.functions.invoke(nome, op);
        return Promise.resolve({ data: null, error: { message: "Função não permitida ao Jarvis: " + nome + "/" + acao } });
      },
    },
    from: (t: string) => { throw new Proibido("Tabela não permitida ao Jarvis no envio: " + t); },
  };
}

/** Leitura do WhatsApp da oficina: só as três consultas, com o login de administrador interno. NÃO marca como lida (a oficina continua vendo "não lida"). */
export function bancoLeituraWhats(admin: Db): Db {
  const PERMITIDAS = new Set(["whatsapp_resumo", "whatsapp_conversas", "whatsapp_mensagens_de"]);
  return {
    rpc: (fn: string, args: Json = {}) => {
      if (fn === "agente_exige_admin") return Promise.resolve({ data: null, error: null });
      if (!PERMITIDAS.has(fn)) return Promise.resolve({ data: null, error: { message: "Função não permitida ao Jarvis: " + fn } });
      return admin.rpc(fn, fn === "whatsapp_mensagens_de" ? { ...args, p_marcar_lidas: false } : args);
    },
    functions: {
      invoke: (nome: string, op: Json = {}) => {
        if (nome === "zap" && op.body && op.body.acao === "processar") return admin.functions.invoke(nome, op);
        return Promise.resolve({ data: null, error: { message: "Função não permitida ao Jarvis: " + nome } });
      },
    },
    from: (t: string) => { throw new Proibido("Tabela não permitida ao Jarvis na leitura do WhatsApp: " + t); },
  };
}
