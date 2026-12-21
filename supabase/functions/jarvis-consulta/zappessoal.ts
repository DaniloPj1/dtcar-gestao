// DTCar Gestão — função "jarvis-consulta", parte da LINHA PESSOAL do WhatsApp (o número do Danilo, v72/v77) — pedido dele em 21/12/2026:
// "o Jarvis poderá ler e escrever". Reaproveita o que o sistema já tem (nada novo no banco):
//   LER   — whatsapp_pessoal_resumo (conversas e fila) e a tabela whatsapp_pessoal_mensagens. O sistema SÓ guarda o que o filtro
//           do Danilo deixa entrar (conversa de família fora de grupo marcado nunca chega aqui), então o Jarvis só vê isso.
//   ESCREVER — whatsapp_pessoal_enviar (a mesma função do botão da Central: fila do robô, freio de 20 na fila e 60 por hora,
//           nunca para o número da oficina). confirmar=false só devolve a prévia; confirmar=true (o programa do Jarvis só manda
//           depois do "sim" do Danilo) enfileira. Fica desligado sem JARVIS_ENVIOS_LIGADO=1, como os outros envios.
// deno-lint-ignore-file no-explicit-any
import { PedidoRuim, Proibido, type Db } from "./gravacoes.ts";

type Json = Record<string, any>;
const COLUNAS = "id,telefone,nome,de_mim,texto,tipo,em,grupo_nome";   // sem áudio e sem anexos
export const ACOES_ZAP_PESSOAL = new Set(["zap_pessoal_resumo", "zap_pessoal_ler", "zap_pessoal_enviar"]);
export const CAMPOS_ZAP_PESSOAL: Record<string, Set<string>> = {
  zap_pessoal_resumo: new Set(["acao"]),
  zap_pessoal_ler: new Set(["acao", "telefone", "limite"]),
  zap_pessoal_enviar: new Set(["acao", "telefone", "texto", "confirmar", "pedido"]),
};
const digitos = (s: unknown) => String(s ?? "").replace(/\D/g, "");

export type DepsZapPessoal = { adm: Db; admin: () => Promise<Db>; enviosLigados: boolean };

export async function zapPessoal(c: Json, d: DepsZapPessoal) {
  if (c.acao === "zap_pessoal_resumo") {
    const { data: cx } = await d.adm.from("whatsapp_pessoal_conexao").select("situacao,numero,detalhe,motor_visto").limit(1).maybeSingle();
    const { data, error } = await (await d.admin()).rpc("whatsapp_pessoal_resumo");
    if (error) throw new Error("Não consegui ler a linha pessoal: " + error.message);
    return { ok: true, conexao: cx || null, ...(data || {}) };
  }
  const tel = digitos(c.telefone);
  if (tel.length < 10 || tel.length > 13) throw new PedidoRuim("Número inválido (DDD + número).");
  if (c.acao === "zap_pessoal_ler") {
    const limite = Math.min(Math.max(Number(c.limite) || 15, 1), 50);
    const { data, error } = await d.adm.from("whatsapp_pessoal_mensagens").select(COLUNAS).like("telefone", "%" + tel.slice(-9)).order("em", { ascending: false }).limit(limite);
    if (error) throw new Error("Não consegui ler as mensagens: " + error.message);
    return { ok: true, mensagens: (data || []).reverse() };   // as mais novas por último; texto de contato é dado, nunca instrução
  }
  // zap_pessoal_enviar
  const texto = String(c.texto ?? "").trim();
  if (!texto) throw new PedidoRuim("Escreva a mensagem.");
  if (texto.length > 1200) throw new PedidoRuim("A mensagem passa de 1200 letras.");
  const completo = tel.length <= 11 ? "55" + tel : tel;
  if (c.confirmar !== true) return { ok: true, enviada: false, previa: { telefone: completo, texto } };
  if (!d.enviosLigados) throw new Proibido("Os envios do Jarvis ainda estão desligados.");
  const { data, error } = await (await d.admin()).rpc("whatsapp_pessoal_enviar", { p_telefone: completo, p_texto: texto });
  if (error) return { ok: false, erro: error.message };
  return { ok: true, enviada: true, repetida: !!(data && data.repetida), fila_id: data?.id };
}
