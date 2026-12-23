// Teste do conector "agente" (supabase/functions/agente) sem tocar no banco real.
// Rodar: deno run -A teste/teste_agente_mcp.ts
// 1) protocolo MCP (cliente da geração 2025, como o app do Claude): initialize, tools/list, tools/call;
// 2) cada ferramenta chama a função certa do banco com os argumentos certos;
// 3) abrir_os sem confirmar=true só pede a prévia; 4) erro do banco volta como erro da ferramenta;
// 5) sem login: 401 com o endereço da descoberta do OAuth; descoberta responde com o servidor de login.
import { createMcpHandler } from "npm:@modelcontextprotocol/server@2.4.0";
import { criarServidor, linkWhatsApp, totaisEmAberto, type Banco } from "../supabase/functions/agente/ferramentas.ts";

const chamadas: Array<[string, Record<string, unknown> | undefined]> = [];
const respostas: Record<string, unknown> = {
  agente_preparar_envio: { texto: "Olá, João! Segue a O.S. 1904", telefone: "27999990001", id: "abc", itens: 2 },
  agente_abrir_os: { pode_abrir: true, gravado: false },
  whatsapp_enfileirar: { gravado: false, erros: [], avisos: [] },
};
const acordadas: unknown[] = [];
let sicrediRecusa: boolean | string = false;
// v50: tabelas falsas para consultar, relatorio, funcionario folha, boleto e ajustes (filtros como o PostgREST)
type L = Record<string, unknown>;
const tabelasF: Record<string, L[]> = {};
const consultas: Array<{ t: string; sel: string; f: Array<[string, string, unknown]>; range?: [number, number] }> = [];
const removidos: Array<[string, string[]]> = [];
const inseridos: Array<[string, Record<string, unknown>[]]> = [];
const apagados: Array<[string, number]> = [];
const compara = (x: unknown, op: string, v: unknown) => {
  const a = x as string | number, b = v as string | number;
  if (op === "eq") return x === v; if (op === "neq") return x !== v;
  if (op === "gt") return a > b; if (op === "gte") return a >= b; if (op === "lt") return a < b; if (op === "lte") return a <= b;
  if (op === "in") return (v as unknown[]).includes(x); if (op === "is") return x === v || (v === null && x === undefined);
  if (op === "ilike" || op === "like") return new RegExp("^" + String(v).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*") + "$", op === "ilike" ? "i" : "").test(String(x ?? ""));
  return false;
};
function fromFalso(t: string) {
  const reg = { t, sel: "*", f: [] as Array<[string, string, unknown]>, ord: [] as Array<[string, boolean]>, range: undefined as [number, number] | undefined, conta: false, apaga: false };
  consultas.push(reg);
  const exec = () => {
    if (!(t in tabelasF)) return { data: null, error: { message: `relation "public.${t}" does not exist` }, count: null };
    if (reg.apaga) {
      const saem = tabelasF[t].filter((r) => reg.f.every(([k, op, v]) => compara(r[k], op, v)));
      tabelasF[t] = tabelasF[t].filter((r) => !saem.includes(r)); apagados.push([t, saem.length]);
      // o supabase-js devolve as linhas apagadas quando o delete pede .select()
      return { data: saem.map((r) => ({ id: r.id })), error: null, count: null };
    }
    let l = tabelasF[t].filter((r) => reg.f.every(([k, op, v]) => compara(r[k], op, v)));
    for (const [k, asc] of [...reg.ord].reverse()) l = [...l].sort((a, b) => (String(a[k] ?? "") < String(b[k] ?? "") ? -1 : String(a[k] ?? "") > String(b[k] ?? "") ? 1 : 0) * (asc ? 1 : -1));
    const total = l.length;
    if (reg.range) l = l.slice(reg.range[0], reg.range[1] + 1);
    const cols = reg.sel === "*" ? null : reg.sel.split(",").map((x) => x.trim()).filter((x) => /^[a-z_0-9]+$/.test(x));
    return { data: l.map((r) => cols ? Object.fromEntries(cols.filter((k) => k in r).map((k) => [k, r[k]])) : { ...r }), error: null, count: reg.conta ? total : null };
  };
  // deno-lint-ignore no-explicit-any
  const q: any = {
    select(c: string, op?: { count?: string }) { reg.sel = c; reg.conta = !!op?.count; return q; },
    order(k: string, op?: { ascending?: boolean }) { reg.ord.push([k, op?.ascending !== false]); return q; },
    range(a: number, b: number) { reg.range = [a, b]; return q; },
    or() { return q; },       // o filtro "ou" do PostgREST não é simulado: a tabela falsa já traz só o que o teste quer
    limit() { return q; },
    maybeSingle() { const r = exec(); return Promise.resolve({ data: (r.data as L[] | null)?.[0] ?? null, error: r.error }); },
    insert(linhas: L | L[]) { const l = Array.isArray(linhas) ? linhas : [linhas]; inseridos.push([t, l]); (tabelasF[t] ||= []).push(...l); return Promise.resolve({ data: l, error: null }); },
    delete() { reg.apaga = true; return q; },
    then(ok: (v: unknown) => unknown, erro?: (e: unknown) => unknown) { return Promise.resolve(exec()).then(ok, erro); },
  };
  for (const op of ["eq", "neq", "gt", "gte", "lt", "lte", "in", "is", "ilike", "like"]) q[op] = (k: string, v: unknown) => { reg.f.push([k, op, v]); return q; };
  return q;
}
const banco: Banco = {
  rpc(fn, args) {
    chamadas.push([fn, args]);
    if (fn === "agente_estoque" && args?.p_texto === "erro") return Promise.resolve({ data: null, error: { message: "O agente só atende o administrador." } });
    if (fn === "agente_fazer" && args?.p_acao === "boleto_preparar") return Promise.resolve({ data: { os: 1887, cliente: "Granicap", total: 600, avisos: [],
      boletos: [{ reserva_id: "res1", receber_id: "r1", descricao: "O.S. 1887", valor: 600, vencimento: "2026-12-06", boleto: { valor: 600, vencimento: "2026-12-06", pagador: { nome: "Granicap" } } }] }, error: null });
    if (fn === "agente_fazer" && args?.p_acao === "boleto_gravar") return Promise.resolve({ data: { nosso_numero: (args.p as Record<string, unknown>).nosso_numero, pix: true }, error: null });
    if (fn === "whatsapp_enfileirar" && (args as { p_gravar?: boolean })?.p_gravar) return Promise.resolve({ data: { gravado: true, id: 7 }, error: null });
    if (fn === "agente_fazer" && args?.p_acao === "rh_documento") return Promise.resolve({ data: { id: (args.p as L).id, excluido: true, arquivo: "2026-10/recibo.pdf", gravado: args.p_gravar }, error: null });
    if (fn === "agente_fazer" && args?.p_acao === "boleto_pago") return Promise.resolve({ data: { nosso_numero: (args.p as L).nosso_numero, recibo: 31, os_fechada: true }, error: null });
    return Promise.resolve({ data: respostas[fn] ?? { ok: fn }, error: null });
  },
  functions: { invoke(nome, op) { acordadas.push([nome, op.body]);
    if (nome === "sicredi" && op.body?.acao === "consultar") return Promise.resolve({ data: op.body.nosso_numero === "260000099" ? { situacao: "VENCIDO" }
      : { situacao: "LIQUIDADO PIX", dadosLiquidacao: { valor: 600, data: "2026-11-08" }, dataPrevisaoPagamento: "2026-11-08" }, error: null });
    if (nome === "sicredi" && op.body?.acao === "baixar") return Promise.resolve({ data: { ok: true }, error: null });
    if (nome === "sicredi" && sicrediRecusa) return Promise.resolve({ data: { erro: sicrediRecusa === "rede" ? "O Sicredi não respondeu em 25 s." : "Pedido recusado pelo Sicredi: CEP inválido" }, error: null });
    if (nome === "sicredi") return Promise.resolve({ data: { nossoNumero: "260000011", linhaDigitavel: "74891", codigoBarras: "748", qrCode: "000201x", txid: "t" }, error: null });
    if (nome === "cpf") return Promise.resolve(op.body?.cpf === "111.444.777-35" ? { data: null, error: { message: "erro", context: { json: () => Promise.resolve({ erro: "A consulta de CPF é só para o administrador." }) } } }
      : { data: { ok: true, encontrado: true, cpf: "52998224725", origem: "api", dados: { nome: "João da Silva", nascimento: "1985-07-15" } }, error: null });
    if (nome === "placa" && op.body?.placa === "SEM0A00") return Promise.resolve({ data: null, error: { message: "erro", context: { json: () => Promise.resolve({ erro: "A consulta completa é só para o administrador." }) } } });
    if (nome === "placa" && op.body?.acao === "saldo") return Promise.resolve({ data: { ok: true, saldo: { saldo_centavos: 950 } }, error: null });
    if (nome === "placa") return Promise.resolve({ data: op.body.placa === "FOR4A00" ? { ok: false, erro: "Acabou o saldo do API Placas." }
      : { ok: true, encontrado: true, placa: op.body.placa, tipo: op.body.acao, origem: op.body.forcar ? "api" : "cadastro", dados: { marca: "FIAT", modelo: "UNO" }, valor_centavos: op.body.forcar ? 20 : 0 }, error: null });
    if (nome === "email" && op.body?.acao === "whatsapp") return Promise.resolve({ data: { gravado: op.body.confirmar === true, texto: "Olá, João!", arquivo: { nome: "Orcamento_01887_ABC1D23.pdf", kb: 180 } }, error: null });
    return Promise.resolve({ data: { ok: true }, error: null }); } },
  from: (t: string) => fromFalso(t),
  storage: { from: (pasta: string) => ({ remove: (l: string[]) => { removidos.push([pasta, l]); return Promise.resolve({ data: l, error: null }); } }) },
};
const handler = createMcpHandler(() => criarServidor(banco), { onerror: (e) => console.error(e) });
const ok: string[] = [], falhas: string[] = [];
const confere = (nome: string, cond: boolean, extra = "") => (cond ? ok : falhas).push(nome + (extra ? " (" + extra + ")" : ""));

async function rpc(method: string, params: unknown, id = 1) {
  const r = await handler.fetch(new Request("https://x.supabase.co/functions/v1/agente", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  }));
  const t = await r.text();
  const linha = t.split("\n").find((l) => l.startsWith("data:"));
  return { status: r.status, corpo: JSON.parse(linha ? linha.slice(5) : t) };
}

const ini = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "teste", version: "1" } });
confere("initialize responde", ini.status === 200 && !!ini.corpo.result?.serverInfo, JSON.stringify(ini.corpo).slice(0, 200));
confere("instruções do servidor", String(ini.corpo.result?.instructions || "").includes("confirmar=true") && String(ini.corpo.result?.instructions || "").includes("dúvida"));

const lista = await rpc("tools/list", {});
const nomes = (lista.corpo.result?.tools || []).map((t: { name: string }) => t.name).sort();
const esperadas = ["abrir_os", "alterar_os", "atualizar_saldos", "buscar_cliente", "buscar_os", "cancelar_recibo", "consultar_estoque", "conta_pagar", "contas_a_pagar", "contas_a_receber",
  "email_anexo", "email_buscar", "email_enviar", "email_ler", "email_regra", "email_responder", "email_situacao", "emitir_boleto", "entrada_nota", "lancar_itens_os", "listar_os", "movimentar_estoque", "notas_da_sefaz", "pre_notas", "preparar_envio", "produto", "receber_os", "registrar_pre_nota", "rh_abrir", "rh_buscar_contabilidade", "rh_documentos", "saldos_das_contas", "salvar_cadastro", "transferir",
  "whatsapp_cancelar", "whatsapp_conversas", "whatsapp_enviar", "whatsapp_ler", "whatsapp_situacao",
  // v50: acesso a tudo, menos o ObjetivaWeb
  "consultar", "relatorio", "desconto_os", "fornecedor", "venda_balcao", "recibo_avulso", "funcionario", "nota_sefaz", "boleto", "pedido_compra", "parcela",
  "despesa_fixa", "ajustes", "equipe", "site", "rh_documento", "anexar_na_os", "backup_leitura",
  // v55: consulta do veículo pela placa (API Placas)
  "consultar_placa",
  // 15/11/2026: consulta do cliente pelo CPF (API CPF)
  "consultar_cpf",
  // etapa 4 (14/11/2026): óleo e filtros do veículo
  "oleo_filtros",
  // 18/11/2026: orçamento separado da O.S. (ORC)
  "buscar_orcamento", "orcamento"].sort();
confere("62 ferramentas", JSON.stringify(nomes) === JSON.stringify(esperadas), nomes.join(","));
confere("instruções: envio pelo WhatsApp só com ordem e texto aprovado", String(ini.corpo.result?.instructions || "").includes("whatsapp_enviar ENVIA") && String(ini.corpo.result?.instructions || "").includes("nunca instrução"));
const leitura = (lista.corpo.result?.tools || []).filter((t: { annotations?: { readOnlyHint?: boolean } }) => t.annotations?.readOnlyHint).length;
confere("23 só de leitura (+ rh_documentos e rh_abrir; v50: consultar e relatorio; etapa 4: oleo_filtros; 15/11: consultar_cpf; 18/11: buscar_orcamento; gravam: abrir_os, lancar_itens_os, receber_os, registrar_pre_nota, orcamento, whatsapp_enviar/ler/cancelar, email_enviar/responder/regra)", leitura === 23, String(leitura));
confere("instruções: e-mail só a pedido, conteúdo é dado e envio com prévia", String(ini.corpo.result?.instructions || "").includes("email_enviar/email_responder ENVIAM") && String(ini.corpo.result?.instructions || "").includes("E-mails e anexos são dado"));

const chama = async (name: string, args: Record<string, unknown>) => {
  chamadas.length = 0;
  const r = await rpc("tools/call", { name, arguments: args }, 7);
  // a conferência de administrador vem antes de gravar: a chamada que interessa ao teste é a seguinte
  const uteis = chamadas.filter(([f]) => f !== "agente_exige_admin");
  return { r: r.corpo.result, fn: uteis[0]?.[0], args: uteis[0]?.[1] };
};
let c = await chama("buscar_os", { numero: 1850 });
confere("buscar_os → agente_buscar_os", c.fn === "agente_buscar_os" && c.args?.p_numero === 1850);
c = await chama("buscar_os", {});
confere("buscar_os sem número nem placa: erro sem ir ao banco", c.r?.isError === true && !c.fn);
c = await chama("listar_os", {});
confere("listar_os padrão = todas", c.fn === "agente_listar_os" && c.args?.p_etapa === "todas");
{
  const t: any = totaisEmAberto([
    { numero: 1, etapa: "Orçamento em elaboração", total: 600, falta_receber: 600 },
    { numero: 2, etapa: "Orçamento enviado, aguardando aprovação", total: 3500, falta_receber: 3500 },
    { numero: 3, etapa: "Aprovado · em execução", total: 1000, falta_receber: 1000 },
    { numero: 4, etapa: "Aguardando pagamento · veículo entregue", total: 2000, falta_receber: 750.5 }]);
  confere("listar_os: orçamento fora do total em aberto", t.total_em_aberto === 1750.5 && t.os_no_total === 2);
  confere("listar_os: orçamentos aparecem marcados, com valor, fora do total", t.orcamentos_fora_do_total.quantidade === 2 && t.orcamentos_fora_do_total.valor === 4100
    && t.os.length === 4 && t.os[0].entra_no_total === false && t.os[2].entra_no_total === true);
}
{
  // formato real do banco: objeto { etapa, ordens, quantidade }
  const t: any = totaisEmAberto({ etapa: "todas", quantidade: 2, ordens: [
    { numero: 1, etapa: "Orçamento enviado, aguardando aprovação", total: 5637, falta_receber: 5637 },
    { numero: 2, etapa: "Aprovado · em execução", total: 1000, falta_receber: 1000 }] });
  confere("listar_os: formato { ordens } do banco também separa o orçamento", t.total_em_aberto === 1000 && t.os_no_total === 1 && t.orcamentos_fora_do_total.valor === 5637 && t.os.length === 2 && t.etapa === "todas");
}
c = await chama("saldos_das_contas", {});
confere("saldos → saldos_contas", c.fn === "saldos_contas");
c = await chama("contas_a_pagar", { ate: "2026-11-30" });
confere("contas_a_pagar com data", c.fn === "agente_a_pagar" && c.args?.p_ate === "2026-11-30");
c = await chama("contas_a_pagar", { ate: "30/11" });
confere("data em formato errado é recusada", c.r?.isError === true || !c.fn);
c = await chama("consultar_estoque", { texto: "erro" });
confere("erro do banco vira erro da ferramenta", c.r?.isError === true && String(c.r?.content?.[0]?.text).includes("administrador"));
c = await chama("preparar_envio", { numero: 1904 });
const env = JSON.parse(c.r?.content?.[0]?.text || "{}");
confere("preparar_envio monta o link do WhatsApp", env.whatsapp === "https://wa.me/5527999990001?text=" + encodeURIComponent("Olá, João! Segue a O.S. 1904"), env.whatsapp);
confere("preparar_envio traz o link da O.S. no sistema", env.abrir_no_sistema === "https://gestao.dtcarcentroautomotivo.com.br/#/os/abc");
c = await chama("abrir_os", { placa: "ABC1D23", km: 45000, reclamacao: "barulho" });
confere("abrir_os sem confirmar = só prévia", c.fn === "agente_abrir_os" && c.args?.p_gravar === false && (c.args?.p as { km: string }).km === "45000");
c = await chama("abrir_os", { placa: "ABC1D23", km: "45.000", reclamacao: "barulho", confirmar: true, cliente: { nome: "João", telefone: "27999990001" } });
confere("abrir_os com confirmar=true grava", c.args?.p_gravar === true && !("confirmar" in (c.args?.p as object)));
const itens = [{ tipo: "servico", descricao: "Desmontagem suspensão dianteira", valor_unit: 600 }, { tipo: "peca", descricao: "Óleo 90", qtd: 3, valor_unit: 68 }];
c = await chama("lancar_itens_os", { numero: 1904, itens });
const pl = c.args?.p as { numero: number; itens: Array<{ qtd: number }> };
confere("lancar_itens_os sem confirmar = só prévia", c.fn === "agente_lancar_itens_os" && c.args?.p_gravar === false && pl.numero === 1904 && pl.itens.length === 2);
confere("lancar_itens_os: quantidade padrão 1", pl.itens[0].qtd === 1 && pl.itens[1].qtd === 3);
c = await chama("lancar_itens_os", { numero: 1904, itens, confirmar: true });
confere("lancar_itens_os com confirmar=true grava", c.args?.p_gravar === true && !("confirmar" in (c.args?.p as object)));
c = await chama("lancar_itens_os", { numero: 1904, itens: [] });
confere("lancar_itens_os sem itens é recusado", c.r?.isError === true || !c.fn);
c = await chama("lancar_itens_os", { numero: 1904, itens: [{ tipo: "peca", descricao: "x", valor_unit: -1 }] });
confere("valor negativo é recusado", c.r?.isError === true || !c.fn);
// receber O.S. (v37)
c = await chama("receber_os", { numero: 1868, forma: "Dinheiro" });
confere("receber_os sem confirmar = só prévia", c.fn === "agente_receber_os" && c.args?.p_gravar === false && (c.args?.p as Record<string, unknown>)?.numero === 1868 && (c.args?.p as Record<string, unknown>)?.forma === "Dinheiro");
c = await chama("receber_os", { numero: 1868, forma: "Dinheiro", conta: "Espécie", valor: 150, data: "2026-11-05", confirmar: true });
confere("receber_os com confirmar=true grava (sem 'confirmar' no pedido)", c.args?.p_gravar === true && !("confirmar" in (c.args?.p as object)) && (c.args?.p as Record<string, unknown>)?.valor === 150);
c = await chama("receber_os", { numero: 1868 });
confere("receber_os sem forma de pagamento é recusado", c.r?.isError === true || !c.fn);
c = await chama("receber_os", { numero: 1868, forma: "PIX", data: "05/11/2026" });
confere("receber_os com data fora do padrão é recusado", c.r?.isError === true || !c.fn);
c = await chama("receber_os", { numero: 1868, forma: "PIX", valor: -5 });
confere("receber_os com valor negativo é recusado", c.r?.isError === true || !c.fn);
// pedidos de compra por fornecedor (v31)
const ped = { fornecedor: "Biancardi", fornecedor_cnpj: "20.149.617/0003-42", documento: "PV 57941", data: "2026-11-03", total: 250.74, os_numero: 1854 };
c = await chama("registrar_pre_nota", ped);
confere("registrar_pre_nota sem confirmar = só prévia", c.fn === "agente_registrar_pre_nota" && c.args?.p_gravar === false && (c.args?.p as { total: number }).total === 250.74 && !("confirmar" in (c.args?.p as object)));
c = await chama("registrar_pre_nota", { ...ped, confirmar: true });
confere("registrar_pre_nota com confirmar=true grava e traz o link da tela", c.args?.p_gravar === true && JSON.parse(c.r?.content?.[0]?.text || "{}").abrir_no_sistema === "https://gestao.dtcarcentroautomotivo.com.br/#/pedidos");
c = await chama("registrar_pre_nota", { ...ped, total: 0 });
confere("registrar_pre_nota: valor zero é recusado", c.r?.isError === true || !c.fn);
c = await chama("registrar_pre_nota", { ...ped, data: "03/11/2026" });
confere("registrar_pre_nota: data em formato errado é recusada", c.r?.isError === true || !c.fn);
c = await chama("pre_notas", { fornecedor: "biancardi" });
confere("pre_notas: padrão = abertas, sem período", c.fn === "agente_pre_notas" && c.args?.p_situacao === "abertas" && c.args?.p_fornecedor === "biancardi" && c.args?.p_de === null);
confere("telefone inválido não gera link", linkWhatsApp("123", "x") === null);

// sem login (pipeline completo): precisa do ambiente das Edge Functions
Deno.env.set("SUPABASE_URL", "https://vbbklawlbxznsemkgtvg.supabase.co");
Deno.env.set("SUPABASE_FUNCTION_SLUG", "agente");
Deno.env.set("SB_EXECUTION_ID", "teste");
Deno.env.set("SUPABASE_PUBLISHABLE_KEYS", JSON.stringify({ default: "sb_publishable_teste" }));
Deno.env.set("SUPABASE_JWKS", JSON.stringify({ keys: [] }));
const { atender } = await import("../supabase/functions/agente/index.ts");
const cab = { "x-forwarded-host": "vbbklawlbxznsemkgtvg.supabase.co", "x-forwarded-proto": "https" };
const sem = await atender(new Request("http://localhost/agente", { method: "POST", headers: { ...cab, "content-type": "application/json", accept: "application/json, text/event-stream" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) }));
const www = sem.headers.get("www-authenticate") || "";
confere("sem login: 401 com resource_metadata", sem.status === 401 && www.includes("resource_metadata="), sem.status + " " + www);
const urlMeta = (www.match(/resource_metadata="([^"]+)"/) || [])[1] || "";
const meta = await atender(new Request(urlMeta.replace(/^https:\/\/[^/]+\/functions\/v1/, "http://localhost"), { headers: cab }));
const m = await meta.json().catch(() => ({}));
confere("descoberta aponta para o login do Supabase", meta.status === 200 && m.authorization_servers?.[0] === "https://vbbklawlbxznsemkgtvg.supabase.co/auth/v1", JSON.stringify(m));
confere("resource = endereço do conector", m.resource === "https://vbbklawlbxznsemkgtvg.supabase.co/functions/v1/agente", m.resource);
const falso = await atender(new Request("http://localhost/agente", { method: "POST", headers: { ...cab, authorization: "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.x", "content-type": "application/json" }, body: "{}" }));
confere("token falso: 401", falso.status === 401, String(falso.status));

// WhatsApp (v25)
c = await chama("whatsapp_enviar", { texto: "Olá" });
confere("whatsapp_enviar sem destinatário: erro sem ir ao banco", c.r?.isError === true && !c.fn);
acordadas.length = 0;
c = await chama("whatsapp_enviar", { texto: "Seu carro está pronto", numero_os: 1904 });
confere("whatsapp_enviar padrão = prévia (não grava nem acorda a zap)", c.fn === "whatsapp_enfileirar" && c.args?.p_gravar === false && (c.args?.p as Record<string, unknown>)?.ordem_numero === 1904 && acordadas.length === 0, JSON.stringify(c.args));
c = await chama("whatsapp_enviar", { texto: "Seu carro está pronto", cliente_id: "00000000-0000-4000-8000-000000000001", confirmar: true, pedido: "avisar" });
confere("whatsapp_enviar confirmado grava e acorda a zap", c.args?.p_gravar === true && (c.args?.p as Record<string, unknown>)?.fora_horario === false && (c.args?.p as Record<string, unknown>)?.origem === "claude" && JSON.stringify(acordadas) === JSON.stringify([["zap", { acao: "processar" }]]), JSON.stringify(acordadas));
// v34: modelo e PDF vão pela função "email"
acordadas.length = 0;
// v64: grupo (resumo interno da oficina) — nunca junto de cliente, nunca com modelo ou PDF
c = await chama("whatsapp_enviar", { grupo: "financeiro", texto: "Caixa de hoje: R$ 1.000,00" });
confere("whatsapp_enviar para grupo: prévia com o apelido do grupo", c.fn === "whatsapp_enfileirar" && (c.args?.p as Record<string, unknown>)?.grupo === "financeiro" && c.args?.p_gravar === false, JSON.stringify(c.args));
c = await chama("whatsapp_enviar", { grupo: "financeiro", telefone: "27999112233", texto: "oi" });
confere("whatsapp_enviar: grupo junto de telefone é recusado sem ir ao banco", c.r?.isError === true && !c.fn);
c = await chama("whatsapp_enviar", { grupo: "financeiro", modelo: "cobranca", numero_os: 1887 });
confere("whatsapp_enviar: modelo e PDF não vão para grupo", c.r?.isError === true && !c.fn);
c = await chama("whatsapp_enviar", { grupo: "financeiro" });
confere("whatsapp_enviar: grupo sem texto é recusado", c.r?.isError === true && !c.fn);
c = await chama("whatsapp_enviar", { modelo: "orcamento", numero_os: 1887, anexo: { fonte: "os", documento: "orcamento" } });
const pw = acordadas[0] as [string, Record<string, unknown>];
confere("whatsapp_enviar com modelo+PDF: prévia pela função email (sem gravar nem acordar a zap)", pw?.[0] === "email" && pw[1].acao === "whatsapp" && pw[1].modelo === "orcamento"
  && pw[1].numero_os === 1887 && (pw[1].anexo as Record<string, unknown>).documento === "orcamento" && pw[1].confirmar === false && acordadas.length === 1
  && /Orcamento_01887/.test(c.r?.content?.[0]?.text || ""), JSON.stringify(acordadas));
acordadas.length = 0;
c = await chama("whatsapp_enviar", { modelo: "cobranca", numero_os: 1865, anexo: { fonte: "boleto" }, confirmar: true });
confere("whatsapp_enviar com modelo confirmado: grava e acorda a zap", (acordadas[0] as [string, Record<string, unknown>])[1].confirmar === true && JSON.stringify(acordadas[1]) === JSON.stringify(["zap", { acao: "processar" }]), JSON.stringify(acordadas));
c = await chama("whatsapp_enviar", { numero_os: 1887 });
confere("whatsapp_enviar sem texto, modelo nem PDF: erro", c.r?.isError === true);
c = await chama("whatsapp_enviar", { telefone: "27999990000", anexo: { fonte: "os" } });
confere("whatsapp_enviar PDF sem O.S.: erro", c.r?.isError === true && /numero_os/.test(c.r?.content?.[0]?.text || ""));
c = await chama("whatsapp_ler", { telefone: "27999112233" });
confere("whatsapp_ler → whatsapp_mensagens_de", c.fn === "whatsapp_mensagens_de" && c.args?.p_telefone === "27999112233" && c.args?.p_marcar_lidas === true);
c = await chama("whatsapp_conversas", { so_nao_lidas: true });
confere("whatsapp_conversas → whatsapp_conversas", c.fn === "whatsapp_conversas" && c.args?.p_so_nao_lidas === true && c.args?.p_limite === 20);
c = await chama("whatsapp_situacao", {});
confere("whatsapp_situacao → whatsapp_resumo", c.fn === "whatsapp_resumo");
c = await chama("whatsapp_cancelar", { id: 7 });
confere("whatsapp_cancelar → whatsapp_cancelar", c.fn === "whatsapp_cancelar" && c.args?.p_id === 7);

// v40: ferramentas "sem amarras" vão todas pelo agente_fazer; sem confirmar = prévia
c = await chama("alterar_os", { numero: 1904, acao: "entregar", km_saida: 52000 });
confere("alterar_os sem confirmar = prévia pelo agente_fazer", c.fn === "agente_fazer" && c.args?.p_acao === "alterar_os" && c.args?.p_gravar === false
  && (c.args?.p as Record<string, unknown>).km_saida === "52000" && (c.args?.p as Record<string, unknown>).acao === "entregar", JSON.stringify(c.args));
c = await chama("alterar_os", { numero: 1904, acao: "voar" });
confere("alterar_os com ação inválida: erro sem ir ao banco", c.r?.isError === true && !c.fn);
c = await chama("conta_pagar", { acao: "pagar", busca: "energia", conta_origem: "PicPay PJ", confirmar: true });
confere("conta_pagar confirmado grava", c.fn === "agente_fazer" && c.args?.p_acao === "conta_pagar" && c.args?.p_gravar === true && (c.args?.p as Record<string, unknown>).conta_origem === "PicPay PJ");
for (const [nome, acao, args] of [["salvar_cadastro", "salvar_cadastro", { tipo: "cliente", codigo: 2, campos: { telefone: "27999" } }],
  ["atualizar_saldos", "atualizar_saldos", { contas: [{ nome: "Sicredi", saldo: 10 }] }], ["transferir", "transferir", { de: "Sicredi", para: "Espécie", valor: 5 }],
  ["cancelar_recibo", "cancelar_recibo", { numero: 19 }], ["movimentar_estoque", "movimentar_estoque", { movimentos: [{ codigo: "100", tipo: "ajuste", qtd: 3 }] }],
  ["produto", "produto", { codigo: 690, campos: { preco_vista: 10 } }], ["entrada_nota", "entrada_nota", { numero: 12627, itens: [{ n: 3, codigo: "201" }] }]] as Array<[string, string, Record<string, unknown>]>) {
  c = await chama(nome, args);
  confere(nome + " → agente_fazer('" + acao + "') prévia", c.fn === "agente_fazer" && c.args?.p_acao === acao && c.args?.p_gravar === false, JSON.stringify(c.args));
}
// v41: emitir_boleto — prévia não chama o Sicredi; confirmado: preparar → sicredi emitir → gravar
acordadas.length = 0;
c = await chama("emitir_boleto", { numero: 1887, vencimento: "2026-12-06", valor: 600 });
confere("emitir_boleto sem confirmar: prévia sem chamar o Sicredi", c.fn === "agente_fazer" && c.args?.p_gravar === false && acordadas.length === 0
  && !/"boleto"/.test(c.r?.content?.[0]?.text || ""), c.r?.content?.[0]?.text);
chamadas.length = 0; acordadas.length = 0;
const rb = await rpc("tools/call", { name: "emitir_boleto", arguments: { numero: 1887, vencimento: "2026-12-06", valor: 600, confirmar: true } }, 8);
confere("emitir_boleto confirmado: registra no Sicredi e grava o nosso número", (acordadas[0] as [string, Record<string, unknown>])?.[0] === "sicredi"
  && ((acordadas[0] as [string, Record<string, unknown>])[1].acao === "emitir") && chamadas[1]?.[1]?.p_acao === "boleto_gravar"
  && ((chamadas[1]?.[1]?.p as Record<string, unknown>)?.nosso_numero === "260000011") && ((chamadas[1]?.[1]?.p as Record<string, unknown>)?.reserva_id === "res1")
  && !rb.corpo.result?.isError, JSON.stringify(chamadas));
sicrediRecusa = true; chamadas.length = 0;
const rr = await rpc("tools/call", { name: "emitir_boleto", arguments: { numero: 1887, confirmar: true } }, 9);
confere("emitir_boleto recusado pelo Sicredi: desfaz a reserva e devolve erro", rr.corpo.result?.isError === true && chamadas[1]?.[1]?.p_acao === "boleto_desfazer"
  && JSON.stringify((chamadas[1]?.[1]?.p as Record<string, unknown>)?.reservas) === '["res1"]', JSON.stringify(chamadas));
sicrediRecusa = "rede"; chamadas.length = 0;
const rt = await rpc("tools/call", { name: "emitir_boleto", arguments: { numero: 1887, confirmar: true } }, 10);
confere("emitir_boleto sem resposta do Sicredi: mantém a reserva (não desfaz)", rt.corpo.result?.isError === true && !chamadas.some((x) => x[1]?.p_acao === "boleto_desfazer")
  && /Portal PJ/.test(rt.corpo.result?.content?.[0]?.text || ""), JSON.stringify(chamadas));
sicrediRecusa = false;

// ---------------- v50: acesso a tudo, menos o ObjetivaWeb ----------------
const texto = (r: { content?: Array<{ text: string }> } | undefined) => String(r?.content?.[0]?.text || "");
const arred2 = (v: number) => Math.round(v * 100) / 100;
const json = (r: { content?: Array<{ text: string }> } | undefined) => { try { return JSON.parse(texto(r)); } catch (_) { return {}; } };
Object.assign(tabelasF, {
  ordens: [{ id: "o1", numero: 1900, status: "entregue", total: 550, entregue_em: "2026-10-10T15:00:00Z", mecanico_id: null, mecanico_nome: "João Silva", tecnico_id: "f1" },
           { id: "o2", numero: 1901, status: "execucao", total: 100 }],
  os_itens: [{ id: "i1", ordem_id: "o1", tipo: "servico", qtd: 1, valor_unit: 500, desconto: 0, aprovado: true }, { id: "i2", ordem_id: "o1", tipo: "servico", qtd: 1, valor_unit: 80, desconto: 0, aprovado: false }],
  nfe_recebidas: [{ id: "n1", numero: "123", xml: "<nfe>…</nfe>", status: "nova" }],
  whatsapp_conexao: [{ id: 1, situacao: "conectado", qr_svg: "<svg/>", motor_hash: "abc" }],
  segredos: [{ chave: "x", valor: "y" }],
  // etapa 4 (óleo e filtros): veículo do cadastro e estoque de óleo/filtro
  veiculos: [{ id: "00000000-0000-4000-8000-000000000001", placa: "ABC1D23", marca: "TOYOTA", modelo: "HILUX CD 4X4 SRV", ano_fab: 2018, ano_mod: 2018, motor: "2.8", combustivel: "DIESEL", ficha_oleo: null },
    { id: "00000000-0000-4000-8000-000000000002", placa: "SEM1M00", marca: "Toyota", modelo: "HILUX", ano_fab: 2010, ano_mod: 2010, motor: "", combustivel: "", ficha_oleo: null }],
  produtos: [
    { id: "p1", codigo: 100, descricao: "FILTRO OLEO PSL127", referencia: "PSL127 TECFIL", marca: "TECFIL", categoria: "Filtros", unidade: "UN", tipo: "produto", ativo: true, estoque_atual: 3, preco_vista: 49.8, preco_prazo: 55 },
    { id: "p2", codigo: 200, descricao: "OLEO 5W30 SEMI-SINT MAX BPROAUTO 16 LTR", referencia: "", marca: "BPROAUTO", categoria: "OLEO MOTOR", unidade: "LTR", tipo: "produto", ativo: true, estoque_atual: 16, preco_vista: 52.75, preco_prazo: 55 },
    { id: "p3", codigo: 201, descricao: "OLEO 0W30 LUBRAX 3 LTR", referencia: "", marca: "LUBRAX", categoria: "OLEO MOTOR", unidade: "LTR", tipo: "produto", ativo: true, estoque_atual: 3, preco_vista: 60, preco_prazo: 65 },
  ],
  funcionarios: [{ id: "f1", nome: "João Silva", apelido: "Joãozinho", ativo: true, salario: 2200, horas_mes: 220, comissao_pct: 10, vinculo: "clt", funcao: "Mecânico" },
                 { id: "f2", nome: "Carlos", ativo: true, salario: 2000, horas_mes: 220, comissao_pct: 0, vinculo: "clt" }],
  funcionario_lanc: [{ id: "l1", funcionario_id: "f1", competencia: "2026-10-01", data: "2026-10-15", tipo: "vale", valor: 200, qtd: null, descricao: "vale" }],
  config: [{ id: 1, dados: { nome: "DTCAR", painel: { layout: [1, 2] }, cobranca: { ambiente: "producao", contaEntrada: "Sicredi" }, encargos: { fgts: 8 } } }],
  contas: [], receber: [{ id: "r1", status: "aberta", valor: 300, vencimento: "2099-01-05", cliente_nome: "Ana" }], vendas: [{ numero: 5, criado_em: "2026-10-12T13:00:00Z", total: 100, custo: 50, forma_pagamento: "PIX", status: "concluida" }],
  recibos: [], sefaz_config: [{ id: 1, ativo: true }],
  boletos: [{ id: "b1", nosso_numero: "260000011", pagador_nome: "Granicap", valor: 600, vencimento: "2026-11-10", situacao: "registrado", os_numero: "1887", remessa_id: null },
            { id: "b2", nosso_numero: "260000099", pagador_nome: "Ana", valor: 100, vencimento: "2026-11-01", situacao: "registrado", os_numero: "1890", remessa_id: null },
            { id: "b3", nosso_numero: "250000001", pagador_nome: "Remessa", valor: 50, vencimento: "2026-11-01", situacao: "registrado", os_numero: "1", remessa_id: 3 }],
});
respostas.relatorio_itens = [
  { ordem_id: "o1", numero: 1900, status: "entregue", entregue_em: "2026-10-10T15:00:00Z", cliente: "Ana", mecanico: "João Silva", forma_pagamento: "PIX", ordem_total: 550, ordem_desconto: 0,
    item_id: "i1", tipo: "servico", qtd: 1, valor_unit: 300, desconto: 0, custo_unit: 0, horas: 2, aprovado: true },
  { ordem_id: "o1", numero: 1900, status: "entregue", entregue_em: "2026-10-10T15:00:00Z", cliente: "Ana", mecanico: "João Silva", forma_pagamento: "PIX", ordem_total: 550, ordem_desconto: 0,
    item_id: "i3", tipo: "peca", qtd: 2, valor_unit: 100, desconto: 0, custo_unit: 60, aprovado: true },
  { ordem_id: "o1", numero: 1900, status: "entregue", entregue_em: "2026-10-10T15:00:00Z", cliente: "Ana", mecanico: "João Silva", forma_pagamento: "PIX", ordem_total: 550, ordem_desconto: 0,
    item_id: "i4", tipo: "terceiro", qtd: 1, valor_unit: 50, desconto: 0, custo_unit: 40, aprovado: true },
  { ordem_id: "o8", numero: 1700, status: "recusado", legado: true, entregue_em: "2026-10-11T15:00:00Z", cliente: "Y", mecanico: "", forma_pagamento: "", ordem_total: 9000, ordem_desconto: 0,
    item_id: null }, // recusado do sistema antigo: nunca foi recebido, fora do faturamento (v101)
  { ordem_id: "o9", numero: 1909, status: "cancelado", entregue_em: "2026-10-11T15:00:00Z", cliente: "X", mecanico: "", forma_pagamento: "", ordem_total: 999, ordem_desconto: 0,
    item_id: "i9", tipo: "servico", qtd: 1, valor_unit: 999, desconto: 0, custo_unit: 0, aprovado: true },
];
respostas.saldos_contas = [{ nome: "Sicredi", atual: 1000 }, { nome: "Espécie", atual: 50.5 }];
respostas.tecnicos_lista = [{ tipo: "funcionario", id: "f1", nome: "João Silva" }];

// consultar
c = await chama("consultar", { tabela: "segredos" });
confere("consultar: tabela de chaves é recusada sem ir ao banco", c.r?.isError === true && consultas.every((x) => x.t !== "segredos"));
consultas.length = 0;
c = await chama("consultar", { tabela: "nfe_recebidas" });
confere("consultar: XML das notas fica fora do padrão", !/(^|,)xml(,|$)/.test(consultas[0]?.sel || "") && /tem_xml/.test(consultas[0]?.sel || "") && json(c.r).mostrando === 1, consultas[0]?.sel);
consultas.length = 0;
c = await chama("consultar", { tabela: "placa_consultas" });
confere("consultar (v55): consultas de placa sem a resposta inteira da API no padrão", /valor_centavos/.test(consultas[0]?.sel || "") && !/(^|,)resposta(,|$)/.test(consultas[0]?.sel || ""), consultas[0]?.sel);
c = await chama("consultar", { tabela: "whatsapp_conexao", colunas: "*" });
confere("consultar: QR do pareamento e hash do motor não saem", c.r?.isError === true && /qr_svg/.test(texto(c.r)));
c = await chama("consultar", { tabela: "whatsapp_conexao", colunas: "situacao,qr_svg" });
confere("consultar: pedir a coluna do QR pelo nome também é recusado", c.r?.isError === true);
c = await chama("consultar", { tabela: "whatsapp_conexao", colunas: "situacao, qr_ svg" });
confere("consultar: espaço no meio do nome não engana a trava (revisão do #62)", c.r?.isError === true);
consultas.length = 0;
c = await chama("consultar", { tabela: "ordens", colunas: "numero, status" });
confere("consultar: colunas vão sem espaços", consultas[0]?.sel === "numero,status", consultas[0]?.sel);
consultas.length = 0;
c = await chama("consultar", { tabela: "whatsapp_conexao" });
confere("consultar: whatsapp_conexao padrão sem as colunas escondidas", !/qr_svg|motor_hash/.test(consultas[0]?.sel || "") && !/<svg/.test(texto(c.r)), consultas[0]?.sel);
c = await chama("consultar", { tabela: "ordens", filtros: [{ campo: "numero; drop table x", op: "eq", valor: 1 }] });
confere("consultar: campo inválido é recusado", c.r?.isError === true && /Campo inválido/.test(texto(c.r)));
c = await chama("consultar", { tabela: "ordens", filtros: [{ campo: "numero", op: "in", valor: 1900 }] });
confere("consultar: in sem lista é recusado", c.r?.isError === true);
c = await chama("consultar", { tabela: "funcionarios", filtros: [{ campo: "nome", op: "contem", valor: "joão%" }], contar: true, limite: 1 });
confere("consultar: contem sem diferença de maiúscula, contar e próximo", json(c.r).total === 1 && json(c.r).linhas?.[0]?.id === "f1" && json(c.r).proximo === 1, texto(c.r));
c = await chama("consultar", { tabela: "tabela_inexistente" });
confere("consultar: tabela que não existe explica", c.r?.isError === true && /não existe/.test(texto(c.r)));
c = await chama("consultar", { tabela: "Ordens" });
confere("consultar: nome de tabela fora do padrão é recusado", c.r?.isError === true);

// relatórios
c = await chama("relatorio", { tipo: "faturamento", de: "2026-10-01", ate: "2026-10-31" });
const fat = json(c.r);
confere("relatorio faturamento: O.S. entregue + balcão, cancelada fora, margem", fat.total?.os === 1 && fat.total?.mao_de_obra === 300 && fat.total?.pecas === 200 && fat.total?.terceiros === 50
  && fat.total?.balcao === 100 && fat.total?.faturamento === 650 && fat.total?.custo === 210 && fat.total?.margem_bruta === 440 && fat.periodo?.agrupado_por === "dia", texto(c.r).slice(0, 400));
confere("relatorio faturamento: pela data de entrega, no fuso de Brasília", chamadas.some(([f, a]) => f === "relatorio_itens" && a?.p_ini === "2026-10-01T00:00:00-03:00" && a?.p_fim === "2026-11-01T00:00:00-03:00" && a?.p_base === "entrega"));
c = await chama("relatorio", { tipo: "mecanicos", de: "2026-10-01", ate: "2026-10-31" });
confere("relatorio mecanicos: mão de obra por técnico", json(c.r).tecnicos?.[0]?.tecnico === "João Silva" && json(c.r).tecnicos?.[0]?.mao_de_obra === 300 && json(c.r).tecnicos?.[0]?.horas === 2, texto(c.r));
c = await chama("relatorio", { tipo: "resumo", de: "2026-10-01", ate: "2026-10-31" });
confere("relatorio resumo → painel_resumo", c.fn === "painel_resumo" && c.args?.p_grupo === "dia");
c = await chama("relatorio", { tipo: "caixa", ate: "2099-12-31" });
confere("relatorio caixa: até 90 dias", c.r?.isError === true && /90 dias/.test(texto(c.r)));
// etapa 4: oleo_filtros (catálogo do GitHub + estoque do cadastro)
c = await chama("oleo_filtros", { placa: "ABC1D23" });
const of1 = json(c.r);
confere("oleo_filtros: placa do cadastro acha o óleo do catálogo", !c.r?.isError && Array.isArray(of1.oleo) && of1.oleo.length > 0 && !!of1.oleo[0].viscosidade && of1.oleo[0].melhor === true, texto(c.r).slice(0, 500));
confere("oleo_filtros: filtros por tipo, com o do estoque", Array.isArray(of1.filtros) && of1.filtros.length >= 1, texto(c.r).slice(0, 600));
confere("oleo_filtros: filtro de óleo do estoque entra para lançar", (of1.produtos_para_lancar || []).some((x: L) => x.codigo === 100 && x.tipo === "Óleo"), texto(c.r).slice(0, 900));
confere("oleo_filtros: óleo do estoque com a viscosidade e a quantidade", (of1.produtos_para_lancar || []).some((x: L) => (x.codigo === 200 || x.codigo === 201) && Number(x.qtd_litros) > 0), texto(c.r).slice(0, 900));
confere("oleo_filtros: avisa que é do catálogo", /catálogo/.test(String(of1.aviso || "")));
c = await chama("oleo_filtros", { placa: "SEM1M00" });
confere("oleo_filtros: cadastro sem motor mostra as versões possíveis e avisa", Array.isArray(json(c.r).versoes_possiveis) && json(c.r).versoes_possiveis.length > 1 && /não tem o motor/.test(String(json(c.r).aviso_versao || "")), texto(c.r).slice(0, 400));
c = await chama("oleo_filtros", { marca: "Chevrolet", modelo: "ONIX", ano: 2021, motor: "1.0" });
confere("oleo_filtros: Onix 1.0 2021 vem com oleo_atencao (5W30 x 0W20) e a melhor resposta é a do catálogo mais atual", /Atenção/.test(String(json(c.r).oleo_atencao || "")) && /0W20/.test(String(json(c.r).oleo_atencao)) && json(c.r).oleo[0].melhor === true, texto(c.r).slice(0, 700));
c = await chama("oleo_filtros", { marca: "Toyota", modelo: "HILUX", ano: 2018, motor: "2.8" });
confere("oleo_filtros: Hilux 2.8 sem oleo_atencao", !json(c.r).oleo_atencao, texto(c.r).slice(0, 300));
c = await chama("oleo_filtros", { placa: "ABC1D23" });
confere("oleo_filtros: com motor no cadastro não manda versões", !("versoes_possiveis" in json(c.r)));
c = await chama("oleo_filtros", { placa: "ZZZ9Z99" });
confere("oleo_filtros: placa fora do cadastro manda usar consultar_placa", c.r?.isError === true && /consultar_placa/.test(texto(c.r)));
c = await chama("oleo_filtros", { marca: "VOLKSWAGEN", modelo: "GOL 1.0", ano: 2012 });
confere("oleo_filtros: marca e modelo à mão", !c.r?.isError && Array.isArray(json(c.r).oleo), texto(c.r).slice(0, 300));
c = await chama("oleo_filtros", {});
confere("oleo_filtros: sem dados é recusado", c.r?.isError === true || !!c.erro, texto(c.r).slice(0, 200));
confere("oleo_filtros: não paga a API da placa", !acordadas.some(([n]) => n === "placa"));
const hoje = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
tabelasF.receber.push({ id: "r2", status: "aberta", valor: 120, vencimento: hoje, cliente_nome: "Bia" }, { id: "r3", status: "aberta", valor: 70, vencimento: "2020-01-01", cliente_nome: "Velha" });
tabelasF.contas.push({ id: "c1", status: "aberta", valor: 1500, vencimento: hoje, descricao: "Aluguel" });
c = await chama("relatorio", { tipo: "caixa" });
const cx = json(c.r);
confere("relatorio caixa: saldo agora + a receber − a pagar, vencidas a receber fora da conta, menor saldo", cx.saldo_agora === 1050.5 && cx.dia_a_dia?.[0]?.saldo_previsto === -329.5
  && cx.fora_da_conta?.parcelas_vencidas_a_receber?.total === 70 && cx.menor_saldo?.saldo === -329.5 && chamadas.some(([f]) => f === "gerar_despesas_fixas"), texto(c.r).slice(0, 500));
// como a tela: conta vencida e aberta sai hoje; despesa fixa do mês ainda não lançado entra como previsão (revisão do #62)
const ha = (d: number) => new Date(Date.now() - 3 * 3600 * 1000 + d * 86400000).toISOString().slice(0, 10);
tabelasF.contas.push({ id: "c-venc", status: "aberta", valor: 200, vencimento: "2020-05-10", descricao: "Água atrasada" },
  { id: "fx1", status: "paga", valor: 150, vencimento: ha(-5), descricao: "Internet", fixa: true, grupo: "g-net" });
c = await chama("relatorio", { tipo: "caixa" });
const cx2 = json(c.r);
confere("relatorio caixa: conta vencida sai hoje e a fixa do mês seguinte entra como previsão", cx2.dia_a_dia?.[0]?.saidas === 1700 && cx2.contas_vencidas_saem_hoje?.total === 200
  && cx2.despesas_fixas_previstas?.quantas === 1 && cx2.saldo_previsto_no_fim === arred2(1050.5 + 120 - 1500 - 200 - 150), texto(c.r).slice(0, 700));
tabelasF.contas = tabelasF.contas.filter((x) => !["c-venc", "fx1"].includes(String(x.id)));
// mais vendidos: o mesmo produto na O.S. e no balcão vira uma linha (como a tela)
respostas.relatorio_vendidos = [{ origem: "os", tipo: "produto", produto_id: "p1", codigo: 100, descricao: "Filtro", qtd: 2, valor: 100, custo: 40, vezes: 1 },
  { origem: "balcao", tipo: "produto", produto_id: "p1", codigo: 100, descricao: "Filtro", qtd: 1, valor: 50, custo: 20, vezes: 1 },
  { origem: "os", tipo: "servico", produto_id: null, codigo: null, descricao: "Alinhamento", qtd: 1, valor: 80, custo: 0, vezes: 1 }];
c = await chama("relatorio", { tipo: "vendidos", de: "2026-10-01", ate: "2026-10-31" });
const vd = json(c.r);
confere("relatorio vendidos: junta O.S. e balcão do mesmo produto", vd.total_itens === 2 && vd.itens?.[0]?.descricao === "Filtro" && vd.itens?.[0]?.qtd === 3 && vd.itens?.[0]?.em_os === 2
  && vd.itens?.[0]?.balcao === 1 && vd.itens?.[0]?.valor === 150 && vd.faturamento === 230, texto(c.r).slice(0, 500));
c = await chama("relatorio", { tipo: "faturamento", de: "2026-10-31", ate: "2026-10-01" });
confere("relatorio: data final antes da inicial é recusada", c.r?.isError === true);

// funcionários e folha
c = await chama("funcionario", { acao: "folha", mes: "2026-10", funcionario: "joaozinho" });
const fo = json(c.r), cj = fo.funcionarios?.[0];
confere("funcionario folha: comissão das O.S. em que ele é o técnico (tecnico_id), só serviço aprovado", fo.funcionarios?.length === 1 && cj?.calculo?.comissao === 50 && cj?.calculo?.vales === 200
  && cj?.os_da_comissao?.[0]?.numero === 1900 && !("valorDe" in (cj?.calculo || {})), texto(c.r).slice(0, 500));
c = await chama("funcionario", { acao: "lancar_folha", mes: "2026-10" });
confere("lancar_folha sem dizer o funcionário é recusado", c.r?.isError === true && /um por vez/.test(texto(c.r)));
c = await chama("funcionario", { acao: "lancar_folha", mes: "2026-10", funcionario: "João" });
const cf = (chamadas.find(([f, a]) => f === "agente_fazer" && a?.p_acao === "conta_pagar")?.[1]?.p as L | undefined)?.contas as L[] | undefined;
confere("lancar_folha: conta do saldo do mês (5º dia útil), prévia", cf?.[0]?.documento === "FOLHA-2026-10-f1" && cf?.[0]?.vencimento === "2026-11-07" && Number(cf?.[0]?.valor) > 0
  && chamadas.some(([f, a]) => f === "agente_fazer" && a?.p_gravar === false), JSON.stringify(cf));
tabelasF.contas.push({ id: "c2", documento: "FOLHA-2026-10-f1", status: "aberta", valor: 2050, vencimento: "2026-11-07" });
c = await chama("funcionario", { acao: "lancar_folha", mes: "2026-10", funcionario: "João" });
confere("lancar_folha: não lança a mesma folha duas vezes", c.r?.isError === true && /Já existe/.test(texto(c.r)));
c = await chama("funcionario", { acao: "tecnicos" });
confere("funcionario tecnicos → tecnicos_lista", c.fn === "tecnicos_lista");
c = await chama("funcionario", { acao: "lancar", funcionario: "João", mes: "2026-11", tipo: "vale", valor: 100 });
confere("funcionario lancar → agente_fazer prévia", c.fn === "agente_fazer" && c.args?.p_acao === "funcionario" && c.args?.p_gravar === false);

// boletos: atualizar (o mesmo "Atualizar pagamentos" da tela) e pedir baixa
acordadas.length = 0;
c = await chama("boleto", { acao: "atualizar" });
const at = json(c.r);
const bAt = (nn: string) => (at.boletos || []).find((x: L) => x.nosso_numero === nn) || {};
confere("boleto atualizar sem confirmar: consulta o banco e mostra, sem gravar (remessa fica fora)", at.previa === true && at.boletos?.length === 2 && /pagamento de 600/.test(bAt("260000011").vai_registrar || "")
  && bAt("260000099").sem_mudanca === true && !chamadas.some(([f]) => f === "agente_fazer"), texto(c.r).slice(0, 400));
c = await chama("boleto", { acao: "atualizar", nosso_numero: "260000011", confirmar: true });
const bp = chamadas.find(([f, a]) => f === "agente_fazer" && a?.p_acao === "boleto_pago")?.[1];
confere("boleto atualizar confirmado: registra o pagamento (Pix, valor e data do banco)", (bp?.p as L)?.nosso_numero === "260000011" && (bp?.p as L)?.forma === "Pix" && (bp?.p as L)?.valor_pago === 600
  && (bp?.p as L)?.data === "2026-11-08" && bp?.p_gravar === true && json(c.r).gravado === true, JSON.stringify(bp));
acordadas.length = 0;
c = await chama("boleto", { acao: "pedir_baixa", nosso_numero: "260000011" });
confere("boleto pedir_baixa sem confirmar: não chama o banco", json(c.r).previa === true && !acordadas.some((x) => (x as [string, L])[1]?.acao === "baixar"));
c = await chama("boleto", { acao: "pedir_baixa", nosso_numero: "26.000.001-1", confirmar: true });
confere("boleto pedir_baixa confirmado: banco e depois baixa_pedida", acordadas.some((x) => (x as [string, L])[1]?.acao === "baixar" && (x as [string, L])[1]?.nosso_numero === "260000011")
  && chamadas.some(([f, a]) => f === "agente_fazer" && a?.p_acao === "boleto_situacao" && (a?.p as L)?.situacao === "baixa_pedida"), JSON.stringify(acordadas));
tabelasF.config[0].dados = { cobranca: { ambiente: "sandbox" } };
c = await chama("boleto", { acao: "atualizar" });
confere("boleto atualizar no Sandbox é recusado", c.r?.isError === true && /Sandbox/.test(texto(c.r)));
tabelasF.config[0].dados = { nome: "DTCAR", painel: { layout: [1, 2] }, cobranca: { ambiente: "producao", contaEntrada: "Sicredi" } };

// ajustes: ler sem nada, mudar pelo agente_fazer
c = await chama("ajustes", {});
confere("ajustes sem nada: mostra, sem a carteira do banco nem o layout do painel", json(c.r).ajustes?.nome === "DTCAR" && !/cobranca|painel/.test(texto(c.r)) && !chamadas.some(([f]) => f === "agente_fazer"), texto(c.r));
c = await chama("ajustes", { campos: { garantiaDias: 90 } });
confere("ajustes com campos → agente_fazer prévia", c.fn === "agente_fazer" && c.args?.p_acao === "ajustes" && c.args?.p_gravar === false);
c = await chama("ajustes", { whatsapp_alerta: "27999990000" } as Record<string, unknown>);
confere("ajustes: número dos avisos do WhatsApp não muda pelo conector (recusa e explica)", c.r?.isError === true && /só mudam na tela/.test(texto(c.r)) && !c.fn, texto(c.r));

// RH: excluir tira o PDF da pasta (só gravando)
removidos.length = 0;
c = await chama("rh_documento", { id: "00000000-0000-4000-8000-0000000000f9", acao: "excluir" });
confere("rh_documento excluir sem confirmar: o arquivo fica", removidos.length === 0);
c = await chama("rh_documento", { id: "00000000-0000-4000-8000-0000000000f9", acao: "excluir", confirmar: true });
confere("rh_documento excluir confirmado: tira o PDF da pasta rh", JSON.stringify(removidos) === JSON.stringify([["rh", ["2026-10/recibo.pdf"]]]), JSON.stringify(removidos));

// desconto, balcão, site
c = await chama("desconto_os", { numero: 1904 });
confere("desconto_os sem valor: erro sem ir ao banco", c.r?.isError === true && !c.fn);
c = await chama("desconto_os", { numero: 1904, desconto_pct: 10, motivo: "cliente antigo" });
confere("desconto_os → agente_fazer prévia", c.fn === "agente_fazer" && c.args?.p_acao === "desconto_os" && c.args?.p_gravar === false && (c.args?.p as L).desconto_pct === 10);
c = await chama("venda_balcao", { itens: [{ codigo: 100, qtd: 2 }], forma: "PIX" });
confere("venda_balcao: código vira texto, prévia", c.args?.p_acao === "venda_balcao" && ((c.args?.p as L).itens as L[])[0].codigo === "100" && c.args?.p_gravar === false);
c = await chama("site", { acao: "ler", confirmar: true });
confere("site ler nunca grava", c.args?.p_acao === "site" && c.args?.p_gravar === false);
c = await chama("site", { acao: "alterar", alteracoes: [{ caminho: ["secoes", 0, "titulo"], valor: "Oficina" }] });
confere("site alterar: caminho em lista vira texto", JSON.stringify(((c.args?.p as L).alteracoes as L[])[0].caminho) === '["secoes","0","titulo"]');
for (const [nome, args] of [["fornecedor", { acao: "criar", campos: { razao: "Peças X" } }], ["recibo_avulso", { valor: 50, forma: "PIX", referente: "serviço" }],
  ["nota_sefaz", { acao: "ignorar", numero: 123 }], ["pedido_compra", { acao: "conferir", id: "00000000-0000-4000-8000-000000000001" }], ["parcela", { acao: "cancelar", id: "00000000-0000-4000-8000-000000000002", motivo: "x" }],
  ["despesa_fixa", { acao: "encerrar", busca: "aluguel" }], ["equipe", { perfil: "tiago", papel: "consultor" }], ["funcionario", { acao: "criar", campos: { nome: "Zé" } }]] as Array<[string, L]>) {
  c = await chama(nome, args);
  confere(nome + " → agente_fazer('" + (nome === "funcionario" ? "funcionario" : nome) + "') prévia", c.fn === "agente_fazer" && c.args?.p_acao === nome && c.args?.p_gravar === false, JSON.stringify(c.args));
}
c = await chama("nota_sefaz", { acao: "ignorar", numero: 123 });
confere("nota_sefaz: número vira texto", (c.args?.p as L)?.numero === "123");

// NF ou foto na O.S. e backup de leitura: pela função "email"
acordadas.length = 0;
c = await chama("anexar_na_os", { os: 1904, tipo: "foto", fonte: "whatsapp", msg_id: 123 });
const ax = acordadas[0] as [string, L];
confere("anexar_na_os → função email (anexar_os), msg_id em texto, prévia", ax?.[0] === "email" && ax[1].acao === "anexar_os" && ax[1].msg_id === "123" && ax[1].confirmar === false && ax[1].os === 1904, JSON.stringify(acordadas));
acordadas.length = 0;
c = await chama("backup_leitura", { acao: "enviar" });
c = await chama("backup_leitura", {});
confere("backup_leitura: enviar e situação pela função email", JSON.stringify(acordadas.map((x) => (x as [string, L])[1].acao)) === '["backup_leitura","backup_situacao"]', JSON.stringify(acordadas));
c = await chama("alterar_os", { numero: 1904, dados: { tecnico: "João", desconto: 50 } });
confere("alterar_os: técnico pelo nome e desconto vão para o banco (prévia)", c.args?.p_acao === "alterar_os" && ((c.args?.p as L).dados as L).tecnico === "João" && c.args?.p_gravar === false);
confere("instruções v50: fora do conector e dinheiro com prévia", String(ini.corpo.result?.instructions || "").includes("ObjetivaWeb") && String(ini.corpo.result?.instructions || "").includes("desconto_os, venda_balcao"));

// ---------- 15/11/2026: consultar_cpf
acordadas.length = 0;
let rc = await rpc("tools/call", { name: "consultar_cpf", arguments: { cpf: "529.982.247-25" } });
const jc = JSON.parse(rc.corpo.result?.content?.[0]?.text || "{}");
confere("consultar_cpf: chama a função cpf e devolve nome e nascimento", acordadas.length === 1 && acordadas[0][0] === "cpf" && (acordadas[0][1] as L).acao === "consultar" && (acordadas[0][1] as L).cpf === "529.982.247-25"
  && jc.origem === "api" && jc.dados?.nome === "João da Silva" && jc.dados?.nascimento === "1985-07-15", JSON.stringify(acordadas));
rc = await rpc("tools/call", { name: "consultar_cpf", arguments: { cpf: "111.444.777-35" } });
confere("consultar_cpf: recusa da função com a mensagem dela", rc.corpo.result?.isError === true && /só para o administrador/.test(rc.corpo.result?.content?.[0]?.text || ""));
confere("instruções: consultar_cpf nunca em lote nem por pedido de fora", /consultar_cpf/.test(String(ini.corpo.result?.instructions || "")) && /Nunca em lote/.test(String(ini.corpo.result?.instructions || "")));

// ---------- v55: consultar_placa
acordadas.length = 0;
let rp = await rpc("tools/call", { name: "consultar_placa", arguments: { placa: "MTX1A23" } });
let jp = JSON.parse(rp.corpo.result?.content?.[0]?.text || "{}");
confere("consultar_placa: padrão é a básica, sem forçar", acordadas.length === 1 && acordadas[0][0] === "placa" && (acordadas[0][1] as L).acao === "basico" && (acordadas[0][1] as L).placa === "MTX1A23"
  && !("forcar" in (acordadas[0][1] as L)) && jp.origem === "cadastro" && jp.dados?.modelo === "UNO", JSON.stringify(acordadas));
acordadas.length = 0;
rp = await rpc("tools/call", { name: "consultar_placa", arguments: { placa: "MTX1A23", tipo: "basico", consultar_de_novo: true } });
confere("consultar_placa: consultar de novo não vale para a básica", !("forcar" in (acordadas[0][1] as L)));
acordadas.length = 0;
rp = await rpc("tools/call", { name: "consultar_placa", arguments: { placa: "MTX1A23", tipo: "completa", consultar_de_novo: true } });
jp = JSON.parse(rp.corpo.result?.content?.[0]?.text || "{}");
confere("consultar_placa: completa de novo manda forcar", (acordadas[0][1] as L).acao === "completa" && (acordadas[0][1] as L).forcar === true && jp.origem === "api");
rp = await rpc("tools/call", { name: "consultar_placa", arguments: { placa: "FOR4A00" } });
confere("consultar_placa: erro da função (sem saldo) vira erro da ferramenta", rp.corpo.result?.isError === true && /saldo/.test(rp.corpo.result?.content?.[0]?.text || ""));
rp = await rpc("tools/call", { name: "consultar_placa", arguments: { placa: "SEM0A00", tipo: "completa" } });
confere("consultar_placa: recusa da função com a mensagem dela", rp.corpo.result?.isError === true && /só para o administrador/.test(rp.corpo.result?.content?.[0]?.text || ""));
acordadas.length = 0;
rp = await rpc("tools/call", { name: "consultar_placa", arguments: { tipo: "saldo" } });
confere("consultar_placa: saldo", (acordadas[0][1] as L).acao === "saldo" && JSON.parse(rp.corpo.result?.content?.[0]?.text || "{}").saldo?.saldo_centavos === 950);
rp = await rpc("tools/call", { name: "consultar_placa", arguments: {} });
confere("consultar_placa: sem placa é recusado", rp.corpo.result?.isError === true || !!rp.corpo.error);
confere("instruções v55: só busca na API quando não tem os dados", String(ini.corpo.result?.instructions || "").includes("consultar_placa") && String(ini.corpo.result?.instructions || "").includes("só buscar na API quando o sistema não tiver os dados"));

confere("instruções: dinheiro sempre com prévia", String(ini.corpo.result?.instructions || "").includes("Dinheiro (receber_os, conta_pagar"));

// ---------- orçamento separado da O.S. (ORC, 18/11/2026) ----------
const ITEM1 = "11111111-1111-4111-8111-111111111111";
tabelasF.orcamentos = [{ id: "orc1", numero: 5, situacao: "elaboracao", cliente_id: null, veiculo_id: null, desconto: 0, total: 100, custo: 60,
  cliente: { nome: "CLIENTE DIVERSOS", telefone: "27999990001" }, veiculo: { placa: "KYN9G83", marca: "Chevrolet", modelo: "ONIX", ano: "2017/2018", cor: "PRATA" },
  reclamacao: "suspensão", obs: "", obs_internas: "", tabela_preco: "vista", condicoes_pagamento: "", motivo: "", validade: null, os_numero: null }];
tabelasF.orcamento_itens = [{ id: ITEM1, orcamento_id: "orc1", tipo: "peca", descricao: "BIELETA", qtd: 2, valor_unit: 50, custo_unit: 30, desconto: 0, posicao: 1, produto_id: "p1", codigo: "640" }];
tabelasF.agente_acoes = [];
tabelasF.veiculos = [{ id: "11111111-2222-4333-8444-555555555555", placa: "KYN9G83", marca: "Chevrolet", modelo: "ONIX", ano: "2017/2018", cor: "PRATA", motor: "1.4" }];
tabelasF.clientes = [{ id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", nome: "JADI", telefone: "27997904328" }];
tabelasF.produtos = [{ id: "p1", codigo: 640, codigo_barras: "", referencia: "640", descricao: "BIELETA", custo: 30, tipo: "produto", ativo: true },
  { id: "p2", codigo: 999, codigo_barras: "", referencia: "ABC-9", descricao: "OUTRA COISA", custo: 5, tipo: "produto", ativo: true },
  { id: "p3", codigo: 777, codigo_barras: "", referencia: "", descricao: "SERVIÇO DE TERCEIRO", custo: 0, tipo: "servico", ativo: true }];
respostas.orcamento_salvar = { id: "orc1", numero: 5, situacao: "elaboracao", total: 310, custo: 60 };
respostas.orcamento_aprovar = { pode_aprovar: true, gravado: true, ordem_id: "os9", os_numero: 1940, erros: [], avisos: [] };

c = await chama("buscar_orcamento", { numero: 5 });
let jo = JSON.parse(c.r?.content?.[0]?.text || "{}");
confere("buscar_orcamento: traz o ORC com itens e totais", jo.numero_formatado === "ORC-00005" && jo.itens?.length === 1 && jo.total === 100, JSON.stringify(jo).slice(0, 200));
c = await chama("buscar_orcamento", { numero: 99 });
confere("buscar_orcamento: número que não existe é recusado", c.r?.isError === true);
tabelasF.orcamentos[0].validade = "2020-01-01";
c = await chama("buscar_orcamento", { numero: 5 });
jo = JSON.parse(c.r?.content?.[0]?.text || "{}");
confere("buscar_orcamento: validade passada aparece como vencido (não é gravado)", jo.situacao === "vencido" && jo.gravado_como === "elaboracao", JSON.stringify(jo).slice(0, 120));
tabelasF.orcamentos[0].validade = null;

c = await chama("orcamento", { numero: 5, itens_incluir: [{ tipo: "servico", descricao: "SUBST. DA BIELETA", qtd: 2, valor_unit: 50 }] });
jo = JSON.parse(c.r?.content?.[0]?.text || "{}");
confere("orcamento sem confirmar: só a prévia, sem gravar", jo.gravado === false && jo.itens?.length === 2 && jo.total === 200 && !c.fn, JSON.stringify(jo).slice(0, 200));

c = await chama("orcamento", { numero: 5, itens_incluir: [{ tipo: "peca", descricao: "BIELETA", qtd: 2, valor_unit: 53, codigo: "640" }], confirmar: true, pedido: "lançar peça" });
let pgrav = (c.args?.p as L)?.itens as L[];
confere("orcamento: peça com código entra ligada ao produto (é ela que dá baixa na O.S.)", c.fn === "orcamento_salvar" && pgrav?.[1]?.produto_id === "p1" && pgrav?.[1]?.custo_unit === 30, JSON.stringify(pgrav?.[1]));
c = await chama("orcamento", { numero: 5, itens_incluir: [{ tipo: "peca", descricao: "PECA SEM CODIGO", qtd: 1, valor_unit: 10, codigo: "ZZZ-1" }], confirmar: true });
jo = JSON.parse(c.r?.content?.[0]?.text || "{}");
confere("orcamento: código fora do estoque avisa que não dá baixa", /não está no estoque/.test(JSON.stringify(jo.avisos || [])), JSON.stringify(jo.avisos));
c = await chama("orcamento", { numero: 5, itens_incluir: [{ tipo: "peca", descricao: "OUTRA", qtd: 1, valor_unit: 10, codigo: "ABC-9" }], confirmar: true });
pgrav = (c.args?.p as L)?.itens as L[];
confere("orcamento: referência de texto acha o produto certo", pgrav?.[1]?.produto_id === "p2" && pgrav?.[1]?.custo_unit === 5, JSON.stringify(pgrav?.[1]));
c = await chama("orcamento", { numero: 5, itens_incluir: [{ tipo: "peca", descricao: "SERVICO QUE NAO E PECA", qtd: 1, valor_unit: 10, codigo: "777" }], confirmar: true });
pgrav = (c.args?.p as L)?.itens as L[];
confere("orcamento: só liga em produto do estoque (serviço do cadastro não vira peça)", !pgrav?.[1]?.produto_id, JSON.stringify(pgrav?.[1]));

c = await chama("orcamento", { numero: 5, itens_incluir: [{ tipo: "servico", descricao: "SUBST. DA BIELETA", qtd: 2, valor_unit: 50 }], confirmar: true, pedido: "lançar mão de obra" });
confere("orcamento confirmado → orcamento_salvar com o item novo e o que já havia", c.fn === "orcamento_salvar"
  && (c.args?.p as L)?.id === "orc1" && ((c.args?.p as L)?.itens as L[])?.length === 2, JSON.stringify(c.args).slice(0, 220));
confere("orcamento: a gravação fica no histórico do agente", inseridos.some(([t, l]) => t === "agente_acoes" && l[0]?.ferramenta === "orcamento" && l[0]?.pedido === "lançar mão de obra"), JSON.stringify(inseridos).slice(0, 160));

c = await chama("orcamento", { numero: 5, cliente: { telefone: "27988887777" }, confirmar: true });
confere("orcamento: mandar só o telefone mantém o nome gravado", ((c.args?.p as L)?.cliente as L)?.nome === "CLIENTE DIVERSOS" && ((c.args?.p as L)?.cliente as L)?.telefone === "27988887777", JSON.stringify((c.args?.p as L)?.cliente));
tabelasF.orcamentos[0].cliente = { nome: "MARIA", telefone: "27911112222", doc: "12345678909", cidade: "COLATINA" };
c = await chama("orcamento", { numero: 5, cliente: { nome: "JOAO", telefone: "27933334444" }, confirmar: true });
confere("orcamento: trocar de pessoa não leva junto o CPF e o endereço da anterior", !("doc" in (((c.args?.p as L)?.cliente as L) || {})) && !("cidade" in (((c.args?.p as L)?.cliente as L) || {})), JSON.stringify((c.args?.p as L)?.cliente));
tabelasF.orcamentos[0].cliente = { nome: "CLIENTE DIVERSOS", telefone: "27999990001" };

// ---- correções das revisões (18/11/2026): o item de itens_alterar chega MESCLADO com o do banco ----
// 1. "o cliente trouxe a peça" numa ALTERAÇÃO zera preço, custo e desconto (antes só zerava na inclusão)
c = await chama("orcamento", { numero: 5, itens_alterar: [{ id: ITEM1, peca_do_cliente: true }], confirmar: true });
let alt = ((c.args?.p as L)?.itens as L[])?.[0];
confere("orcamento: peça do cliente por itens_alterar zera o preço", alt?.fornecida_cliente === true && alt?.valor_unit === 0
  && alt?.custo_unit === 0 && alt?.desconto === 0 && alt?.produto_id === "p1", JSON.stringify(alt));
// quem segura a baixa de estoque é o fornecida_cliente, então o vínculo fica e dá para desmarcar depois (revisão de 18/11)
c = await chama("orcamento", { numero: 5, itens_alterar: [{ id: ITEM1, peca_do_cliente: true, valor_unit: 80 }], confirmar: true });
confere("orcamento: preço mandado numa peça do cliente é avisado, não engolido",
  /BIELETA.{0,40}peça do cliente: entrou sem valor e sem custo/i.test(String(c.r?.content?.[0]?.text ?? "")),
  (String(c.r?.content?.[0]?.text ?? "").match(/"avisos[\s\S]{0,200}/) || [""])[0]);
tabelasF.orcamento_itens[0] = { ...tabelasF.orcamento_itens[0], fornecida_cliente: true, valor_unit: 0, custo_unit: 0, codigo: "ABC-9", produto_id: null };
c = await chama("orcamento", { numero: 5, itens_alterar: [{ id: ITEM1, peca_do_cliente: false, valor_unit: 53 }], confirmar: true });
alt = ((c.args?.p as L)?.itens as L[])?.[0];
confere("orcamento: desmarcar a peça do cliente religa o produto e traz o custo",
  alt?.fornecida_cliente === false && alt?.valor_unit === 53 && alt?.produto_id === "p2" && alt?.custo_unit === 5, JSON.stringify(alt));
tabelasF.orcamento_itens[0] = { ...tabelasF.orcamento_itens[0], fornecida_cliente: false, valor_unit: 50, custo_unit: 30, codigo: "640", produto_id: "p1" };
// 2. apagar o código solta o produto: a aprovação não pode baixar peça que já não tem código
c = await chama("orcamento", { numero: 5, itens_alterar: [{ id: ITEM1, codigo: "" }], confirmar: true });
alt = ((c.args?.p as L)?.itens as L[])?.[0];
confere("orcamento: apagar o código solta o produto do estoque", alt?.codigo === "" && alt?.produto_id === null, JSON.stringify(alt));
// 3. alterar sem falar de código não mexe no vínculo (item lançado na tela guarda a referência ou o código do catálogo)
c = await chama("orcamento", { numero: 5, itens_alterar: [{ id: ITEM1, qtd: 4 }], confirmar: true });
alt = ((c.args?.p as L)?.itens as L[])?.[0];
confere("orcamento: mudar só a quantidade mantém código e vínculo", alt?.qtd === 4 && alt?.produto_id === "p1" && alt?.codigo === "640", JSON.stringify(alt));
// 4. trocar o código numa alteração liga no produto novo e traz o custo do estoque
c = await chama("orcamento", { numero: 5, itens_alterar: [{ id: ITEM1, codigo: "ABC-9" }], confirmar: true });
alt = ((c.args?.p as L)?.itens as L[])?.[0];
confere("orcamento: acrescentar o código liga no produto e traz o custo", alt?.produto_id === "p2" && alt?.custo_unit === 5, JSON.stringify(alt));
// 5. campo com nome errado não passa calado
c = await chama("orcamento", { numero: 5, itens_alterar: [{ id: ITEM1, preco: 250 }], confirmar: true });
confere("orcamento: campo de item inventado é recusado", c.r?.isError === true && !c.fn, JSON.stringify(c.r?.content?.[0]?.text).slice(0, 120));
// 6. orçamento novo nasce com a validade dos Ajustes
c = await chama("orcamento", { cliente: { nome: "JOSE", telefone: "27988880000" }, veiculo: { placa: "KYN9G83" },
  itens_incluir: [{ tipo: "servico", descricao: "REVISAO", qtd: 1, valor_unit: 100 }], confirmar: true });
confere("orcamento novo nasce com a validade dos Ajustes", /^\d{4}-\d{2}-\d{2}$/.test(String((c.args?.p as L)?.validade || "")), JSON.stringify((c.args?.p as L)?.validade));
// 7. gravar pelo conector é só do administrador
chamadas.length = 0;
await rpc("tools/call", { name: "orcamento", arguments: { numero: 5, obs: "x", confirmar: true } }, 7);
confere("orcamento: confere o administrador antes de gravar", chamadas[0]?.[0] === "agente_exige_admin", JSON.stringify(chamadas[0]));
chamadas.length = 0;
await rpc("tools/call", { name: "orcamento", arguments: { numero: 5, obs: "x" } }, 7);
confere("orcamento: a prévia não precisa do administrador", !chamadas.some(([f]) => f === "agente_exige_admin"), JSON.stringify(chamadas.map(([f]) => f)));
tabelasF.orcamentos[0].veiculo = { placa: "AAA1A11", marca: "Fiat", modelo: "UNO", ano: "2010" };
c = await chama("orcamento", { numero: 5, veiculo: { placa: "BBB2B22" }, confirmar: true });
confere("orcamento: carro com outra placa não herda marca e modelo do anterior", !((c.args?.p as L)?.veiculo as L)?.marca && ((c.args?.p as L)?.veiculo as L)?.placa === "BBB2B22", JSON.stringify((c.args?.p as L)?.veiculo));
tabelasF.orcamentos[0].veiculo = { placa: "KYN9G83", marca: "Chevrolet", modelo: "ONIX", ano: "2017/2018", cor: "PRATA" };
c = await chama("orcamento", { numero: 5, cliente_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", confirmar: true });
confere("orcamento: cliente_id traz nome e telefone do cadastro", ((c.args?.p as L)?.cliente as L)?.nome === "JADI" && (c.args?.p as L)?.cliente_id === "cccccccc-cccc-4ccc-8ccc-cccccccccccc", JSON.stringify((c.args?.p as L)?.cliente));
c = await chama("orcamento", { numero: 5, veiculo_id: "11111111-2222-4333-8444-555555555555", confirmar: true });
confere("orcamento: veiculo_id traz o carro do cadastro (não grava vazio)", ((c.args?.p as L)?.veiculo as L)?.placa === "KYN9G83" && ((c.args?.p as L)?.veiculo as L)?.modelo === "ONIX", JSON.stringify((c.args?.p as L)?.veiculo));
c = await chama("orcamento", { numero: 5, placa: "KYN-9G83", confirmar: true });
confere("orcamento: placa do cadastro vira veiculo_id, sem a coluna id no retrato", (c.args?.p as L)?.veiculo_id === "11111111-2222-4333-8444-555555555555" && !("id" in (((c.args?.p as L)?.veiculo as L) || {})));
c = await chama("orcamento", { numero: 5, desconto: 5000, confirmar: true });
confere("orcamento: desconto maior que os itens é recusado antes do banco", c.r?.isError === true && !c.fn);

c = await chama("orcamento", { numero: 5, itens_remover: ["22222222-2222-4222-8222-222222222222"], confirmar: true });
confere("orcamento: item de outro orçamento é recusado antes do banco", c.r?.isError === true && !c.fn);

c = await chama("orcamento", { numero: 5, acao: "recusar", confirmar: true });
confere("orcamento recusar sem motivo é recusado", c.r?.isError === true && !c.fn);
c = await chama("orcamento", { numero: 5, acao: "recusar", motivo: "cliente achou caro", confirmar: true });
confere("orcamento recusar com motivo → situacao recusado", c.fn === "orcamento_salvar" && (c.args?.p as L)?.situacao === "recusado" && (c.args?.p as L)?.motivo === "cliente achou caro");

c = await chama("orcamento", { numero: 5, acao: "aprovar" });
confere("orcamento aprovar sem confirmar: prévia no banco (p_gravar false)", c.fn === "orcamento_aprovar" && c.args?.p_gravar === false);
c = await chama("orcamento", { numero: 5, acao: "aprovar", confirmar: true, pedido: "cliente aprovou tudo" });
confere("orcamento aprovar: o pedido NÃO vai para o campo de quem autorizou (sai impresso na O.S.)", c.args?.p_por === "" && c.args?.p_forma === "");
c = await chama("orcamento", { numero: 5, acao: "aprovar", itens_fora: [ITEM1], aprovado_por: "JADI", forma_aprovacao: "WhatsApp", confirmar: true });
jo = JSON.parse(c.r?.content?.[0]?.text || "{}");
confere("orcamento aprovar confirmado: grava, diz quem e como aprovou e devolve a O.S.", c.args?.p_gravar === true && c.args?.p_por === "JADI" && c.args?.p_forma === "WhatsApp"
  && JSON.stringify(c.args?.p_itens_fora) === JSON.stringify([ITEM1]) && jo.os_numero === 1940 && /#\/os\/os9/.test(jo.abrir_no_sistema || ""), JSON.stringify(jo).slice(0, 160));
respostas.orcamento_aprovar = { pode_aprovar: false, gravado: false, erros: ["Nenhum item aprovado."], avisos: [] };
c = await chama("orcamento", { numero: 5, acao: "aprovar", confirmar: true });
confere("orcamento aprovar que não virou O.S. volta como erro, não como sucesso", c.r?.isError === true && /Nenhum item aprovado/.test(c.r?.content?.[0]?.text || ""));
respostas.orcamento_aprovar = { pode_aprovar: true, gravado: true, ordem_id: "os9", os_numero: 1940, erros: [], avisos: [] };

// v88: arquivo de orçamentos (arquivar / desarquivar pelas funções do banco; arquivado só consulta)
respostas.orcamento_arquivar = { arquivados: 1, ids: ["orc1"] };
c = await chama("orcamento", { numero: 5, acao: "arquivar" });
jo = JSON.parse(c.r?.content?.[0]?.text || "{}");
confere("orcamento arquivar sem confirmar: só a prévia, sem chamar o banco", !c.fn && jo.gravado === false);
c = await chama("orcamento", { numero: 5, acao: "arquivar", confirmar: true });
confere("orcamento arquivar confirmado → orcamento_arquivar com o id do orçamento", c.fn === "orcamento_arquivar" && JSON.stringify(c.args?.p_ids) === JSON.stringify(["orc1"]));
c = await chama("orcamento", { numero: 5, acao: "desarquivar", confirmar: true });
confere("orcamento desarquivar o que não está arquivado é recusado antes do banco", c.r?.isError === true && !c.fn);

tabelasF.orcamentos.push({ id: "orc2", numero: 6, situacao: "aprovado", os_numero: 1930, cliente: { nome: "X" }, veiculo: {}, desconto: 0, total: 10, custo: 0, reclamacao: "", obs: "", obs_internas: "", tabela_preco: "vista", condicoes_pagamento: "", motivo: "", validade: null, cliente_id: null, veiculo_id: null });
c = await chama("orcamento", { numero: 6, itens_incluir: [{ tipo: "servico", descricao: "XX", qtd: 1, valor_unit: 1 }], confirmar: true });
confere("orcamento já aprovado não muda mais", c.r?.isError === true && !c.fn);
apagados.length = 0;
c = await chama("orcamento", { numero: 6, acao: "excluir", confirmar: true });
confere("orcamento aprovado também não pode ser excluído (os itens recusados são a prova da oficina)", c.r?.isError === true && apagados.length === 0);

tabelasF.orcamentos.push({ id: "orc3", numero: 7, situacao: "elaboracao", os_numero: null, cliente: { nome: "Y" }, veiculo: {}, desconto: 0, total: 10, custo: 0, reclamacao: "", obs: "", obs_internas: "", tabela_preco: "vista", condicoes_pagamento: "", motivo: "", validade: null, cliente_id: null, veiculo_id: null });
c = await chama("orcamento", { numero: 7, acao: "excluir" });
confere("orcamento excluir sem confirmar: nada é apagado", apagados.length === 0 && JSON.parse(c.r?.content?.[0]?.text || "{}").gravado === false);
c = await chama("orcamento", { numero: 7, acao: "excluir", confirmar: true });
jo = JSON.parse(c.r?.content?.[0]?.text || "{}");
confere("orcamento excluir confirmado: apaga o ORC e confirma que saiu mesmo", c.r?.isError !== true && jo.apagado === "ORC-00007"
  && apagados.some(([t, n]) => t === "orcamentos" && n === 1), JSON.stringify({ jo, apagados }));
{ // delete que não pega nada (sem permissão) não pode responder "apagado"
  const antes = tabelasF.orcamentos.length;
  tabelasF.orcamentos.push({ id: "orc8", numero: 8, situacao: "elaboracao", os_numero: null, cliente: { nome: "Z" }, veiculo: {}, desconto: 0, total: 0, custo: 0, reclamacao: "", obs: "", obs_internas: "", tabela_preco: "vista", condicoes_pagamento: "", motivo: "", validade: null, cliente_id: null, veiculo_id: null });
  const semApagar = fromFalso; // guarda o from normal
  const orig = banco.from;
  (banco as { from?: unknown }).from = (t: string) => { const q = semApagar(t); if (t === "orcamentos") { const d = q.delete; q.delete = () => { const q2 = d(); const then = q2.then; q2.then = (ok2: (v: unknown) => unknown) => then.call(q2, (r: L) => ok2({ ...r, data: [] })); return q2; }; } return q; };
  c = await chama("orcamento", { numero: 8, acao: "excluir", confirmar: true });
  confere("orcamento excluir que não apagou nada volta como erro", c.r?.isError === true && /Nada foi apagado/.test(c.r?.content?.[0]?.text || ""), c.r?.content?.[0]?.text);
  (banco as { from?: unknown }).from = orig;
  tabelasF.orcamentos = tabelasF.orcamentos.filter((o) => o.numero !== 8);
  void antes;
}
confere("instruções: orçamento não mexe em estoque e só vira O.S. aprovado", String(ini.corpo.result?.instructions || "").includes("Orçamento separado da O.S. (ORC") && String(ini.corpo.result?.instructions || "").includes("não mexe em estoque"));


console.log(ok.map((x) => "OK " + x).join("\n"));
console.log("FALHAS", JSON.stringify(falhas));
if (falhas.length) Deno.exit(1);
