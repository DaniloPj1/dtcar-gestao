// Avisos meteorológicos do INMET para Colatina (pedido do Danilo em 29/11/2026: "coloque junto do nosso o + avisos do INMET").
// A previsão continua vindo do Open-Meteo; daqui sai só o aviso oficial (chuvas intensas, tempestade, vendaval…).
// A API pública do INMET (apiprevmet3.inmet.gov.br/avisos/ativos) devolve todos os avisos do Brasil, de hoje ("hoje") e
// dos próximos dias ("futuro"); cada um traz a lista de municípios atingidos pelo código do IBGE ("geocodes").
// Regra pura: sem tela, sem window — o teste chama direto.

export const COLATINA_IBGE = "3201506";
export const URL_AVISOS = "https://apiprevmet3.inmet.gov.br/avisos/ativos";
export const LINK_AVISOS = "https://alertas2.inmet.gov.br/";

// níveis do INMET, do mais leve ao mais grave, com a cor oficial de cada um
const NIVEIS = [
  { n: 1, nome: "Perigo potencial", cor: "#ffe000", acha: /potencial/i },
  { n: 3, nome: "Grande perigo", cor: "#e3242b", acha: /grande/i },
  { n: 2, nome: "Perigo", cor: "#ff8c1a", acha: /perigo/i },
];
export function nivelDoAviso(severidade) {
  const s = String(severidade || "");
  return NIVEIS.find(x => x.acha.test(s)) || { n: 1, nome: s || "Aviso", cor: "#ffe000" };
}

/** "2026-11-29 09:00" (hora de Brasília) → Date */
const quando = s => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(String(s || "")); return m ? new Date(m[1] + "T" + m[2] + ":00-03:00") : null; };

/** Avisos que pegam o município, ainda não terminados, sem repetir (o mesmo aviso aparece em "hoje" e em "futuro"),
 *  do mais grave para o mais leve e, no mesmo nível, do que começa antes. */
export function avisosDoMunicipio(json, ibge = COLATINA_IBGE, agora = new Date()) {
  const todos = [...((json && json.hoje) || []), ...((json && json.futuro) || [])];
  const vistos = new Set(), out = [];
  for (const a of todos) {
    const id = a.id_aviso != null ? a.id_aviso : a.id;
    if (vistos.has(id)) continue;
    const geos = String(a.geocodes || "").split(",").map(s => s.trim());
    if (!geos.includes(ibge) || a.encerrado) continue;
    const ini = quando(a.inicio || ((a.data_inicio || "").slice(0, 10) + " " + (a.hora_inicio || "00:00")));
    const fim = quando(a.fim || ((a.data_fim || "").slice(0, 10) + " " + (a.hora_fim || "23:59")));
    if (!ini || !fim || fim <= agora) continue;
    vistos.add(id);
    const nv = nivelDoAviso(a.severidade);
    out.push({ id, tipo: String(a.descricao || "Aviso").trim(), nivel: nv.n, nome: nv.nome, cor: nv.cor,
      ini: ini.toISOString(), fim: fim.toISOString(), riscos: (a.riscos || []).join(" ").trim() });
  }
  return out.sort((x, y) => y.nivel - x.nivel || x.ini.localeCompare(y.ini));
}

const dataBR = d => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10);   // AAAA-MM-DD em Brasília
const horaBR = d => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(11, 16);

/** Dias (AAAA-MM-DD) que o aviso cobre, para marcar no calendário da semana */
export function diasDoAviso(a) {
  const out = [], fim = dataBR(new Date(a.fim));
  for (let d = new Date(a.ini); dataBR(d) <= fim && out.length < 10; d = new Date(d.getTime() + 864e5)) out.push(dataBR(d));
  if (!out.includes(fim)) out.push(fim);
  return out;
}

/** "hoje 09:00 até 23:59", "amanhã 00:00 até 23:59", "seg 01/12 00:00 até ter 02/12 09:00" */
export function periodoDoAviso(a, agora = new Date()) {
  const ini = new Date(a.ini), fim = new Date(a.fim), hoje = dataBR(agora), amanha = dataBR(new Date(agora.getTime() + 864e5));
  const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const dia = d => { const k = dataBR(d); if (k === hoje) return "hoje"; if (k === amanha) return "amanhã";
    const x = new Date(k + "T12:00:00-03:00"); return SEM[x.getUTCDay()] + " " + k.slice(8, 10) + "/" + k.slice(5, 7); };
  const mesmoDia = dataBR(ini) === dataBR(fim);
  return dia(ini) + " " + horaBR(ini) + " até " + (mesmoDia ? "" : dia(fim) + " ") + horaBR(fim);
}
