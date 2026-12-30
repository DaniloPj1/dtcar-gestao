// Figura do carro nos cards de O.S. (js/carfig.js): casamento por modelo, ano e cor.
// Roda sem navegador: node teste/teste_carfig.mjs
import { figuraDoCarro, corChave, anoModelo, FIGURAS, PASTA_FIGURAS } from "../js/carfig.js";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

let ok = 0, erro = 0;
const confere = (nome, obtido, esperado) => {
  if (obtido === esperado) { ok++; return; }
  erro++; console.log(`ERRO ${nome}: esperado "${esperado}", veio "${obtido}"`);
};
const f = v => figuraDoCarro(v).replace(PASTA_FIGURAS, "");

// --- cor: nome do cadastro vira a chave da figura
confere("cor Branca", corChave("Branca"), "branco");
confere("cor GRAFITE", corChave("GRAFITE"), "cinza");
confere("cor Prata", corChave("Prata"), "prata");
confere("cor vazia", corChave(""), "");

// --- ano-modelo: vale o segundo ano de "fab/modelo"
confere("ano 2005/2006", anoModelo("2005/2006"), 2006);
confere("ano 2015", anoModelo("2015"), 2015);
confere("ano vazio", anoModelo(""), 0);

// --- os carros do pátio (dados reais das O.S. de 29/11/2026)
confere("Uno Mille 2006 branca", f({ marca: "Fiat", modelo: "UNO MILLE FIRE FLEX", ano: "2005/2006", cor: "Branca" }), "fiat-uno-mille-branco.jpg");
confere("Hilux 2015 branca", f({ marca: "Toyota", modelo: "HILUX", ano: "2015", cor: "Branca" }), "toyota-hilux-2013-branco.jpg");
confere("Hilux cabine simples → sempre com carroceria de madeira", f({ marca: "Toyota", modelo: "HILUX CS4X4", ano: "2015", cor: "Branca" }), "toyota-hilux-2012-cs-madeira-branco.jpg");
confere("Hilux 2014 prata", f({ marca: "Toyota", modelo: "HILUX CD4X4 SRV", ano: "2013/2014", cor: "Prata" }), "toyota-hilux-2013-prata.jpg");

// --- a figura segue a GERAÇÃO do ano cadastrado; fora da faixa, melhor nenhuma que a errada
confere("S10 2015 → frente 2012-2016", f({ marca: "Chevrolet", modelo: "S10 LT", ano: "2014/2015", cor: "Branca" }), "chevrolet-s10-2013-branco.jpg");
confere("S10 2018 → frente 2017-2020", f({ marca: "Chevrolet", modelo: "S10 LS", ano: "2018", cor: "Prata" }), "chevrolet-s10-2017-prata.jpg");
confere("S10 2023 → facelift 2021+ (onda 2)", f({ marca: "Chevrolet", modelo: "S10 LS DD4", ano: "2022/2023", cor: "Branca" }), "chevrolet-s10-2021-branco.jpg");
confere("Hilux 2020 → frente 2016-2020", f({ marca: "Toyota", modelo: "HILUX SRX", ano: "2020", cor: "Branca" }),
  "toyota-hilux-2016-branco.jpg");
confere("Hilux 2017 preta: cor exata", f({ marca: "Toyota", modelo: "HILUX CD4X4 SRV", ano: "2017", cor: "Preta" }),
  "toyota-hilux-2016-preto.jpg");
// a reestilização de 2021 mudou grade e faróis: sem figura até ter a imagem certa
confere("Hilux 2023 → frente 2021+ (onda 2)", f({ marca: "Toyota", modelo: "HILUX 2.8 DIESEL", ano: "2023", cor: "Branca" }), "toyota-hilux-2021-branco.jpg");
// a geração 2005-2015 continua valendo para os anos dela
confere("Hilux 2014 continua na frente antiga", f({ marca: "Toyota", modelo: "HILUX CD4X4 SRV", ano: "2014/2015", cor: "Branco" }),
  "toyota-hilux-2013-branco.jpg");
confere("Uno novo 2012 → figura do Novo Uno, não do Mille", f({ marca: "Fiat", modelo: "UNO VIVACE", ano: "2012", cor: "Branca" }), "fiat-uno-novo-2010-branco.jpg");

// --- Chevrolet da folha de 29/11/2026
confere("Onix 2018 vermelho", f({ marca: "Chevrolet", modelo: "ONIX LT", ano: "2018", cor: "Vermelha" }), "chevrolet-onix-2012-vermelho.jpg");
confere("Onix 2021: figura da geração nova (onda 1 do Codex)", f({ marca: "Chevrolet", modelo: "ONIX", ano: "2021", cor: "Branca" }), "chevrolet-onix-2020-branco.jpg");
confere("S10 DD4 2019 → cabine dupla", f({ marca: "Chevrolet", modelo: "S10 LS DD4", ano: "2019", cor: "Azul" }), "chevrolet-s10-2017-cd-azul.jpg");
confere("S10 DS4 2019 → cabine simples", f({ marca: "Chevrolet", modelo: "S10 LS DS4", ano: "2019", cor: "Branca" }), "chevrolet-s10-2017-branco.jpg");
confere("S10 2007 velha", f({ marca: "Chevrolet", modelo: "S10 CD", ano: "2007", cor: "Prata" }), "chevrolet-s10-1995-prata.jpg");
confere("Celta 2008 → facelift 2007-2011 (onda 3)", f({ marca: "Chevrolet", modelo: "CELTA", ano: "2008", cor: "Prata" }), "chevrolet-celta-2007-prata.jpg");
confere("Cruze sedã não ganha o hatch vermelho", f({ marca: "Chevrolet", modelo: "CRUZE LT NB", ano: "2014", cor: "Vermelha" }), "chevrolet-cruze-2012-branco.jpg");
confere("Cruze Sport6 vermelho", f({ marca: "Chevrolet", modelo: "CRUZE SPORT6 LT", ano: "2014", cor: "Vermelha" }), "chevrolet-cruze-sport-2011-vermelho.jpg");

// --- cor: exata primeiro; sem a exata, branco; grafite conta como cinza
confere("Fox 2012 preto", f({ marca: "Volkswagen", modelo: "FOX 1.0 GII", ano: "2012", cor: "Preta" }), "volkswagen-fox-2011-preto.jpg");
confere("Fox 2012 grafite → cinza", f({ marca: "Volkswagen", modelo: "FOX 1.0 GII", ano: "2012", cor: "Grafite" }), "volkswagen-fox-2011-cinza.jpg");
confere("Cruze 2014 vermelho → branco (cor sem figura)", f({ marca: "Chevrolet", modelo: "CRUZE LT NB", ano: "2014", cor: "Vermelha" }), "chevrolet-cruze-2012-branco.jpg");

// --- quem não está no catálogo fica sem figura (sem silhueta: decisão do Danilo)
confere("Amarok 2012 pré-facelift cinza (onda 2)", f({ marca: "Volkswagen", modelo: "AMAROK CD 4X4 TREND", ano: "2011/2012", cor: "Cinza" }), "volkswagen-amarok-2010-cinza.jpg");
confere("CrossFox não ganha figura do Fox", f({ marca: "Volkswagen", modelo: "CROSSFOX", ano: "2012", cor: "Laranja" }), "");
confere("sem veículo", figuraDoCarro(null), "");

// --- todo arquivo da lista existe na pasta, e nada órfão
const pasta = join(dirname(fileURLToPath(import.meta.url)), "..", "catalogo", "veiculos");
const noDisco = new Set(readdirSync(pasta));
for (const fig of FIGURAS) if (!noDisco.has(fig.arq)) { erro++; console.log("ERRO arquivo da lista não existe:", fig.arq); }
for (const arq of noDisco) if (!FIGURAS.some(x => x.arq === arq)) { erro++; console.log("ERRO arquivo sem entrada na lista:", arq); }
confere("lista e pasta conferidas", true, true);

// --- programa do Windows (esquema app://): a figura vem do site, porque ela não existe nos arquivos locais
globalThis.location = { protocol: "app:" };
confere("programa do Windows busca do site", figuraDoCarro({ marca: "Fiat", modelo: "UNO MILLE FIRE FLEX", ano: "2006", cor: "Branca" }),
  "https://gestao.dtcarcentroautomotivo.com.br/catalogo/veiculos/fiat-uno-mille-branco.jpg");
delete globalThis.location;

// --- marca escrita de outro jeito no cadastro: a figura tem de aparecer do mesmo jeito.
// "Wolkswagem" é como quase toda a frota VW está gravada; antes disto nenhum VW recebia figura.
confere("Wolkswagem casa com volkswagen", f({ marca: "Wolkswagem", modelo: "FOX 1.0 GII", ano: "2014", cor: "Cinza" }),
  "volkswagen-fox-2011-cinza.jpg");
// sem a cor exata (não há Fox prata) continua valendo a regra de sempre: branco antes de prata
confere("Wolkswagem prata cai no branco", f({ marca: "Wolkswagem", modelo: "FOX 1.0 GII", ano: "2014", cor: "Prata" }),
  "volkswagen-fox-2011-branco.jpg");
confere("Volkswagen escrito certo continua casando", f({ marca: "Volkswagen", modelo: "FOX 1.0 GII", ano: "2013", cor: "Preto" }),
  "volkswagen-fox-2011-preto.jpg");
confere("VW no modelo casa", f({ marca: "", modelo: "VW/FOX 1.0 GII", ano: "2012", cor: "Branco" }),
  "volkswagen-fox-2011-branco.jpg");
confere("GM no modelo casa com chevrolet", f({ marca: "", modelo: "GM/CELTA 1.0L LT", ano: "2013", cor: "Prata" }),
  "chevrolet-celta-2012-prata.jpg");
confere("CHEV no modelo casa com chevrolet", f({ marca: "", modelo: "CHEV/ONIX 1.4MT LT", ano: "2013", cor: "Vermelho" }),
  "chevrolet-onix-2012-vermelho.jpg");
// a variante não pode inventar figura para carro de outra marca
confere("marca desconhecida continua sem figura", f({ marca: "Chery", modelo: "TIGGO 5X", ano: "2022", cor: "Branco" }), "");

console.log(erro ? `FALHOU: ${erro} erro(s), ${ok} ok` : `OK: ${ok} conferências`);
process.exit(erro ? 1 : 0);
