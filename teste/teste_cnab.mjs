// Contas do boleto Sicredi (js/cnab.js e js/qr.js), sem navegador: Nosso Número, código de barras, linha digitável,
// Pix copia e cola, barras I25 e conferências. Uso: node teste/teste_cnab.mjs
// Referência: "Manual CNAB 240" do Sicredi v3.0 (maio/2026). A remessa e o retorno por arquivo saíram em 19/12/2026
// (a cobrança é só pela API); os testes deles e o arquivo-modelo do Portal de Homologação saíram junto.
import * as c from "../js/cnab.js";
import { qrMatriz } from "../js/qr.js";
const ok = [], falhas = [];
const chk = (n, v) => (v ? ok : falhas).push(n);

// manual, itens 4.5 e 10.4 (cooperativa 0165, posto 02, beneficiário 00623, ano 07, byte 2, sequencial 00003)
const ex = { cooperativa: "0165", posto: "02", beneficiario: "00623", byte: 2 };
chk("nosso número do exemplo do manual (07/200003-1)", c.nossoNumero(ex, 2007, 3) === "072000031");
chk("DV do campo livre do exemplo do manual = 8", c.campoLivre(ex, "072000031", 150.35).endsWith("108"));
chk("fator de vencimento 20/12/2007 = 3726", c.fatorVencimento("2007-12-20") === 3726);
chk("fator recomeça em 1000 em 22/02/2025", c.fatorVencimento("2025-02-22") === 1000 && c.fatorVencimento("2025-02-24") === 1002);
chk("CRC do Pix copia e cola do manual = 8A39", c.crc16("00020126910014br.gov.bcb.pix2569pix-qrcode.sicredi.com.br/qr/v2/cobv/c1f7e23631cd49c8be2ec56551f129775204000053039865802BR5903PIX6006Cidade62070503***6304") === "8A39");
// boleto da DTCar: o leitor de boletos do sistema (js/boleto.js) confere os dígitos
const cob = { cooperativa: "0523", posto: "16", beneficiario: "85453", conta: "85453", contaDv: "7", cnpj: "49016409000195", nome: "DTCAR CENTRO AUTOMOTIVO LTDA", byte: 2, chavePix: "093a8b6a-6e9d-4ed1-922a-ebb1c4452963", jurosMes: 2, multa: 2 };
const nn = c.nossoNumero(cob, 2026, 1), cb = c.codigoBarras(cob, nn, 1234.56, "2026-12-10"), ld = c.linhaDigitavel(cb);
const { lerBoleto } = await import("../js/boleto.js");
const lido = lerBoleto(ld);
chk("linha digitável aceita pelo leitor do sistema", lido.ok && lido.valor === 1234.56 && lido.vencimento === "2026-12-10" && lido.banco === "748" && lido.codigo_barras === cb);
chk("código de barras com 44 dígitos e campo livre do Sicredi", cb.length === 44 && cb.slice(19, 21) === "11" && cb.slice(21, 30) === nn && cb.slice(30, 41) === "05231685453");
chk("linha formatada", c.linhaFmt(ld).split(" ").length === 5);
chk("I25: 44 dígitos → 4 + 22×10 + 3 barras/espaços", c.barrasI25(cb).length === 4 + 220 + 3);

// conferências
chk("carteira completa sem chave Pix passa (pela API o Pix vem do banco)", c.conferirCarteira({ ...cob, chavePix: "" }).length === 0);
chk("carteira sem dígito da conta é recusada", c.conferirCarteira({ ...cob, contaDv: "" }).length === 1);
chk("cliente sem CEP é recusado", c.conferirBoleto({ valor: 1, vencimento: "2030-01-01", nosso_numero: nn, pagador: { doc: "52998224725", nome: "A", endereco: "B", cidade: "C", uf: "ES" } }).includes("CEP do cliente"));
chk("texto sem acento e em maiúsculas", c.textoCnab("São Silvano, ação nº 5 ç") === "SAO SILVANO, ACAO N 5 C");
chk("remessa e retorno por arquivo não existem mais", !("montarRemessa" in c) && !("lerRetorno" in c) && !("nomeRemessa" in c));

// QR Code: tamanho e padrões fixos (a leitura real foi conferida com leitor de QR na criação)
const m = qrMatriz(c.pixCopiaCola("pix-qrcode.sicredi.com.br/qr/v2/cobv/c1f7e23631cd49c8be2ec56551f12977", "DTCAR CENTRO AUTOMOTIVO", "COLATINA"));
chk("QR do Pix: versão 10 (57 módulos) com localizadores", m.length === 57 && m[0].slice(0, 7).every(Boolean) && m[6].slice(0, 7).every(Boolean) && !m[1][1] && m[3][3]);

console.log("OK", ok.length); console.log("FALHAS", falhas);
process.exit(falhas.length ? 1 : 0);
