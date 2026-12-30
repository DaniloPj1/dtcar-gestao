/* Figura do carro nos cards de O.S. (pedido do Danilo, 29/11/2026): imagem de verdade por modelo e cor, sem silhueta.
   As imagens ficam em catalogo/veiculos/ e NÃO entram na lista do sw.js (seriam pesadas demais para a instalação);
   o navegador guarda cada uma ao vê-la pela primeira vez, então funcionam sem internet depois da primeira abertura.
   Veículo sem figura: o card aparece só com os dados (decisão do Danilo: nada de silhueta).
   Cada figura é conferida contra fotos reais do modelo NO ANO cadastrado antes de entrar aqui (regra do Danilo,
   29/11/2026: pesquisar a geração certa e não mudar o modelo do ano). Sem window/document: o app do celular também usa. */

export const PASTA_FIGURAS = "catalogo/veiculos/";
/* No programa do Windows as telas abrem pelo esquema app:// e só os arquivos da lista do sw.js existem
   localmente — as figuras ficam fora dela de propósito (pesariam na instalação). Lá, a figura é buscada
   direto do site; sem internet o card fica só com os dados (o onError da tela esconde a moldura). */
const SITE = "https://gestao.dtcarcentroautomotivo.com.br/";
function pastaFiguras() {
  try { if (typeof location !== "undefined" && location.protocol && !/^https?:$/.test(location.protocol)) return SITE + PASTA_FIGURAS; } catch (e) { }
  return PASTA_FIGURAS;
}

/* Uma entrada por arquivo. "chaves" são as palavras que precisam aparecer em marca + modelo do veículo;
   entre as entradas que casam, vence a de MAIS palavras (HILUX CS ganha de HILUX quando o modelo diz CS).
   "cor" é a cor da pintura na figura, no nome padronizado de corChave(). "anos" = [de, até] é a faixa de
   ano-modelo que a figura representa (a geração certa): veículo de ano fora da faixa fica SEM figura,
   porque figura de outra geração é carro errado na tela. Entrada sem "anos" vale para qualquer ano. */
export const FIGURAS = [
  { arq: "fiat-ducato-teto-alto-2005-branco.jpg", chaves: ["fiat", "ducato", "alto"], cor: "branco", anos: [1998, 2017] },
  { arq: "fiat-ducato-2005-branco.jpg", chaves: ["fiat", "ducato"], cor: "branco", anos: [1998, 2017] },
  { arq: "fiat-fiorino-2005-branco.jpg", chaves: ["fiat", "fiorino"], cor: "branco", anos: [1988, 2013] },
  { arq: "fiat-uno-mille-branco.jpg", chaves: ["fiat", "uno", "mille"], cor: "branco", anos: [1990, 2013] },
  { arq: "toyota-hilux-2016-branco.jpg", chaves: ["toyota", "hilux"], cor: "branco", anos: [2016, 2020] },
  { arq: "toyota-hilux-2016-prata.jpg", chaves: ["toyota", "hilux"], cor: "prata", anos: [2016, 2020] },
  { arq: "toyota-hilux-2016-cinza.jpg", chaves: ["toyota", "hilux"], cor: "cinza", anos: [2016, 2020] },
  { arq: "toyota-hilux-2016-preto.jpg", chaves: ["toyota", "hilux"], cor: "preto", anos: [2016, 2020] },
  { arq: "toyota-hilux-2016-vermelho.jpg", chaves: ["toyota", "hilux"], cor: "vermelho", anos: [2016, 2020] },
  { arq: "toyota-hilux-2016-azul.jpg", chaves: ["toyota", "hilux"], cor: "azul", anos: [2016, 2020] },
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
  { arq: "volkswagen-tiguan-2017-branco.jpg", chaves: ["volkswagen", "tiguan"], cor: "branco", anos: [2012, 2018] },
  // Chevrolet — folha do Danilo de 29/11/2026, recortada e conferida contra a geração de cada ano (Silverado 2001 ficou fora: a figura era de cabine dupla e a brasileira é simples)
  { arq: "chevrolet-agile-2009-prata.jpg", chaves: ["chevrolet", "agile"], cor: "prata", anos: [2009, 2014] },
  { arq: "chevrolet-astra-1998-prata.jpg", chaves: ["chevrolet", "astra"], cor: "prata", anos: [1998, 2011] },
  { arq: "chevrolet-captiva-2008-preto.jpg", chaves: ["chevrolet", "captiva"], cor: "preto", anos: [2008, 2017] },
  { arq: "chevrolet-celta-2012-prata.jpg", chaves: ["chevrolet", "celta"], cor: "prata", anos: [2012, 2015] },
  { arq: "chevrolet-chevette-1983-vermelho.jpg", chaves: ["chevrolet", "chevette"], cor: "vermelho", anos: [1983, 1993] },
  { arq: "chevrolet-classic-2011-cinza.jpg", chaves: ["chevrolet", "classic"], cor: "cinza", anos: [2011, 2016] },
  { arq: "chevrolet-cobalt-2011-branco.jpg", chaves: ["chevrolet", "cobalt"], cor: "branco", anos: [2016, 2020] },
  { arq: "chevrolet-cobalt-2011-prata.jpg", chaves: ["chevrolet", "cobalt"], cor: "prata", anos: [2011, 2015] },
  { arq: "chevrolet-corsa-2002-prata.jpg", chaves: ["chevrolet", "corsa"], cor: "prata", anos: [2002, 2012] },
  { arq: "chevrolet-cruze-sport-2011-vermelho.jpg", chaves: ["chevrolet", "cruze", "sport"], cor: "vermelho", anos: [2011, 2016] },
  { arq: "chevrolet-d20-1985-azul.jpg", chaves: ["chevrolet", "d20"], cor: "azul", anos: [1985, 1997] },
  { arq: "chevrolet-meriva-2002-prata.jpg", chaves: ["chevrolet", "meriva"], cor: "prata", anos: [2002, 2012] },
  { arq: "chevrolet-montana-2011-branco.jpg", chaves: ["chevrolet", "montana"], cor: "branco", anos: [2011, 2021] },
  { arq: "chevrolet-onix-2012-vermelho.jpg", chaves: ["chevrolet", "onix"], cor: "vermelho", anos: [2012, 2019] },
  { arq: "chevrolet-prisma-2013-prata.jpg", chaves: ["chevrolet", "prisma"], cor: "prata", anos: [2013, 2019] },
  { arq: "chevrolet-s10-1995-prata.jpg", chaves: ["chevrolet", "s10"], cor: "prata", anos: [1995, 2011] },
  // cabine dupla 2017-2020: os cadastros dizem "CD" ou "DD4" (diesel duplo); as entradas de 3 chaves ganham da genérica (cabine simples)
  { arq: "chevrolet-s10-2017-cd-azul.jpg", chaves: ["chevrolet", "s10", "cd"], cor: "azul", anos: [2017, 2020] },
  { arq: "chevrolet-s10-2017-cd-azul.jpg", chaves: ["chevrolet", "s10", "dd"], cor: "azul", anos: [2017, 2020] },
  { arq: "chevrolet-sonic-2012-branco.jpg", chaves: ["chevrolet", "sonic"], cor: "branco", anos: [2012, 2014] },
  { arq: "chevrolet-spin-2018-cinza.jpg", chaves: ["chevrolet", "spin"], cor: "cinza", anos: [2018, 2026] },
  { arq: "chevrolet-tracker-2020-azul.jpg", chaves: ["chevrolet", "tracker"], cor: "azul", anos: [2020, 2026] },
  { arq: "chevrolet-trailblazer-2012-branco.jpg", chaves: ["chevrolet", "trailblazer"], cor: "branco", anos: [2012, 2022] },
  // Onda 1 do Codex (30/12/2026): figuras geradas pela ponte, conferidas contra a geração do ano
  { arq: "fiat-strada-2014-branco.jpg", chaves: ["fiat", "strada"], cor: "branco", anos: [2014, 2020] },
  { arq: "volkswagen-gol-2009-prata.jpg", chaves: ["volkswagen", "gol"], cor: "prata", anos: [2009, 2012] },
  { arq: "volkswagen-gol-2009-preto.jpg", chaves: ["volkswagen", "gol"], cor: "preto", anos: [2009, 2012] },
  { arq: "chevrolet-onix-2020-branco.jpg", chaves: ["chevrolet", "onix"], cor: "branco", anos: [2020, 2026] },
  { arq: "fiat-palio-2012-branco.jpg", chaves: ["fiat", "palio"], cor: "branco", anos: [2012, 2017] },
  { arq: "toyota-corolla-2009-preto.jpg", chaves: ["toyota", "corolla"], cor: "preto", anos: [2009, 2014] },
  { arq: "ford-ka-2018-branco.jpg", chaves: ["ford", "ka"], cor: "branco", anos: [2018, 2021] },
  { arq: "fiat-siena-2008-prata.jpg", chaves: ["fiat", "siena"], cor: "prata", anos: [2008, 2021] },
  { arq: "ford-fiesta-2013-branco.jpg", chaves: ["ford", "fiesta"], cor: "branco", anos: [2013, 2017] },
  // Onda 2 do Codex (30/12/2026): prioridade do pátio + modelos mais comuns, conferidos geração a geração
  { arq: "chevrolet-celta-2000-preto.jpg", chaves: ["chevrolet", "celta"], cor: "preto", anos: [2000, 2006] },
  { arq: "volkswagen-up-2014-branco.jpg", chaves: ["volkswagen", "up"], cor: "branco", anos: [2014, 2021] },
  { arq: "renault-duster-2011-branco.jpg", chaves: ["renault", "duster"], cor: "branco", anos: [2011, 2015] },
  { arq: "chevrolet-onixplus-2020-branco.jpg", chaves: ["chevrolet", "onix", "plus"], cor: "branco", anos: [2020, 2026] },
  { arq: "renault-oroch-2016-prata.jpg", chaves: ["renault", "oroch"], cor: "prata", anos: [2016, 2021] },
  { arq: "nissan-frontier-2003-branco.jpg", chaves: ["nissan", "frontier"], cor: "branco", anos: [2003, 2007] },
  { arq: "ford-ranger-2005-prata.jpg", chaves: ["ford", "ranger"], cor: "prata", anos: [2005, 2012] },
  { arq: "volkswagen-gol-1995-branco.jpg", chaves: ["volkswagen", "gol"], cor: "branco", anos: [1995, 1998] },
  { arq: "toyota-hilux-2021-branco.jpg", chaves: ["toyota", "hilux"], cor: "branco", anos: [2021, 2026] },
  { arq: "volkswagen-amarok-2010-cinza.jpg", chaves: ["volkswagen", "amarok"], cor: "cinza", anos: [2010, 2016] },
  { arq: "fiat-toro-2022-branco.jpg", chaves: ["fiat", "toro"], cor: "branco", anos: [2022, 2026] },
  { arq: "fiat-strada-2009-branco.jpg", chaves: ["fiat", "strada"], cor: "branco", anos: [2009, 2013] },
  { arq: "fiat-palio-2004-preto.jpg", chaves: ["fiat", "palio"], cor: "preto", anos: [2004, 2010] },
  { arq: "volkswagen-saveiro-2010-branco.jpg", chaves: ["volkswagen", "saveiro"], cor: "branco", anos: [2010, 2013] },
  { arq: "chevrolet-s10-2021-branco.jpg", chaves: ["chevrolet", "s10"], cor: "branco", anos: [2021, 2026] },
  { arq: "toyota-corolla-2015-cinza.jpg", chaves: ["toyota", "corolla"], cor: "cinza", anos: [2015, 2019] },
  { arq: "fiat-toro-2016-branco.jpg", chaves: ["fiat", "toro"], cor: "branco", anos: [2016, 2021] },
  { arq: "toyota-corolla-2003-prata.jpg", chaves: ["toyota", "corolla"], cor: "prata", anos: [2003, 2008] },
  { arq: "chevrolet-cruze-2017-branco.jpg", chaves: ["chevrolet", "cruze"], cor: "branco", anos: [2017, 2023] },
  { arq: "fiat-uno-novo-2010-prata.jpg", chaves: ["fiat", "uno"], cor: "prata", anos: [2010, 2016] },
  { arq: "fiat-uno-novo-2010-branco.jpg", chaves: ["fiat", "uno"], cor: "branco", anos: [2010, 2016] },
  { arq: "volkswagen-gol-1987-branco.jpg", chaves: ["volkswagen", "gol"], cor: "branco", anos: [1987, 1994] },
  { arq: "volkswagen-voyage-2019-branco.jpg", chaves: ["volkswagen", "voyage"], cor: "branco", anos: [2019, 2023] },
  { arq: "ford-ranger-2013-branco.jpg", chaves: ["ford", "ranger"], cor: "branco", anos: [2013, 2019] },
  { arq: "fiat-palio-2001-branco.jpg", chaves: ["fiat", "palio"], cor: "branco", anos: [2001, 2004] },
  { arq: "chevrolet-classic-2003-branco.jpg", chaves: ["chevrolet", "classic"], cor: "branco", anos: [2003, 2010] },
  { arq: "volkswagen-voyage-2009-prata.jpg", chaves: ["volkswagen", "voyage"], cor: "prata", anos: [2009, 2014] },
  { arq: "honda-civic-2007-prata.jpg", chaves: ["honda", "civic"], cor: "prata", anos: [2007, 2011] },
  { arq: "volkswagen-gol-1999-branco.jpg", chaves: ["volkswagen", "gol"], cor: "branco", anos: [1999, 2005] },
  { arq: "ford-ranger-1995-cinza.jpg", chaves: ["ford", "ranger"], cor: "cinza", anos: [1995, 2004] },
  { arq: "volkswagen-saveiro-2010-cs-branco.jpg", chaves: ["volkswagen", "saveiro", "cs"], cor: "branco", anos: [2010, 2013] },
  { arq: "hyundai-hb20-2012-branco.jpg", chaves: ["hb20"], cor: "branco", anos: [2012, 2015] },
  { arq: "renault-sandero-2008-prata.jpg", chaves: ["renault", "sandero"], cor: "prata", anos: [2008, 2014] },
  { arq: "chevrolet-prisma-2013-prata.jpg", chaves: ["chevrolet", "prisma"], cor: "prata", anos: [2013, 2019] },
  // Onda 3 do Codex (30/12/2026): blocos 3x2, conferidos geração a geração
  { arq: "hyundai-hb20s-2016-branco.jpg", chaves: ["hb20s"], cor: "branco", anos: [2016, 2019] },
  { arq: "hyundai-hb20-2016-prata.jpg", chaves: ["hb20"], cor: "prata", anos: [2016, 2019] },
  { arq: "volkswagen-gol-2013-branco.jpg", chaves: ["volkswagen", "gol"], cor: "branco", anos: [2013, 2016] },
  { arq: "volkswagen-gol-2013-cinza.jpg", chaves: ["volkswagen", "gol"], cor: "cinza", anos: [2013, 2016] },
  { arq: "volkswagen-gol-2017-branco.jpg", chaves: ["volkswagen", "gol"], cor: "branco", anos: [2017, 2023] },
  { arq: "volkswagen-gol-2006-preto.jpg", chaves: ["volkswagen", "gol"], cor: "preto", anos: [2006, 2008] },
  { arq: "toyota-corolla-2020-branco.jpg", chaves: ["toyota", "corolla"], cor: "branco", anos: [2020, 2026] },
  { arq: "hyundai-creta-2021-branco.jpg", chaves: ["creta"], cor: "branco", anos: [2021, 2026] },
  { arq: "kia-sportage-2011-branco.jpg", chaves: ["sportage"], cor: "branco", anos: [2011, 2015] },
  { arq: "hyundai-tucson-2005-prata.jpg", chaves: ["tucson"], cor: "prata", anos: [2005, 2016] },
  { arq: "hyundai-i30-2009-prata.jpg", chaves: ["i30"], cor: "prata", anos: [2009, 2012] },
  { arq: "chevrolet-celta-2007-prata.jpg", chaves: ["celta"], cor: "prata", anos: [2007, 2011] },
  { arq: "fiat-grand-siena-2013-prata.jpg", chaves: ["grand", "siena"], cor: "prata", anos: [2013, 2021] },
  { arq: "chevrolet-vectra-2006-prata.jpg", chaves: ["vectra"], cor: "prata", anos: [2006, 2011] },
  { arq: "ford-ecosport-2003-prata.jpg", chaves: ["ecosport"], cor: "prata", anos: [2003, 2012] },
  { arq: "ford-ecosport-2013-prata.jpg", chaves: ["ecosport"], cor: "prata", anos: [2013, 2017] },
  { arq: "chevrolet-spin-2012-branco.jpg", chaves: ["spin"], cor: "branco", anos: [2012, 2018] },
  { arq: "mercedes-sprinter-1997-branco.jpg", chaves: ["sprinter"], cor: "branco", anos: [1997, 2011] },
  { arq: "mercedes-sprinter-1997-branco.jpg", chaves: ["benz", "313"], cor: "branco", anos: [1997, 2011] },
  { arq: "mitsubishi-l200-2017-branco.jpg", chaves: ["l200"], cor: "branco", anos: [2017, 2021] },
  { arq: "mitsubishi-l200-2017-cinza.jpg", chaves: ["l200"], cor: "cinza", anos: [2017, 2021] },
  { arq: "renault-logan-2007-bege.jpg", chaves: ["logan"], cor: "bege", anos: [2007, 2013] },
  { arq: "chevrolet-tracker-2013-branco.jpg", chaves: ["tracker"], cor: "branco", anos: [2013, 2020] },
  { arq: "fiat-strada-2021-branco.jpg", chaves: ["fiat", "strada"], cor: "branco", anos: [2021, 2026] },
  { arq: "ford-ranger-2020-branco.jpg", chaves: ["ford", "ranger"], cor: "branco", anos: [2020, 2023] },
  { arq: "volkswagen-polo-2002-preto.jpg", chaves: ["polo"], cor: "preto", anos: [2002, 2006] },
  { arq: "ford-fiesta-2002-cinza.jpg", chaves: ["ford", "fiesta"], cor: "cinza", anos: [2002, 2012] },
  { arq: "toyota-sw4-2005-preto.jpg", chaves: ["hiluxsw"], cor: "preto", anos: [2005, 2008] },
  { arq: "toyota-sw4-2005-preto.jpg", chaves: ["hilux", "sw"], cor: "preto", anos: [2005, 2008] },
  { arq: "ford-ka-2014-branco.jpg", chaves: ["ford", "ka"], cor: "branco", anos: [2014, 2017] },
  { arq: "toyota-hilux-2012-cs-madeira-branco.jpg", chaves: ["toyota", "hilux", "cs"], cor: "branco", anos: [2005, 2015] },
  // Onda 4 do Codex (30/12/2026): correções e últimos grupos
  { arq: "ford-focus-2009-branco.jpg", chaves: ["focus"], cor: "branco", anos: [2009, 2013] },
  { arq: "hyundai-hb20s-2013-branco.jpg", chaves: ["hb20s"], cor: "branco", anos: [2013, 2015] },
  { arq: "hyundai-creta-2017-branco.jpg", chaves: ["creta"], cor: "branco", anos: [2017, 2020] },
  { arq: "mitsubishi-l200-triton-2008-branco.jpg", chaves: ["l200", "triton"], cor: "branco", anos: [2008, 2016] },
  { arq: "mitsubishi-l200-triton-2008-cinza.jpg", chaves: ["l200", "triton"], cor: "cinza", anos: [2008, 2016] },
  { arq: "volkswagen-voyage-2015-branco.jpg", chaves: ["volkswagen", "voyage"], cor: "branco", anos: [2015, 2018] },
  { arq: "volkswagen-saveiro-2014-branco.jpg", chaves: ["volkswagen", "saveiro"], cor: "branco", anos: [2014, 2016] },
  { arq: "volkswagen-saveiro-2017-branco.jpg", chaves: ["volkswagen", "saveiro"], cor: "branco", anos: [2017, 2022] },
  { arq: "volkswagen-polo-2007-preto.jpg", chaves: ["polo"], cor: "preto", anos: [2007, 2012] },
  { arq: "volkswagen-saveiro-2003-branco.jpg", chaves: ["volkswagen", "saveiro"], cor: "branco", anos: [2003, 2009] },
  { arq: "fiat-grand-siena-2013-prata.jpg", chaves: ["fiat", "siena", "essence"], cor: "prata", anos: [2012, 2021] },
  { arq: "fiat-grand-siena-2013-prata.jpg", chaves: ["fiat", "siena", "essenc"], cor: "prata", anos: [2012, 2021] },
  { arq: "fiat-grand-siena-2013-prata.jpg", chaves: ["fiat", "siena", "attractiv"], cor: "prata", anos: [2012, 2021] },
];

/** Ano-modelo do cadastro ("2005/2006" → 2006; "2015" → 2015; vazio → 0). */
export function anoModelo(ano) {
  const nums = String(ano || "").match(/\d{4}/g);
  return nums ? Number(nums[nums.length - 1]) : 0;
}

const semAcento = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/* A marca vem escrita de várias formas no cadastro ("Wolkswagem", "VW/GOL", "GM/CELTA", "Mercedez Benz").
   Sem isto a figura existe no catálogo e mesmo assim não aparece no card, porque a chave da figura usa o
   nome certo da marca. Cada variante entra também com o nome canônico. */
export const MARCAS_VARIANTES = {
  wolkswagem: "volkswagen", wolksvagem: "volkswagen", volkswagem: "volkswagen",
  volksvagen: "volkswagen", volks: "volkswagen", vw: "volkswagen",
  gm: "chevrolet", chev: "chevrolet", chevrolett: "chevrolet",
  mercedez: "mercedes", mbenz: "mercedes", benz: "mercedes",
  hyunday: "hyundai",
};

/** Palavras de marca + modelo, também separando letra de número ("CS4X4" → cs, 4, x; "S10" continua s10 inteiro). */
export function palavrasDoVeiculo(v) {
  const texto = semAcento([v && v.marca, v && v.modelo].filter(Boolean).join(" "));
  const brutas = texto.split(/[^a-z0-9]+/).filter(Boolean);
  const partidas = texto.replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)([a-z])/g, "$1 $2").split(/[^a-z0-9]+/).filter(Boolean);
  const palavras = new Set([...brutas, ...partidas]);
  for (const p of [...palavras]) { const canonico = MARCAS_VARIANTES[p]; if (canonico) palavras.add(canonico); }
  return palavras;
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
  return f ? pastaFiguras() + f.arq : "";
}
