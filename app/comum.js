/**
 * Pedaços comuns das telas do app: ícones, moldura (cabeçalho, abas, título, rodapé), cartão, quadro
 * e a busca do carro pela placa. Saíram do app/telas.js em 21/11/2026, quando ele passou de 2.100
 * linhas: as telas da oficina (telas.js) e as do carro (diag.js) usam os mesmos pedaços daqui.
 */
import { html, createContext, useState, useEffect, useRef, useContext } from "../js/lib.js";
import { useLayoutEffect } from "../vendor/preact-htm.js";
import { normPlaca, placaValida, exPlaca } from "../js/util.js";
import { consultarPlaca, paraFicha, anoFabMod } from "../js/placa.js";

const Ctx = createContext(null);
const useApp = () => useContext(Ctx);

/* ---------------- ícones (os mesmos do protótipo) ---------------- */
const P = {
  orc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 12v5M9.5 14.5h5"/>',
  os: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
  ag: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  oleo: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  peca: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.7 9.6a2.4 2.4 0 1 1 3.4 2.2c-.7.4-1.1.9-1.1 1.6M12 16.5h.01"/>',
  agl: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h3M8 17h6"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  mais: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 4l12 8-12 8z"/>',
  exit: '<path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  home: '<path d="M4 11l8-7 8 7M6 10v9h12v-9M10 19v-5h4v5"/>',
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
const Ic = ({ n, t = 24, sw = 2 }) => html`<svg width=${t} height=${t} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${sw} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex-shrink:0" dangerouslySetInnerHTML=${{ __html: P[n] }}></svg>`;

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
/** cabeçalho fino: no Início a logo e quem está logado; nas outras telas, Voltar + título + ajuda */
function Cabecalho({ inicio, titulo, ajuda, perfil }) {
  const { sair } = useApp();
  const papel = perfil ? { admin: "Administrador", consultor: "Consultor", mecanico: "Mecânico" }[perfil.papel] || "" : "";
  return html`<header class="cab">${inicio
    ? html`<img src="../icons/logo-branco-sm.png" alt="DTCar Centro Automotivo" /><div class="quem">${perfil ? html`<b>${perfil.nome.split(" ")[0]}</b>${papel}` : null}</div>`
    : html`<button type="button" class="ib" aria-label="Voltar" onClick=${() => fnVoltar()}><${Ic} n="back" t=${26} /></button><div class="titulo"><b>${titulo}</b></div>`}
    ${ajuda ? html`<button type="button" class="ib ajuda" aria-label="Ajuda desta tela" onClick=${ajuda}><${Ic} n="help" t=${24} sw=${1.9} /></button>` : null}
    ${inicio ? html`<button type="button" class="ib sair" aria-label="Sair" onClick=${sair}><${Ic} n="exit" t=${24} sw=${1.9} /></button>` : null}</header>`;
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
    <nav class="nav" aria-label="Navegação">${lugares.map(([r, i, t, n]) => html`<a key=${r} href=${"#/" + r} aria-current=${ativo === r ? "page" : undefined}><${Ic} n=${i} t=${22} sw=${1.9} />${t}${n ? html`<span class="bol" aria-label=${n + " aviso(s)"}>${n}</span>` : null}</a>`)}</nav></div>`;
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
/** Placa Mercosul: a entrada do Início. Sete caracteres já buscam sozinhos. */
function PlacaMercosul({ id = "ini-placa", valor, onMuda, onBuscar, rodape, limpar }) {
  return html`<div class="placa"><div class="molde"><div class="faixa"><span>BRASIL</span><span>BR</span></div>
    <input id=${id} type="text" placeholder="ABC1D23" aria-label="Placa" maxlength="8" autocapitalize="characters" autocomplete="off" value=${valor}
      onInput=${e => { const x = e.target.value.toUpperCase(); onMuda(x); if (normPlaca(x).length === 7) onBuscar(x); }} onKeyDown=${e => { if (e.key === "Enter") onBuscar(e.target.value); }} /></div>
    <div class="pe"><span>${rodape}</span>${limpar ? html`<button type="button" aria-label="Limpar a placa" onClick=${limpar}>Limpar</button>` : null}</div></div>`;
}
/** Tira do carro: placa em quadro, modelo e dono; a lixeira troca o carro */
function TiraCarro({ v, onTrocar, sub }) {
  return html`<div class="carro" id="veic"><span class="pl">${exPlaca(v.placa)}</span><div class="d"><b>${nomeVeic(v) || "Carro sem modelo"}</b><span>${sub || [v.cliente ? v.cliente.nome : "", v.ano].filter(Boolean).join(" · ") || "Sem dono no cadastro"}</span></div>
    ${onTrocar ? html`<button type="button" class="ib" aria-label="Trocar o carro" onClick=${onTrocar}><${Ic} n="trash" t=${20} /></button>` : null}</div>`;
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
  return html`${doInicio ? html`<div class="carro suave" id="carro-inicio"><span class="pl">${exPlaca(doInicio.placa)}</span><div class="d"><b>${nomeVeic(doInicio) || "Carro"}</b><span>Carro do Início</span></div><button type="button" class="usar" onClick=${() => usar(doInicio)}>Usar este</button></div>` : null}
    <${Cartao} titulo=${doInicio ? "Ou outra placa" : titulo}>${linha}
    <div class="linha"><input id=${id} ref=${campo} class="inp placa-campo" aria-label="Placa" autocomplete="off" autocapitalize="characters" maxlength="8" placeholder="ABC1D23" value=${t}
        onInput=${e => setT(e.target.value)} onKeyDown=${e => { if (e.key === "Enter") buscarAgora(); }} onBlur=${e => { const x = e.target.value; if (normPlaca(x).length === 7 && normPlaca(x) !== placa.texto && !placa.buscando) buscar(x); }} />
      <button type="button" class="btn-busca" aria-label="Buscar pela placa" onClick=${buscarAgora}><${Ic} n="search" t=${22} /></button></div>
    ${obrigatoria ? null : html`<div class="nota">Sem placa dá para seguir pelo modelo do carro.</div>`}</${Cartao}>`;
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
function Tela({ tela, acao, children, ajuda }) {
  const [aj, setAj] = useState(false);
  const t = TELAS.find(x => x.r === tela);
  return html`<div class="app"><${Cabecalho} titulo=${t ? t.titulo : TITULOS_EXTRA[tela] || ""} ajuda=${ajuda ? () => setAj(true) : null} />
    <main class="folha"><${Abas} ativa=${tela} />${children}</main>
    <${Rodape} tela=${tela} acao=${acao} />
    ${aj ? html`<${Quadro} titulo="Como usar" onFechar=${() => setAj(false)}><p>${ajuda}</p><button type="button" class="btn-acao" onClick=${() => setAj(false)}>Entendi</button></${Quadro}>` : null}</div>`;
}
// quadros abertos (lista de peças, cliente, confirmação): o botão Voltar do celular fecha o de cima antes de trocar de tela
const quadros = [];
function usarPasso(ativo, desfazer) {
  useLayoutEffect(() => { if (!ativo) return; const f = () => desfazer(); quadros.push(f); return () => { const i = quadros.indexOf(f); if (i >= 0) quadros.splice(i, 1); }; }, [ativo]);
}

export { usarPasso, Ctx, useApp, P, Ic, GRUPOS, TELAS, grupoDa, ROTAS_RE, ir, rotaAtual, Cabecalho, Abas, Cartao, KV, Campo, Rodape, Quadro, nomeVeic, usarPlaca, BuscaPlaca, PlacaMercosul, TiraCarro, Veiculo, ModeloAMao, SairBotao, Tela, quadros, levarCarro, lerPlacaGuardada };
