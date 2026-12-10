// DTCar Gestão — função "jarvis-consulta", parte das GRAVAÇÕES do Jarvis (pedido do Danilo em 08/12/2026):
//   agendar            — cria um agendamento (a agenda da oficina, v54). Não existe ferramenta de agenda no conector "agente":
//                        as regras são as da tela (js/telas/agenda.js: dia, cliente e serviço obrigatórios; situação "agendado").
//   orcamento_buscar   — a ferramenta buscar_orcamento do conector.
//   orcamento_salvar   — a ferramenta orcamento do conector (acao salvar): cria, edita campos e inclui/altera/remove itens,
//                        SÓ enquanto o orçamento é orçamento (elaboracao ou enviado). Aprovado/virou O.S./recusado: só leitura.
//   minhas_gravacoes   — lista o que o Jarvis gravou (histórico agente_acoes, linhas "jarvis:…").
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
const CAMPOS_MINHAS = new Set(["acao", "limite"]);
const CAMPOS_CAD = new Set(["acao", "tipo", "campos", "pedido", "confirmar"]);
/** O que o Jarvis pode preencher num cadastro NOVO (editar e excluir não são permitidos) */
const CAMPOS_FICHA: Record<string, string[]> = {
  cliente: ["nome", "telefone", "telefone2", "doc", "nascimento", "email", "cep", "rua", "complemento", "bairro", "cidade", "uf", "obs"],
  veiculo: ["placa", "marca", "modelo", "ano", "cor", "motor", "combustivel", "km_atual", "chassi", "cliente_id"],
};

const txt = (s: unknown) => (typeof s === "string" || typeof s === "number" ? String(s) : "").replace(/\s+/g, " ").trim();
const normPlaca = (p: unknown) => String(p ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7);
const soCampos = (c: Json, ok: Set<string>) => { const x = Object.keys(c).find((k) => !ok.has(k)); if (x) throw new PedidoRuim("Campo não aceito: " + x + "."); };

export type Tipo = "placa" | "cpf" | "agendar" | "orcamento_buscar" | "orcamento_salvar" | "minhas_gravacoes" | "salvar_cadastro" | "preparar_envio" | "aprovar_envio" | "enviar";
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
    case "minhas_gravacoes": soCampos(c, CAMPOS_MINHAS); return "minhas_gravacoes";
    case "salvar_cadastro": {
      soCampos(c, CAMPOS_CAD);
      const tipo = String(c.tipo), campos = c.campos;
      if (!CAMPOS_FICHA[tipo]) throw new PedidoRuim("tipo deve ser cliente ou veiculo.");
      if (!campos || typeof campos !== "object" || Array.isArray(campos)) throw new PedidoRuim("Informe os campos.");
      const fora = Object.keys(campos).filter((k) => !CAMPOS_FICHA[tipo].includes(k));
      if (fora.length) throw new PedidoRuim("Campo não permitido: " + fora.join(", "));
      return "salvar_cadastro";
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

export type Chamar = (ferramenta: "buscar_orcamento" | "orcamento", args: Json) => Promise<{ ok: boolean; dados?: any; erro?: string }>;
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
export const chamarDoConector = (adm: Db): Chamar => (ferramenta, args) => chamarFerramenta(bancoRestrito(adm), ferramenta, args, ["buscar_orcamento", "orcamento"]);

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

// ---------- cadastro de cliente e de veículo (só NOVO)
/** Banco da ferramenta salvar_cadastro: a sessão interna de administrador só consegue CRIAR cliente ou veículo */
export function bancoCadastro(admin: Db): Db {
  return {
    rpc: (fn: string, args: Json = {}) => {
      if (fn === "agente_exige_admin") return Promise.resolve({ data: null, error: null });
      if (fn === "agente_fazer" && args.p_acao === "salvar_cadastro" && args.p && args.p.acao === "criar") return admin.rpc(fn, args);
      return Promise.resolve({ data: null, error: { message: "Função não permitida ao Jarvis: " + fn } });
    },
    from: (t: string) => { throw new Proibido("Tabela não permitida ao Jarvis no cadastro: " + t); },
  };
}

export async function salvarCadastro(c: Json, d: { adm: Db; chamar: (args: Json) => Promise<{ ok: boolean; dados?: any; erro?: string }> }) {
  const tipo = String(c.tipo), campos: Json = {};
  for (const [k, v] of Object.entries(c.campos as Json)) if (txt(v) !== "") campos[k] = k === "cliente_id" || k === "km_atual" || k === "nascimento" || k === "email" ? txt(v) : txt(v).toUpperCase();
  const erros: string[] = [];
  if (tipo === "cliente") {
    if (!campos.nome) erros.push("Informe o nome do cliente.");
    const doc = String(campos.doc || "").replace(/\D/g, "");
    if (doc) {
      const { data } = await d.adm.from("clientes").select("codigo,nome").eq("doc", doc).limit(1);
      if (data && data[0]) erros.push("Esse CPF/CNPJ já está no cadastro: cliente " + data[0].codigo + " " + data[0].nome + ".");
    }
  } else {
    const placa = normPlaca(campos.placa);
    if (!/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(placa)) erros.push("Informe a placa (ABC1D23).");
    else {
      const { data } = await d.adm.from("veiculos").select("placa,marca,modelo").eq("placa", placa).limit(1);
      if (data && data[0]) erros.push("A placa " + placa + " já está no cadastro (" + txt(data[0].marca) + " " + txt(data[0].modelo) + ").");
    }
  }
  if (erros.length) return { ok: false, gravado: false, erros };
  const r = await d.chamar({ tipo, acao: "criar", campos, pedido: ("[Jarvis] " + txt(c.pedido)).slice(0, 300), confirmar: c.confirmar === true });
  return r.ok ? { ok: true, gravado: c.confirmar === true, ...(r.dados as Json) } : { ok: false, gravado: false, erro: r.erro };
}

// ---------- o que o Jarvis gravou
export async function minhasGravacoes(c: Json, d: DepsGravar) {
  const limite = Math.min(Math.max(Number(c.limite) || 20, 1), 50);
  const { data, error } = await d.adm.from("agente_acoes").select("id,em,ferramenta,pedido,tabela,registro,desfeita_em").like("ferramenta", "jarvis:%").order("em", { ascending: false }).limit(limite);
  if (error) throw new Error("Falha ao ler o histórico.");
  return { ok: true, quantidade: (data || []).length, gravacoes: data || [] };
}
