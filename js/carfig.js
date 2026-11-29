/* Figura do carro nos cards de O.S. (pedido do Danilo, 29/11/2026): imagem de verdade por modelo e cor, sem silhueta.
   As imagens ficam em catalogo/veiculos/ e NÃO entram na lista do sw.js (seriam pesadas demais para a instalação);
   o navegador guarda cada uma ao vê-la pela primeira vez, então funcionam sem internet depois da primeira abertura.
   Veículo sem figura: o card aparece só com os dados (decisão do Danilo: nada de silhueta).
   Cada figura é conferida contra fotos reais do modelo NO ANO cadastrado antes de entrar aqui (regra do Danilo,
   29/11/2026: pesquisar a geração certa e não mudar o modelo do ano). Sem window/document: o app do celular também usa. */

export const PASTA_FIGURAS = "catalogo/veiculos/";

/* Uma entrada por arquivo. "chaves" são as palavras que precisam aparecer em marca + modelo do veículo;
   entre as entradas que casam, vence a de MAIS palavras (HILUX CS ganha de HILUX quando o modelo diz CS).
   "cor" é a cor da pintura na figura, no nome padronizado de corChave(). "anos" = [de, até] é a faixa de
   ano-modelo que a figura representa (a geração certa): veículo de ano fora da faixa fica SEM figura,
   porque figura de outra geração é carro errado na tela. Entrada sem "anos" vale para qualquer ano. */
export const FIGURAS = [
  { arq: "fiat-uno-mille-branco.jpg", chaves: ["fiat", "uno", "mille"], cor: "branco", anos: [1990, 2013] },
  { arq: "toyota-hilux-2013-branco.jpg", chaves: ["toyota", "hilux"], cor: "branco", anos: [2005, 2015] },
  { arq: "toyota-hilux-2013-cinza.jpg", chaves: ["toyota", "hilux"], cor: "cinza", anos: [2005, 2015] },
  { arq: "toyota-hilux-2013-prata.jpg", chaves: ["toyota", "hilux"], cor: "prata", anos: [2005, 2015] },
  { arq: "chevrolet-s10-2013-branco.jpg", chaves: ["chevrolet", "s10"], cor: "branco", anos: [2012, 2016] },
  { arq: "chevrolet-s10-2013-cinza.jpg", chaves: ["chevrolet", "s10"], cor: "cinza", anos: [2012, 2016] },
  { arq: "chevrolet-s10-2013-prata.jpg", chaves: ["chevrolet", "s10"], cor: "prata", anos: [2012, 2016] },
  { arq: "chevrolet-s10-2017-branco.jpg", chaves: ["chevrolet", "s10"], cor: "branco", anos: [2017, 2020] },
  { arq: "chevrolet-s10-2017-cinza.jpg", chaves: ["chevrolet", "s10"], cor: "cinza", anos: [2017, 2020] },
  { arq: "chevrolet-s10-2017-prata.jpg", chaves: ["chevrolet", "s10"], cor: "prata", anos: [2017, 2020] },
  { arq: "chevrolet-cruze-2012-branco.jpg", chaves: ["chevrolet", "cruze"], cor: "branco", anos: [2011, 2016] },
  { arq: "chevrolet-cruze-2012-cinza.jpg", chaves: ["chevrolet", "cruze"], cor: "cinza", anos: [2011, 2016] },
  { arq: "chevrolet-cruze-2012-prata.jpg", chaves: ["chevrolet", "cruze"], cor: "prata", anos: [2011, 2016] },
  { arq: "volkswagen-fox-2011-branco.jpg", chaves: ["volkswagen", "fox"], cor: "branco", anos: [2010, 2014] },
  { arq: "volkswagen-fox-2011-cinza.jpg", chaves: ["volkswagen", "fox"], cor: "cinza", anos: [2010, 2014] },
  { arq: "volkswagen-fox-2011-preto.jpg", chaves: ["volkswagen", "fox"], cor: "preto", anos: [2010, 2014] },
];

/** Ano-modelo do cadastro ("2005/2006" → 2006; "2015" → 2015; vazio → 0). */
export function anoModelo(ano) {
  const nums = String(ano || "").match(/\d{4}/g);
  return nums ? Number(nums[nums.length - 1]) : 0;
}

const semAcento = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Palavras de marca + modelo, também separando letra de número ("CS4X4" → cs, 4, x; "S10" continua s10 inteiro). */
export function palavrasDoVeiculo(v) {
  const texto = semAcento([v && v.marca, v && v.modelo].filter(Boolean).join(" "));
  const brutas = texto.split(/[^a-z0-9]+/).filter(Boolean);
  const partidas = texto.replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").split(/[^a-z0-9]+/).filter(Boolean);
  return new Set([...brutas, ...partidas]);
}

/** Nome padronizado da cor do cadastro ("Branca" → branco, "Grafite" → cinza). */
const CORES = {
  branca: "branco", branco: "branco", perola: "branco",
  cinza: "cinza", chumbo: "cinza", grafite: "cinza",
  prata: "prata", prateado: "prata", prateada: "prata",
  preta: "preto", preto: "preto",
  vermelha: "vermelho", vermelho: "vermelho",
  amarela: "amarelo", amarelo: "amarelo",
  dourada: "dourado", dourado: "dourado",
  azul: "azul", marrom: "marrom", bege: "bege", verde: "verde", laranja: "laranja", vinho: "vinho",
};
export function corChave(cor) {
  const c = semAcento(cor).trim().split(/\s+/)[0];
  return CORES[c] || c || "";
}

/** Caminho da figura do veículo ("" quando não há figura para o modelo e o ano). Sem a cor exata: branco → prata → a que houver. */
export function figuraDoCarro(v) {
  if (!v) return "";
  const tem = palavrasDoVeiculo(v);
  if (!tem.size) return "";
  const ano = anoModelo(v.ano);
  let casam = FIGURAS.filter(f => f.chaves.every(c => tem.has(c)) && (!f.anos || !ano || (ano >= f.anos[0] && ano <= f.anos[1])));
  if (!casam.length) return "";
  const max = Math.max(...casam.map(f => f.chaves.length));
  casam = casam.filter(f => f.chaves.length === max);
  const cor = corChave(v.cor);
  const porCor = c => casam.find(f => f.cor === c);
  const f = (cor && porCor(cor)) || porCor("branco") || porCor("prata") || casam[0];
  return f ? PASTA_FIGURAS + f.arq : "";
}
