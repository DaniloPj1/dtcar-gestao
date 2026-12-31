/**
 * Pedaços comuns das telas do app: ícones, moldura (cabeçalho, abas, título, rodapé), cartão, quadro
 * e a busca do carro pela placa. Saíram do app/telas.js em 21/11/2026, quando ele passou de 2.100
 * linhas: as telas da oficina (telas.js) e as do carro (diag.js) usam os mesmos pedaços daqui.
 */
import { html, createContext, useState, useEffect, useRef, useContext } from "../js/lib.js";
import { useLayoutEffect } from "../vendor/preact-htm.js";
import { normPlaca, placaValida, exPlaca } from "../js/util.js";
import { consultarPlaca, paraFicha, anoFabMod } from "../js/placa.js";
import { figuraDoCarro } from "../js/carfig.js";

const Ctx = createContext(null);
const useApp = () => useContext(Ctx);

/* ---------------- ícones (os mesmos do protótipo) ---------------- */
const P = {
  orc: '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M9 11h6m-6 4h6"/>',
  os: '<path d="M14 6a5 5 0 0 0-6 6l-5 5a3 3 0 0 0 4 4l5-5a5 5 0 0 0 6-6l-3 3-4-4Z"/>',
  ag: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  oleo: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  peca: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  lua: '<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  seta: '<path d="M9 5l7 7-7 7"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.7 9.6a2.4 2.4 0 1 1 3.4 2.2c-.7.4-1.1.9-1.1 1.6M12 16.5h.01"/>',
  agl: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h3M8 17h6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  mais: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 4l12 8-12 8z"/>',
  exit: '<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  home: '<path d="m3 10 9-7 9 7v10H3ZM9 20v-7h6v7"/>',
  car: '<path d="M5 17h14M5 17v-6l2-5h10l2 5v6M5 17v2M19 17v2M8 13h.01M16 13h.01M5 11h14"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  check: '<path d="M5 12l5 5 10-11"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 10.8l7.6-3.6M8.2 13.2l7.6 3.6"/>',
  clip: '<path d="M9 4h6v3H9z"/><path d="M7 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1"/><path d="M8 12h8M8 16h5"/>',
  hist: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5M12 8v4l3 2"/>',
  meus: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  obd: '<rect x="4" y="7" width="16" height="10" rx="3"/><path d="M8 17v3M16 17v3M9 11h.01M12 11h.01M15 11h.01"/>',
  modulo: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  atuador: '<path d="M13 2L5 13h5l-1 9 8-11h-5l1-9z"/>',
  aprender: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  bico: '<path d="M10 3h4v5l2 3v6a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-6l2-3z"/><path d="M12 19v3M9.5 11h5"/>',
  zap: '<path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3z"/><path d="M9 8.5c0 3 2.5 5.5 5.5 6.5l1.5-1.5 2 1-.5 1.8c-4.5.6-9.4-4.3-8.8-8.8L10.5 7l1 2z"/>',
};
const Ic = ({ n, t = 24, sw = 2, classe = "" }) => html`<svg class=${"icone " + classe} width=${t} height=${t} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${sw} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0" dangerouslySetInnerHTML=${{ __html: P[n] }}></svg>`;

/* ---------------- botões do Início e barra de baixo (protótipo aprovado, App DTCar 2.0) ----------------
 * O `grupo` separa o Início em "Na oficina" e "No carro". As abas horizontais acabaram: a navegação é a barra de baixo
 * (Início, Agenda, Orçamentos, Serviço, Mais). Só as telas do diagnóstico mantêm uma tira fina entre elas. */
const GRUPOS = [
  { g: "oficina", t: "Na oficina" },
  { g: "diagnostico", t: "No carro" },
];
const TELAS = [
  { r: "entrada", g: "oficina", ic: "car", barra: "Entrada no pátio", sub: "Cadastra o carro e o dono; serviço de motor pede o termo", aba: "Entrada no pátio", titulo: "Entrada no pátio" },
  { r: "servico", g: "oficina", ic: "os", barra: "Iniciar serviço", sub: "Quem faz e o serviço. Sem registro, vira orçamento no sistema", aba: "Iniciar serviço", titulo: "Iniciar serviço" },
  { r: "meus", g: "oficina", ic: "meus", barra: "Meus serviços", aba: "Meus serviços", titulo: "Meus serviços" },
  { r: "oleo", g: "oficina", ic: "oleo", barra: "Óleo e filtros", aba: "Óleo e filtros", titulo: "Óleo e filtros" },
  { r: "orcamento", g: "oficina", ic: "orc", barra: "Orçamentos", aba: "Orçamentos", titulo: "Orçamento" },
  { r: "agendar", g: "oficina", ic: "ag", barra: "Agendar", aba: "Agendar", titulo: "Agendar serviço" },
  { r: "agenda", g: "oficina", ic: "agl", barra: "Agenda", aba: "Agenda", titulo: "Agenda" },
  { r: "historico", g: "oficina", ic: "hist", barra: "Histórico de serviços", aba: "Histórico de serviços", titulo: "Histórico de serviços" },
  { r: "osconsulta", g: "oficina", ic: "clip", barra: "Consultar O.S.", aba: "Consultar O.S.", titulo: "Consultar O.S." },
  { r: "obd", g: "diagnostico", ic: "obd", barra: "Ler o carro (OBD)", sub: "Falhas, dados ao vivo, módulos, atuadores, bico", aba: "Ler o carro", titulo: "Ler o carro (OBD)" },
  { r: "modulos", g: "diagnostico", ic: "modulo", barra: "Módulos do carro", aba: "Módulos", titulo: "Módulos do carro" },
  { r: "atuadores", g: "diagnostico", ic: "atuador", barra: "Atuadores", aba: "Atuadores", titulo: "Teste de atuador" },
  { r: "aprendizados", g: "diagnostico", ic: "aprender", barra: "Aprendizados", aba: "Aprendizados", titulo: "Aprendizados e calibrações" },
  { r: "bico", g: "diagnostico", ic: "bico", barra: "Programar bico", aba: "Programar bico", titulo: "Programar bico" },
];
const TITULOS_EXTRA = { mais: "Mais", ajuda: "Mais" };
const grupoDa = r => (TELAS.find(t => t.r === r) || {}).g || "oficina";
// "ajuda" continua valendo (links antigos): ela abre o Mais
const ROTAS_RE = /^#\/(inicio|ajuda|mais|entrada|servico|oleo|orcamento|agendar|agenda|historico|meus|osconsulta|obd|modulos|atuadores|aprendizados|bico)$/;
const ir = r => { location.hash = "#/" + r; };
const rotaAtual = () => { const m = /^#\/([a-z]+)/.exec(location.hash || ""); return m ? m[1] : "inicio"; };
/** o lugar da barra de baixo que acende em cada tela */
const LUGAR = { inicio: "inicio", entrada: "inicio", agenda: "agenda", agendar: "agenda", orcamento: "orcamento", servico: "servico" };
/** o botão Voltar do cabeçalho faz o mesmo que o Voltar do celular (quem registra é o telas.js) */
let fnVoltar = () => ir("inicio");
export const definirVoltar = f => { fnVoltar = f; };

/* ---------------- pedaços comuns ---------------- */
/* ---------------- artes e foto do carro (visual "Oficina de Precisão") ----------------
 * As artes ficam em app/arte/. As que ainda não foram desenhadas usam a mais próxima que existe: quando o arquivo
 * definitivo chegar, é só colocá-lo na pasta e trocar o nome aqui. */
const ARTES = {
  "entrada-patio": "entrada-patio", "iniciar-servico": "iniciar-servico", orcamentos: "orcamentos", "meus-servicos": "conjunto-mecanico",
  agenda: "iniciar-servico", "oleo-filtros": "oleo-filtros", historico: "orcamentos", "consultar-os": "orcamentos",
  scanner: "diagnostico-profissional", "adaptador-obd": "adaptador-obd", "tomada-obd": "tomada-obd", falhas: "motor",
  atuadores: "bico-injetor", aprendizados: "modulo-ecu", "bico-injetor": "bico-injetor", "modulo-ecu": "modulo-ecu",
  "assinatura-oficina": "assinatura-oficina", "conjunto-mecanico": "conjunto-mecanico", "chave-carro": "assinatura-oficina",
  "fora-horario": "assinatura-oficina",
  freios: "freios", "suspensao-dianteira": "suspensao-dianteira", "suspensao-traseira": "suspensao-traseira", direcao: "direcao",
  motor: "motor", transmissao: "transmissao", "pastilhas-freio": "pastilhas-freio", "discos-freio": "discos-freio",
  "sapatas-freio": "sapatas-freio", "tambor-freio": "tambor-freio", "cilindro-roda": "cilindro-roda",
};
const arte = n => "arte/" + (ARTES[n] || n) + ".webp";
/** foto do carro (js/carfig.js, catalogo/veiculos): só quando há figura do modelo, ano e cor. Sem figura, nada aparece (sem carro genérico). */
function fotoDe(v) { if (!v) return ""; const f = figuraDoCarro({ ...v, ano: v.ano || anoFabMod(v.ano_fab, v.ano_mod) || "" }); return !f ? "" : /^https?:/.test(f) ? f : "../" + f; }
function Foto({ v, classe }) {
  const src = fotoDe(v), [quebrou, setQuebrou] = useState("");
  if (!src || quebrou === src) return null;
  return html`<img class=${classe} src=${src} alt=${nomeVeic(v)} loading="lazy" onError=${() => setQuebrou(src)} />`;
}
const PlacaMini = ({ p }) => html`<span class="placa-mini pl">${exPlaca(p)}</span>`;
/** faixa de cima da tela, com a arte da função */
function Heroi({ sobre, titulo, sub, nome, classe = "heroi-compacto" }) {
  return html`<section class=${"heroi " + classe}><div class="heroi-texto"><span class="sobretitulo">${sobre}</span><h2>${titulo}</h2>${sub ? html`<p>${sub}</p>` : null}</div>
    <img class="heroi-arte" src=${arte(nome)} alt="" /></section>`;
}
const HEROIS = {
  entrada: { sobre: "Pátio", titulo: "Entrada no pátio", sub: "Cadastra o carro e o dono.", nome: "entrada-patio" },
  servico: { sobre: "Serviço", titulo: "Qual carro vai mexer?", nome: "iniciar-servico" },
  meus: { sobre: "Oficina", titulo: "Meus serviços", sub: "Por quinzena.", nome: "meus-servicos" },
  orcamento: { sobre: "Orçamento", titulo: "Novo pedido", sub: "Sem preço: os valores são lançados no sistema.", nome: "orcamentos" },
  agendar: { sobre: "Agenda", titulo: "Agendar serviço", sub: "Marcar um carro.", nome: "agenda" },
  agenda: { sobre: "Agenda", titulo: "Carros agendados", nome: "agenda" },
  oleo: { sobre: "Consulta", titulo: "Óleo e filtros", sub: "Óleo do motor e filtros do carro.", nome: "oleo-filtros" },
  historico: { sobre: "Consulta", titulo: "Histórico", sub: "O que já foi feito no carro.", nome: "historico" },
  osconsulta: { sobre: "Consulta", titulo: "Consultar O.S.", sub: "Pela placa ou pelo número.", nome: "consultar-os" },
  obd: { sobre: "Diagnóstico", titulo: "Ler o carro", sub: "Falhas, dados ao vivo e módulos.", nome: "adaptador-obd", classe: "heroi-compacto heroi-grafite" },
  modulos: { sobre: "Diagnóstico", titulo: "Módulos", sub: "O carro inteiro, por módulo.", nome: "modulo-ecu" },
  atuadores: { sobre: "Diagnóstico", titulo: "Atuadores", sub: "Aciona uma saída do módulo.", nome: "atuadores" },
  aprendizados: { sobre: "Diagnóstico", titulo: "Aprendizados", sub: "Rotinas e calibrações.", nome: "aprendizados" },
  bico: { sobre: "Diagnóstico", titulo: "Programar bico", sub: "Código do bico recodificado.", nome: "bico-injetor" },
};
/** sol/lua: o toque é tratado no app.js (data-acao="tema"), que guarda a escolha no aparelho */
const BotaoTema = () => html`<button type="button" class="icone-btn ib tema" data-acao="tema" aria-label="Alternar entre tema claro e escuro"><${Ic} n="lua" t=${24} sw=${1.8} classe="tema-lua" /><${Ic} n="sol" t=${24} sw=${1.8} classe="tema-sol" /></button>`;
const Marca = () => html`<span class="marca"><img class="marca-clara" src="../icons/logo-preto.png" alt="DTCar Centro Automotivo" /><img class="marca-escura" src="../icons/logo-branco.png" alt="DTCar Centro Automotivo" /></span>`;

/* ---------------- pedaços comuns ---------------- */
/** cabeçalho: no Início a logo; nas outras telas, Voltar + título. Sempre com o sol/lua e a ajuda */
function Cabecalho({ inicio, titulo, ajuda }) {
  const { sair } = useApp();
  return html`<header class=${"cab topo" + (inicio ? " topo-marca" : "")}>${inicio
    ? html`<${Marca} />`
    : html`<button type="button" class="icone-btn ib" aria-label="Voltar" onClick=${() => fnVoltar()}><${Ic} n="back" t=${26} /></button><h1 class="titulo"><b>${titulo}</b></h1>`}
    <span class="topo-acoes"><${BotaoTema} />
    ${ajuda ? html`<button type="button" class="icone-btn ib ajuda" aria-label="Ajuda desta tela" onClick=${ajuda}><${Ic} n="help" t=${24} sw=${1.8} /></button>` : null}
    ${inicio ? html`<button type="button" class="icone-btn ib sair" aria-label="Sair" onClick=${sair}><${Ic} n="exit" t=${24} sw=${1.8} /></button>` : null}</span></header>`;
}
/** tira fina entre as telas do diagnóstico (as demais telas navegam pela barra de baixo) */
function Abas({ ativa }) {
  const { telas } = useApp();
  if (grupoDa(ativa) !== "diagnostico") return null;
  const minhas = TELAS.filter(t => t.g === "diagnostico" && telas.includes(t.r));
  if (minhas.length < 2) return null;
  return html`<nav class="abas" aria-label="Telas do carro">${minhas.map(t => html`<a key=${t.r} href=${"#/" + t.r} aria-current=${t.r === ativa ? "page" : undefined}>${t.aba}</a>`)}</nav>`;
}
const Cartao = ({ titulo, children, id }) => html`<section class="cartao" id=${id}><h2>${titulo}</h2><div>${children}</div></section>`;
const KV = ({ a, b, p }) => html`<div class="kv"><span>${a}:</span><i></i><b class=${p ? "p" : ""}>${b}</b></div>`;
function Campo({ id, rotulo, children }) { return html`<div class="campo"><label for=${id}>${rotulo}</label>${children}</div>`; }
/** barra de baixo com 5 lugares; a ação fixa da tela fica logo acima dela */
function Rodape({ tela, acao }) {
  const { telas, avisos, indicacoes } = useApp();
  const ref = useRef(null);
  useEffect(() => { const el = ref.current; if (!el) return; const mede = () => document.documentElement.style.setProperty("--rodape-h", el.offsetHeight + "px"); mede();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(mede) : null; if (ro) ro.observe(el); return () => { if (ro) ro.disconnect(); }; }, []);
  const ativo = LUGAR[tela] || "mais";
  const lugares = [["inicio", "home", "Início", 0], ["agenda", "agl", "Agenda", 0], ["orcamento", "orc", "Orçamentos", avisos.length], ["servico", "os", "Serviço", indicacoes.length], ["mais", "mais", "Mais", 0]]
    .filter(([r]) => r === "inicio" || r === "mais" || telas.includes(r));
  return html`<div class="rodape" ref=${ref}>${acao || null}
    <nav class="nav nav-inferior" aria-label="Navegação">${lugares.map(([r, i, t, n]) => html`<a key=${r} class=${"nav-item" + (r === "orcamento" ? " nav-longo" : "")} href=${"#/" + r} aria-current=${ativo === r ? "page" : undefined}><span class="nav-simbolo"><${Ic} n=${i} t=${24} sw=${1.8} />${n ? html`<span class="bol" aria-label=${n + " aviso(s)"}><span class="sr-only">${n}</span></span>` : null}</span>${t}</a>`)}</nav></div>`;
}
function Quadro({ titulo, onFechar, children }) {
  // registrado antes de a tela ser pintada: o botão Voltar do celular já encontra o quadro aberto
  useLayoutEffect(() => { const k = e => e.key === "Escape" && onFechar(); document.addEventListener("keydown", k); quadros.push(onFechar); return () => { document.removeEventListener("keydown", k); const i = quadros.indexOf(onFechar); if (i >= 0) quadros.splice(i, 1); }; }, []);
  return html`<div class="fundo-quadro" onClick=${e => { if (e.target === e.currentTarget) onFechar(); }}><section class="quadro" role="dialog" aria-modal="true" aria-label=${titulo}><h2>${titulo}</h2>${children}</section></div>`;
}
/** nome do carro para as telas */
const nomeVeic = v => [v.marca, v.modelo].filter(Boolean).join(" ");

/* ---------------- veículo: busca pela placa (um lugar só para todas as telas) ----------------
 * Regra do Danilo: placa do cadastro usa o cadastro (sem custo); placa nova consulta a função "placa" (básica), que guarda a cópia
 * no banco da DTCar. A placa vale só na tela em que foi digitada: sair da tela limpa (pedido do Danilo, 16/11/2026). */
/** Placa buscada no Início fica guardada (sessionStorage) até uma nova busca ou "limpar": sair da tela e voltar mostra o mesmo carro
 *  (pedido do Danilo, 16/11/2026 à noite). As outras telas continuam sem memória: a placa vale só ali. */
const CH_PLACA_INICIO = "dtcar-app-placa-inicio";
const lerPlacaGuardada = () => { try { const v = JSON.parse(sessionStorage.getItem(CH_PLACA_INICIO) || "null"); return v && v.veic ? v : { texto: "" }; } catch (e) { return { texto: "" }; } };
// guarda o carro e, do dono, só id/nome/telefone (não a ficha inteira)
const guardarPlaca = p => { try { if (p && p.veic) { const c = p.veic.cliente; sessionStorage.setItem(CH_PLACA_INICIO, JSON.stringify({ texto: p.texto, veic: { ...p.veic, cliente: c ? { id: c.id, nome: c.nome, telefone: c.telefone || "" } : null } })); } else sessionStorage.removeItem(CH_PLACA_INICIO); } catch (e) { /* sem espaço */ } };
export const limparPlacaGuardada = () => guardarPlaca(null);
// A PLACA DO CARRO EM DIAGNÓSTICO (pedido do Danilo, 21/11/2026): puxou a placa uma vez, ela vale em
// todas as telas do carro (ler, módulos, atuadores, aprendizados, bico) até trocar de placa ou tirar o
// adaptador — não se pede de novo a cada tela. Fica só na memória do app: fechar o app esquece.
let placaDoCarro = { texto: "" };
const ouvintesPlaca = new Set();
const mudarPlacaDoCarro = p => { placaDoCarro = p && p.veic ? p : { texto: "" }; for (const f of [...ouvintesPlaca]) { try { f(placaDoCarro); } catch (e) { /* tela saiu */ } } };
export const esquecerPlacaDoCarro = () => mudarPlacaDoCarro(null);
/** "Levar o carro": o botão do Início com uma placa buscada leva o carro junto para a tela que abre (só uma vez, só para aquela tela) */
const CH_LEVAR = "dtcar-app-levar";
const levarCarro = r => { try { if (lerPlacaGuardada().veic) sessionStorage.setItem(CH_LEVAR, r); } catch (e) { /* nada */ } ir(r); };
function pegarCarroLevado() {
  try { const r = sessionStorage.getItem(CH_LEVAR); if (r && r === rotaAtual()) { sessionStorage.removeItem(CH_LEVAR); const g = lerPlacaGuardada(); if (g.veic) return g; } } catch (e) { /* nada */ }
  return { texto: "" };
}
function usarPlaca(guardar = false) {
  const { dados } = useApp();
  const doCarro = guardar === "carro";
  const [placa, setPlacaBruto] = useState(() => doCarro ? placaDoCarro : guardar ? lerPlacaGuardada() : pegarCarroLevado());
  useEffect(() => {
    if (!doCarro) return undefined;
    const f = p => setPlacaBruto(atual => (atual.veic || p.veic ? p : atual));   // não apaga o que a pessoa está digitando
    ouvintesPlaca.add(f); return () => ouvintesPlaca.delete(f);
  }, []);
  const setPlaca = p => { setPlacaBruto(p); if (doCarro) { if (p && p.veic) mudarPlacaDoCarro(p); else if (!p || !p.texto) mudarPlacaDoCarro(null); } else if (guardar) guardarPlaca(p); };
  const buscar = async (texto) => {
    const p = normPlaca(texto);
    if (!placaValida(p)) { setPlaca({ texto, erro: "Digite a placa inteira (ABC1234 ou ABC1D23)." }); return null; }
    const cad = dados.veiculos.find(v => v.placa === p);
    if (cad) {
      const cli = dados.clientes.find(c => c.id === cad.cliente_id) || null;
      const v = { placa: p, id: cad.id, marca: cad.marca || "", modelo: cad.modelo || "", ano: cad.ano || anoFabMod(cad.ano_fab, cad.ano_mod) || "", cor: cad.cor || "", motor: cad.motor || "", combustivel: cad.combustivel || "", km_atual: cad.km_atual, cliente: cli, origem: "cadastro" };
      setPlaca({ texto: p, veic: v }); return v;
    }
    setPlaca({ texto: p, buscando: true });
    const r = await consultarPlaca(p, "basico", { manual: true });
    if (r.ok && r.encontrado) {
      const d = r.dados || {}, f = paraFicha(d);
      const v = { placa: p, id: null, marca: f.marca, modelo: f.modelo, ano: anoFabMod(f.ano_fab, f.ano_mod), ano_fab: f.ano_fab, ano_mod: f.ano_mod, cor: f.cor, motor: f.motor, combustivel: f.combustivel, chassi: f.chassi, renavam: f.renavam, cliente: null, origem: r.origem === "api" ? "api" : "copia" };
      setPlaca({ texto: p, veic: v }); return v;
    }
    setPlaca({ texto: p, naoAchou: true, motivo: r.ok ? "Placa não encontrada na consulta." : r.semRede ? "Sem internet para consultar a placa." : r.sem_saldo ? "Sem saldo no API Placas." : r.desligada ? "Consulta de placa desligada." : (r.erro || "A consulta não respondeu.") });
    return null;
  };
  const limpar = () => setPlaca({ texto: "" });
  const usar = v => setPlaca({ texto: v.placa, veic: v });
  return { placa, buscar, limpar, usar, veic: placa.veic || null };
}
const FaixaPlaca = () => html`<span class="placa-faixa" aria-hidden="true">BRASIL<span class="placa-bandeira"></span></span>`;
/** placa só para mostrar (carro achado) */
const PlacaGrande = ({ p }) => html`<span class="placa" role="img" aria-label=${"Placa " + exPlaca(p)}><${FaixaPlaca} /><span class="placa-corpo" aria-hidden="true"><span class="placa-br">BR</span><span class="placa-numero">${exPlaca(p)}</span></span></span>`;
const CabecaPlaca = ({ titulo }) => html`<div class="cartao-cabeca"><h2>${titulo}</h2><img class="arte-placa" src=${arte("chave-carro")} alt="" /></div>`;
/** Placa Mercosul: a entrada do Início. Sete caracteres já buscam sozinhos (a lupa busca na hora). */
function PlacaMercosul({ id = "ini-placa", valor, onMuda, onBuscar, rodape, limpar }) {
  const campo = useRef(null);
  return html`<section class="busca-placa"><${CabecaPlaca} titulo="Placa do carro" />
    <div class="placa-conjunto"><label class="placa"><${FaixaPlaca} /><span class="placa-corpo"><span class="placa-br" aria-hidden="true">BR</span>
      <input id=${id} ref=${campo} class="placa-input" type="text" placeholder="ABC1D23" aria-label="Placa" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false" value=${valor}
        onInput=${e => { const x = e.target.value.toUpperCase(); onMuda(x); if (normPlaca(x).length === 7) onBuscar(x); }} onKeyDown=${e => { if (e.key === "Enter") onBuscar(e.target.value); }} /></span></label>
      <button type="button" class="icone-btn elevado" aria-label="Buscar pela placa" onClick=${() => onBuscar(campo.current ? campo.current.value : valor)}><${Ic} n="search" t=${24} /></button></div>
    <div class="pe nota"><span role="status">${rodape}</span>${limpar ? html`<button type="button" class="botao botao-texto" aria-label="Limpar a placa" onClick=${limpar}>Limpar</button>` : null}</div></section>`;
}
/** Tira do carro: placa em quadro, modelo e dono; a lixeira troca o carro */
function TiraCarro({ v, onTrocar, sub }) {
  return html`<div class="carro faixa-carro" id="veic"><${Foto} v=${v} classe="mini-carro" /><div class="d pilha-curta crescer"><${PlacaMini} p=${v.placa} /><b>${nomeVeic(v) || "Carro sem modelo"}</b><span class="nota">${sub || [v.cliente ? v.cliente.nome : "", v.ano].filter(Boolean).join(" · ") || "Sem dono no cadastro"}</span></div>
    ${onTrocar ? html`<button type="button" class="botao botao-texto" aria-label="Trocar o carro" onClick=${onTrocar}>Trocar carro</button>` : null}</div>`;
}
/** Busca da placa nas telas de dentro: com o carro achado, vira a tira do carro; sem ele, oferece o carro do Início ("Usar este") e o campo da placa */
function BuscaPlaca({ id, titulo = "Placa do carro", pl, obrigatoria = true, modelo = false }) {
  const { placa, buscar, limpar, usar } = pl;
  const [t, setT] = useState(placa.texto || "");
  useEffect(() => { setT(placa.texto || ""); }, [placa.texto]);
  // a busca lê o valor direto do campo: Enter logo depois de digitar não pode pegar o texto antigo (corrida de estado)
  const campo = useRef(null);
  const buscarAgora = () => buscar(campo.current ? campo.current.value : t);
  const v = placa.veic;
  if (v) return html`<${TiraCarro} v=${v} onTrocar=${limpar} />`;
  const doInicio = lerPlacaGuardada().veic;
  const linha = placa.buscando ? html`<div class="achou buscando" role="status">Consultando a placa…</div>`
    : placa.naoAchou ? html`<div class="achou nao" role="status">${placa.motivo}${modelo ? " Digite o modelo abaixo." : ""}</div>`
    : placa.erro ? html`<div class="achou nao" role="status">${placa.erro}</div>` : null;
  return html`${doInicio ? html`<div class="carro faixa-carro suave" id="carro-inicio"><${Foto} v=${doInicio} classe="mini-carro" /><div class="d pilha-curta crescer"><span class="sobretitulo">Carro do Início</span><${PlacaMini} p=${doInicio.placa} /><b>${nomeVeic(doInicio) || "Carro"}</b></div><button type="button" class="usar botao botao-secundario" onClick=${() => usar(doInicio)}>Usar este</button></div>` : null}
    <section class="busca-placa"><${CabecaPlaca} titulo=${doInicio ? "Ou outra placa" : titulo} />${linha}
    <div class="placa-conjunto"><label class="placa"><${FaixaPlaca} /><span class="placa-corpo"><span class="placa-br" aria-hidden="true">BR</span>
      <input id=${id} ref=${campo} class="placa-input placa-campo" aria-label="Placa" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" placeholder="ABC1D23" value=${t}
        onInput=${e => setT(e.target.value)} onKeyDown=${e => { if (e.key === "Enter") buscarAgora(); }} onBlur=${e => { const x = e.target.value; if (normPlaca(x).length === 7 && normPlaca(x) !== placa.texto && !placa.buscando) buscar(x); }} /></span></label>
      <button type="button" class="btn-busca icone-btn elevado" aria-label="Buscar pela placa" onClick=${buscarAgora}><${Ic} n="search" t=${24} /></button></div>
    ${obrigatoria ? null : html`<p class="nota">Sem placa dá para seguir pelo modelo do carro.</p>`}</section>`;
}
/** a tira do carro agora é desenhada pela BuscaPlaca */
function Veiculo() { return null; }
/** quando a placa não está em lugar nenhum: modelo e ano à mão */
function ModeloAMao({ valor, onMuda }) {
  return html`<${Cartao} titulo="Carro"><div class="grade-cep" style="grid-template-columns:minmax(0,1fr) 110px">
    <${Campo} id="mm-modelo" rotulo="Modelo do carro"><input id="mm-modelo" class="inp" autocomplete="off" placeholder="Ex.: onix 1.0, hilux 2.8" value=${valor.modelo} onInput=${e => onMuda({ ...valor, modelo: e.target.value })} /></${Campo}>
    <${Campo} id="mm-ano" rotulo="Ano"><input id="mm-ano" class="inp livre" inputmode="numeric" maxlength="4" placeholder="Opcional" value=${valor.ano} onInput=${e => onMuda({ ...valor, ano: e.target.value.replace(/\D/g, "").slice(0, 4) })} /></${Campo}></div></${Cartao}>`;
}

/* ---------------- INÍCIO ---------------- */
function SairBotao() { const { sair } = useApp(); return html`<button type="button" class="sair" onClick=${sair}><${Ic} n="exit" t=${22} /> Sair</button>`; }

/* ---------------- moldura das telas de dentro ---------------- */
function Tela({ tela, acao, children, ajuda, heroi = true }) {
  const [aj, setAj] = useState(false);
  const t = TELAS.find(x => x.r === tela);
  const h = heroi && HEROIS[tela];
  return html`<div class="app"><${Cabecalho} titulo=${t ? t.titulo : TITULOS_EXTRA[tela] || ""} ajuda=${ajuda ? () => setAj(true) : null} />
    <main class=${"folha tela-" + tela}><${Abas} ativa=${tela} />${h ? html`<${Heroi} ...${h} />` : null}${children}</main>
    <${Rodape} tela=${tela} acao=${acao} />
    ${aj ? html`<${Quadro} titulo="Como usar" onFechar=${() => setAj(false)}><p>${ajuda}</p><button type="button" class="btn-acao" onClick=${() => setAj(false)}>Entendi</button></${Quadro}>` : null}</div>`;
}
// quadros abertos (lista de peças, cliente, confirmação): o botão Voltar do celular fecha o de cima antes de trocar de tela
const quadros = [];
function usarPasso(ativo, desfazer) {
  useLayoutEffect(() => { if (!ativo) return; const f = () => desfazer(); quadros.push(f); return () => { const i = quadros.indexOf(f); if (i >= 0) quadros.splice(i, 1); }; }, [ativo]);
}

export { arte, Foto, fotoDe, PlacaMini, PlacaGrande, Heroi, BotaoTema, Marca, usarPasso, Ctx, useApp, P, Ic, GRUPOS, TELAS, grupoDa, ROTAS_RE, ir, rotaAtual, Cabecalho, Abas, Cartao, KV, Campo, Rodape, Quadro, nomeVeic, usarPlaca, BuscaPlaca, PlacaMercosul, TiraCarro, Veiculo, ModeloAMao, SairBotao, Tela, quadros, levarCarro, lerPlacaGuardada };
