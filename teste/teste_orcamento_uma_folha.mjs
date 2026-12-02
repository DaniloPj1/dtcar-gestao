// Teste do orçamento/O.S. em UMA folha A4 (pedido do Danilo em 02/12/2026): js/pdf.js mede o documento e, se passaria de uma folha,
// encolhe tudo por igual até caber. Confere: orçamento curto sai como sempre; o da Fiorino (17 itens) sai em 1 folha; documento enorme
// continua em mais de uma folha (a letra não pode ficar pequena demais); documento com fotos não é encolhido; ext.umaFolha=false desliga.
// Rodar: node teste/teste_orcamento_uma_folha.mjs
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const jspdfLib = require("../vendor/jspdf.umd.min.js");
globalThis.jspdf = jspdfLib.jspdf || jspdfLib;
const { pdfOrcamento, pdfOS, usarLeitorImagem, ESCALA_MINIMA } = await import("../js/pdf.js");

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
const extOrc = { numeroTexto: "ORC-00009" };

confere("orçamento curto: 1 folha, sem mudar nada", (await paginas(await pdfOrcamento(curto, cfg, extOrc))) === 1);
const fi = await pdfOrcamento(fiorino, cfg, extOrc);
confere("Fiorino (17 itens): 1 folha A4", (await paginas(fi)) === 1, await paginas(fi));
confere("Fiorino: a página continua A4 (595x842 pt)", (await tamanhos(fi)).every(t => /^0 0 595\.\d+ 841\.\d+$/.test(t)), await tamanhos(fi));
confere("Fiorino sem a regra nova (umaFolha=false) passava de 1 folha: o teste enxerga a diferença", (await paginas(await pdfOrcamento(fiorino, cfg, { ...extOrc, umaFolha: false }))) > 1);
confere("40 itens: 1 folha ou, se a letra ficaria pequena demais, mais de uma", [1, 2, 3].includes(await paginas(await pdfOrcamento(medio, cfg, extOrc))));
const gi = await pdfOrcamento(gigante, cfg, extOrc);
confere("140 itens: não encolhe até a letra sumir (continua em mais de uma folha)", (await paginas(gi)) > 1, await paginas(gi));
const fotos = { ...fiorino, fotos: [{ etapa: "execucao", path: "app:icons/logo-preto.png" }] };
confere("com fotos do serviço: não encolhe (as fotos vão em páginas próprias)", (await paginas(await pdfOS(fotos, cfg, extOrc))) > 1);
confere("O.S. aprovada também cabe em 1 folha", (await paginas(await pdfOS({ ...fiorino, status: "execucao", itens: fiorino.itens.map(i => ({ ...i, aprovado: true })) }, cfg, { numeroTexto: "Nº 01960" }))) === 1);
confere("ESCALA_MINIMA exportada e razoável", ESCALA_MINIMA >= 0.5 && ESCALA_MINIMA < 1);

console.log(ok.length + " conferências ok" + (falhas.length ? ", " + falhas.length + " FALHAS:\n - " + falhas.join("\n - ") : ""));
process.exit(falhas.length ? 1 : 0);
