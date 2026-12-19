// Contas do boleto Sicredi (boleto + QR Code Pix): Nosso Número e DV, código de barras, linha digitável,
// Pix copia e cola, barras I25 e a conferência da carteira. Segue o "Manual CNAB 240" do Sicredi v3.0 (maio/2026).
// Usado pela tela de boletos, pelo PDF (js/boletopdf.js) e pela função "email" (site.ts). Não fala com o banco nem com a tela.
// A remessa e o retorno por arquivo (CNAB240) existiram até 19/12/2026; a cobrança é só pela API do Sicredi.

/* ---------------------------------------------------------------- campos */
const SEM_ACENTO = s => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "");
/** Texto aceito pelo Sicredi: maiúsculas, sem acento, só os símbolos permitidos no manual (item 6.4). */
export const textoCnab = s => SEM_ACENTO(s).toUpperCase().replace(/Ç/g, "C").replace(/[^A-Z0-9 !*\-()[\]{},.;:/%+=]/g, " ").replace(/\s+/g, " ").trim();
const so = s => String(s == null ? "" : s).replace(/\D/g, "");
/** numérico: alinhado à direita com zeros */
export const N = (v, t) => { const d = so(v); if (d.length > t) throw new Error("Número maior que o campo (" + t + " posições): " + v); return d.padStart(t, "0"); };
/** alfanumérico: alinhado à esquerda com brancos (corta o excesso) */
export const A = (v, t) => textoCnab(v).slice(0, t).padEnd(t, " ");
/** valor em reais → centavos sem vírgula */
export const V = (v, t) => N(Math.round(Number(v || 0) * 100), t);

/* ---------------------------------------------------------- dígitos */
/** Módulo 11 do Sicredi (pesos 2 a 9 da direita para a esquerda; 10 ou 11 → 0). */
export function mod11(num) {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) { soma += Number(num[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const dv = 11 - (soma % 11);
  return dv > 9 ? 0 : dv;
}
/** DV geral do código de barras: 0, 10 ou 11 viram 1. */
export function mod11Barras(num) { const d = mod11(num); return d === 0 ? 1 : d; }
export function mod10(num) {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) { let p = Number(num[i]) * peso; if (p > 9) p = Math.floor(p / 10) + (p % 10); soma += p; peso = peso === 2 ? 1 : 2; }
  return (10 - (soma % 10)) % 10;
}

/**
 * Nosso Número (manual, item 4): AA/BXXXXX-D → 9 dígitos "AABXXXXXD".
 * AA = ano, B = byte de geração (2 a 9 quando o boleto é emitido pela empresa), XXXXX = sequencial.
 * DV pelo módulo 11 sobre cooperativa(4) + posto(2) + beneficiário(5) + AA + B + XXXXX.
 */
export function nossoNumero(cob, ano, seq) {
  const aa = N(ano % 100, 2), b = N(cob.byte || 2, 1), x = N(seq, 5);
  if (Number(b) < 2) throw new Error("O byte de geração do Nosso Número precisa ser de 2 a 9.");
  const base = N(cob.cooperativa, 4) + N(cob.posto, 2) + N(cob.beneficiario, 5) + aa + b + x;
  return aa + b + x + mod11(base);
}
/** "262000016" → "26/200001-6" */
export const nossoNumeroFmt = nn => nn && nn.length === 9 ? nn.slice(0, 2) + "/" + nn.slice(2, 8) + "-" + nn[8] : nn || "";

/** Fator de vencimento: dias desde 07/10/1997; a partir de 22/02/2025 recomeça em 1000 (manual, item 10.7). */
export function fatorVencimento(iso) {
  const dia = 86400000, v = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const virada = Date.UTC(2025, 1, 22);
  if (v >= virada) return 1000 + Math.round((v - virada) / dia);
  return Math.round((v - Date.UTC(1997, 9, 7)) / dia);
}

/** Campo livre (25 posições, manual item 10.3). */
export function campoLivre(cob, nn, valor) {
  const s = "1" + "1" + N(nn, 9) + N(cob.cooperativa, 4) + N(cob.posto, 2) + N(cob.beneficiario, 5) + (Number(valor) > 0 ? "1" : "0") + "0";
  return s + mod11(s);
}
/** Código de barras (44) e linha digitável (47). */
export function codigoBarras(cob, nn, valor, vencimento) {
  const livre = campoLivre(cob, nn, valor);
  const semDv = "748" + "9" + N(fatorVencimento(vencimento), 4) + V(valor, 10) + livre;
  const dv = mod11Barras(semDv);
  return semDv.slice(0, 4) + dv + semDv.slice(4);
}
export function linhaDigitavel(barras) {
  const c1 = barras.slice(0, 4) + barras.slice(19, 24), c2 = barras.slice(24, 34), c3 = barras.slice(34, 44);
  return c1 + mod10(c1) + c2 + mod10(c2) + c3 + mod10(c3) + barras[4] + barras.slice(5, 19);
}
/** "74891.10727 00003.101656 02006.231019 1 37260000015035" */
export function linhaFmt(l) {
  if (!l || l.length !== 47) return l || "";
  return l.slice(0, 5) + "." + l.slice(5, 10) + " " + l.slice(10, 15) + "." + l.slice(15, 21) + " " + l.slice(21, 26) + "." + l.slice(26, 32) + " " + l[32] + " " + l.slice(33);
}

/* ------------------------------------------------------- Pix copia e cola */
export function crc16(s) {
  let crc = 0xffff;
  for (const ch of new TextEncoder().encode(s)) {
    crc ^= ch << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
const tlv = (id, v) => id + String(v.length).padStart(2, "0") + v;
/** Código "copia e cola" do QR Code dinâmico a partir da URL (location) que vem no retorno (manual, item 12). */
export function pixCopiaCola(url, nome = "PIX", cidade = "COLATINA") {
  const loc = String(url || "").trim().replace(/^https?:\/\//i, "");
  if (!loc) return "";
  const conta = tlv("00", "br.gov.bcb.pix") + tlv("25", loc);
  const nm = textoCnab(nome).replace(/[^A-Z0-9 ]/g, "").slice(0, 25) || "PIX", cd = textoCnab(cidade).replace(/[^A-Z0-9 ]/g, "").slice(0, 15) || "CIDADE";
  const corpo = tlv("00", "01") + tlv("01", "12") + tlv("26", conta) + tlv("52", "0000") + tlv("53", "986") + tlv("58", "BR") + tlv("59", nm) + tlv("60", cd) + tlv("62", tlv("05", "***")) + "6304";
  return corpo + crc16(corpo);
}

/* ------------------------------------------------------------ carteira */
/**
 * Confere a configuração da carteira de cobrança. Devolve a lista de problemas ("" = ok).
 * cob = { cooperativa, posto, beneficiario, conta, contaDv, cnpj, nome, byte, jurosMes, multa, especie }
 * (a chave Pix não é mais pedida: pela API o Sicredi devolve o Pix pronto)
 */
export function conferirCarteira(cob) {
  const e = [];
  if (!cob) return ["Preencha os dados da carteira de cobrança."];
  if (so(cob.cooperativa).length < 1 || so(cob.cooperativa).length > 4) e.push("Cooperativa (agência) com até 4 dígitos.");
  if (so(cob.posto).length < 1 || so(cob.posto).length > 2) e.push("Posto com até 2 dígitos.");
  if (so(cob.beneficiario).length < 1 || so(cob.beneficiario).length > 5) e.push("Código do beneficiário com até 5 dígitos.");
  if (!so(cob.conta) || so(cob.conta).length > 12) e.push("Número da conta corrente.");
  if (so(cob.contaDv).length !== 1) e.push("Dígito da conta corrente.");
  if (![11, 14].includes(so(cob.cnpj).length)) e.push("CNPJ da empresa.");
  if (!textoCnab(cob.nome)) e.push("Nome da empresa.");
  if (!(Number(cob.byte) >= 2 && Number(cob.byte) <= 9)) e.push("Byte de geração do Nosso Número (2 a 9).");
  return e;
}

/** Confere os dados do cliente e do boleto antes de registrar. Devolve a lista de problemas. */
export function conferirBoleto(b, hoje) {
  const e = [], p = b.pagador || {};
  if (!(Number(b.valor) > 0)) e.push("valor");
  if (!b.vencimento) e.push("vencimento");
  else if (hoje && b.vencimento < hoje) e.push("vencimento já passou");
  if (![11, 14].includes(so(p.doc).length)) e.push("CPF/CNPJ do cliente");
  if (!textoCnab(p.nome)) e.push("nome do cliente");
  if (!textoCnab(p.endereco)) e.push("endereço do cliente");
  if (so(p.cep).length !== 8) e.push("CEP do cliente");
  if (!textoCnab(p.cidade)) e.push("cidade do cliente");
  if (!/^[A-Z]{2}$/.test(textoCnab(p.uf))) e.push("UF do cliente");
  if (!/^\d{9}$/.test(b.nosso_numero || "")) e.push("Nosso Número");
  return e;
}

/* ------------------------------------------------------ código de barras I25 */
const I25 = ["00110", "10001", "01001", "11000", "00101", "10100", "01100", "00011", "10010", "01010"];
/** Barras do "2 de 5 intercalado": lista de larguras alternando barra/espaço (1 = estreita, 3 = larga). */
export function barrasI25(num) {
  if (num.length % 2) num = "0" + num;
  const r = [1, 1, 1, 1]; // início: barra, espaço, barra, espaço estreitos
  for (let i = 0; i < num.length; i += 2) {
    const a = I25[+num[i]], b = I25[+num[i + 1]];
    for (let k = 0; k < 5; k++) { r.push(a[k] === "1" ? 3 : 1); r.push(b[k] === "1" ? 3 : 1); }
  }
  r.push(3, 1, 1); // fim: barra larga, espaço, barra
  return r;
}
