// DTCar Gestão — função "jarvis-consulta", parte das GRAVAÇÕES do Jarvis (pedido do Danilo em 08/12/2026):
//   agendar            — cria um agendamento (a agenda da oficina, v54). Não existe ferramenta de agenda no conector "agente":
//                        as regras são as da tela (js/telas/agenda.js: dia, cliente e serviço obrigatórios; situação "agendado").
//   orcamento_buscar   — a ferramenta buscar_orcamento do conector.
//   orcamento_salvar   — a ferramenta orcamento do conector (acao salvar): cria, edita campos e inclui/altera/remove itens,
//                        SÓ enquanto o orçamento é orçamento (elaboracao ou enviado). Aprovado/virou O.S./recusado: só leitura.
//   os_abrir           — a ferramenta abrir_os do conector (O.S. nova; KM 0 quando o Danilo não informa).
//   os_lancar          — a ferramenta lancar_itens_os do conector (só INCLUI itens em O.S. aberta; nunca altera nem apaga; descrição em CAIXA ALTA,
//                        produto em quantidade inteira). O Jarvis informa o número da O.S. que ele mesmo abriu (assunto corrente do lado dele).
//   salvar_cadastro    — a ferramenta salvar_cadastro do conector, SÓ para CRIAR cliente ou veículo (v89). Editar e excluir: 403.
//   minhas_gravacoes   — lista o que o Jarvis gravou (histórico agente_acoes, linhas "jarvis:…").
//   receber_os         — (23/12/2026) a ferramenta receber_os do conector: recibo e baixa de O.S. SEMPRE com prévia e o "sim" do Danilo (dinheiro).
//   cancelar_recibo    — a ferramenta cancelar_recibo do conector, SÓ para recibo emitido pelo agente nos últimos 3 dias (jarvis_fazer_desfazer confere).
//   os_cancelar        — desfazer a abertura de uma O.S. do Jarvis: alterar_os acao=cancelar, SÓ O.S. aberta pelo agente, ainda na entrada e sem recibo.
//   os_tirar_itens     — desfazer o lançamento de itens do Jarvis: alterar_os itens_remover, SÓ os ids do histórico (agente_acoes lancar_itens_os) da O.S.
//   whatsapp_situacao  — (v99) SÓ LEITURA: situação da linha de WhatsApp da oficina para o vigia do Jarvis (jarvis_whatsapp_situacao: sem telefones, nomes e textos).
// Tudo que não é isso (aprovar, recusar, excluir, enviar, O.S., estoque, dinheiro, boleto, WhatsApp, e-mail…) devolve 403.
// A ferramenta do conector roda aqui dentro com um "banco restrito": só as tabelas e funções que ela precisa, nada de apagar,
// e o histórico sai com a marca do Jarvis. Com confirmar=false só devolve a prévia; nada é gravado.
// deno-lint-ignore-file no-explicit-any
export type Db = any;
type Json = Record<string, any>;

/** Pedido recusado por não ser uma ação permitida ao Jarvis (HTTP 403) */
export class Proibido extends Error {}
/** Pedido permitido mas mal formado (HTTP 400) */
export class PedidoRuim extends Error {}

import { CAMPOS_ZAP_PESSOAL } from "./zappessoal.ts";
export const SIT_EDITAVEL = ["elaboracao", "enviado"];
export const MARCA_HISTORICO = "Jarvis (ordem do Danilo)";
const TABELAS_LEITURA = new Set(["orcamentos", "orcamento_itens", "clientes", "veiculos", "config"]);
const ESCRITA = new Set(["insert", "update", "upsert", "delete"]);

/** Campos que o Jarvis pode mandar em orcamento_salvar (o resto é recusado) */
const CAMPOS_ORC = new Set(["acao", "numero", "cliente_id", "cliente", "veiculo_id", "placa", "veiculo", "reclamacao", "obs", "obs_internas",
  "condicoes_pagamento", "validade", "desconto", "itens_incluir", "itens_alterar", "itens_remover", "pedido", "confirmar"]);
/** Campos do orçamento que levam a aprovar, recusar ou excluir: 403, mesmo sem a ação */
const PROIBIDOS_ORC = new Set(["itens_fora", "motivo", "aprovado_por", "forma_aprovacao"]);
const CAMPOS_BUSCA = new Set(["acao", "numero", "placa", "situacao", "limite"]);
const CAMPOS_AGENDA = new Set(["acao", "data", "hora", "cliente_id", "cliente", "veiculo_id", "placa", "veiculo", "servico", "obs", "pedido", "confirmar"]);
const CAMPOS_OS_ABRIR = new Set(["acao", "placa", "km", "reclamacao", "cliente_id", "cliente", "veiculo", "box", "contato", "km_menor_confirmado", "abrir_mesmo_com_aberta", "pedido", "confirmar"]);
const CAMPOS_OS_LANCAR = new Set(["acao", "numero", "itens", "lancar_mesmo_repetido", "pedido", "confirmar"]);
const CAMPOS_OS_TECNICO = new Set(["acao", "numero", "tecnico", "pedido", "confirmar"]);
const CAMPOS_OS_CUSTO = new Set(["acao", "numero", "itens", "pedido", "confirmar"]);
const CAMPOS_ITEM = new Set(["tipo", "descricao", "qtd", "valor_unit", "custo_unit", "codigo", "peca_do_cliente"]);
const CAMPOS_CADASTRO = new Set(["acao", "tipo", "campos", "pedido", "confirmar"]);
const CAMPOS_MINHAS = new Set(["acao", "limite"]);
const CAMPOS_RECEBER = new Set(["acao", "numero", "forma", "conta", "valor", "data", "receber_mesmo_repetido", "pedido", "confirmar"]);
const CAMPOS_RECIBO_CANCELAR = new Set(["acao", "numero", "motivo", "pedido", "confirmar"]);
const CAMPOS_OS_CANCELAR = new Set(["acao", "numero", "motivo", "pedido", "confirmar"]);
const CAMPOS_OS_TIRAR_ITENS = new Set(["acao", "numero", "desde", "pedido", "confirmar"]);

const txt = (s: unknown) => (typeof s === "string" || typeof s === "number" ? String(s) : "").replace(/\s+/g, " ").trim();
const normPlaca = (p: unknown) => String(p ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7);
const soCampos = (c: Json, ok: Set<string>) => { const x = Object.keys(c).find((k) => !ok.has(k)); if (x) throw new PedidoRuim("Campo não aceito: " + x + "."); };

export type Tipo = "placa" | "cpf" | "agendar" | "orcamento_buscar" | "orcamento_salvar" | "os_abrir" | "os_lancar" | "os_tecnico" | "os_custo" | "os_receber" | "recibo_cancelar" | "os_cancelar" | "os_tirar_itens" | "cadastro" | "whatsapp_situacao" | "minhas_gravacoes" | "preparar_envio" | "aprovar_envio" | "enviar" | "email_buscar" | "zap_pessoal" | "vigia_camera_pulso" | "vigia_camera_aviso" | "vigia_camera_vez" | "vigia_camera_alarme";
/** O pedido é de uma ação permitida? Ação desconhecida ou proibida: Proibido (403). Campo fora da lista: PedidoRuim (400). */
export function classificar(corpo: unknown): Tipo {
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) throw new PedidoRuim("Pedido inválido.");
  const c = corpo as Json;
  switch (c.acao) {
    case "placa": soCampos(c, new Set(["acao", "placa"])); if (typeof c.placa !== "string") throw new PedidoRuim("Informe a placa."); return "placa";
    case "cpf": soCampos(c, new Set(["acao", "cpf"])); if (typeof c.cpf !== "string") throw new PedidoRuim("Informe o CPF."); return "cpf";
    case "agendar": soCampos(c, CAMPOS_AGENDA); return "agendar";
    case "orcamento_buscar": soCampos(c, CAMPOS_BUSCA); return "orcamento_buscar";
    case "orcamento_salvar": {
      if (Object.keys(c).some((k) => PROIBIDOS_ORC.has(k))) throw new Proibido("Aprovar, recusar e excluir orçamento não são permitidos ao Jarvis.");
      soCampos(c, CAMPOS_ORC); return "orcamento_salvar";
    }
    case "abrir_os": case "os_abrir": soCampos(c, CAMPOS_OS_ABRIR); return "os_abrir";
    case "lancar_itens_os": case "os_lancar": soCampos(c, CAMPOS_OS_LANCAR); return "os_lancar";
    case "os_tecnico": soCampos(c, CAMPOS_OS_TECNICO); return "os_tecnico";
    case "os_custo": soCampos(c, CAMPOS_OS_CUSTO); return "os_custo";
    case "receber_os": soCampos(c, CAMPOS_RECEBER); return "os_receber";
    case "cancelar_recibo": soCampos(c, CAMPOS_RECIBO_CANCELAR); return "recibo_cancelar";
    case "os_cancelar": soCampos(c, CAMPOS_OS_CANCELAR); return "os_cancelar";
    case "os_tirar_itens": soCampos(c, CAMPOS_OS_TIRAR_ITENS); return "os_tirar_itens";
    case "whatsapp_situacao": soCampos(c, new Set(["acao"])); return "whatsapp_situacao";
    case "salvar_cadastro": {
      if (["id", "codigo", "placa"].some((k) => k in c)) throw new Proibido("Editar e excluir cadastro não são permitidos ao Jarvis.");
      soCampos(c, CAMPOS_CADASTRO); return "cadastro";
    }
    case "minhas_gravacoes": soCampos(c, CAMPOS_MINHAS); return "minhas_gravacoes";
    case "vigia_camera_pulso": {   // sinal de vida da vigia de pessoas (PC do Jarvis): só grava o sinal; quem avisa é o banco (v106)
      soCampos(c, new Set(["acao", "manual", "vigiando", "camera_ok", "camera_sem_s", "instancia"]));
      if (c.instancia !== undefined && (typeof c.instancia !== "string" || !/^[a-z0-9_-]{1,20}$/.test(c.instancia))) throw new PedidoRuim("instancia inválida.");
      if (c.manual !== undefined && typeof c.manual !== "boolean") throw new PedidoRuim("manual: verdadeiro ou falso.");
      if (c.camera_ok !== undefined && typeof c.camera_ok !== "boolean") throw new PedidoRuim("camera_ok: verdadeiro ou falso.");
      if (c.vigiando !== undefined && !["", "nao", "manual", "horario", "teste"].includes(String(c.vigiando))) throw new PedidoRuim("vigiando inválido.");
      if (c.camera_sem_s !== undefined && (!Number.isInteger(c.camera_sem_s) || (c.camera_sem_s as number) < 0 || (c.camera_sem_s as number) > 86400 * 30)) throw new PedidoRuim("camera_sem_s inválido.");
      return "vigia_camera_pulso";
    }
    case "vigia_camera_vez": {   // revezamento da vigia entre aparelhos (A15, PC, tablet): quem tem a vez vigia; v109
      soCampos(c, new Set(["acao", "id", "nome", "prio", "seg", "soltar"]));
      if (typeof c.id !== "string" || !/^[a-z0-9_-]{1,40}$/.test(c.id)) throw new PedidoRuim("id inválido.");
      if (c.soltar !== undefined && typeof c.soltar !== "boolean") throw new PedidoRuim("soltar: verdadeiro ou falso.");
      if (!c.soltar) {
        if (typeof c.nome !== "string" || c.nome.length < 1 || c.nome.length > 40) throw new PedidoRuim("nome: de 1 a 40 caracteres.");
        if (!Number.isInteger(c.prio) || (c.prio as number) < 1 || (c.prio as number) > 99) throw new PedidoRuim("prio: de 1 a 99.");
        if (c.seg !== undefined && (!Number.isInteger(c.seg) || (c.seg as number) < 30 || (c.seg as number) > 300)) throw new PedidoRuim("seg: de 30 a 300.");
      }
      return "vigia_camera_vez";
    }
    case "vigia_camera_alarme": {   // alarme de pessoa para o app do S20 buscar pela nuvem (v110); só a vigia (chave de servidor) grava
      soCampos(c, new Set(["acao", "camera", "texto"]));
      if (typeof c.camera !== "string" || !/^[a-z0-9_]{1,30}$/.test(c.camera)) throw new PedidoRuim("camera inválida.");
      if (typeof c.texto !== "string" || c.texto.trim().length < 3 || c.texto.length > 200) throw new PedidoRuim("texto: de 3 a 200 caracteres.");
      return "vigia_camera_alarme";
    }
    case "vigia_camera_aviso": {   // alarme da vigia: texto (e, opcional, 1 PDF com as fotos) SÓ para o telefone de alertas do Danilo; ninguém escolhe o número
      soCampos(c, new Set(["acao", "texto", "pdf_b64", "nome"]));
      if (typeof c.texto !== "string" || c.texto.trim().length < 3 || c.texto.length > 900) throw new PedidoRuim("texto: de 3 a 900 caracteres.");
      if (c.pdf_b64 !== undefined && (typeof c.pdf_b64 !== "string" || c.pdf_b64.length > 2_000_000 || !/^[A-Za-z0-9+/=\s]+$/.test(c.pdf_b64))) throw new PedidoRuim("pdf_b64 inválido ou grande demais.");
      if (c.nome !== undefined && (typeof c.nome !== "string" || !/^[A-Za-z0-9._ -]{1,60}$/.test(c.nome))) throw new PedidoRuim("nome do arquivo inválido.");
      return "vigia_camera_aviso";
    }
    case "zap_pessoal_resumo": case "zap_pessoal_grupos": case "zap_pessoal_enviar_grupo": case "zap_pessoal_ausente": case "zap_pessoal_ausente_ligar": case "zap_pessoal_ausente_desligar": case "zap_pessoal_ausente_excecao": case "zap_pessoal_ausente_resumo": case "zap_pessoal_ler": case "zap_pessoal_enviar": {   // linha pessoal do WhatsApp (zappessoal.ts)
      soCampos(c, CAMPOS_ZAP_PESSOAL[c.acao as string]);
      if (["zap_pessoal_ler", "zap_pessoal_enviar"].includes(c.acao as string) && typeof c.telefone !== "string") throw new PedidoRuim("Informe o telefone.");
      if (c.acao === "zap_pessoal_enviar_grupo" && typeof c.grupo !== "string") throw new PedidoRuim("Informe o grupo.");
      return "zap_pessoal";
    }
    case "email_buscar": {   // vigia de e-mail do Jarvis: SÓ LEITURA da caixa da oficina (lista já filtrada; nada é marcado, movido nem apagado)
      soCampos(c, new Set(["acao", "dias", "limite", "incluir", "conta"]));
      if (c.conta !== undefined && c.conta !== 1 && c.conta !== 2) throw new PedidoRuim("Conta: 1 (oficina) ou 2 (pessoal).");
      if (c.dias !== undefined && (!Number.isInteger(c.dias) || (c.dias as number) < 1 || (c.dias as number) > 15)) throw new PedidoRuim("Dias: de 1 a 15.");
      if (c.limite !== undefined && (!Number.isInteger(c.limite) || (c.limite as number) < 1 || (c.limite as number) > 50)) throw new PedidoRuim("Limite: de 1 a 50.");
      if (c.incluir !== undefined && !["importantes", "fora", "todos"].includes(c.incluir as string)) throw new PedidoRuim("Incluir: importantes, fora ou todos.");
      return "email_buscar";
    }
    case "email_conectar": {   // devolve só o endereço de login da Microsoft da caixa PESSOAL (conta 2, só leitura); quem autoriza é o Danilo, no navegador
      soCampos(c, new Set(["acao", "conta"]));
      if (c.conta !== 2) throw new Proibido("Só a caixa pessoal (conta 2) pode ser conectada pelo Jarvis.");
      return "email_conectar";
    }
    case "preparar_envio": return "preparar_envio";   // os campos são conferidos em envios.ts (conferirEnvio)
    case "aprovar_envio": soCampos(c, new Set(["acao", "preview_id", "codigo"])); return "aprovar_envio";
    case "enviar": soCampos(c, new Set(["acao", "preview_id"])); return "enviar";
    default: throw new Proibido("Ação não permitida ao Jarvis.");
  }
}

// ---------- banco restrito para a ferramenta do conector
/** O que a ferramenta "orcamento" do conector enxerga: leitura de 5 tabelas, a gravação pela função jarvis_orcamento_salvar e o histórico marcado */
export function bancoRestrito(adm: Db): Db {
  return {
    rpc: (fn: string, args: Json = {}) => {
      if (fn === "agente_exige_admin") return Promise.resolve({ data: null, error: null });   // quem confere é a chave do Jarvis e a lista de ações
      if (fn === "orcamento_salvar") return adm.rpc("jarvis_orcamento_salvar", args);
      if (fn === "agente_abrir_os") return adm.rpc("jarvis_abrir_os", args);
      if (fn === "agente_lancar_itens_os") return adm.rpc("jarvis_lancar_itens_os", args);
      if (fn === "agente_receber_os") return adm.rpc("jarvis_receber_os", args);   // baixa de O.S. (v-jarvis-baixa-desfazer.sql)
      if (fn === "agente_fazer" && (args.p_acao === "cancelar_recibo" || (args.p_acao === "alterar_os" && ((args.p as Json | undefined)?.acao === "cancelar" || (args.p as Json | undefined)?.itens_remover)))) return adm.rpc("jarvis_fazer_desfazer", args);   // desfazer (a função confere)
      if (fn === "agente_fazer" && args.p_acao === "salvar_cadastro") return adm.rpc("jarvis_fazer_cadastro", args);   // só criar (a função confere)
      if (fn === "agente_fazer" && (args.p as Json | undefined)?.itens_alterar) return adm.rpc("jarvis_fazer_os_custo", args);   // só custo em branco (a função confere)
      if (fn === "agente_fazer") return adm.rpc("jarvis_fazer_os_tecnico", args);   // só alterar_os com dados.tecnico (a função confere)
      return Promise.resolve({ data: null, error: { message: "Função não permitida ao Jarvis: " + fn } });
    },
    from: (tabela: string) => {
      if (tabela === "agente_acoes") {
        return { insert: (linha: Json) => adm.from("agente_acoes").insert({ ...linha, ferramenta: "jarvis:" + String(linha.ferramenta || ""), confirmado_por: MARCA_HISTORICO }) };
      }
      if (!TABELAS_LEITURA.has(tabela)) throw new Proibido("Tabela não permitida ao Jarvis: " + tabela);
      const t = adm.from(tabela);
      return new Proxy(t, { get: (alvo, p) => { if (ESCRITA.has(String(p))) throw new Proibido("Gravar em " + tabela + " não é permitido ao Jarvis."); const v = alvo[p]; return typeof v === "function" ? v.bind(alvo) : v; } });
    },
  };
}

/** Resposta do servidor MCP (JSON direto ou fluxo "data: {…}") → { ok, dados | erro } */
export function lerRespostaMcp(t: string): { ok: boolean; dados?: unknown; erro?: string } {
  let corpo = String(t || "").trim();
  if (!corpo.startsWith("{")) corpo = corpo.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).find((l) => l.startsWith("{")) || "";
  if (!corpo) return { ok: false, erro: "Resposta vazia do sistema." };
  const j = JSON.parse(corpo);
  if (j.error) return { ok: false, erro: String(j.error.message || "erro") };
  const r = j.result || {};
  const tx = (r.content || []).map((c: Json) => c.text || "").join("");
  if (r.isError) return { ok: false, erro: tx || "erro" };
  try { return { ok: true, dados: JSON.parse(tx) }; } catch { return { ok: true, dados: { texto: tx } }; }
}

export type Chamar = (ferramenta: "buscar_orcamento" | "orcamento" | "abrir_os" | "lancar_itens_os" | "alterar_os" | "salvar_cadastro" | "receber_os" | "cancelar_recibo", args: Json) => Promise<{ ok: boolean; dados?: any; erro?: string }>;
/** Roda uma ferramenta do conector "agente" aqui dentro (o MESMO código, com as mesmas validações e o fluxo prévia/confirmar) com o banco dado */
export async function chamarFerramenta(banco: Db, ferramenta: string, args: Json, permitidas: string[]) {
  if (!permitidas.includes(ferramenta)) throw new Proibido("Ferramenta não permitida ao Jarvis.");
  const { criarServidor } = await import("../agente/ferramentas.ts");
  const { createMcpHandler } = await import("npm:@modelcontextprotocol/server@2.4.0");
  const handler = createMcpHandler(() => criarServidor(banco), { onerror: (e: unknown) => console.error("jarvis-consulta: conector", e) });
  const r = await handler.fetch(new Request("http://interno/mcp", {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: ferramenta, arguments: args } }),
  }));
  return lerRespostaMcp(await r.text());
}
export const chamarDoConector = (adm: Db): Chamar => (ferramenta, args) => chamarFerramenta(bancoRestrito(adm), ferramenta, args, ["buscar_orcamento", "orcamento", "abrir_os", "lancar_itens_os", "alterar_os", "salvar_cadastro", "receber_os", "cancelar_recibo"]);

export type DepsGravar = {
  adm: Db;
  chamar: Chamar;
  agora?: () => Date;
};
const hojeBR = (agora: Date) => new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(0, 10);

// ---------- orçamento
export async function orcamentoBuscar(c: Json, d: DepsGravar) {
  const args: Json = {};
  for (const k of ["numero", "placa", "situacao", "limite"]) if (c[k] !== undefined) args[k] = c[k];
  const r = await d.chamar("buscar_orcamento", args);
  return r.ok ? { ok: true, ...(r.dados as Json) } : { ok: false, erro: r.erro };
}

/** O orçamento ainda é orçamento (elaboracao ou enviado)? Senão só leitura. */
async function conferirEditavel(adm: Db, numero: number) {
  const { data, error } = await adm.from("orcamentos").select("situacao,os_numero").eq("numero", numero).maybeSingle();
  if (error) throw new Error("Falha ao ler o orçamento.");
  if (!data) throw new PedidoRuim("Orçamento ORC-" + String(numero).padStart(5, "0") + " não encontrado.");
  if (!SIT_EDITAVEL.includes(String(data.situacao))) {
    throw new Proibido("O orçamento ORC-" + String(numero).padStart(5, "0") + " está " + data.situacao + (data.os_numero ? " (virou a O.S. " + data.os_numero + ")" : "") + ": só leitura. Depois que vira O.S., o Jarvis só lê.");
  }
}

export async function orcamentoSalvar(c: Json, d: DepsGravar) {
  if (c.numero !== undefined && !(Number.isInteger(c.numero) && c.numero > 0)) throw new PedidoRuim("Número do orçamento inválido.");
  if (c.numero) await conferirEditavel(d.adm, c.numero);
  const { acao: _a, confirmar, ...resto } = c;
  const args: Json = { ...resto, acao: "salvar", confirmar: confirmar === true };
  if (!c.numero) args.obs_internas = ((typeof c.obs_internas === "string" ? c.obs_internas + " " : "") + "[criado pelo Jarvis]").trim();
  const r = await d.chamar("orcamento", args);
  return r.ok ? { ok: true, ...(r.dados as Json) } : { ok: false, erro: r.erro };
}

// ---------- O.S.
/** Abre a O.S. (prévia com confirmar=false). KM não informado = 0 (regra do Danilo). Nunca aceita cliente/veículo fora do que a ferramenta valida. */
export async function osAbrir(c: Json, d: DepsGravar) {
  const { acao: _a, confirmar, ...resto } = c;
  const km = resto.km === undefined || resto.km === null || String(resto.km).trim() === "" ? "0" : String(resto.km);
  const args: Json = { ...resto, km, confirmar: confirmar === true, pedido: ("[Jarvis] " + txt(resto.pedido)).trim().slice(0, 300) };
  if (typeof args.reclamacao === "string") args.reclamacao = txt(args.reclamacao);
  const r = await d.chamar("abrir_os", args);
  return r.ok ? { ok: true, ...(r.dados as Json), ...(c.km === undefined ? { avisos_jarvis: ["KM não informado: usei 0."] } : {}) } : { ok: false, erro: r.erro };
}

/** Inclui itens numa O.S. aberta. Descrição em CAIXA ALTA; peça (produto) sempre em quantidade inteira (arredonda para cima). Só inclui. */
export async function osLancar(c: Json, d: DepsGravar) {
  if (!(Number.isInteger(c.numero) && c.numero > 0)) throw new PedidoRuim("Informe o número da O.S.");
  if (!Array.isArray(c.itens) || !c.itens.length) throw new PedidoRuim("Informe pelo menos um item.");
  const avisos: string[] = [];
  const itens = (c.itens as Json[]).map((it) => {
    if (!it || typeof it !== "object") throw new PedidoRuim("Item inválido.");
    const x = Object.keys(it).find((k) => !CAMPOS_ITEM.has(k)); if (x) throw new PedidoRuim("Campo de item não aceito: " + x + ".");
    const novo: Json = { ...it, descricao: txt(it.descricao).toUpperCase() };
    if (it.tipo === "peca" && it.qtd !== undefined && !Number.isInteger(it.qtd)) { novo.qtd = Math.max(1, Math.ceil(Number(it.qtd))); avisos.push(novo.descricao + ": quantidade " + it.qtd + " arredondada para " + novo.qtd + "."); }
    return novo;
  });
  const { acao: _a, confirmar, ...resto } = c;
  const args: Json = { ...resto, itens, confirmar: confirmar === true, pedido: ("[Jarvis] " + txt(resto.pedido)).trim().slice(0, 300) };
  const r = await d.chamar("lancar_itens_os", args);
  return r.ok ? { ok: true, ...(r.dados as Json), ...(avisos.length ? { avisos_jarvis: avisos } : {}) } : { ok: false, erro: r.erro };
}

/** Põe o técnico responsável numa O.S. (prévia com confirmar=false). Só o campo "tecnico": nada mais da alterar_os passa por aqui. */
export async function osTecnico(c: Json, d: DepsGravar) {
  if (!(Number.isInteger(c.numero) && c.numero > 0)) throw new PedidoRuim("Informe o número da O.S.");
  const tecnico = txt(c.tecnico);
  if (!tecnico) throw new PedidoRuim("Informe o nome do técnico responsável.");
  const args: Json = { numero: c.numero, dados: { tecnico }, confirmar: c.confirmar === true, pedido: ("[Jarvis] " + txt(c.pedido)).trim().slice(0, 300) };
  const r = await d.chamar("alterar_os", args);
  return r.ok ? { ok: true, ...(r.dados as Json) } : { ok: false, erro: r.erro };
}

/** Preenche o custo de peça em branco numa O.S. (prévia com confirmar=false). Só id e custo_unit: preço, quantidade e o resto não passam. */
export async function osCusto(c: Json, d: DepsGravar) {
  if (!(Number.isInteger(c.numero) && c.numero > 0)) throw new PedidoRuim("Informe o número da O.S.");
  if (!Array.isArray(c.itens) || !c.itens.length || c.itens.length > 60) throw new PedidoRuim("Informe as peças e os custos.");
  const itens = (c.itens as Json[]).map((it) => {
    if (!it || typeof it !== "object" || Object.keys(it).some((k) => k !== "id" && k !== "custo_unit")) throw new PedidoRuim("Item inválido: só a peça e o custo.");
    const custo = it.custo_unit;
    if (!txt(it.id) || typeof custo !== "number" || !(custo > 0) || custo > 500000) throw new PedidoRuim("Custo inválido.");
    return { id: txt(it.id), custo_unit: Math.round(custo * 100) / 100 };
  });
  const args: Json = { numero: c.numero, itens_alterar: itens, confirmar: c.confirmar === true, pedido: ("[Jarvis] " + txt(c.pedido)).trim().slice(0, 300) };
  const r = await d.chamar("alterar_os", args);
  return r.ok ? { ok: true, ...(r.dados as Json) } : { ok: false, erro: r.erro };
}

// ---------- baixa de O.S. e desfazer (23/12/2026, pedido do Danilo). Dinheiro: o Jarvis só chama com confirmar=true depois do "sim" dele.
/** Recibo e baixa de uma O.S. (a mesma regra da tela e do conector: agente_receber_os). Sem valor = o saldo. Forma é obrigatória: nunca inventada. */
export async function osReceber(c: Json, d: DepsGravar) {
  if (!(Number.isInteger(c.numero) && c.numero > 0)) throw new PedidoRuim("Informe o número da O.S.");
  if (!txt(c.forma)) throw new PedidoRuim("Informe a forma de pagamento.");
  if (c.valor !== undefined && !(typeof c.valor === "number" && c.valor > 0 && c.valor < 10_000_000)) throw new PedidoRuim("Valor inválido.");
  const { acao: _a, confirmar, ...resto } = c;
  const args: Json = { ...resto, forma: txt(c.forma), confirmar: confirmar === true, pedido: ("[Jarvis] " + txt(resto.pedido)).trim().slice(0, 300) };
  const r = await d.chamar("receber_os", args);
  return r.ok ? { ok: true, ...(r.dados as Json) } : { ok: false, erro: r.erro };
}

/** Cancela um recibo (o cancelamento do DTCar fica no histórico). A função jarvis_fazer_desfazer só deixa se o recibo foi emitido pelo agente há até 3 dias. */
export async function reciboCancelar(c: Json, d: DepsGravar) {
  if (!(Number.isInteger(c.numero) && c.numero > 0)) throw new PedidoRuim("Informe o número do recibo.");
  const args: Json = { numero: c.numero, confirmar: c.confirmar === true, pedido: ("[Jarvis] " + txt(c.pedido)).trim().slice(0, 300) };
  if (txt(c.motivo)) args.motivo = txt(c.motivo).slice(0, 200);
  const r = await d.chamar("cancelar_recibo", args);
  return r.ok ? { ok: true, ...(r.dados as Json) } : { ok: false, erro: r.erro };
}

/** Desfaz a abertura de uma O.S. do Jarvis: cancela (fica como cancelada no histórico; nada é apagado). */
export async function osCancelar(c: Json, d: DepsGravar) {
  if (!(Number.isInteger(c.numero) && c.numero > 0)) throw new PedidoRuim("Informe o número da O.S.");
  const args: Json = { numero: c.numero, acao: "cancelar", motivo: txt(c.motivo) || "Aberta por engano pelo Jarvis (desfeito por ordem do Danilo)",
    confirmar: c.confirmar === true, pedido: ("[Jarvis] " + txt(c.pedido)).trim().slice(0, 300) };
  const r = await d.chamar("alterar_os", args);
  return r.ok ? { ok: true, ...(r.dados as Json) } : { ok: false, erro: r.erro };
}

/** Desfaz o lançamento de itens do Jarvis: acha no histórico (agente_acoes) os itens lançados nessa O.S. a partir de "desde" e tira SÓ esses (a função jarvis_fazer_desfazer do banco confere de novo e marca o histórico como desfeito). */
export async function osTirarItens(c: Json, d: DepsGravar) {
  if (!(Number.isInteger(c.numero) && c.numero > 0)) throw new PedidoRuim("Informe o número da O.S.");
  const desde = new Date(String(c.desde || ""));
  if (isNaN(desde.getTime())) throw new PedidoRuim("Informe desde quando (data e hora).");
  const { data: o, error: eo } = await d.adm.from("ordens").select("id,numero,total,status").eq("numero", c.numero).order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (eo) throw new Error("Falha ao ler a O.S.");
  if (!o) throw new PedidoRuim("O.S. " + c.numero + " não encontrada.");
  const { data: acoes, error: ea } = await d.adm.from("agente_acoes").select("id,em,depois,desfeita_em").eq("ferramenta", "lancar_itens_os").eq("registro", String(o.id))
    .gte("em", new Date(desde.getTime() - 60_000).toISOString()).order("em");
  if (ea) throw new Error("Falha ao ler o histórico.");
  const ids = ((acoes || []) as Json[]).filter((a) => !a.desfeita_em).flatMap((a) => (((a.depois as Json | null)?.itens || []) as Json[]).map((i) => String(i.id || ""))).filter(Boolean);
  if (!ids.length) throw new PedidoRuim("Não achei no histórico itens lançados pelo Jarvis nessa O.S. depois dessa hora (ou já foram tirados).");
  const { data: vivos, error: ei } = await d.adm.from("os_itens").select("id,descricao,qtd,valor_unit").in("id", ids);
  if (ei) throw new Error("Falha ao ler os itens da O.S.");
  if (!vivos || !vivos.length) throw new PedidoRuim("Esses itens já não estão na O.S. " + c.numero + ".");
  const args: Json = { numero: c.numero, itens_remover: (vivos as Json[]).map((i) => i.id), confirmar: c.confirmar === true, pedido: ("[Jarvis] " + txt(c.pedido)).trim().slice(0, 300) };
  const r = await d.chamar("alterar_os", args);
  if (!r.ok) return { ok: false, erro: r.erro };
  const x = (r.dados || {}) as Json;
  return { ok: true, ...x, itens: (vivos as Json[]).map((i) => ({ descricao: i.descricao, qtd: Number(i.qtd), valor_unit: Number(i.valor_unit) })), total_antes: Number(o.total), total_depois: Number(x.total ?? x.total_os ?? o.total) };
}

/** Situação da linha de WhatsApp da oficina, só leitura e sem dado pessoal (v99). Não envia, não marca como lida, não grava. */
export async function whatsappSituacao(_c: Json, d: DepsGravar) {
  const { data, error } = await d.adm.rpc("jarvis_whatsapp_situacao");
  if (error) return { ok: false, erro: "Não consegui ler a situação do WhatsApp." };
  return { ok: true, ...(data as Json) };
}

/** Cliente ou veículo NOVO. A ação do conector é sempre "criar": nunca vem de fora. */
export async function cadastro(c: Json, d: DepsGravar) {
  if (c.tipo !== "cliente" && c.tipo !== "veiculo") throw new PedidoRuim("tipo deve ser cliente ou veiculo.");
  if (!c.campos || typeof c.campos !== "object" || Array.isArray(c.campos)) throw new PedidoRuim("Informe os campos.");
  const r = await d.chamar("salvar_cadastro", { tipo: c.tipo, acao: "criar", campos: c.campos, confirmar: c.confirmar === true, pedido: ("[Jarvis] " + txt(c.pedido)).trim().slice(0, 300) });
  return r.ok ? { ok: true, ...(r.dados as Json) } : { ok: false, erro: r.erro };
}

// ---------- agendamento
export async function agendar(c: Json, d: DepsGravar) {
  const agora = (d.agora || (() => new Date()))(), erros: string[] = [], avisos: string[] = [];
  const data = txt(c.data), hora = txt(c.hora), servico = txt(c.servico);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || isNaN(Date.parse(data + "T12:00:00Z")) || new Date(data + "T12:00:00Z").toISOString().slice(0, 10) !== data) erros.push("Informe o dia (AAAA-MM-DD).");
  else if (data < hojeBR(agora)) avisos.push("O dia " + data + " já passou.");
  if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) erros.push("Horário inválido (HH:MM).");
  if (!servico) erros.push("Escreva o serviço combinado."); else if (servico.length > 300) erros.push("Serviço muito longo (até 300 letras).");
  if (typeof c.obs === "string" && c.obs.length > 500) erros.push("Observação muito longa (até 500 letras).");

  let cliente: Json = {}, cliente_id: string | null = null, veiculo: Json = {}, veiculo_id: string | null = null;
  if (c.cliente_id) {
    const { data: cl, error } = await d.adm.from("clientes").select("nome,telefone").eq("id", String(c.cliente_id)).maybeSingle();
    if (error) throw new Error("Falha ao ler o cadastro de clientes.");
    if (!cl) erros.push("Esse cliente não está no cadastro (cliente_id)."); else { cliente = { nome: txt(cl.nome), telefone: txt(cl.telefone) }; cliente_id = String(c.cliente_id); }
  } else if (c.cliente && typeof c.cliente === "object") {
    cliente = { nome: txt((c.cliente as Json).nome).toUpperCase(), telefone: txt((c.cliente as Json).telefone) };
  }
  if (!txt(cliente.nome)) erros.push("Informe o cliente: cliente_id do cadastro ou cliente { nome, telefone }.");
  const placa = normPlaca(c.placa || (c.veiculo && (c.veiculo as Json).placa));
  if (c.veiculo_id || (c.placa && !c.veiculo)) {
    const q = d.adm.from("veiculos").select("id,placa,marca,modelo,ano,cor,motor");
    const { data: v, error } = await (c.veiculo_id ? q.eq("id", String(c.veiculo_id)) : q.eq("placa", placa)).maybeSingle();
    if (error) throw new Error("Falha ao ler o cadastro de veículos.");
    if (!v) erros.push("Esse veículo não está no cadastro. Informe veiculo { placa, marca, modelo, ano }.");
    else { const { id, ...resto } = v; veiculo = resto; veiculo_id = id; }
  }
  if (c.veiculo && typeof c.veiculo === "object") {
    const v = c.veiculo as Json;
    veiculo = { ...veiculo, ...Object.fromEntries(["placa", "marca", "modelo", "ano"].filter((k) => v[k] !== undefined && txt(v[k]) !== "").map((k) => [k, k === "placa" ? normPlaca(v[k]) : txt(v[k])])) };
  }

  const linha = { data, hora: hora || null, situacao: "agendado", cliente_id, veiculo_id, cliente, veiculo, servico, obs: txt(c.obs), criado_por_nome: "Jarvis" };
  if (!erros.length) {   // mesmo dia, mesmo cliente e mesmo serviço já agendado: avisa (a agenda é livre, não bloqueia)
    const { data: iguais } = await d.adm.from("agendamentos").select("id,hora,situacao,cliente").eq("data", data).in("situacao", ["agendado", "confirmado"]).limit(50);
    const repetido = ((iguais || []) as Json[]).some((a) => txt(a.cliente && a.cliente.nome).toUpperCase() === txt(cliente.nome).toUpperCase());
    if (repetido) avisos.push("Este cliente já tem agendamento neste dia.");
  }
  if (c.confirmar !== true || erros.length) return { ok: erros.length === 0, gravado: false, agendamento: linha, ...(erros.length ? { erros } : {}), ...(avisos.length ? { avisos } : {}) };

  const { data: novo, error } = await d.adm.from("agendamentos").insert(linha).select("id,data,hora,situacao,servico").single();
  if (error) return { ok: false, gravado: false, erro: "Não gravou o agendamento: " + error.message };
  const { error: eh } = await d.adm.from("agente_acoes").insert({ ferramenta: "jarvis:agendar", pedido: txt(c.pedido).slice(0, 300), tabela: "agendamentos", registro: String(novo.id),
    antes: null, depois: linha, confirmado_por: MARCA_HISTORICO });
  return { ok: true, gravado: true, agendamento: { ...linha, id: novo.id }, ...(avisos.length ? { avisos } : {}), ...(eh ? { historico_nao_gravado: eh.message } : {}) };
}

// ---------- o que o Jarvis gravou
export async function minhasGravacoes(c: Json, d: DepsGravar) {
  const limite = Math.min(Math.max(Number(c.limite) || 20, 1), 50);
  const { data, error } = await d.adm.from("agente_acoes").select("id,em,ferramenta,pedido,tabela,registro,desfeita_em").like("ferramenta", "jarvis:%").order("em", { ascending: false }).limit(limite);
  if (error) throw new Error("Falha ao ler o histórico.");
  return { ok: true, quantidade: (data || []).length, gravacoes: data || [] };
}
