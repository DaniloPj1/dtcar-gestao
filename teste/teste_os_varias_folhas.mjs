// Teste do padrão único de várias folhas do orçamento/O.S. (pedido do Danilo em 17/12/2026, ORC-00039). Substitui o "uma folha só" de 02/12:
// o documento NUNCA é encolhido (tudo no tamanho normal); passa para a página seguinte quando precisa; totais, termo e assinatura ficam juntos na
// última página; páginas 2+ têm cabeçalho de continuação. Confere também o texto de cada página (pdftotext).
// Rodar: node teste/teste_os_varias_folhas.mjs
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
const require = createRequire(import.meta.url);
const jspdfLib = require("../vendor/jspdf.umd.min.js");
globalThis.jspdf = jspdfLib.jspdf || jspdfLib;
const { pdfOrcamento, pdfOS, usarLeitorImagem } = await import("../js/pdf.js");

const png = readFileSync(new URL("../icons/logo-preto.png", import.meta.url));
const dim = { w: png.readUInt32BE(16), h: png.readUInt32BE(20) };
usarLeitorImagem(async () => ({ data: "data:image/png;base64," + png.toString("base64"), ...dim, fmt: "PNG" }));

const ok = [], falhas = [];
const confere = (n, c, extra = "") => (c ? ok : falhas).push(n + (!c && extra !== "" ? " :: " + JSON.stringify(extra) : ""));
const paginas = async (b) => (Buffer.from(await b.arrayBuffer()).toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
const tamanhos = async (b) => [...Buffer.from(await b.arrayBuffer()).toString("latin1").matchAll(/\/MediaBox\s*\[([^\]]+)\]/g)].map(m => m[1].trim());

const cfg = { nome: "DTCar Centro Automotivo", endereco: "Colatina/ES", telefone: "(27) 0000-0000", cnpj: "00.000.000/0001-00", logo: "app:icons/logo-preto.png" };
const item = (tipo, descricao, qtd, v) => ({ tipo, descricao, qtd, valor_unit: v, custo_unit: v, desconto: 0, aprovado: null });
const fiorino = {
  numero: 9, status: "diagnostico", criado_em: "2026-12-02T16:00:00Z", cliente: { nome: "ENOS FELIPE", telefone: "27998551391" },
  veiculo: { placa: "GTT1B88", marca: "Fiat", modelo: "FIAT FIORINO 2000 1.5", ano: "2000", cor: "Branco" }, reclamacao: "SERVICO DE CABECOTE", desconto: 0,
  itens: [item("terceiro", "CABEÇOTE RETIFICA", 1, 1300), item("terceiro", "SERVIÇO DE TERCEIROS", 1, 1520),
    item("peca", "PISTAO MOTOR C/ ANEIS 040 SPA2328040", 4, 124.16), item("peca", "BRONZINA BIELA 0.25 SBB407J025", 1, 50.54), item("peca", "BOMBA OLEO MOTOR 10089", 1, 142.33),
    item("peca", "BOMBA DAGUA S/ POLIA 354010", 1, 60.76), item("peca", "RETENTOR VIRABREQUIM TRASEIRO 02269BAGP", 1, 70.99), item("peca", "RETENTOR VIRABREQUIM DIANTEIRO 02005BAGP", 1, 43.27),
    item("peca", "FILTRO OLEO LUBRIFICANTE OC66", 1, 9.98), item("peca", "FILTRO AR AB2305 0986B02305", 1, 15.38),
    item("servico", "REMOÇÃO E INSTALAÇÃO DO MOTOR", 1, 1350), item("servico", "DESMONTAGEM DO MOTOR E ENVIO À RETÍFICA", 1, 300), item("servico", "LIMPEZA DE PEÇAS E COMPONENTES DO MOTOR", 1, 150),
    item("servico", "INSTALAÇÃO DO CABEÇOTE, SINCRONISMO E REGULAGEM DO MOTOR", 1, 500),
    item("servico", "MONTAGEM DE PERIFÉRICOS (BOMBAS DE ÓLEO E D'ÁGUA, TERMOSTÁTICA, SENSORES E COLETORES)", 1, 450),
    item("servico", "TROCA DE ÓLEO E FILTROS E ABASTECIMENTO DO ARREFECIMENTO", 1, 100), item("servico", "PARTIDA, SANGRIA DO SISTEMA E TESTE DE RODAGEM", 1, 150)],
};
const curto = { ...fiorino, itens: [item("servico", "TROCA DE ÓLEO", 1, 80), item("peca", "FILTRO DE ÓLEO", 1, 30)] };
const gigante = { ...fiorino, itens: Array.from({ length: 140 }, (_, i) => item(i % 2 ? "peca" : "servico", "ITEM NÚMERO " + (i + 1) + " DO ORÇAMENTO", 1, 10 + i)) };
const medio = { ...fiorino, itens: Array.from({ length: 40 }, (_, i) => item(i % 2 ? "peca" : "servico", "ITEM NÚMERO " + (i + 1) + " DO ORÇAMENTO", 1, 10 + i)) };

const dir = mkdtempSync(tmpdir() + "/orc-");
const textoPaginas = async (b, n) => { const f = dir + "/d" + (n++) + ".pdf"; writeFileSync(f, Buffer.from(await b.arrayBuffer()));
  return execFileSync("pdftotext", ["-layout", f, "-"]).toString().split("\f").filter(x => x.trim()); };
const grande = { ...fiorino, itens: Array.from({ length: 40 }, (_, i) => item(i % 3 === 0 ? "peca" : i % 3 === 1 ? "servico" : "terceiro", "ITEM NÚMERO " + (i + 1) + " DO ORÇAMENTO", 1, 10 + i)) };
const extOrc = { numeroTexto: "ORC-00039" };

confere("orçamento curto: 1 folha", (await paginas(await pdfOrcamento(curto, cfg, extOrc))) === 1);
confere("Fiorino (17 itens): tamanho normal, sem encolher (passa de 1 folha)", (await paginas(await pdfOrcamento(fiorino, cfg, extOrc))) >= 2);
const g = await pdfOrcamento(grande, cfg, extOrc);
const pg = await textoPaginas(g, 1);
confere("40 itens: várias folhas", pg.length >= 2, pg.length);
confere("40 itens: páginas A4", (await tamanhos(g)).every(t => /^0 0 595\.\d+ 841\.\d+$/.test(t)), await tamanhos(g));
const ult = pg[pg.length - 1], antes = pg.slice(0, -1).join("\n");
confere("totais (Total, Autorizo, assinatura) só na ÚLTIMA página", /Total/.test(ult) && /Autorizo a execução/.test(ult) && /Cliente: /.test(ult) && !/Autorizo a execução/.test(antes) && !/\bTotal\s+R\$/.test(antes.replace(/Total de [^\n]*/g, "")), ult.slice(0, 200));
confere("fecho inteiro junto: termo, Aprovado/Reprovado e 'NÃO VALE COMO RECIBO' na última página", /Orçamento prévio/.test(ult) && /Aprovado/.test(ult) && /NÃO VALE COMO RECIBO/.test(ult));
confere("páginas 2+ têm cabeçalho de continuação (ORC-00039 e 'continuação')", pg.slice(1).every(t => /ORC-00039/.test(t) && /continuação/.test(t)), pg.slice(1).map(t => t.slice(0, 80)));
confere("primeira página não tem 'continuação'", !/continuação/.test(pg[0]));
confere("cabeçalho de cada tabela se repete nas páginas seguintes", pg.slice(1).every(t => !/\bR\$ \d/.test(t) || /QTD\./.test(t) || /Total de/.test(t) || /Autorizo/.test(t)));
confere("o total da tabela não fica sozinho no topo da página", pg.slice(1).every(t => !/^\s*(ORÇAMENTO|ORDEM)[^\n]*\n[^\n]*\n\s*Total de/.test(t)));
confere("numeração Página i de n em todas", pg.every((t, i) => new RegExp("Página " + (i + 1) + " de " + pg.length).test(t)), pg.length);
const gi = await pdfOrcamento({ ...fiorino, itens: Array.from({ length: 140 }, (_, i) => item(i % 2 ? "peca" : "servico", "ITEM NÚMERO " + (i + 1) + " DO ORÇAMENTO", 1, 10 + i)) }, cfg, extOrc);
const pgi = await textoPaginas(gi, 2);
confere("140 itens: fecho só na última", pgi.slice(0, -1).every(t => !/Autorizo a execução/.test(t)) && /Autorizo a execução/.test(pgi[pgi.length - 1]), pgi.length);
confere("o texto de cada linha está inteiro (140 itens)", pgi.join("\n").match(/ITEM NÚMERO \d+ DO ORÇAMENTO/g).length === 140);
const os = await pdfOS({ ...fiorino, status: "execucao", itens: fiorino.itens.map(i => ({ ...i, aprovado: true })) }, cfg, { numeroTexto: "Nº 01960" });
const pos = await textoPaginas(os, 3);
confere("O.S. aprovada: mesmo padrão (fecho na última, assinatura Oficina)", /Oficina/.test(pos[pos.length - 1]) && /Total/.test(pos[pos.length - 1]));
const fotos = { ...fiorino, fotos: [{ etapa: "execucao", path: "app:icons/logo-preto.png" }] };
confere("com fotos do serviço: continua em várias páginas", (await paginas(await pdfOS(fotos, cfg, extOrc))) > 1);

console.log(ok.length + " conferências ok" + (falhas.length ? ", " + falhas.length + " FALHAS:\n - " + falhas.join("\n - ") : ""));
process.exit(falhas.length ? 1 : 0);
