// Telas do app DTCar (celular), feitas a partir do protótipo aprovado pelo Danilo em 16/11/2026 (gen_proto.py / Design "App DTCar").
// Cada tela usa as MESMAS regras do sistema (js/api.js, js/placa.js, js/cpf.js, js/cep.js, js/catalogo.js, js/pecas.js), só com o
// desenho do app: cabeçalho azul, abas, título com ícone, cartões com faixa azul, campos grandes, rodapé com ação e Início/Ajuda.
// Regras do Danilo (16/11/2026): o app NÃO abre O.S. e NÃO lança item nem preço; o orçamento pelo app é um PEDIDO (o mecânico escreve o que é
// para orçar e envia; o Danilo monta o orçamento no sistema; a O.S. e o orçamento abertos aceitam "mais coisas a orçar"); a placa digitada vale
// só na tela em que foi digitada (sair da tela sem gravar limpa tudo); o botão Voltar do celular volta de tela em tela e só sai do app no Início;
// NENHUMA tela do sistema abre dentro do app: tudo (O.S., histórico, orçamento) é desenhado aqui, no leiaute do app, e sem preço para o mecânico.
import { html, render, useState, useEffect, useRef, useMemo } from "../js/lib.js";
import { useLayoutEffect } from "../vendor/preact-htm.js";
import { api } from "../js/api.js";
import { soDig, norm, normPlaca, exPlaca, fmtTel, fmtData, fmtKm, hojeISO, numOS, numORC, reais, fmtDoc, lsGet, lsSet, linkWhats } from "../js/util.js";
import { carregarCatalogo, pesquisar, pesquisarVeiculo, indiceEstoque, filtroParaMostrar, resumoOleo, periodoTexto, TIPOS_FILTRO, MARCAS_PRINCIPAIS } from "../js/catalogo.js";
import { carregarPecas, pecasDoVeiculo, filtrarPecas, agruparEquivalentes, conversaoDoItem, chaveDaPeca } from "../js/pecas.js";
import { copiaClienteDig } from "../js/clientedig.js";
import { pode, STATUS, situacaoOS, cfgCompleta } from "../js/regras.js";
import { ICONE_D, catalogoDoApp, nomeItemApp, opcoesPosicao } from "../js/appmecanico.js";
import { acessoApp, foraDoHorario, ehPrime } from "../js/appacesso.js";
import { MAIUSC } from "../js/maiusculas.js";
import { novoVocabulario, corrigirFrase } from "../js/corretor.js";
import { Ctx, useApp, Ic, GRUPOS, TELAS, ROTAS_RE, ir, rotaAtual, Cabecalho, Cartao, KV, Campo, Rodape, Quadro, nomeVeic, usarPlaca, BuscaPlaca, Veiculo, ModeloAMao, SairBotao, Tela, quadros, usarPasso, limparPlacaGuardada } from "./comum.js";
import { Obd, Modulos, Atuadores, Aprendizados, Bico } from "./diag.js";
export { limparPlacaGuardada };

const LS_VISTOS = "dtcar-app-avisos-vistos";   // ids dos orçamentos aprovados/recusados que a pessoa já viu (avisos do app)
const ABERTA = o => !["entregue", "cancelado", "recusado"].includes(o.status);   // O.S. em andamento (orçamento, execução ou aguardando pagamento)
const ORC_ABERTO = o => o.situacao === "elaboracao" || o.situacao === "enviado";
/** Regra do Danilo (17/11/2026): o mecânico só vê os orçamentos que ele mesmo abriu; administrador e consultor veem todos */
const ORC_MEU = (o, perfil) => perfil.papel !== "mecanico" || o.consultor_id === perfil.id || o.criado_por === perfil.id;
const etapaTexto = o => (situacaoOS(o) || STATUS[o.status] || {}).t || o.status;
const SIT_ORC = { elaboracao: "Em elaboração no sistema", enviado: "Enviado ao cliente", aprovado: "Aprovado · virou O.S.", recusado: "Recusado" };
function Inicio() {
  const { perfil, telas, dados, avisos, indicacoes, recarregarServicos } = useApp();
  const { placa, buscar, limpar } = usarPlaca(true);
  useEffect(() => { recarregarServicos(); }, []);   // ao voltar ao Início, atualiza serviços abertos e indicações (a bolinha)
  const [t, setT] = useState(placa.texto || "");
  const [ajuda, setAjuda] = useState(false), [osAberta, setOsAberta] = useState(null);
  const v = placa.veic;
  // consulta rápida da placa (pedido do Danilo, 16/11/2026): O.S. e orçamentos em aberto do carro e o histórico, tudo sem preço
  const ordens = useMemo(() => v ? ordensDoVeiculo(dados, v) : [], [dados.ordens, v]);
  const abertas = ordens.filter(ABERTA), fechadas = ordens.filter(o => !ABERTA(o));
  const orcs = useMemo(() => v ? (dados.orcamentos || []).filter(o => ORC_ABERTO(o) && ORC_MEU(o, perfil) && (o.veiculo_id && o.veiculo_id === v.id || normPlaca((o.veiculo || {}).placa) === v.placa)) : [], [dados.orcamentos, v]);
  const papel = { admin: "Administrador", consultor: "Consultor", mecanico: "Mecânico" }[perfil.papel] || "";
  return html`<div class="app">
    <header class="cab"><div class="cab-linha"><img src="../icons/logo-branco-sm.png" alt="DTCar Centro Automotivo" /><${SairBotao} /></div>
      <div class="cab-busca"><div class="rotulo">Placa<${Ic} n="down" t=${16} /></div>
        <div class="caixa"><input id="ini-placa" type="text" placeholder="Digite aqui a placa" aria-label="Placa" autocomplete="off" autocapitalize="characters" maxlength="8" value=${t} onInput=${e => setT(e.target.value)} onKeyDown=${e => { if (e.key === "Enter") buscar(e.target.value); }} />
          <button type="button" class="limpar" aria-label="Limpar" onClick=${() => { setT(""); limpar(); }}><${Ic} n="trash" t=${20} /></button>
          <button type="button" class="btn-busca" aria-label="Buscar placa" onClick=${() => buscar((document.getElementById("ini-placa") || {}).value || t)}><${Ic} n="search" t=${20} /></button></div>
        <button type="button" class="ajuda" aria-label="Ajuda" onClick=${() => setAjuda(true)}><${Ic} n="help" t=${30} sw=${1.7} /></button></div>
      <div class="cab-texto">${placa.buscando ? "Consultando a placa…" : placa.erro || placa.motivo || "Digite a placa para consultar o veículo. Toda placa buscada fica gravada no banco da DTCar."}</div></header>
    <main class="folha inicio">
      ${v ? html`<${Veiculo} v=${v} />
        <${Cartao} titulo="Situação do carro" id="ini-situacao">
          ${!abertas.length && !orcs.length ? html`<div class="nota">Nenhuma O.S. nem orçamento em aberto para esta placa.</div>` : null}
          ${abertas.map(o => html`<button type="button" key=${o.id} class="item-linha toque" onClick=${() => setOsAberta(o)}><span><b>${numOS(o.numero)}</b> · ${etapaTexto(o)}<br /><span class="nota">${fmtData((o.criado_em || "").slice(0, 10))}${o.mecanico_nome ? " · " + o.mecanico_nome : ""}${o.reclamacao ? " · " + String(o.reclamacao).slice(0, 60) : ""}</span></span><${Ic} n="down" t=${18} /></button>`)}
          ${orcs.map(o => html`<button type="button" key=${o.id} class="item-linha toque" onClick=${() => ir("orcamento")}><span><b>${numORC(o.numero)}</b> · ${SIT_ORC[o.situacao] || o.situacao}<br /><span class="nota">${fmtData((o.criado_em || "").slice(0, 10))} · ${String(o.reclamacao || "").split("\n")[0].slice(0, 60)}</span></span><${Ic} n="down" t=${18} /></button>`)}
          ${fechadas.length ? html`<div class="sec"><h3>Histórico de serviços</h3>${fechadas.slice(0, 5).map(o => html`<button type="button" key=${o.id} class="item-linha toque" onClick=${() => setOsAberta(o)}><span><b>${fmtData((o.criado_em || "").slice(0, 10))}</b>${o.km_entrada ? " · " + fmtKm(o.km_entrada) : ""}<br /><span class="nota">${numOS(o.numero)} · ${o.reclamacao ? String(o.reclamacao).slice(0, 70) : etapaTexto(o)}</span></span><${Ic} n="down" t=${18} /></button>`)}
            ${fechadas.length > 5 ? html`<button type="button" class="link" onClick=${() => ir("historico")}>Ver todo o histórico</button>` : null}</div>` : null}</${Cartao}>` : null}
      <div class="nota" style="padding:0 6px">Olá, <b>${perfil.nome.split(" ")[0]}</b> · ${papel}</div>
      ${GRUPOS.map(gr => {
        // Do carro, o Início mostra só LER O CARRO: Módulos, Atuadores, Aprendizados, Programar bico e
        // Parâmetros ficam DENTRO dele (botões Outros módulos e Serviços avançados) — pedido do Danilo, 21/11/2026.
        const botoes = TELAS.filter(b => b.g === gr.g && telas.includes(b.r) && (b.g !== "diagnostico" || b.r === "obd" || !telas.includes("obd")));
        if (!botoes.length) return null;
        return html`<div key=${gr.g} class="grupo">
          ${GRUPOS.filter(x => TELAS.some(b => b.g === x.g && telas.includes(b.r))).length > 1 ? html`<h3 class="grupo-t">${gr.t}</h3>` : null}
          ${botoes.map(b => html`<button type="button" key=${b.r} class=${"barra" + (b.r === "meus" ? " meu" : "")} onClick=${() => ir(b.r)}><span class="bola"><${Ic} n=${b.ic} t=${20} sw=${1.9} /></span><span>${b.barra}</span>${b.r === "orcamento" && avisos.length ? html`<span class="bolinha" aria-label=${avisos.length + " aviso(s)"}>${avisos.length}</span>` : b.r === "servico" && indicacoes.length ? html`<span class="bolinha" aria-label=${indicacoes.length + " indicação(ões)"}>${indicacoes.length}</span>` : b.r === "meus" && (dados.meusAbertos || []).length ? html`<span class="bolinha" aria-label=${(dados.meusAbertos || []).length + " serviço(s) em aberto"}>${(dados.meusAbertos || []).length}</span>` : null}</button>`)}
        </div>`;
      })}
      ${osAberta ? html`<${OSDetalhe} o=${osAberta} onFechar=${() => setOsAberta(null)} />` : null}
      ${!telas.length ? html`<div class="vazio">Nenhuma tela liberada para o seu login. Peça ao administrador (Sistema › Equipe).</div>` : null}
    </main>
    <${Rodape} tela="inicio" />
    ${ajuda ? html`<${Quadro} titulo="Como usar o Início" onFechar=${() => setAjuda(false)}>
      <p>Digite a placa e toque na lupa: aparecem as O.S. e os orçamentos em aberto do carro e o histórico de serviços (sem preço). Toque em uma O.S. para ver. Depois escolha o que fazer nos botões azuis: cada tela tem a própria busca de placa.</p>
      <p class="nota">Placa que está no cadastro não custa nada. Placa nova é consultada uma vez e fica gravada no banco da DTCar.</p>
      <button type="button" class="btn-acao" onClick=${() => setAjuda(false)}>Entendi</button></${Quadro}>` : null}
  </div>`;
}

/* ---------------- CLIENTE: busca no cadastro (nome, telefone, CPF ou placa) ---------------- */
function BuscaClienteQuadro({ onEscolha, onFechar }) {
  const { dados } = useApp(); const [q, setQ] = useState("");
  const n = norm(q), d = soDig(q), p = normPlaca(q);
  const res = n.length < 2 && d.length < 4 ? [] : dados.clientes.filter(x => norm(x.nome).includes(n) || (d.length >= 4 && (soDig(x.telefone).includes(d) || soDig(x.doc).includes(d)))
    || (p.length >= 5 && dados.veiculos.some(v => v.cliente_id === x.id && (v.placa || "").includes(p)))).slice(0, 8);
  return html`<${Quadro} titulo="Buscar cliente no cadastro" onFechar=${onFechar}>
    <input id="bc-q" class="inp livre" autocomplete="off" placeholder="Nome, telefone, CPF ou placa" value=${q} onInput=${e => setQ(e.target.value)} />
    <div class="lista-itens">${res.map(c => html`<button type="button" key=${c.id} class="item-linha" style="text-align:left;background:none;border:0;border-bottom:1px solid #d3d7dc;color:#16191d;font-weight:500;min-height:48px;justify-content:space-between" onClick=${() => onEscolha(c)}>
      <span><b style="font-size:14.5px">${c.nome}</b><br /><span class="nota">${c.telefone ? fmtTel(c.telefone) : "sem telefone"}${c.doc ? " · " + fmtDoc(c.doc) : ""}</span></span><${Ic} n="check" t=${18} /></button>`)}
      ${q && !res.length ? html`<div class="vazio">Nenhum cliente encontrado.</div>` : null}</div>
    <button type="button" class="link" onClick=${onFechar}>Fechar</button></${Quadro}>`;
}

/* ---------------- ORÇAMENTOS: pedido pelo app, abertos e avisos (regras do Danilo, 16/11/2026) ----------------
 * No app ninguém lança item nem preço. "+ Pedido de orçamento" = placa (ou nome do cliente) + o texto do que é para orçar → função "pedido" →
 * aparece no sistema como orçamento em elaboração, com aviso de novo pedido. Enquanto aberto, fica aqui em "Orçamentos abertos" e qualquer um da
 * equipe acrescenta mais coisas. Aprovado no sistema: quem pediu recebe o aviso aqui ("virou a O.S. nnnn"). */
const vistos = () => { const l = lsGet(LS_VISTOS, []); return Array.isArray(l) ? l : []; };
/* Item 2.6 da revisão (28/11/2026): "aviso lido não pode voltar a cada abertura do app". A lista de vistos fica no aparelho, e o
 * APK de teste é reinstalado do zero (apaga o aparelho): todos os orçamentos já respondidos voltavam como novos. Agora: (1) na
 * primeira abertura do aparelho fica gravado o "desde" e só conta o que foi respondido depois dele; (2) só os últimos 30 dias;
 * (3) o aviso mostrado na tela de Orçamentos vira visto ao sair dela, sem precisar tocar no OK. */
const LS_DESDE = "dtcar-app-avisos-desde";
// aparelho que já usava os avisos (tem a lista de vistos) começa 30 dias para trás, para não perder o que ainda não viu na atualização
const avisosDesde = () => { let d = lsGet(LS_DESDE); if (!d) { d = new Date(Date.now() - (lsGet(LS_VISTOS) ? 30 * 86400000 : 0)).toISOString(); lsSet(LS_DESDE, d); } return d; };
// compara como data de verdade (o banco manda "+00:00", o aparelho grava "Z", e alguns campos vêm com "-03:00")
const quandoRespondido = o => Date.parse(o.respondido_em || o.atualizado_em || "") || 0;
/** avisos de quem pediu: orçamentos respondidos (aprovado/recusado) que a pessoa ainda não viu */
function avisosDe(orcamentos, perfil) {
  const v = vistos(), desde = Date.parse(avisosDesde()) || 0, limite = Date.now() - 30 * 86400000;
  return (orcamentos || []).filter(o => (o.situacao === "aprovado" || o.situacao === "recusado") && o.consultor_id === perfil.id && !v.includes(o.id)
    && quandoRespondido(o) >= desde && quandoRespondido(o) >= limite)
    .sort((a, b) => quandoRespondido(b) - quandoRespondido(a));
}
const marcarVisto = id => { const ids = Array.isArray(id) ? id : [id]; lsSet(LS_VISTOS, vistos().concat(ids.filter(x => !vistos().includes(x))).slice(-200)); };
/** o pedido do orçamento com as linhas acrescentadas ("— Nome, data: texto") */
const Pedido = ({ texto }) => html`<div class="pedido">${String(texto || "").split("\n").filter(Boolean).map((l, i) => html`<div key=${i} class=${l.startsWith("— ") ? "acrescimo" : ""}>${l}</div>`)}</div>`;

function PedidoNovo({ onFeito, onCancelar }) {
  const { avisar } = useApp(); const pl = usarPlaca();
  // veio de "Iniciar serviço" (carro sem O.S.): a placa já chega buscada; contato continua opcional
  useEffect(() => { let p = ""; try { p = sessionStorage.getItem(CH_PLACA_PEDIDO) || ""; sessionStorage.removeItem(CH_PLACA_PEDIDO); } catch (e) { /* nada */ } if (p) pl.buscar(p); }, []);
  const [mao, setMao] = useState({ modelo: "", ano: "" }), [nome, setNome] = useState(""), [whats, setWhats] = useState(""), [texto, setTexto] = useState(""), [erro, setErro] = useState(""), [salvando, setSalvando] = useState(false), [itens, setItens] = useState([]);
  const v = pl.veic, trava = useRef(false);
  // Corretor do app do mecânico, agora aqui (22/11/2026: o App DTCar absorve o app antigo).
  // O vocabulário vem das descrições já lançadas; sem internet ou sem resposta, vale o glossário fixo.
  // 23/11/2026: o "Segurar para falar" saiu a pedido do Danilo — quem quiser ditar usa o microfone do teclado.
  const vocRef = useRef(novoVocabulario([]));
  useEffect(() => { let vivo = true; api.descricoesItens && api.descricoesItens().then(l => { if (vivo && l && l.length) vocRef.current = novoVocabulario(l); }).catch(() => {}); return () => { vivo = false; }; }, []);
  const arrumar = () => setTexto(t => String(t || "").split("\n").map(l => l.trim() && !l.startsWith("— ") ? corrigirFrase(vocRef.current, l) : l).join("\n"));
  const enviar = async () => {
    if (trava.current) return;
    const t = texto.trim();
    if (!v && !normPlaca(pl.placa.texto) && !nome.trim()) return setErro("Busque a placa ou informe o nome do cliente.");
    if (t.length < 3 && !itens.length) return setErro("Marque os itens nos sistemas do carro ou escreva o que é para orçar.");
    if (itens.some(i => i.falta)) return setErro("Escolha a posição dos itens marcados (dianteira, traseira…).");
    const tel = soDig(whats); if (tel && (tel.length < 10 || tel.length > 11)) return setErro("Informe o WhatsApp com DDD.");
    setErro(""); trava.current = true; setSalvando(true);
    try {
      const cli = v && v.cliente ? v.cliente : null;
      const r = await api.pedido.novo({ texto: t, itens: itens.map(i => ({ descricao: i.descricao, qtd: i.qtd })), placa: v ? v.placa : normPlaca(pl.placa.texto), veiculo_id: v && v.id ? v.id : "", cliente_id: cli ? cli.id : "",
        veiculo: v ? { marca: v.marca || "", modelo: v.modelo || "", ano: String(v.ano || "") } : { marca: "", modelo: mao.modelo.trim().toUpperCase(), ano: mao.ano },
        cliente: cli ? { nome: cli.nome, telefone: cli.telefone || "" } : { nome: MAIUSC(nome.trim()), telefone: tel } });
      onFeito(r);
    } catch (x) { avisar("Não foi possível enviar o pedido: " + (x.message || x), true); }
    finally { trava.current = false; setSalvando(false); }
  };
  const acao = html`<div class="acao"><button type="button" class="btn-acao" id="pd-enviar" disabled=${salvando} onClick=${enviar}>${salvando ? "Enviando…" : "Enviar para o sistema"}</button></div>`;
  return html`<${Tela} tela="orcamento" acao=${acao} ajuda="Busque a placa (ou escreva o nome do cliente), escreva embaixo o que é para orçar e toque em Enviar. O pedido chega ao sistema com aviso; lá o orçamento é montado com os preços. Enquanto estiver aberto, você pode acrescentar mais coisas aqui em Orçamentos.">
    ${erro ? html`<div class="erro" role="alert">${erro}</div>` : null}
    <${BuscaPlaca} id="pd-placa" pl=${pl} /><${Veiculo} v=${v} />
    ${!v ? html`<${ModeloAMao} valor=${mao} onMuda=${setMao} />` : null}
    ${!(v && v.cliente) ? html`<${Cartao} titulo="Cliente (se souber)">
      <${Campo} id="pd-nome" rotulo="Nome"><input id="pd-nome" class="inp" autocomplete="off" placeholder="Nome do cliente" value=${nome} onInput=${e => setNome(e.target.value)} /></${Campo}>
      <${Campo} id="pd-whats" rotulo="WhatsApp"><input id="pd-whats" class="inp livre" inputmode="tel" autocomplete="off" placeholder="(27) 90000-0000" value=${whats} onInput=${e => setWhats(e.target.value)} onBlur=${() => { const d = soDig(whats); if (d.length >= 10) setWhats(fmtTel(d)); }} /></${Campo}></${Cartao}>` : null}
    <${Cartao} titulo="Sistemas do carro" id="pd-sistemas"><div class="nota" style="margin-bottom:4px">Toque no sistema e marque o que precisa. Os itens chegam ao orçamento sem preço; os valores são lançados no sistema.</div>
      <${SistemasCarro} onMuda=${setItens} />
      ${itens.length ? html`<div class="lista-marcados" id="pd-marcados"><b>Marcados (${itens.length})</b>${itens.map((i, n) => html`<div key=${n} class=${i.falta ? "falta" : ""}>${i.qtd > 1 ? i.qtd + "× " : ""}${i.descricao}${i.falta ? " — falta a posição" : ""}</div>`)}</div>` : null}</${Cartao}>
    <${Cartao} titulo="Observação (opcional)" id="pd-texto">
      <textarea id="pd-area" class="area" rows="4" placeholder="O que não está na lista, o que o cliente reclamou, o que você viu no carro" value=${texto} onInput=${e => setTexto(e.target.value)}></textarea>
      <div class="fala-linha">
        <button type="button" class="btn-arrumar" id="pd-arrumar" onClick=${arrumar} disabled=${!String(texto).trim()}>Arrumar a escrita</button>
      </div></${Cartao}>
    <button type="button" class="link" onClick=${onCancelar}>Cancelar e voltar aos orçamentos</button>
  </${Tela}>`;
}

function Orcamentos() {
  const { dados, avisos, avisar, recarregarOrcamentos, perfil } = useApp();
  // aviso que apareceu nesta tela foi lido: ao sair dela, não volta mais (item 2.6)
  const mostrados = useRef([]);
  useEffect(() => () => { if (mostrados.current.length) { marcarVisto(mostrados.current); recarregarOrcamentos(); } }, []);
  const [abertoId, setAbertoId] = useState("");   // barra de uma linha: o conteúdo só aparece ao tocar (regra do Danilo, 17/11/2026)
  const [novo, setNovo] = useState(() => { try { return !!sessionStorage.getItem(CH_PLACA_PEDIDO); } catch (e) { return false; } }), [feito, setFeito] = useState(null), [acrescentar, setAcrescentar] = useState(null), [texto, setTexto] = useState(""), [salvando, setSalvando] = useState(false), [q, setQ] = useState("");
  const abertos = useMemo(() => (dados.orcamentos || []).filter(ORC_ABERTO).filter(o => ORC_MEU(o, perfil)).filter(o => { const n = norm(q), p = normPlaca(q); return !q.trim() || norm((o.cliente || {}).nome).includes(n) || (p.length >= 3 && normPlaca((o.veiculo || {}).placa).includes(p)) || String(o.numero) === soDig(q) || norm(o.reclamacao).includes(n); }).sort((a, b) => b.numero - a.numero), [dados.orcamentos, q]);
  const [acrItens, setAcrItens] = useState([]);
  const gravarAcrescimo = async () => {
    const t = texto.trim(); if (t.length < 3 && !acrItens.length) return avisar("Marque os itens ou escreva o que é para acrescentar.", true);
    if (acrItens.some(i => i.falta)) return avisar("Escolha a posição dos itens marcados.", true);
    setSalvando(true);
    try { await api.pedido.acrescentar(acrescentar.id, t, acrItens.map(i => ({ descricao: i.descricao, qtd: i.qtd }))); avisar("Acrescentado ao " + numORC(acrescentar.numero) + ". O sistema foi avisado."); setAcrescentar(null); setTexto(""); await recarregarOrcamentos(); }
    catch (x) { avisar("Não foi possível acrescentar: " + (x.message || x), true); } finally { setSalvando(false); }
  };
  usarPasso(novo, () => setNovo(false));
  if (novo) return html`<${PedidoNovo} onCancelar=${() => setNovo(false)} onFeito=${async r => { setNovo(false); setFeito(r); await recarregarOrcamentos(); }} />`;
  const veicTxt = o => [exPlaca((o.veiculo || {}).placa), (o.veiculo || {}).marca, (o.veiculo || {}).modelo].filter(Boolean).join(" ");
  const acao = html`<div class="acao"><button type="button" class="btn-acao" id="orc-novo" onClick=${() => setNovo(true)}>+ Pedido de orçamento</button></div>`;
  return html`<${Tela} tela="orcamento" acao=${acao} ajuda="“+ Pedido de orçamento”: escreva o que é para orçar e envie; o sistema monta o orçamento com os preços. Os orçamentos abertos ficam aqui até serem aprovados ou recusados, e você pode acrescentar mais coisas. Quando o orçamento que você pediu for aprovado, o aviso aparece aqui com o número da O.S.">
    ${avisos.length ? (mostrados.current = [...new Set(mostrados.current.concat(avisos.map(o => o.id)))], html`<${Cartao} titulo="Avisos" id="orc-avisos">${avisos.map(o => html`<div class="aviso-orc" key=${o.id}>
      <div><b>${numORC(o.numero)} ${o.situacao === "aprovado" ? "aprovado" : "recusado"}</b>${o.situacao === "aprovado" && o.os_numero ? html` · virou a <b>${numOS(o.os_numero)}</b>` : null}<br /><span class="nota">${veicTxt(o)}${(o.cliente || {}).nome ? " · " + o.cliente.nome : ""}${o.situacao === "recusado" && o.motivo ? " · motivo: " + o.motivo : ""}</span></div>
      <button type="button" class="btn-barra curto claro" data-visto=${o.id} onClick=${() => { marcarVisto(o.id); recarregarOrcamentos(); }}>OK</button></div>`)}</${Cartao}>`) : null}
    <${Cartao} titulo="Orçamentos abertos" id="orc-abertos">
      <input id="orc-busca" class="inp livre" autocomplete="off" placeholder="Buscar por placa, cliente ou número" value=${q} onInput=${e => setQ(e.target.value)} />
      ${!abertos.length ? html`<div class="vazio">${q ? "Nenhum orçamento aberto com esse texto." : perfil.papel === "mecanico" ? "Nenhum pedido de orçamento seu em aberto. Toque em “+ Pedido de orçamento” para pedir um." : "Nenhum orçamento em aberto. Toque em “+ Pedido de orçamento” para pedir um."}</div>` : html`<div class="nota">Toque num orçamento para ver o pedido.</div>`}</${Cartao}>
    ${abertos.map(o => html`<section class=${"orc-item" + (abertoId === o.id ? " aberto" : "")} key=${o.id}>
      <button type="button" class="orc-barra" data-orc=${o.id} aria-expanded=${abertoId === o.id ? "true" : "false"} onClick=${() => setAbertoId(abertoId === o.id ? "" : o.id)}>
        <b>${numORC(o.numero)}</b><span class="orc-veic">${veicTxt(o) || (o.cliente || {}).nome || "—"}</span><span class="orc-sit">${o.situacao === "elaboracao" ? "Em elaboração" : o.situacao === "enviado" ? "Enviado" : (SIT_ORC[o.situacao] || o.situacao)}</span><${Ic} n="down" t=${18} /></button>
      ${abertoId === o.id ? html`<div class="orc-corpo">
        <${KV} a="Veículo" b=${veicTxt(o) || "—"} p />${(o.cliente || {}).nome ? html`<${KV} a="Cliente" b=${o.cliente.nome} p />` : null}
        <${KV} a="Pedido em" b=${fmtData((o.criado_em || "").slice(0, 10)) + (o.consultor_nome ? " · " + o.consultor_nome : "")} p />
        <${Pedido} texto=${o.reclamacao} />
        ${o.validade ? html`<div class="nota">Válido até ${fmtData(o.validade)}.</div>` : null}
        <button type="button" class="btn-barra claro" data-acrescentar=${o.id} onClick=${() => { setAcrescentar(o); setTexto(""); setAcrItens([]); }}><${Ic} n="orc" t=${20} />Acrescentar ao pedido</button></div>` : null}</section>`)}
    ${acrescentar ? html`<${Quadro} titulo=${"Acrescentar ao " + numORC(acrescentar.numero)} onFechar=${() => setAcrescentar(null)}>
      <p class="nota">${veicTxt(acrescentar)}. O que mais é para orçar neste carro?</p>
      <${SistemasCarro} onMuda=${setAcrItens} />
      ${acrItens.length ? html`<div class="lista-marcados"><b>Marcados (${acrItens.length})</b>${acrItens.map((i, n) => html`<div key=${n} class=${i.falta ? "falta" : ""}>${i.qtd > 1 ? i.qtd + "× " : ""}${i.descricao}</div>`)}</div>` : null}
      <textarea id="ac-area" class="area" rows="3" placeholder="Observação (opcional): o que não está na lista" value=${texto} onInput=${e => setTexto(e.target.value)}></textarea>
      <button type="button" class="btn-acao" id="ac-gravar" disabled=${salvando} onClick=${gravarAcrescimo}>${salvando ? "Gravando…" : "Acrescentar"}</button>
      <button type="button" class="link" onClick=${() => setAcrescentar(null)}>Cancelar</button></${Quadro}>` : null}
    ${feito ? html`<${Quadro} titulo=${numORC(feito.numero) + " enviado"} onFechar=${() => setFeito(null)}>
      <p>O pedido chegou ao sistema com o aviso de novo orçamento. Quando for aprovado, o aviso aparece aqui em Orçamentos.</p>
      <button type="button" class="btn-acao" id="pd-entendi" onClick=${() => setFeito(null)}>Entendi</button></${Quadro}>` : null}
  </${Tela}>`;
}


/* ---------------- SISTEMAS DO CARRO: marcar os itens do orçamento (o mesmo do app do mecânico; pedido do Danilo, 18/11/2026) ----------------
 * A lista vem de js/appmecanico.js (padrão + ajustes do administrador em Sistema › Equipe e app › App do sistema). Sem preço: os itens vão para o
 * orçamento com valor zero e o Danilo põe os valores no sistema. onMuda recebe [{ descricao, qtd }]. */
const IcPeca = ({ nome, t = 30 }) => html`<svg width=${t} height=${t} viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${ICONE_D[nome] || ICONE_D.chave || ""} /></svg>`;
function SistemasCarro({ onMuda }) {
  const { cfg } = useApp();
  const sistemas = useMemo(() => catalogoDoApp(cfg).filter(s => s.pecas.length), [cfg]);
  const [ativo, setAtivo] = useState(""), [pick, setPick] = useState({});   // pick: { "<sis>|<peça>": { q, pos } }
  const chave = (s, p) => s.id + "|" + p.orig;
  useEffect(() => {
    const itens = [];
    sistemas.forEach(s => s.pecas.forEach(p => { const v = pick[chave(s, p)]; if (v) itens.push({ descricao: nomeItemApp(p, v), qtd: p.tipo === "par" || p.tipo === "cont" ? v.q : 1, falta: opcoesPosicao(p).lista.length > 0 && !v.pos }); }));
    onMuda(itens);
  }, [pick]);
  const muda = (k, v) => setPick(o => { const n = { ...o }; if (v) n[k] = v; else delete n[k]; if (v && k === "sd|Bandeja / balança") delete n["sd|Bucha da bandeja"]; return n; });
  const sis = sistemas.find(s => s.id === ativo);
  usarPasso(!!ativo, () => setAtivo(""));
  const marcadosEm = s => s.pecas.filter(p => pick[chave(s, p)]).length;
  if (!sis) return html`<div class="sis-carro" id="sis-carro">${sistemas.map(s => html`<button type="button" key=${s.id} class="sistema" data-sis=${s.id} onClick=${() => setAtivo(s.id)}>
      <${IcPeca} nome=${s.icone} t=${34} /><span>${s.nome}</span>${marcadosEm(s) ? html`<em class="bolinha">${marcadosEm(s)}</em>` : null}</button>`)}</div>`;
  return html`<div class="sis-pecas" id="sis-pecas">
    <div class="linha"><button type="button" class="btn-busca g" aria-label="Voltar aos sistemas" style="background:#fff;color:#2f6fb5;border:1.5px solid #2f6fb5" onClick=${() => setAtivo("")}>‹</button>
      <div class="res-titulo" style="flex:1;display:flex;align-items:center;justify-content:center;gap:8px"><${IcPeca} nome=${sis.icone} t=${24} />${sis.nome.toUpperCase()}</div></div>
    ${sis.pecas.map(p => { const k = chave(sis, p), v = pick[k], op = opcoesPosicao(p);
      const qtd = p.tipo === "par" ? html`<div class="peca-q">${[1, 2].map(n => html`<button type="button" key=${n} aria-pressed=${v && v.q === n ? "true" : "false"} onClick=${() => muda(k, v && v.q === n ? null : { q: n, pos: v ? v.pos : "" })}>${n}</button>`)}</div>`
        : p.tipo === "cont" ? html`<div class="peca-q"><button type="button" aria-label="Menos" onClick=${() => muda(k, v && v.q > 1 ? { ...v, q: v.q - 1 } : null)}>−</button><b>${v ? v.q : 0}</b><button type="button" aria-label="Mais" onClick=${() => muda(k, { q: (v ? v.q : 0) + 1, pos: v ? v.pos : "" })}>+</button></div>` : null;
      return html`<div key=${k} class=${"peca-app" + (v ? " on" : "")} data-peca=${p.orig}>
        <button type="button" class="peca-topo" aria-pressed=${v ? "true" : "false"} onClick=${() => { if (p.tipo === "par" || p.tipo === "cont") muda(k, v ? null : { q: 1, pos: "" }); else muda(k, v ? null : { q: 1, pos: "" }); }}>
          <span class="peca-ic"><${IcPeca} nome=${p.icone} t=${30} /></span><span class="peca-nome">${p.nome}</span><span class="peca-cx">${v ? html`<${Ic} n="check" t=${16} sw=${2.6} />` : null}</span></button>
        ${v && (qtd || op.lista.length) ? html`<div class="peca-op">${qtd}
          ${op.lista.length ? html`<div class="peca-pos">${op.lista.map(nm => { const at = v.pos ? v.pos.split(", ") : [], on = op.multi ? at.includes(nm) : v.pos === nm;
            return html`<button type="button" key=${nm} aria-pressed=${on ? "true" : "false"} onClick=${() => muda(k, { ...v, pos: op.multi ? (on ? at.filter(x => x !== nm) : at.concat([nm])).join(", ") : (on ? "" : nm) })}>${nm}</button>`; })}</div>` : null}
          ${op.lista.length && !v.pos ? html`<span class="nota">Escolha a posição.</span>` : null}</div>` : null}</div>`; })}
    <button type="button" class="btn-barra claro" style="justify-content:center" onClick=${() => setAtivo("")}>Pronto: voltar aos sistemas</button></div>`;
}

/* ---------------- O.S. no leiaute do app (nada do sistema abre dentro do app — regra do Danilo, 16/11/2026) ----------------
 * Só leitura, sem preço para quem não vê valores. Enquanto a O.S. está em andamento, o mecânico responsável (e administrador/consultor)
 * acrescenta "itens a orçar": vai para o histórico da O.S. (evento "a_orcar") e o sistema avisa. */
function OSDetalhe({ o, onFechar }) {
  const { perfil, avisar } = useApp();
  const ver = pode(perfil, "verValores");
  const [det, setDet] = useState(null), [erro, setErro] = useState(""), [texto, setTexto] = useState(""), [salvando, setSalvando] = useState(false), [escrevendo, setEscrevendo] = useState(false);
  const [osItens, setOsItens] = useState([]);
  const carregar = () => api.ordem(o.id).then(d => { setDet(d); setErro(""); }).catch(() => setErro("Não deu para carregar os itens da O.S. (sem internet?)."));
  useEffect(() => { let vivo = true; api.ordem(o.id).then(d => vivo && setDet(d)).catch(() => vivo && setErro("Não deu para carregar os itens da O.S. (sem internet?).")); return () => { vivo = false; }; }, [o.id]);
  const responsavel = perfil.papel === "admin" || perfil.papel === "consultor" || (o.mecanico_id && o.mecanico_id === perfil.id);
  const podeOrcar = ABERTA(o) && responsavel;
  const itens = (det && det.itens || []).filter(i => i.aprovado !== false), serv = itens.filter(i => i.tipo === "servico"), pecas = itens.filter(i => i.tipo !== "servico");
  const aOrcar = (det && det.eventos || []).filter(e => e.tipo === "a_orcar");
  const gravar = async () => {
    if (osItens.some(i => i.falta)) return avisar("Escolha a posição dos itens marcados.", true);
    const t = [osItens.map(i => (i.qtd > 1 ? i.qtd + "x " : "") + i.descricao).join("; "), texto.trim()].filter(Boolean).join(" · "); if (t.length < 3) return avisar("Marque os itens ou escreva o que é para orçar.", true);
    setSalvando(true);
    try { await api.evento(o.id, "a_orcar", t, perfil.nome); avisar("Itens a orçar enviados ao sistema para a " + numOS(o.numero) + "."); setTexto(""); setOsItens([]); setEscrevendo(false); await carregar(); }
    catch (x) { avisar("Não foi possível enviar: " + (x.message || x), true); } finally { setSalvando(false); }
  };
  const veic = o.veiculo || {};
  return html`<${Quadro} titulo=${numOS(o.numero)} onFechar=${onFechar}>
    <div class="os-cab"><span class="etapa">${etapaTexto(o)}</span>${o.mecanico_nome ? html`<span class="nota">Responsável: ${o.mecanico_nome}</span>` : null}</div>
    <${KV} a="Abertura" b=${fmtData((o.criado_em || "").slice(0, 10)) + (o.km_entrada ? " · " + fmtKm(o.km_entrada) : "")} />
    <${KV} a="Veículo" b=${[exPlaca(veic.placa), veic.marca, veic.modelo].filter(Boolean).join(" ") || "—"} p />
    ${(o.cliente || {}).nome ? html`<${KV} a="Cliente" b=${o.cliente.nome} p />` : null}
    ${o.reclamacao ? html`<div class="sec"><h3>O que o cliente pediu</h3><${Pedido} texto=${o.reclamacao} /></div>` : null}
    ${erro ? html`<div class="nota">${erro}</div>` : !det ? html`<div class="nota">Carregando os itens…</div>` : html`
      <div class="sec"><h3>Serviços</h3>${serv.length ? serv.map(i => html`<div class="check" key=${i.id}><${Ic} n="check" t=${16} sw=${2.4} />${i.descricao}${i.executado ? html` <span class="selo">Feito</span>` : null}</div>`) : html`<div class="nota">Nenhum serviço lançado.</div>`}</div>
      <div class="sec"><h3>Peças</h3>${pecas.length ? pecas.map(i => html`<div class="check" key=${i.id}><${Ic} n="peca" t=${16} sw=${2.2} />${Number(i.quantidade) > 1 ? i.quantidade + "× " : ""}${i.descricao}</div>`) : html`<div class="nota">Nenhuma peça lançada.</div>`}</div>
      ${ver ? html`<${KV} a="Total" b=${reais(o.total)} />` : null}`}
    ${aOrcar.length ? html`<div class="sec"><h3>Itens a orçar (pedidos pelo app)</h3>${aOrcar.map(e => html`<div class="acrescimo" key=${e.id}>— ${e.usuario_nome || "App"}, ${fmtData((e.criado_em || "").slice(0, 10))}: ${e.texto}</div>`)}</div>` : null}
    ${podeOrcar ? (escrevendo ? html`<div class="sec"><h3>Mais itens a orçar nesta O.S.</h3>
        <${SistemasCarro} onMuda=${setOsItens} />
        ${osItens.length ? html`<div class="lista-marcados"><b>Marcados (${osItens.length})</b>${osItens.map((x, n) => html`<div key=${n} class=${x.falta ? "falta" : ""}>${x.qtd > 1 ? x.qtd + "× " : ""}${x.descricao}</div>`)}</div>` : null}
        <textarea id="os-area" class="area" rows="3" placeholder="Ex.: vi a bucha da bandeja rasgada; orçar também o terminal" value=${texto} onInput=${e => setTexto(e.target.value)}></textarea>
        <button type="button" class="btn-acao" id="os-orcar-gravar" disabled=${salvando} onClick=${gravar}>${salvando ? "Enviando…" : "Enviar para o sistema"}</button>
        <button type="button" class="link" onClick=${() => setEscrevendo(false)}>Cancelar</button></div>`
      : html`<button type="button" class="btn-barra claro" id="os-orcar" onClick=${() => setEscrevendo(true)}><${Ic} n="orc" t=${20} />Acrescentar itens a orçar</button>`) : null}
    ${!podeOrcar && ABERTA(o) ? html`<div class="nota">Só o mecânico responsável por esta O.S. (ou o administrador/consultor) acrescenta itens a orçar.</div>` : null}
    ${ehPrime(perfil) ? html`<${PrimeOS} o=${o} onMudou=${carregar} />` : null}
    <button type="button" class="link" onClick=${onFechar}>Fechar</button></${Quadro}>`;
}

/* ---------------- ADM PRIME na O.S. (itens 2.2 a 2.4 da revisão, pedido do Danilo em 25/11/2026; "só no meu login", 28/11) ----------------
 * Só o login do Danilo (ehPrime). (1) Mecânico responsável: a mesma escolha da O.S. do sistema (funcionário + acesso + nome, v50).
 * (2) Iniciar o serviço NO NOME do mecânico: grava o apontamento dele em andamento; ele vê em "Iniciar serviço" e finaliza no app dele.
 * (3) Alterar tudo: abre a tela completa da O.S. do sistema dentro do app (modo app; o administrador altera tudo ali). */
function PrimeOS({ o, onMudou }) {
  const { perfil, dados, avisar, recarregar } = useApp();
  const [tecs, setTecs] = useState(null), [abertos, setAbertos] = useState([]), [quem, setQuem] = useState(""), [salvando, setSalvando] = useState(false);
  const [resp, setResp] = useState({ tecnico_id: o.tecnico_id || null, mecanico_id: o.mecanico_id || null, mecanico_nome: o.mecanico_nome || "" });   // o responsável mostrado aqui (sem mexer no objeto da lista)
  const trava = useRef(false);
  const lerAbertos = () => api.apontamentos.listar({ ordem_id: o.id, abertos: true }).then(l => setAbertos(l || [])).catch(() => setAbertos([]));
  useEffect(() => { api.tecnicos().then(l => setTecs(l || [])).catch(() => setTecs([])); lerAbertos(); }, [o.id]);
  // quem pode receber o serviço no app: técnico com acesso (perfil); sem a lista do v50, os acessos de mecânico ativos
  const lista = (tecs && tecs.length ? tecs.map(t => ({ v: (t.tipo === "funcionario" ? "f:" : "p:") + t.id, t: { ...t, perfil_id: t.tipo === "funcionario" ? t.perfil_id : t.id } }))
    : (dados.perfis || []).filter(p => p.ativo !== false && p.papel === "mecanico").map(p => ({ v: "p:" + p.id, t: { tipo: "perfil", id: p.id, nome: p.nome, perfil_id: p.id } })));
  const atual = resp.tecnico_id ? "f:" + resp.tecnico_id : resp.mecanico_id ? ((lista.find(x => x.t.perfil_id === resp.mecanico_id) || {}).v || "p:" + resp.mecanico_id) : "";
  // responsável atual que não está na lista (desligado, sem a lista do v50): continua aparecendo pelo nome gravado
  const fora = atual && !lista.some(x => x.v === atual) ? { v: atual, t: { nome: resp.mecanico_nome || "Responsável atual" } } : null;
  const nomeDe = t => t.apelido || t.nome;   // só para mostrar; o que é GRAVADO é o nome, como na O.S. do sistema (impressão e relatórios)
  const perfilAtivo = id => (dados.perfis || []).some(p => p.id === id && p.ativo !== false && p.papel !== "pendente");
  const comAcesso = lista.filter(x => x.t.perfil_id && perfilAtivo(x.t.perfil_id));
  const nomeDoAcesso = t => ((dados.perfis || []).find(p => p.id === t.perfil_id) || {}).nome || t.nome;
  const uma = async f => { if (trava.current) return; trava.current = true; setSalvando(true); try { await f(); } catch (x) { avisar("Não deu: " + (x.message || x), true); } finally { trava.current = false; setSalvando(false); } };
  const trocarResponsavel = v => uma(async () => {
    const x = lista.find(y => y.v === v), t = x ? x.t : null;
    // as mesmas colunas da O.S. do sistema (salvarMecanico, v50): sem a lista de técnicos, tecnico_id é zerado se a O.S. tem a coluna
    const patch = { mecanico_id: t ? t.perfil_id || null : null, mecanico_nome: t ? t.nome : "",
      ...((tecs && tecs.length) || "tecnico_id" in o ? { tecnico_id: t && t.tipo === "funcionario" ? t.id : null } : {}) };
    await api.atualizarOrdem(o.id, patch);
    await api.evento(o.id, "mecanico", "Técnico responsável: " + (t ? t.nome : "nenhum") + " (pelo app).", perfil.nome).catch(() => {});
    setResp(r => ({ ...r, ...patch })); avisar("Responsável: " + (t ? nomeDe(t) : "nenhum") + "."); await recarregar(); await onMudou();
  });
  const iniciarPara = () => uma(async () => {
    const x = comAcesso.find(y => y.v === quem); if (!x) return avisar("Escolha o mecânico.", true);
    const t = x.t;
    // o mecânico só tem um serviço em andamento por vez (regra do v60): o que ele já tem aberto em outro carro fica do jeito que está
    const dele = await api.apontamentos.listar({ perfil_id: t.perfil_id, abertos: true });
    if ((dele || []).some(a => a.ordem_id === o.id)) return avisar(nomeDe(t) + " já está com esta O.S. aberta.", true);
    const outro = (dele || []).find(a => a.situacao === "andamento");
    if (outro) return avisar(nomeDe(t) + " está com outro serviço em andamento (" + (outro.os_numero ? numOS(outro.os_numero) : "sem O.S.") + "). Ele precisa pausar ou finalizar antes.", true);
    // o nome do ACESSO, como quando o próprio mecânico inicia (o relatório agrupa por ele)
    await api.apontamentos.abrir({ ordem_id: o.id, os_numero: o.numero, perfil_id: t.perfil_id, perfil_nome: nomeDoAcesso(t) });
    await api.evento(o.id, "servico", "Serviço iniciado para " + nomeDe(t) + " por " + perfil.nome + " (app).", perfil.nome).catch(() => {});
    setQuem(""); avisar("Serviço iniciado no nome de " + nomeDe(t) + ". Ele finaliza no app dele."); await lerAbertos();
  });
  return html`<div class="sec prime" id="os-prime"><h3>Adm Prime</h3>
    <label class="rot" for="os-resp">Mecânico responsável</label>
    <select id="os-resp" class="inp livre" value=${atual} disabled=${salvando || !tecs} onChange=${e => trocarResponsavel(e.target.value)}>
      <option value="">Nenhum</option>${fora ? html`<option value=${fora.v}>${fora.t.nome}</option>` : null}${lista.map(x => html`<option key=${x.v} value=${x.v}>${nomeDe(x.t)}</option>`)}</select>
    ${ABERTA(o) ? html`<label class="rot" for="os-para">Iniciar o serviço para</label>
      <div class="linha" style="gap:8px">
        <select id="os-para" class="inp livre" value=${quem} onChange=${e => setQuem(e.target.value)}>
          <option value="">Escolha o mecânico</option>${comAcesso.map(x => html`<option key=${x.v} value=${x.v}>${nomeDe(x.t)}</option>`)}</select>
        <button type="button" class="btn-barra curto" id="os-iniciar-para" disabled=${salvando || !quem} onClick=${iniciarPara}>Iniciar</button></div>
      ${abertos.length ? html`<div class="nota" id="os-trabalhando">No carro agora: ${abertos.map(a => a.perfil_nome + (a.situacao === "pausado" ? " (pausado)" : "")).join(", ")}</div>` : null}` : null}
    <button type="button" class="btn-barra claro" id="os-completa" onClick=${() => { location.href = "../index.html?app=1#/os/" + o.id; }}><${Ic} n="os" t=${20} />Alterar a O.S. (tela completa)</button>
    <div class="nota">Itens, preços, etapa e dados da O.S. se alteram na tela completa, a mesma do sistema.</div></div>`;
}

/* ---------------- AGENDAR ---------------- */
const SERVICOS = ["Revisão", "Troca de óleo", "Freios", "Suspensão", "Outro serviço"];
const HORAS = ["07:30", "08:30", "09:30", "10:30", "13:00", "14:00", "15:00", "16:00"];
const SEM = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"], SEM_EXT = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const iso = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
/** Páscoa (algoritmo de Meeus) */
function pascoa(ano) { const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1; return new Date(ano, mes - 1, dia); }
/** Feriados do ano: nacionais (lei), os móveis, o do Espírito Santo (N. Sra. da Penha) e o de Colatina (aniversário, 22/08). { "AAAA-MM-DD": nome } */
export function feriadosDoAno(ano) {
  const f = { [ano + "-01-01"]: "Confraternização Universal", [ano + "-04-21"]: "Tiradentes", [ano + "-05-01"]: "Dia do Trabalho", [ano + "-09-07"]: "Independência", [ano + "-10-12"]: "N. Sra. Aparecida",
    [ano + "-11-02"]: "Finados", [ano + "-11-15"]: "Proclamação da República", [ano + "-11-20"]: "Consciência Negra", [ano + "-12-25"]: "Natal", [ano + "-08-22"]: "Aniversário de Colatina" };
  const p = pascoa(ano), dd = n => { const x = new Date(p); x.setDate(p.getDate() + n); return iso(x); };
  f[dd(-48)] = "Carnaval"; f[dd(-47)] = "Carnaval"; f[dd(-2)] = "Sexta-feira Santa"; f[dd(60)] = "Corpus Christi"; f[dd(8)] = "N. Sra. da Penha (ES)";
  return f;
}
function Agendar() {
  const { dados, avisar, perfil } = useApp();
  const pl = usarPlaca();
  const hoje = hojeISO();
  const [a, setA] = useState(() => ({ clienteId: "", nome: "", whats: "", servico: 0, outro: "", data: hoje, hora: "", horaOutra: "", aviso: true, mes: hoje.slice(0, 7) }));
  const [busca, setBusca] = useState(false), [erro, setErro] = useState(""), [salvando, setSalvando] = useState(false), [feito, setFeito] = useState(null), [agenda, setAgenda] = useState({});
  const set = p => setA(o => ({ ...o, ...p }));
  useEffect(() => { const v = pl.veic; if (v && v.cliente && !a.clienteId && !a.nome) set({ clienteId: v.cliente.id, nome: v.cliente.nome, whats: v.cliente.telefone ? fmtTel(v.cliente.telefone) : "" }); }, [pl.veic]);
  // agendamentos do mês (só leitura): o dia mostra quantos já tem
  const [ano, mes] = a.mes.split("-").map(Number);
  useEffect(() => { let vivo = true; const de = a.mes + "-01", ate = iso(new Date(ano, mes, 0));
    api.agenda.listar({ de, ate }).then(l => { if (!vivo) return; const m = {}; (l || []).filter(x => x.situacao !== "cancelado").forEach(x => { m[x.data] = (m[x.data] || 0) + 1; }); setAgenda(m); }).catch(() => {});
    return () => { vivo = false; }; }, [a.mes]);
  const feriados = useMemo(() => feriadosDoAno(ano), [ano]);
  const primeiro = new Date(ano, mes - 1, 1), nDias = new Date(ano, mes, 0).getDate();
  const celulas = [...Array(primeiro.getDay()).fill(null), ...Array.from({ length: nDias }, (_, i) => iso(new Date(ano, mes - 1, i + 1)))];
  const mudarMes = n => { const d = new Date(ano, mes - 1 + n, 1); set({ mes: iso(d).slice(0, 7) }); };
  const servico = a.servico === SERVICOS.length - 1 ? a.outro.trim() : SERVICOS[a.servico];
  const hora = a.hora === "outra" ? a.horaOutra : a.hora;
  const dia = new Date(a.data + "T12:00:00");
  const resumo = (servico || "Serviço") + " · " + SEM_EXT[dia.getDay()] + ", " + a.data.slice(8, 10) + "/" + a.data.slice(5, 7) + (hora ? " às " + hora : "") + (feriados[a.data] ? " (feriado: " + feriados[a.data] + ")" : "");
  const trava = useRef(false);
  const gravar = async () => {
    if (trava.current) return;
    if (!a.nome.trim()) return setErro("Informe o nome do cliente.");
    if (!servico) return setErro("Escreva o serviço combinado.");
    if (a.data < hoje) return setErro("O dia já passou.");
    if (a.hora === "outra" && !/^\d{2}:\d{2}$/.test(a.horaOutra)) return setErro("Digite o horário como 08:00.");
    const tel = soDig(a.whats); if (tel && (tel.length < 10 || tel.length > 11)) return setErro("O WhatsApp precisa ter DDD (10 ou 11 números).");
    setErro(""); trava.current = true; setSalvando(true);
    try {
      const v = pl.veic, cli = dados.clientes.find(c => c.id === a.clienteId) || null;
      const r = await api.agenda.salvar({ data: a.data, hora: hora || null, situacao: "agendado", cliente_id: cli ? cli.id : null, veiculo_id: v && v.id ? v.id : null,
        cliente: cli ? { nome: cli.nome, telefone: cli.telefone || "" } : copiaClienteDig({ nome: a.nome, telefone: tel }),
        veiculo: v ? { placa: v.placa, marca: v.marca || "", modelo: v.modelo || "", ano: v.ano || "" } : { placa: "", marca: "", modelo: "", ano: "" },
        servico, obs: "Agendado pelo app.", motivo: "" });
      const zap = perfil.papel === "admin" && a.aviso && tel ? linkWhats(tel, mensagemAgenda(a.nome, servico, a.data, hora, v)) : "";
      setAgenda(m => ({ ...m, [a.data]: (m[a.data] || 0) + 1 }));
      setFeito({ r, zap });
    } catch (x) { setErro(x.message || String(x)); } finally { trava.current = false; setSalvando(false); }
  };
  // aviso pelo WhatsApp: só o administrador, num botão pequeno ao lado do resumo (pedido do Danilo, 16/11/2026 à noite)
  const admin = perfil.papel === "admin", avisa = admin && a.aviso;
  const acao = html`<div class="acao">
    <div class="resumo-linha"><div class="resumo">${resumo}</div>
      ${admin ? html`<button type="button" class=${"zap-mini" + (a.aviso ? " on" : "")} aria-pressed=${a.aviso ? "true" : "false"} title=${a.aviso ? "Vai abrir a confirmação no WhatsApp" : "Avisar o cliente pelo WhatsApp"} aria-label="Avisar o cliente pelo WhatsApp" onClick=${() => set({ aviso: !a.aviso })}><${Ic} n="zap" t=${20} sw=${1.8} /></button>` : null}</div>
    <button type="button" class="btn-acao" disabled=${salvando} onClick=${gravar}>${salvando ? "Gravando…" : avisa ? "Agendar e avisar o cliente" : "Agendar serviço"}</button></div>`;
  return html`<${Tela} tela="agendar" acao=${acao} ajuda="Busque a placa (opcional), informe o cliente, escolha o serviço, o dia no calendário (feriados em laranja; o número no canto é quantos serviços já tem no dia) e o horário. Com “Avisar o cliente” marcado, a mensagem de confirmação abre pronta no WhatsApp para você enviar.">
    ${erro ? html`<div class="erro" role="alert">${erro}</div>` : null}
    <${BuscaPlaca} id="ag-placa" titulo="Veículo" pl=${pl} /><${Veiculo} v=${pl.veic} />
    <${Cartao} titulo="Cliente">
      <${Campo} id="ag-nome" rotulo="Nome do cliente"><div class="linha"><input id="ag-nome" class="inp" autocomplete="off" placeholder="Nome" value=${a.nome} onInput=${e => set({ nome: e.target.value, clienteId: "" })} />
        <button type="button" class="btn-busca g" aria-label="Buscar cliente" onClick=${() => setBusca(true)}><${Ic} n="search" t=${22} /></button></div></${Campo}>
      <${Campo} id="ag-whats" rotulo="Contato (WhatsApp)"><input id="ag-whats" class="inp livre" inputmode="tel" autocomplete="off" placeholder="(27) 90000-0000" value=${a.whats} onInput=${e => set({ whats: e.target.value })} onBlur=${() => { const t = soDig(a.whats); if (t.length >= 10) set({ whats: fmtTel(t) }); }} /></${Campo}></${Cartao}>
    <${Cartao} titulo="Serviço"><div class="chips" role="group" aria-label="Serviço">${SERVICOS.map((s, i) => html`<button type="button" key=${s} class="btn-chip" aria-pressed=${a.servico === i ? "true" : "false"} onClick=${() => set({ servico: i })}>${s}</button>`)}</div>
      ${a.servico === SERVICOS.length - 1 ? html`<input id="ag-outro" class="inp livre" autocomplete="off" placeholder="Qual serviço?" value=${a.outro} onInput=${e => set({ outro: e.target.value })} />` : null}</${Cartao}>
    <${Cartao} titulo="Dia" id="ag-dia"><div class="dias-nav"><button type="button" aria-label="Mês anterior" disabled=${a.mes <= hoje.slice(0, 7)} onClick=${() => mudarMes(-1)}>‹</button><span id="ag-mes">${MESES[mes - 1]} de ${ano}</span><button type="button" aria-label="Próximo mês" onClick=${() => mudarMes(1)}>›</button></div>
      <div class="cal-sem" aria-hidden="true">${SEM.map(x => html`<span key=${x}>${x}</span>`)}</div>
      <div class="cal" role="group" aria-label="Dia">${celulas.map((d, i) => d === null ? html`<span key=${"v" + i}></span>` : html`<button type="button" key=${d} class=${"cal-dia" + (feriados[d] ? " feriado" : "") + (new Date(d + "T12:00:00").getDay() === 0 ? " domingo" : "")} disabled=${d < hoje} aria-pressed=${a.data === d ? "true" : "false"} aria-label=${SEM_EXT[new Date(d + "T12:00:00").getDay()] + " " + d.slice(8, 10) + (feriados[d] ? ", feriado: " + feriados[d] : "") + (agenda[d] ? ", " + agenda[d] + " agendado(s)" : "")} onClick=${() => set({ data: d })}>${+d.slice(8, 10)}${agenda[d] ? html`<i>${agenda[d]}</i>` : null}</button>`)}</div>
      <div class="cal-legenda"><span><b class="lg feriado"></b>Feriado</span><span><b class="lg sel"></b>Dia escolhido</span><span><i>2</i>serviços já agendados</span></div>
      ${feriados[a.data] ? html`<div class="nota" id="ag-feriado"><span class="selo atencao">Feriado</span>${feriados[a.data]}. Dá para agendar mesmo assim.</div>` : null}</${Cartao}>
    <${Cartao} titulo="Horário"><div class="horas" role="group" aria-label="Horário">${HORAS.map(h => html`<button type="button" key=${h} class="hora" aria-pressed=${a.hora === h ? "true" : "false"} onClick=${() => set({ hora: h })}>${h}</button>`)}
        <button type="button" class="hora" aria-pressed=${a.hora === "outra" ? "true" : "false"} onClick=${() => set({ hora: "outra" })}>Outro</button>
        <button type="button" class="hora" aria-pressed=${a.hora === "" ? "true" : "false"} onClick=${() => set({ hora: "" })}>Sem hora</button></div>
      ${a.hora === "outra" ? html`<input id="ag-hora" class="inp livre" type="time" value=${a.horaOutra} onInput=${e => set({ horaOutra: e.target.value })} />` : null}</${Cartao}>
    ${busca ? html`<${BuscaClienteQuadro} onEscolha=${c => { set({ clienteId: c.id, nome: c.nome, whats: c.telefone ? fmtTel(c.telefone) : "" }); setBusca(false); }} onFechar=${() => setBusca(false)} />` : null}
    ${feito ? html`<${Quadro} titulo="Agendado" onFechar=${() => { setFeito(null); ir("inicio"); }}>
      <p>${resumo}.</p>
      ${feito.zap ? html`<a class="btn-acao" style="display:flex;align-items:center;justify-content:center;text-decoration:none" href=${feito.zap} target="_blank" rel="noopener">Abrir a mensagem no WhatsApp</a><p class="nota">A mensagem abre pronta; quem envia é você.</p>` : null}
      <button type="button" class="link" onClick=${() => { setFeito(null); ir("inicio"); }}>Voltar ao Início</button></${Quadro}>` : null}
  </${Tela}>`;
}
/** mensagem no padrão da DTCar (saudação, "senhor", tópicos, assinatura) */
function mensagemAgenda(nome, servico, data, hora, v) {
  const h = new Date().getHours(), saud = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const d = new Date(data + "T12:00:00");
  return `${saud}, Sr. ${nome.trim().split(" ")[0]}!\n\nConfirmamos o agendamento do senhor na DTCar:\n• Serviço: ${servico}\n• Dia: ${SEM_EXT[d.getDay()].toLowerCase()}, ${fmtData(data)}${hora ? "\n• Horário: " + hora : ""}${v ? "\n• Veículo: " + [nomeVeic(v), exPlaca(v.placa)].filter(Boolean).join(" ") : ""}\n\nQualquer imprevisto, é só avisar por aqui.\n\nDTCar Centro Automotivo\n*Mensagem gerada pelo sistema Gestão DTCar*`;
}

/* ---------------- ÓLEO (APLICAÇÃO) ---------------- */
function Oleo() {
  const { dados } = useApp(); const pl = usarPlaca();
  const [cat, setCat] = useState(null), [erro, setErro] = useState(""), [mao, setMao] = useState({ modelo: "", ano: "" }), [verFiltros, setVerFiltros] = useState(true);
  useEffect(() => { carregarCatalogo().then(setCat).catch(() => setErro("Não deu para carregar o catálogo. Confira a internet e tente de novo.")); }, []);
  const estoque = useMemo(() => indiceEstoque(dados.produtos), [dados.produtos]);
  const v = pl.veic;
  const r = useMemo(() => { if (!cat) return null; if (v) return pesquisarVeiculo(cat, { marca: v.marca, modelo: v.modelo, ano: v.ano, motor: v.motor, combustivel: v.combustivel }, "").r; if (mao.modelo.trim().length >= 2) return pesquisar(cat, mao.modelo, mao.ano); return null; }, [cat, v, mao]);
  const oleos = useMemo(() => r ? resumoOleo(r.oleo, r.ano) : [], [r]);
  const apl = r && r.filtros[0];
  const filtro = (k) => filtroParaMostrar(cat, estoque, apl.marca, apl[k]);
  return html`<${Tela} tela="oleo" ajuda="Busque a placa: o app mostra a quantidade e a viscosidade do óleo do motor e os filtros do carro, com o que há no estoque. É dado de catálogo: confira antes de aplicar.">
    <${BuscaPlaca} id="ol-placa" pl=${pl} /><${Veiculo} v=${v} />
    ${!v ? html`<${ModeloAMao} valor=${mao} onMuda=${setMao} />` : null}
    ${erro ? html`<div class="erro">${erro}</div>` : !cat ? html`<div class="carregando">Carregando o catálogo…</div>` : null}
    ${cat && r && !oleos.length && !r.filtros.length ? html`<div class="vazio">Nada no catálogo para ${v ? nomeVeic(v) : mao.modelo}. ${v ? "Tente digitar o modelo de outro jeito, sem a placa." : "Tente só o nome do modelo."}</div>` : null}
    ${cat && oleos.length ? html`<${Cartao} titulo="Óleo do motor" id="ol-oleo">
      ${oleos.map((g, i) => html`<div key=${i} class=${"oleo-linha" + (i ? " outra" : "")}>${i ? html`<div class="nota">Outra resposta do catálogo:</div>` : null}
        <div class="visc">${g.viscosidade || "—"}</div><${KV} a="Litragem" b=${g.litros ? g.litros + " L" : "—"} /><${KV} a="Viscosidade" b=${g.viscosidade || "—"} />
        <${KV} a="Carro" b=${g.linha.modelo + " " + (g.linha.motor || "") + (periodoTexto(g.linha) ? " · " + periodoTexto(g.linha) : "")} p /><${KV} a="Norma" b=${g.linha.norma || "—"} p /><${KV} a="Fonte" b=${g.linha.fonte || "catálogo"} p />
        ${g.linha.aviso ? html`<div class="nota"><span class="selo atencao">Atenção</span>${g.linha.aviso}</div>` : null}</div>`)}
      <div class="nota">Dado de catálogo: confira no manual antes de aplicar.</div></${Cartao}>` : null}
    ${cat && apl ? html`<button type="button" class="btn-barra" aria-expanded=${verFiltros ? "true" : "false"} onClick=${() => setVerFiltros(!verFiltros)}><${Ic} n="sliders" t=${22} />${verFiltros ? "Ocultar filtros" : "Ver filtros"}</button>
      ${verFiltros ? html`<${Cartao} titulo="Filtros" id="ol-filtros"><div class="nota" style="margin-bottom:2px">${apl.montadora} ${apl.modelo} ${[apl.versao, apl.motor, periodoTexto(apl)].filter(Boolean).join(" · ")} · catálogo ${apl.catalogo}</div>
        ${TIPOS_FILTRO.map(([k, t]) => { const f = filtro(k); return html`<div class="sec" key=${k}><h3>Filtro de ${t.toLowerCase() === "óleo" ? "óleo" : t.toLowerCase() === "ar" ? "ar do motor" : t.toLowerCase() === "cabine" ? "ar-condicionado" : t.toLowerCase()}</h3>
          ${!f ? html`<div class="nota">Sem código no catálogo.</div>` : html`<div class="cab2"><span>Fabricante:</span><span>Código:</span></div>
            ${f.estoque ? f.estoque.map(e => html`<${KV} key=${e.codigo} a=${e.marca || "Estoque"} b=${html`<span class="selo">Em estoque · ${e.qtd} un.</span>${e.codigo}`} p />`) : null}
            ${!f.estoque ? MARCAS_PRINCIPAIS.map(m => html`<${KV} key=${m} a=${m === "MAHLE" ? "Mahle" : m} b=${f.principais[m].length ? f.principais[m].join(" / ") : "—"} p />`) : null}
            ${f.semSaldo && f.semSaldo.length ? html`<div class="nota">Cadastrado, sem saldo: ${f.semSaldo.map(e => (e.marca ? e.marca + " " : "") + e.codigo).join(", ")}</div>` : null}
            ${f.conversao && f.conversao.length ? html`<div class="nota">Conversão: ${f.conversao.slice(0, 4).map(c => c.marca + " " + c.codigos.join("/")).join(" · ")}</div>` : null}`}</div>`; })}
        <div class="nota">Filtro com saldo no estoque aparece primeiro. Conversão Tecfil 2026.</div></${Cartao}>` : null}` : null}
  </${Tela}>`;
}

/* ---------------- CONSULTAR PEÇA POR CATÁLOGO ---------------- */
const LS_LISTA = "dtcar-app-lista-pecas";
// Sistemas do carro (pedido do Danilo, 16/11/2026): o resultado só aparece depois de tocar no sistema. Cada grupo do catálogo cai num sistema.
const SISTEMAS = [
  { id: "fr", nome: "Freios", icone: "disco", re: /freio|pin[cç]a|cilindro mestre|cilindro de roda|servo|hidrov|hydrov|lona|sapata|tambor|disco|pastilha/i },
  { id: "tr", nome: "Transmissão", icone: "engrenagem", re: /embreagem|homocin|junta fixa|tulipa|semieixo|tripe[cç]a|trizeta|junta deslizante|cardan|cruzeta|coroa|pinh[aã]o|c[aâ]mbio|diferencial|flange|luva|garfo|mancal central|planet|veloc[ií]metro|transmiss/i },
  { id: "di", nome: "Direção", icone: "volante", re: /dire[cç][aã]o|terminal|axial|ponteira|barra de liga|barra central|barra lateral/i },
  { id: "su", nome: "Suspensão", icone: "amortecedor", re: /amortecedor|mola|bandeja|bra[cç]o|piv[oô]|bieleta|bucha|batente|estabiliz|tirante|barra de rea|cubo|mancal do cubo|suspens|pino|apoio|prato/i },
  { id: "mo", nome: "Motor", icone: "motor", re: /motor|junta|cabe[cç]ote|bomba d|bomba de [oó]leo|reservat|anel|mangueira|abra[cç]adeira|acelerador|correia|coxim|suporte|filtro|palheta|parafuso/i },
];
const OUTROS_RE = /mola a g[aá]s/i; // mola do capô e do porta-malas não é suspensão
const sistemaDoGrupo = g => { if (OUTROS_RE.test(g || "")) return "ou"; const x = SISTEMAS.find(sis => sis.re.test(g || "")); return x ? x.id : "ou"; };
const IcSis = ({ nome, t = 30 }) => html`<svg width=${t} height=${t} viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${ICONE_D[nome] || ICONE_D.chave}></path></svg>`;
function Peca() {
  const { dados, avisar } = useApp(); const pl = usarPlaca();
  const [cat, setCat] = useState(null), [erro, setErro] = useState(""), [mao, setMao] = useState({ modelo: "", ano: "" }), [sis, setSis] = useState(""), [txt, setTxt] = useState(""), [lim, setLim] = useState(20), [lista, setLista] = useState(() => lsGet(LS_LISTA) || []), [verLista, setVerLista] = useState(false);
  useEffect(() => { carregarPecas().then(setCat).catch(() => setErro("Não deu para abrir o catálogo de peças. Confira a internet.")); }, []);
  useEffect(() => { lsSet(LS_LISTA, lista); }, [lista]);
  const v = pl.veic;
  const veic = v ? { marca: v.marca, modelo: v.modelo, ano: v.ano_mod || v.ano } : mao.modelo.trim().length >= 2 ? { marca: "", modelo: mao.modelo.trim(), ano: mao.ano } : null;
  useEffect(() => { setSis(""); setTxt(""); setLim(20); }, [v && v.placa, veic && veic.modelo]);
  const estoque = useMemo(() => dados.produtos.filter(p => p.ativo !== false && p.tipo === "produto" && p.referencia && Number(p.estoque_atual) > 0).map(p => ({ id: p.id, ref: p.referencia, descricao: p.descricao, qtd: Number(p.estoque_atual), preco: p.preco_vista })), [dados.produtos]);
  const r = useMemo(() => { if (!cat || !veic) return null; const x = pecasDoVeiculo(cat, veic); return { ...x, grupos: agruparEquivalentes(x.grupos, estoque) }; }, [cat, veic && veic.marca, veic && veic.modelo, veic && veic.ano, estoque]);
  const porSistema = useMemo(() => { const m = {}; (r ? r.grupos : []).forEach(g => { const k = sistemaDoGrupo(g.grupo); m[k] = (m[k] || 0) + g.itens.length; }); return m; }, [r]);
  const grupos = useMemo(() => r && sis ? filtrarPecas(r.grupos.filter(g => sistemaDoGrupo(g.grupo) === sis), txt) : [], [r, sis, txt]);
  const itens = grupos.flatMap(g => g.itens.map(e => ({ ...e, grupo: g.grupo })));
  const precoRef = e => { const p = e.estoque ? dados.produtos.find(x => x.id === e.estoque.id) : null; return p && p.preco_vista ? reais(p.preco_vista) : "—"; };
  const adicionar = e => { const p = e.peca; if (lista.some(x => x.codigo === p.codigo && x.marca === p.marca)) return avisar("Já está na lista."); setLista(l => l.concat([{ marca: p.marca, codigo: p.codigo, oem: chaveDaPeca(p), descricao: p.descricao, placa: v ? v.placa : "", carro: veic ? [veic.marca, veic.modelo, veic.ano].filter(Boolean).join(" ") : "", estoque: e.estoque ? e.estoque.descricao + " (" + e.estoque.qtd + " un)" : "" }])); avisar("Item adicionado à lista."); };
  const textoLista = () => lista.map((x, i) => `${i + 1}. ${x.descricao} — ${x.marca} ${x.codigo}${x.oem !== x.codigo ? " (orig. " + x.oem + ")" : ""}${x.carro ? " · " + x.carro : ""}${x.placa ? " · " + exPlaca(x.placa) : ""}`).join("\n");
  const compartilhar = async () => { const t = "Lista de peças · DTCar\n" + textoLista(); try { if (navigator.share) await navigator.share({ title: "Lista de peças", text: t }); else { await navigator.clipboard.writeText(t); avisar("Lista copiada."); } } catch (e) { /* cancelou */ } };
  const sisAtual = SISTEMAS.find(x => x.id === sis);
  usarPasso(!!sis, () => setSis(""));
  const [fotoAberta, setFotoAberta] = useState(null);
  return html`<${Tela} tela="peca" ajuda="Busque a placa (ou digite o modelo), toque no sistema do carro (freios, suspensão…) e veja as peças de catálogo que servem nele, com conversão de marcas e o que há no estoque. “Adicionar item” monta uma lista para cotar ou enviar.">
    <${BuscaPlaca} id="pc-placa" pl=${pl} /><${Veiculo} v=${v} />
    ${!v ? html`<${ModeloAMao} valor=${mao} onMuda=${setMao} />` : null}
    ${erro ? html`<div class="erro">${erro}</div>` : veic && !cat ? html`<div class="carregando">Carregando o catálogo de peças…</div>` : null}
    ${r && !r.total ? html`<div class="vazio">Nenhuma peça de catálogo para ${r.entendido || nomeVeic(veic)}.</div>` : null}
    ${r && r.total && !sis ? html`<${Cartao} titulo="Escolha o sistema" id="pc-sistemas">
      <div class="sistemas">${SISTEMAS.concat([{ id: "ou", nome: "Outros", icone: "chave" }]).map(x => html`<button type="button" key=${x.id} class="sistema" disabled=${!porSistema[x.id]} data-sistema=${x.id} onClick=${() => { setSis(x.id); setTxt(""); setLim(20); }}><${IcSis} nome=${x.icone} /><span>${x.nome}</span><small>${porSistema[x.id] || 0} ${porSistema[x.id] === 1 ? "peça" : "peças"}</small></button>`)}</div>
      ${r.entendido ? html`<div class="nota">Buscando por: <b>${r.entendido}</b>${r.ano ? "" : " (sem ano: aparecem todos os anos)"}</div>` : null}</${Cartao}>` : null}
    ${r && sis ? html`<section class="cartao liso" id="pc-busca">
      <div class="linha"><button type="button" class="btn-busca g" aria-label="Voltar aos sistemas" style="background:#fff;color:#2f6fb5;border:1.5px solid #2f6fb5" onClick=${() => setSis("")}>‹</button>
        <div class="res-titulo" style="flex:1;display:flex;align-items:center;justify-content:center;gap:8px"><${IcSis} nome=${sisAtual ? sisAtual.icone : "chave"} t=${22} />${sisAtual ? sisAtual.nome.toUpperCase() : "OUTROS"}</div></div>
      <div class="linha"><input id="pc-q" class="inp livre" type="search" autocomplete="off" placeholder="Pesquisar peça: bandeja, pastilha, código…" value=${txt} onInput=${e => { setTxt(e.target.value); setLim(20); }} /><span class="btn-busca g" aria-hidden="true"><${Ic} n="search" t=${22} /></span></div></section>
      ${itens.length ? html`<div class="res-titulo">RESULTADO DA PESQUISA (${itens.length})</div>
      ${itens.slice(0, lim).map(e => { const p = e.peca, conv = conversaoDoItem(e); return html`<section class="cartao liso" key=${p.marca + p.codigo}>
        ${p.foto ? html`<${FotoPeca} p=${p} onAbrir=${() => setFotoAberta(e)} />` : null}
        <button type="button" class="btn-barra" style="justify-content:center" onClick=${() => adicionar(e)}>Adicionar item</button>
        <${KV} a="Marca" b=${p.marca} /><${KV} a="Descrição" b=${p.descricao} p /><${KV} a="Código" b=${p.codigo} />
        ${p.oem && p.oem.length ? html`<${KV} a="Cód. montadora" b=${p.oem.slice(0, 2).join(" / ")} p />` : null}
        <${KV} a="Aplicação" b=${(e.aplicacoes || []).slice(0, 2).join(" · ") || "—"} p />
        ${p.medidas ? html`<${KV} a="Medidas" b=${p.medidas} p />` : null}
        <${KV} a="Valor de referência" b=${precoRef(e)} />
        ${e.estoque ? html`<div class="nota"><span class="selo">Tem no estoque</span>${e.estoque.descricao} (${e.estoque.qtd} un)</div>` : null}
        ${conv.length ? html`<div class="nota">Conversão: ${conv.slice(0, 4).map(c => c.marca.replace("Montadora (original)", "Montadora") + " " + c.codigos.slice(0, 2).join(" / ")).join(" · ")}${conv.length > 4 ? " · e mais " + (conv.length - 4) : ""}</div>` : null}
        ${e.conferir ? html`<div class="nota"><span class="selo atencao">Confira a versão</span>catálogo antigo para este ano</div>` : null}</section>`; })}
      ${itens.length > lim ? html`<button type="button" class="btn-barra claro" style="justify-content:center" onClick=${() => setLim(lim + 20)}>Ver mais (${itens.length - lim})</button>` : null}` : html`<div class="vazio">Nada com esse filtro.</div>`}` : null}
    <div style="margin-top:auto;flex-shrink:0"><button type="button" class="btn-barra curto" onClick=${() => setVerLista(true)}><${Ic} n="share" t=${20} />Ver lista (${lista.length})</button></div>
    ${fotoAberta ? html`<${Quadro} titulo=${fotoAberta.peca.marca + " " + fotoAberta.peca.codigo} onFechar=${() => setFotoAberta(null)}>
      <${FotoPeca} p=${fotoAberta.peca} grande />
      <p><b>${fotoAberta.peca.descricao}</b></p>
      ${fotoAberta.peca.medidas ? html`<${KV} a="Medidas" b=${fotoAberta.peca.medidas} p />` : null}
      <${KV} a="Aplicação" b=${(fotoAberta.aplicacoes || []).slice(0, 4).join(" · ") || "—"} p />
      <button type="button" class="btn-acao" onClick=${() => { adicionar(fotoAberta); setFotoAberta(null); }}>Adicionar item</button>
      <button type="button" class="link" onClick=${() => setFotoAberta(null)}>Fechar</button></${Quadro}>` : null}
    ${verLista ? html`<${Quadro} titulo=${"Lista de peças (" + lista.length + ")"} onFechar=${() => setVerLista(false)}>
      ${!lista.length ? html`<div class="vazio">A lista está vazia. Toque em “Adicionar item” nas peças.</div>` : html`<div class="lista-itens">${lista.map((x, i) => html`<div class="item-linha" key=${i}><span><b>${x.descricao}</b><br /><span class="nota">${x.marca} ${x.codigo}${x.carro ? " · " + x.carro : ""}${x.estoque ? " · estoque: " + x.estoque : ""}</span></span><button type="button" aria-label="Tirar da lista" onClick=${() => setLista(l => l.filter((_, j) => j !== i))}>Tirar</button></div>`)}</div>
        <button type="button" class="btn-acao" onClick=${compartilhar}>Enviar / copiar a lista</button>
        <button type="button" class="link" onClick=${() => { if (window.confirm("Limpar a lista?")) setLista([]); }}>Limpar a lista</button>`}
      <button type="button" class="link" onClick=${() => setVerLista(false)}>Fechar</button></${Quadro}>` : null}
  </${Tela}>`;
}

/* ---------------- HISTÓRICO DE SERVIÇOS ---------------- */
const ordensDoVeiculo = (dados, v) => dados.ordens.filter(o => !o._pendente && ((v.id && o.veiculo_id === v.id) || ((o.veiculo || {}).placa || "") === v.placa)).sort((a, b) => (b.criado_em || "").localeCompare(a.criado_em || ""));
function Historico() {
  const { dados } = useApp(); const pl = usarPlaca();
  const v = pl.veic;
  const ordens = useMemo(() => v ? ordensDoVeiculo(dados, v) : [], [dados.ordens, v]);
  const [itens, setItens] = useState({}), [erro, setErro] = useState(""), [aberta, setAberta] = useState(null);
  useEffect(() => { let vivo = true; setErro(""); const ids = ordens.map(o => o.id).filter(id => !itens[id]); if (!ids.length) return;
    api.itensDasOrdens(ids.slice(0, 60)).then(l => { if (!vivo) return; const m = {}; ids.forEach(id => { m[id] = []; }); l.forEach(i => { (m[i.ordem_id] = m[i.ordem_id] || []).push(i); }); setItens(x => ({ ...x, ...m })); })
      .catch(() => vivo && setErro("Não deu para carregar os serviços de cada O.S. (sem internet?). Mostrando só o que o cliente pediu."));
    return () => { vivo = false; }; }, [ordens]);
  const servicos = o => { const l = (itens[o.id] || []).filter(i => i.tipo === "servico" && i.aprovado !== false).map(i => i.descricao); if (l.length) return l; return o.reclamacao ? [o.reclamacao] : []; };
  return html`<${Tela} tela="historico" ajuda="Busque a placa: aparecem todas as O.S. do carro, da mais nova para a mais antiga, com a data, o KM e os serviços feitos. Toque em uma O.S. para ver os detalhes (sem preço).">
    <${BuscaPlaca} id="hs-placa" pl=${pl} /><${Veiculo} v=${v} />
    ${erro ? html`<div class="nota" style="padding:0 6px">${erro}</div>` : null}
    ${!v ? html`<div class="vazio">Digite a placa para ver o histórico de serviços.</div>` : !ordens.length ? html`<div class="vazio">Nenhuma O.S. deste veículo no sistema.</div>` : null}
    ${ordens.map(o => html`<${Cartao} key=${o.id} titulo=${fmtData((o.criado_em || "").slice(0, 10)) + (o.km_entrada ? " · " + fmtKm(o.km_entrada) : "")}>
      ${servicos(o).length ? servicos(o).map((s, i) => html`<div class="check" key=${i}><${Ic} n="check" t=${16} sw=${2.4} />${s}</div>`) : html`<div class="nota">${itens[o.id] ? "Sem serviço lançado." : "Carregando…"}</div>`}
      <div class="nota">${numOS(o.numero)} · ${(situacaoOS(o) || STATUS[o.status] || {}).t || o.status}${o.mecanico_nome ? " · " + o.mecanico_nome : ""}</div>
      <button type="button" class="btn-barra" style="justify-content:center" data-os=${o.id} onClick=${() => setAberta(o)}><${Ic} n="os" t=${22} />Ver ${numOS(o.numero)}</button></${Cartao}>`)}
    ${aberta ? html`<${OSDetalhe} o=${aberta} onFechar=${() => setAberta(null)} />` : null}
  </${Tela}>`;
}

/* ---------------- foto da peça (acervo do catálogo: catalogo/fotos/<pasta>/<foto>.jpg; sempre que houver, aparece) ---------------- */
const urlFotoPeca = p => new URL("../catalogo/fotos/" + p.pasta + "/" + p.foto + ".jpg", import.meta.url).href;
function FotoPeca({ p, grande = false, onAbrir = null }) {
  const [falhou, setFalhou] = useState(false);
  if (!p.foto || falhou) return null;
  const img = html`<img class=${grande ? "foto-peca grande" : "foto-peca"} loading=${grande ? "eager" : "lazy"} alt=${"Foto da peça " + p.codigo} src=${urlFotoPeca(p)} onError=${() => setFalhou(true)} />`;
  return onAbrir ? html`<button type="button" class="foto-peca-btn" aria-label=${"Ampliar a foto da peça " + p.codigo} onClick=${onAbrir}>${img}</button>` : img;
}

/* ---------------- CONSULTAR O.S. ---------------- */
function OSConsulta() {
  const { dados, perfil } = useApp(); const pl = usarPlaca();
  const v = pl.veic, ver = pode(perfil, "verValores");
  const ordens = useMemo(() => v ? ordensDoVeiculo(dados, v) : [], [dados.ordens, v]);
  const [q, setQ] = useState(""), [aberta, setAberta] = useState(null);
  const porNumero = useMemo(() => { const d = soDig(q); if (!d) return []; return dados.ordens.filter(o => String(o.numero) === String(+d)).slice(0, 3); }, [q, dados.ordens]);
  const lista = v ? ordens : porNumero;
  return html`<${Tela} tela="osconsulta" ajuda="Busque a placa (ou digite o número da O.S.) e veja as O.S. do carro com abertura, situação e serviços. “Ver O.S.” mostra os serviços e as peças; na O.S. em andamento, o responsável acrescenta itens a orçar.">
    <${BuscaPlaca} id="oc-placa" pl=${pl} /><${Veiculo} v=${v} />
    ${!v ? html`<${Cartao} titulo="Ou pelo número da O.S."><input id="oc-num" class="inp livre" inputmode="numeric" autocomplete="off" placeholder="Ex.: 1927" value=${q} onInput=${e => setQ(e.target.value)} /></${Cartao}>` : null}
    ${!lista.length ? html`<div class="vazio">${v ? "Nenhuma O.S. deste veículo." : "Digite a placa ou o número da O.S."}</div>` : null}
    ${lista.map(o => html`<${Cartao} key=${o.id} titulo=${numOS(o.numero)}>
      <${KV} a="Abertura" b=${fmtData((o.criado_em || "").slice(0, 10))} /><${KV} a="Situação" b=${(situacaoOS(o) || STATUS[o.status] || {}).t || o.status} />
      <${KV} a="Serviços" b=${o.reclamacao ? String(o.reclamacao).slice(0, 80) : "—"} p />
      ${ver ? html`<${KV} a="Total" b=${reais(o.total)} />` : null}
      ${!v && (o.veiculo || {}).placa ? html`<${KV} a="Veículo" b=${[(o.veiculo || {}).modelo, exPlaca(o.veiculo.placa)].filter(Boolean).join(" · ")} p />` : null}
      <button type="button" class="btn-barra" data-os=${o.id} onClick=${() => setAberta(o)}><${Ic} n="os" t=${22} />Ver O.S.</button></${Cartao}>`)}
    ${aberta ? html`<${OSDetalhe} o=${aberta} onFechar=${() => setAberta(null)} />` : null}
  </${Tela}>`;
}


/* ---------------- INICIAR SERVIÇO (mecânico): O.S. pela placa → iniciar, pausar com motivo, finalizar marcando o que fez e indicando responsável ---------------- */
const MOTIVOS_PAUSA = ["Aguardando peças", "Aguardando aprovação do cliente", "Outro serviço na frente", "Fim do expediente", "Outro motivo"];
const hhmm = iso => iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
const minutosAp = s => { const ini = new Date(s.inicio).getTime(), fim = s.fim ? new Date(s.fim).getTime() : Date.now();
  const pausado = (Array.isArray(s.pausas) ? s.pausas : []).reduce((t, p) => t + (p.em ? ((p.retomado_em ? new Date(p.retomado_em).getTime() : (s.fim ? new Date(s.fim).getTime() : Date.now())) - new Date(p.em).getTime()) : 0), 0);
  return Math.max(0, Math.round((fim - ini - pausado) / 60000)); };
const tempoTxt = min => min >= 60 ? Math.floor(min / 60) + "h" + (min % 60 ? String(min % 60).padStart(2, "0") : "") : min + " min";
const CH_PLACA_PEDIDO = "dtcar-app-placa-pedido";   // placa levada de "Iniciar serviço" para o pedido de orçamento
/** O.S. (resumo do cabeçalho) + itens de serviço carregados, para a tela do serviço */
function usarOS(o) {
  const [det, setDet] = useState(null), [erro, setErro] = useState("");
  const carregar = () => o.id ? api.ordem(o.id).then(d => { setDet(d); setErro(""); }).catch(() => setErro("Não deu para carregar os itens da O.S. (sem internet?).")) : Promise.resolve();
  // serviço começado pela placa, ainda sem O.S. (v66): não há o que carregar
  useEffect(() => { let vivo = true; setDet(o.id ? null : { itens: [], eventos: [] }); if (!o.id) return undefined;
    api.ordem(o.id).then(d => vivo && setDet(d)).catch(() => vivo && setErro("Não deu para carregar os itens da O.S. (sem internet?).")); return () => { vivo = false; }; }, [o.id]);
  const servicos = (det && det.itens || []).filter(i => i.tipo === "servico" && i.aprovado !== false);
  const aOrcar = (det && det.eventos || []).filter(e => e.tipo === "a_orcar");
  return { det, erro, servicos, aOrcar, recarregar: carregar };
}
/** o que precisa ser feito no carro (sem preço) */
function OQueFazer({ o, os }) {
  return html`${o.reclamacao ? html`<div class="sec"><h3>O que o cliente pediu</h3><${Pedido} texto=${o.reclamacao} /></div>` : null}
    <div class="sec"><h3>Serviços</h3>${os.erro ? html`<div class="nota">${os.erro}</div>` : !os.det ? html`<div class="nota">Carregando…</div>` : os.servicos.length ? os.servicos.map(i => html`<div class="check" key=${i.id}><${Ic} n="check" t=${16} sw=${2.4} />${i.descricao}${i.executado ? html` <span class="selo">Feito</span>` : null}</div>`) : html`<div class="nota">Nenhum serviço lançado ainda (veja o pedido acima).</div>`}</div>
    ${os.aOrcar.length ? html`<div class="sec"><h3>Itens a orçar (pedidos pelo app)</h3>${os.aOrcar.map(e => html`<div class="acrescimo" key=${e.id}>— ${e.usuario_nome || "App"}: ${e.texto}</div>`)}</div>` : null}`;
}
function ServicoAberto({ s, o, onMudou }) {
  const { perfil, dados, avisar } = useApp();
  const os = usarOS(o);
  const [pausar, setPausar] = useState(false), [motivo, setMotivo] = useState(""), [outro, setOutro] = useState(""), [finalizar, setFinalizar] = useState(false), [feitos, setFeitos] = useState({}), [resp, setResp] = useState({}), [salvando, setSalvando] = useState(false);
  const [feitoTxt, setFeitoTxt] = useState(s.feito_texto || "");
  const semOS = !s.ordem_id;   // começou pela placa e a O.S. ainda não foi aberta
  const veic = semOS ? (dados.veiculos.find(v => v.id === s.veiculo_id) || dados.veiculos.find(v => normPlaca(v.placa) === normPlaca(s.placa)) || { placa: s.placa }) : (o.veiculo || {});
  const doOutro = s.perfil_id !== perfil.id;   // o administrador mexendo no serviço de um mecânico
  const pessoas = (dados.perfis || []).filter(p => p.id !== s.perfil_id && p.ativo !== false && p.papel !== "pendente");
  const agora = () => new Date().toISOString();
  const gravar = async (patch, msg) => { setSalvando(true); try { await api.apontamentos.atualizar(s.id, patch); avisar(msg); await onMudou(); } catch (x) { avisar("Não deu: " + (x.message || x), true); } finally { setSalvando(false); } };
  const confirmarPausa = () => { const m = motivo === "Outro motivo" ? outro.trim() : motivo; if (!m) return avisar("Escolha o motivo da pausa.", true);
    setPausar(false); gravar({ situacao: "pausado", motivo_pausa: m, pausas: (Array.isArray(s.pausas) ? s.pausas : []).concat([{ em: agora(), motivo: m }]) }, "Serviço pausado: " + m + "."); };
  const retomar = () => { const ps = (Array.isArray(s.pausas) ? s.pausas : []).map((p, i, l) => i === l.length - 1 && !p.retomado_em ? { ...p, retomado_em: agora() } : p);
    gravar({ situacao: "andamento", motivo_pausa: "", pausas: ps }, "Serviço retomado."); };
  const confirmarFim = async () => {
    const txt = feitoTxt.trim();
    if (semOS && !txt) return avisar("Escreva o que você fez no carro: é com isso que o serviço entra na O.S. depois.", true);
    const exec = os.servicos.filter(i => feitos[i.id]);
    const ind = os.servicos.filter(i => !feitos[i.id] && !i.executado && resp[i.id]).map(i => { const p = pessoas.find(x => x.id === resp[i.id]); return { item_id: i.id, descricao: i.descricao, para_id: p.id, para_nome: p.nome, em: agora(), visto_em: null }; });
    setFinalizar(false); setSalvando(true);
    try {
      // os itens feitos ficam marcados na O.S. (mesmo caminho do sistema: salvarItens); se falhar, o apontamento ainda guarda a lista
      // só a coluna "executado" vai para a O.S. (o upsert do PostgREST grava só o que é enviado): nada de preço, quantidade ou aprovação da cópia antiga
      if (exec.length) { try { await api.salvarItens(o.id, exec.map(i => ({ id: i.id, posicao: i.posicao, executado: true })), []); } catch (e) { avisar("Os itens não puderam ser marcados na O.S. (" + (e.message || e) + "), mas o serviço foi finalizado.", true); } }
      const ps = (Array.isArray(s.pausas) ? s.pausas : []).map((p, i, l) => i === l.length - 1 && !p.retomado_em ? { ...p, retomado_em: agora() } : p);
      const fim = { situacao: "finalizado", fim: agora(), motivo_pausa: "", pausas: ps, itens_executados: exec.map(i => i.id), indicacoes: (Array.isArray(s.indicacoes) ? s.indicacoes : []).concat(ind) };
      if (s.avulso) fim.feito_texto = txt;
      await api.apontamentos.atualizar(s.id, fim);
      avisar("Serviço finalizado" + (ind.length ? ": " + ind.length + " etapa(s) indicada(s) a outro responsável." : ".")); await onMudou();
    } catch (x) { avisar("Não deu para finalizar: " + (x.message || x), true); } finally { setSalvando(false); }
  };
  return html`<${Cartao} titulo=${(s.situacao === "pausado" ? "Pausado · " : "Em andamento · ") + (semOS ? "sem O.S." : numOS(o.numero))} id=${"sv-" + s.id}>
    ${doOutro ? html`<${KV} a="Mecânico" b=${s.perfil_nome} p />` : null}
    <${KV} a="Veículo" b=${[exPlaca(veic.placa), veic.marca, veic.modelo].filter(Boolean).join(" ") || "—"} p />
    ${(o.cliente || {}).nome ? html`<${KV} a="Cliente" b=${o.cliente.nome} p />` : null}
    ${semOS ? html`<div class="nota" data-sem-os>Começou sem O.S. Quando a O.S. deste carro for aberta, este serviço entra nela sozinho.</div>` : null}
    <${KV} a="Início" b=${new Date(s.inicio).toLocaleDateString("pt-BR") + " " + hhmm(s.inicio) + " · " + tempoTxt(minutosAp(s)) + " trabalhados"} p />
    ${s.situacao === "pausado" ? html`<div class="nota"><span class="selo atencao">Pausado</span>${s.motivo_pausa}</div>` : null}
    ${semOS ? null : html`<${OQueFazer} o=${o} os=${os} />`}
    <div class="linha" style="gap:8px;flex-wrap:wrap">
      ${s.situacao === "pausado" ? html`<button type="button" class="btn-barra claro" data-retomar=${s.id} disabled=${salvando} onClick=${retomar}><${Ic} n="os" t=${20} />Retomar</button>`
        : html`<button type="button" class="btn-barra claro" data-pausar=${s.id} disabled=${salvando} onClick=${() => setPausar(true)}><${Ic} n="x" t=${20} />Pausar</button>`}
      <button type="button" class="btn-barra" data-finalizar=${s.id} disabled=${salvando || !os.det} onClick=${() => setFinalizar(true)}><${Ic} n="check" t=${20} />Finalizar</button></div>
    ${pausar ? html`<${Quadro} titulo="Pausar o serviço" onFechar=${() => setPausar(false)}>
      <p class="nota">Por que está pausando? O sistema fica sabendo.</p>
      <div class="chips" role="group" aria-label="Motivo">${MOTIVOS_PAUSA.map(m => html`<button type="button" key=${m} class="btn-chip" aria-pressed=${motivo === m ? "true" : "false"} onClick=${() => setMotivo(m)}>${m}</button>`)}</div>
      ${motivo === "Outro motivo" ? html`<input id="sv-outro" class="inp livre" autocomplete="off" placeholder="Qual?" value=${outro} onInput=${e => setOutro(e.target.value)} />` : null}
      <button type="button" class="btn-acao" id="sv-pausar-ok" onClick=${confirmarPausa}>Pausar</button>
      <button type="button" class="link" onClick=${() => setPausar(false)}>Cancelar</button></${Quadro}>` : null}
    ${finalizar ? html`<${Quadro} titulo="Finalizar o serviço" onFechar=${() => setFinalizar(false)}>
      ${semOS ? html`<p class="nota">${doOutro ? "Escreva o que " + s.perfil_nome + " fez. Quando a O.S. for aberta, o serviço entra nela no nome dele." : "Escreva o que você fez. Quando a O.S. for aberta, o serviço entra nela no seu nome."}</p>
        <textarea id="sv-feito" class="inp livre" rows="4" placeholder="Ex.: troca da embreagem, peça trazida pela empresa" value=${feitoTxt} onInput=${e => setFeitoTxt(e.target.value)}></textarea>`
      : html`<p class="nota">${doOutro ? "Marque o que " + s.perfil_nome + " executou." : "Marque o que você executou."} O que não é ${doOutro ? "dele" : "seu"}, indique o responsável: a pessoa recebe o aviso no app.</p>`}
      ${semOS ? null : os.servicos.length ? os.servicos.map(i => html`<div class="fim-item" key=${i.id}>
        <label class="marcar" style="min-height:40px"><input type="checkbox" data-feito=${i.id} checked=${!!feitos[i.id] || !!i.executado} disabled=${!!i.executado} onChange=${e => setFeitos(f => ({ ...f, [i.id]: e.target.checked }))} /><span>${i.descricao}${i.executado ? " (já feito)" : ""}</span></label>
        ${!feitos[i.id] && !i.executado ? html`<select class="inp livre" data-resp=${i.id} value=${resp[i.id] || ""} onChange=${e => setResp(r => ({ ...r, [i.id]: e.target.value }))}><option value="">Responsável: ninguém indicado</option>${pessoas.map(p => html`<option key=${p.id} value=${p.id}>${p.nome}</option>`)}</select>` : null}</div>`)
        : html`<div class="nota">Esta O.S. ainda não tem serviços lançados. Finalize mesmo assim ou acrescente itens a orçar na consulta da O.S.</div>`}
      <button type="button" class="btn-acao" id="sv-fim-ok" onClick=${confirmarFim}>Finalizar serviço</button>
      <button type="button" class="link" onClick=${() => setFinalizar(false)}>Cancelar</button></${Quadro}>` : null}
  </${Cartao}>`;
}
function Servico() {
  const { perfil, dados, avisar, indicacoes, recarregarServicos } = useApp(); const pl = usarPlaca();
  useEffect(() => { recarregarServicos(); }, []);
  const v = pl.veic;
  const meus = dados.meusAbertos || [], andamento = meus.find(x => x.situacao === "andamento"), pausados = meus.filter(x => x.situacao === "pausado");
  // administrador (pedido do Danilo, 07/12/2026): inicia o serviço INDICANDO o mecânico — o serviço entra no nome dele (aparece em "Meus serviços"
  // e em "Iniciar serviço" no app dele) — e também pausa e finaliza os serviços dos mecânicos. Sem SQL: é o mesmo apontamento do v60/v66.
  const admin = perfil.papel === "admin";
  const [mec, setMec] = useState(""), [outros, setOutros] = useState([]);
  const mecanicos = admin ? (dados.perfis || []).filter(p => p.id !== perfil.id && p.ativo !== false && (p.papel === "mecanico" || p.papel === "consultor")) : [];
  const alvo = admin ? mecanicos.find(p => p.id === mec) : perfil;
  const lerOutros = async () => { if (!admin) return; try { const l = await api.apontamentos.listar({ abertos: true }); setOutros((l || []).filter(a => a.perfil_id !== perfil.id)); } catch (e) { /* sem internet: fica o que tinha */ } };
  useEffect(() => { lerOutros(); }, []);
  const atualizar = async () => { await recarregarServicos(); await lerOutros(); };
  const doAlvo = admin ? outros.filter(a => a.perfil_id === mec) : meus, andamentoAlvo = admin ? doAlvo.find(x => x.situacao === "andamento") : andamento;
  const nomeAlvo = admin ? (alvo ? alvo.nome : "") : "";
  const ordemDe = s => dados.ordens.find(o => o.id === s.ordem_id) || { id: s.ordem_id, numero: s.os_numero, veiculo: {}, cliente: {} };
  const abertas = useMemo(() => v ? ordensDoVeiculo(dados, v).filter(ABERTA) : [], [dados.ordens, v]);
  const [iniciando, setIniciando] = useState(false);
  /** começa pela placa, sem O.S. (pedido do Danilo em 28/11/2026): o mecânico não fica impedido de dar entrada no carro */
  const iniciarSemOS = async () => {
    if (!alvo) return avisar("Escolha o mecânico que vai fazer o serviço.", true);
    if (andamentoAlvo) return avisar(admin ? nomeAlvo + " está com outro serviço em andamento. Ele precisa pausar ou finalizar antes." : "Pause ou finalize o serviço em andamento antes de iniciar outro.", true);
    if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(normPlaca(placaSem))) return avisar("Confira a placa: são 3 letras e 4 caracteres (ex.: ABC1D23).", true);
    setIniciando(true);
    try { await api.apontamentos.abrir({ placa: placaSem, veiculo_id: v ? v.id : null, perfil_id: alvo.id, perfil_nome: alvo.nome });
      avisar(admin ? "Serviço iniciado no " + exPlaca(placaSem) + " para " + nomeAlvo + ". Aparece em Meus serviços dele." : "Serviço iniciado no " + exPlaca(placaSem) + ". Quando a O.S. for aberta, ele entra nela."); pl.limpar(); await atualizar(); }
    catch (x) { avisar("Não deu para iniciar: " + (x.message || x), true); } finally { setIniciando(false); }
  };
  const iniciar = async o => {
    if (!alvo) return avisar("Escolha o mecânico que vai fazer o serviço.", true);
    if (andamentoAlvo) return avisar(admin ? nomeAlvo + " está com outro serviço em andamento. Ele precisa pausar ou finalizar antes." : "Pause ou finalize o serviço em andamento antes de iniciar outro.", true);
    setIniciando(true);
    try { await api.apontamentos.abrir({ ordem_id: o.id, os_numero: o.numero, perfil_id: alvo.id, perfil_nome: alvo.nome });
      if (admin) await api.evento(o.id, "servico", "Serviço iniciado para " + alvo.nome + " por " + perfil.nome + " (app).", perfil.nome).catch(() => {});
      avisar(admin ? "Serviço iniciado na " + numOS(o.numero) + " para " + nomeAlvo + ". Aparece em Meus serviços dele." : "Serviço iniciado na " + numOS(o.numero) + "."); pl.limpar(); await atualizar(); }
    catch (x) { avisar("Não deu para iniciar: " + (x.message || x), true); } finally { setIniciando(false); }
  };
  const placaSem = v ? v.placa : (pl.placa.naoAchou ? normPlaca(pl.placa.texto) : "");   // carro sem O.S. (ou placa fora do cadastro): segue para o pedido de orçamento
  const pedirOrcamento = () => { try { sessionStorage.setItem(CH_PLACA_PEDIDO, placaSem); } catch (e) { /* nada */ } ir("orcamento"); };
  const verIndicacao = async i => { try { await api.apontamentos.visto(i.apontamento_id); await recarregarServicos(); } catch (x) { avisar("Não deu: " + (x.message || x), true); } };
  // qualquer avulso ainda aberto deste carro (solto ou já ligado numa O.S. que não está mais aberta) conta como começado
  const jaComecei = placaSem && doAlvo.some(s => s.avulso && normPlaca(s.placa) === normPlaca(placaSem));
  const ajuda = "Busque a placa: se o carro tem O.S. aberta, aparece o que precisa ser feito e o botão Iniciar serviço. Sem O.S., você pode iniciar o serviço mesmo assim (ele entra na O.S. quando ela for aberta) ou pedir orçamento. Só um serviço em andamento por vez: para abrir outro, pause (com o motivo) ou finalize. Ao finalizar, marque o que você fez e indique o responsável pelo resto.";
  return html`<${Tela} tela="servico" ajuda=${ajuda}>
    ${indicacoes.length ? html`<${Cartao} titulo="Avisos" id="sv-avisos">${indicacoes.map(i => html`<div class="aviso-orc" key=${i.apontamento_id + i.item_id + i.em}>
      <div><b>${i.de_nome}</b> indicou você: <b>${i.descricao}</b>${i.os_numero ? " · " + numOS(i.os_numero) : ""}<br /><span class="nota">${new Date(i.em).toLocaleDateString("pt-BR")} ${hhmm(i.em)}</span></div>
      <button type="button" class="btn-barra curto claro" data-indicacao=${i.apontamento_id} onClick=${() => verIndicacao(i)}>OK</button></div>`)}</${Cartao}>` : null}
    ${andamento ? html`<${ServicoAberto} s=${andamento} o=${ordemDe(andamento)} onMudou=${atualizar} />` : null}
    ${pausados.map(s => html`<${ServicoAberto} key=${s.id} s=${s} o=${ordemDe(s)} onMudou=${atualizar} />`)}
    ${admin && outros.length ? html`<div class="sec" id="sv-dos-mecanicos"><h3>Com os mecânicos agora</h3><div class="nota">Você pode pausar e finalizar no nome deles.</div></div>` : null}
    ${admin ? outros.map(s => html`<${ServicoAberto} key=${s.id} s=${s} o=${ordemDe(s)} onMudou=${atualizar} />`) : null}
    ${admin ? html`<${Cartao} titulo="Quem vai fazer o serviço?" id="sv-mecanico"><label class="rot" for="sv-mec">Mecânico</label>
      <select id="sv-mec" class="inp livre" value=${mec} onChange=${e => setMec(e.target.value)}><option value="">Escolha o mecânico</option>${mecanicos.map(p => html`<option key=${p.id} value=${p.id}>${p.nome}</option>`)}</select>
      <div class="nota">O serviço entra no nome dele e aparece em Meus serviços, no app dele. Você pausa e finaliza por aqui também.</div></${Cartao}>` : null}
    <${BuscaPlaca} id="sv-placa" titulo=${andamentoAlvo ? "Outro carro (pause ou finalize antes)" : "Qual carro vai mexer?"} pl=${pl} /><${Veiculo} v=${v} />
    ${placaSem && !abertas.length ? html`<div class="vazio">${v ? "Este carro não tem O.S. aberta." : "Placa fora do cadastro e sem O.S."}
      ${jaComecei ? html`<br /><span class="nota">${admin ? nomeAlvo + " já está com o serviço" : "Você já iniciou o serviço"} neste carro (acima).</span>`
        : html`<br /><button type="button" class="btn-acao" id="sv-sem-os" style="margin-top:10px" disabled=${!!andamentoAlvo || iniciando || (admin && !alvo)} onClick=${iniciarSemOS}>Iniciar serviço sem O.S.</button>
        ${andamentoAlvo ? html`<div class="nota">${admin ? "Este mecânico precisa pausar ou finalizar o serviço em andamento." : "Pause ou finalize o serviço em andamento para iniciar este."}</div>` : html`<div class="nota">Quando a O.S. deste carro for aberta, o serviço entra nela no ${admin ? "nome do mecânico" : "seu nome"}.</div>`}`}
      <button type="button" class="btn-barra claro" id="sv-pedir" style="margin-top:10px" onClick=${pedirOrcamento}>Pedir orçamento para este carro</button></div>` : null}
    ${abertas.filter(o => !doAlvo.some(s => s.ordem_id === o.id)).map(o => html`<${CartaoOS} key=${o.id} o=${o} iniciar=${() => iniciar(o)} bloqueado=${!!andamentoAlvo || iniciando || (admin && !alvo)} />`)}
  </${Tela}>`;
}
function CartaoOS({ o, iniciar, bloqueado }) {
  const { perfil } = useApp();
  const os = usarOS(o);
  return html`<${Cartao} titulo=${numOS(o.numero) + " · " + etapaTexto(o)}>
    ${o.mecanico_nome ? html`<${KV} a="Responsável" b=${o.mecanico_nome} p />` : null}
    <${OQueFazer} o=${o} os=${os} />
    <button type="button" class="btn-acao" data-iniciar=${o.id} disabled=${bloqueado} onClick=${iniciar}>Iniciar serviço</button>
    ${bloqueado ? html`<div class="nota">${perfil.papel === "admin" ? "Escolha o mecânico (que não esteja com outro serviço em andamento) para iniciar este." : "Pause ou finalize o serviço em andamento para iniciar este."}</div>` : null}</${Cartao}>`;
}

/* ---------------- AGENDA (lista): administrador vê todos; colaborador só os dele ---------------- */
const SIT_AG = { agendado: "Agendado", confirmado: "Confirmado", chegou: "Chegou", faltou: "Faltou", cancelado: "Cancelado" };
function AgendaLista() {
  const { perfil } = useApp();
  const [lista, setLista] = useState(null), [erro, setErro] = useState("");
  useEffect(() => { let vivo = true; api.agenda.listar({ de: hojeISO() }).then(l => vivo && setLista(l)).catch(e => vivo && setErro("Não deu para carregar a agenda (" + (e.message || "sem internet") + ").")); return () => { vivo = false; }; }, []);
  const admin = perfil.papel === "admin";
  const minha = (lista || []).filter(a => a.situacao !== "cancelado" && (admin || a.mecanico_id === perfil.id));
  const dias = [...new Set(minha.map(a => a.data))];
  const diaTxt = d => { const x = new Date(d + "T12:00:00"); return SEM_EXT[x.getDay()] + ", " + d.slice(8, 10) + "/" + d.slice(5, 7); };
  return html`<${Tela} tela="agenda" ajuda=${admin ? "Todos os carros agendados daqui para a frente, por dia, com o mecânico de cada um." : "Os carros agendados para você mexer, por dia. O administrador define o mecânico no sistema."}>
    ${erro ? html`<div class="erro">${erro}</div>` : !lista ? html`<div class="carregando">Carregando a agenda…</div>` : null}
    ${lista && !dias.length ? html`<div class="vazio">${admin ? "Nenhum serviço agendado daqui para a frente." : "Nenhum carro agendado para você. Quando o administrador marcar um agendamento no seu nome, ele aparece aqui."}</div>` : null}
    ${dias.map(d => html`<${Cartao} key=${d} titulo=${diaTxt(d)}>${minha.filter(a => a.data === d).map(a => { const v = a.veiculo || {}; return html`<div class="ag-item" key=${a.id}>
      <div class="ag-hora">${a.hora ? String(a.hora).slice(0, 5) : "sem hora"}</div>
      <div class="ag-meio"><b>${[exPlaca(v.placa), v.marca, v.modelo].filter(Boolean).join(" ") || "Veículo a confirmar"}</b><span>${(a.cliente || {}).nome || ""}</span><span>${a.servico}</span>
        <span class="nota">${SIT_AG[a.situacao] || a.situacao}${admin ? " · " + (a.mecanico_nome || "mecânico não definido") : ""}</span></div></div>`; })}</${Cartao}>`)}
  </${Tela}>`;
}

/* ---------------- MEUS SERVIÇOS: carros em que a pessoa mexeu, por quinzena ---------------- */
const quinzenaDe = iso => { const d = new Date(iso); const q = d.getDate() <= 15 ? 1 : 2; return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + q; };
const quinzenaTxt = k => { const [a, m, q] = k.split("-"); const mes = MESES[Number(m) - 1]; const ult = new Date(Number(a), Number(m), 0).getDate(); return (q === "1" ? "1 a 15" : "16 a " + ult) + " de " + mes + " de " + a; };
function MeusServicos() {
  const { perfil, dados } = useApp();
  const [lista, setLista] = useState(null), [erro, setErro] = useState("");
  useEffect(() => { let vivo = true; api.apontamentos.listar({ perfil_id: perfil.id, desde: new Date(Date.now() - 120 * 86400000).toISOString() }).then(l => vivo && setLista(l)).catch(e => vivo && setErro("Não deu para carregar (" + (e.message || "sem internet") + ").")); return () => { vivo = false; }; }, []);
  const grupos = useMemo(() => { const g = new Map(); (lista || []).forEach(s => { const k = quinzenaDe(s.inicio); (g.get(k) || g.set(k, []).get(k)).push(s); }); return [...g.entries()].sort((a, b) => b[0].localeCompare(a[0])); }, [lista]);
  const ordemDe = s => dados.ordens.find(o => o.id === s.ordem_id) || { numero: s.os_numero, veiculo: s.ordem_id ? {} : (dados.veiculos.find(v => v.id === s.veiculo_id) || { placa: s.placa }) };
  return html`<${Tela} tela="meus" ajuda="Os carros em que você mexeu, por quinzena (1 a 15 e 16 ao fim do mês), com o tempo trabalhado em cada um. Vem do botão Iniciar serviço.">
    ${erro ? html`<div class="erro">${erro}</div>` : !lista ? html`<div class="carregando">Carregando…</div>` : null}
    ${lista && !grupos.length ? html`<div class="vazio">Nenhum serviço apontado ainda. Use “Iniciar serviço” quando pegar um carro.</div>` : null}
    ${grupos.map(([k, l]) => html`<${Cartao} key=${k} titulo=${quinzenaTxt(k)}>
      <div class="nota" style="margin-bottom:4px"><b>${new Set(l.map(s => s.ordem_id || "placa:" + normPlaca(s.placa))).size}</b> carro(s) · <b>${l.length}</b> serviço(s) · <b>${tempoTxt(l.reduce((t, s) => t + minutosAp(s), 0))}</b></div>
      ${l.map(s => { const o = ordemDe(s), v = o.veiculo || {}; return html`<div class="ag-item" key=${s.id}><div class="ag-hora">${new Date(s.inicio).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</div>
        <div class="ag-meio"><b>${[exPlaca(v.placa), v.marca, v.modelo].filter(Boolean).join(" ") || numOS(o.numero)}</b><span>${s.ordem_id ? numOS(o.numero) : "sem O.S. ainda"} · ${tempoTxt(minutosAp(s))} · ${s.situacao === "finalizado" ? "Finalizado" : s.situacao === "pausado" ? "Pausado" : "Em andamento"}</span>
          ${(s.itens_executados || []).length ? html`<span class="nota">${s.itens_executados.length} item(ns) executado(s)</span>` : null}
          ${s.feito_texto ? html`<span class="nota">${s.feito_texto}</span>` : null}</div></div>`; })}</${Cartao}>`)}
  </${Tela}>`;
}

/* ---------------- AJUDA (acesso, digital, versão, sair) ---------------- */
function Ajuda() {
  const { perfil, sair, nativo, telas } = useApp();
  const [disp, setDisp] = useState(false), [ligada, setLigada] = useState(nativo.digital.ligada());
  useEffect(() => { nativo.digital.disponivel().then(setDisp); }, []);
  const alternar = async () => { if (ligada) { nativo.digital.desligar(); setLigada(false); } else { const ok = await nativo.digital.ativar(); setLigada(!!ok); } };
  return html`<div class="app"><${Cabecalho} /><main class="folha">
    <div class="titulo"><div class="meio"><${Ic} n="help" t=${22} sw=${1.9} /><b>AJUDA</b></div></div>
    <${Cartao} titulo="Seu acesso"><div class="linha-valor"><span>Nome</span><b>${perfil.nome}</b></div><div class="linha-valor"><span>E-mail</span><b>${perfil.email || ""}</b></div><div class="linha-valor"><span>Acesso</span><b>${{ admin: "Administrador", consultor: "Consultor", mecanico: "Mecânico" }[perfil.papel] || perfil.papel}</b></div>
      <div class="linha-valor"><span>Telas liberadas</span><b>${telas.length ? TELAS.filter(t => telas.includes(t.r)).map(t => t.aba).join(", ") : "nenhuma"}</b></div>
      ${disp ? html`<div class="chave" id="bloco-digital"><span>Entrar com a digital</span><button type="button" role="switch" aria-label="Entrar com a digital" aria-checked=${ligada ? "true" : "false"} data-acao="chave-digital" onClick=${alternar}></button></div>` : null}
      <div class="nota">Neste app ninguém altera O.S. nem lança preço: o orçamento é um pedido que o sistema monta. Na O.S. em andamento, o responsável acrescenta itens a orçar.</div></${Cartao}>
    <${Cartao} titulo="Como usar"><div class="nota">Cada tela tem a própria busca de placa (placa do cadastro não custa nada). Óleo e Peças mostram o catálogo com o que há no estoque. Orçamentos manda o pedido para o sistema e mostra os abertos e os aprovados; Agendar grava na hora. O botão Voltar do celular volta ao Início; no Início, sai do app.</div></${Cartao}>
    <${Cartao} titulo="Sobre o app"><div class="linha-valor"><span>Versão</span><b>${nativo.VERSAO}</b></div><div class="nota">DTCar Centro Automotivo. As telas chegam pelo site: não precisa instalar de novo quando algo muda.</div>
      <button type="button" class="btn-barra claro" style="justify-content:center" onClick=${sair}>SAIR DO APP</button></${Cartao}>
  </main><${Rodape} tela="ajuda" /></div>`;
}

/* ---------------- DIAGNÓSTICO OBD (18/11/2026) ----------------
 * Etapa 1: só LEITURA. Nada é gravado no banco e nada é escrito no carro (não apaga falha).
 * O adaptador é lido pelo plugin nativo do APK (app/plugins/obd/); quem entende de OBD é o js/obd.js.
 * Serve para triagem na recepção e para conferir o reparo na entrega: é só motor e emissões.
 * ABS, airbag, câmbio e imobilizador NÃO saem por aqui (protocolo próprio de cada montadora) e o
 * OBD-II não tem quilometragem de painel. Isso está escrito na tela, para ninguém esperar o que não vem.
 */
const ROTAS = { inicio: Inicio, ajuda: Ajuda, servico: Servico, oleo: Oleo, orcamento: Orcamentos, agendar: Agendar, agenda: AgendaLista, peca: Peca, historico: Historico, meus: MeusServicos, osconsulta: OSConsulta,
  obd: Obd, modulos: Modulos, atuadores: Atuadores, aprendizados: Aprendizados, bico: Bico };
/** Pilha das telas visitadas: o botão Voltar do celular volta para a tela anterior, uma por vez, e só sai do app no Início
 *  (pedido do Danilo, 16/11/2026 à noite). "voltando" evita empilhar a própria volta. */
const pilha = [];
let voltando = false;
function registrarRota(r) { if (voltando) { voltando = false; return; } if (r === "inicio") { pilha.length = 0; } if (pilha[pilha.length - 1] !== r) pilha.push(r); if (pilha.length > 30) pilha.splice(1, 1); }   // o Início é sempre o fundo da pilha
/** passo dentro de uma tela (formulário aberto, sistema escolhido): o Voltar desfaz o passo antes de trocar de tela */
function App({ usuario, nativo }) {
  const [rota, setRota] = useState(rotaAtual());
  // o aviso de "sem internet" some com um toque: na tela do OBD ele cobria os mostradores e assustava
  // sem motivo, porque a leitura do carro não passa pelo servidor
  const [semAviso, setSemAviso] = useState(false);
  const [dados, setDados] = useState({ clientes: [], veiculos: [], produtos: [], ordens: [], perfis: [], orcamentos: [], carregado: false, erro: "" });
  const [cfg, setCfg] = useState(cfgCompleta({})), [cfgOk, setCfgOk] = useState(false);
  const [placa, setPlaca] = useState({ texto: "" });
  const [toast, setToast] = useState(null);
  useEffect(() => { registrarRota(rotaAtual()); const f = () => { registrarRota(rotaAtual()); setRota(rotaAtual()); window.scrollTo(0, 0); }; window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f); }, []);
  const avisar = (msg, erro) => { setToast({ msg, erro }); clearTimeout(avisar.t); avisar.t = setTimeout(() => setToast(null), 4500); };
  const desdeOS = useRef(null);   // última leitura das O.S. (a recarga de cada minuto só traz as alteradas desde então)
  const carregar = async () => {
    try {
      const [clientes, veiculos, produtos, ordens, perfis, c, orcamentos] = await Promise.all([api.clientes.listar(), api.veiculos.listar(), api.produtos.listar(), api.ordens(), api.perfis().catch(() => []), api.config().catch(() => null), api.orcamentos.listar().catch(() => [])]);
      setDados({ clientes, veiculos, produtos, ordens, perfis, orcamentos, carregado: true, erro: "" }); desdeOS.current = new Date(Date.now() - 60000).toISOString(); if (c) { setCfg(cfgCompleta(c)); setCfgOk(true); }
    } catch (e) { setDados(d => ({ ...d, carregado: true, erro: "Não deu para carregar os dados do sistema (" + (e.message || "sem internet") + "). As buscas podem ficar incompletas." })); }
  };
  useEffect(() => { carregar(); }, []);
  // orçamentos e O.S. de novo a cada minuto com o app aberto: é assim que o aviso de "aprovado" chega a quem pediu
  const [tick, setTick] = useState(0);
  // os orçamentos são poucos e vêm inteiros; as O.S. só as alteradas desde a última leitura (api.alterados), para não baixar tudo a cada minuto
  const recarregarOrcamentos = async () => {
    try {
      const agora = new Date().toISOString();
      const [orcamentos, mudadas] = await Promise.all([api.orcamentos.listar(), desdeOS.current ? api.alterados("ordens", desdeOS.current).catch(() => []) : Promise.resolve([])]);
      desdeOS.current = agora;
      setDados(d => { const porId = Object.fromEntries((mudadas || []).map(o => [o.id, o])); const ordens = mudadas && mudadas.length ? d.ordens.map(o => porId[o.id] || o).concat(mudadas.filter(o => !d.ordens.some(x => x.id === o.id))) : d.ordens; return { ...d, orcamentos, ordens }; });
    } catch (e) {} setTick(t => t + 1); };
  useEffect(() => { const i = setInterval(() => { if (navigator.onLine !== false && !document.hidden) recarregarOrcamentos(); }, 60000); const vis = () => { if (!document.hidden) recarregarOrcamentos(); }; document.addEventListener("visibilitychange", vis); return () => { clearInterval(i); document.removeEventListener("visibilitychange", vis); }; }, []);
  const avisos = useMemo(() => avisosDe(dados.orcamentos, usuario), [dados.orcamentos, tick]);
  // serviços abertos da pessoa e indicações feitas para ela (v60): com o v60 ausente, listar devolve [] e nada quebra
  const recarregarServicos = async () => { try { const [meusAbertos, indicacoes] = await Promise.all([api.apontamentos.listar({ perfil_id: usuario.id, abertos: true }), api.apontamentos.indicadasPara(usuario.id)]); setDados(d => ({ ...d, meusAbertos, indicacoes })); } catch (e) { /* sem internet: fica o que tinha */ } };
  useEffect(() => { recarregarServicos(); const i = setInterval(() => { if (navigator.onLine !== false && !document.hidden) recarregarServicos(); }, 60000); return () => clearInterval(i); }, []);
  const indicacoes = dados.indicacoes || [];
  // horário de uso (Sistema › Equipe): fora dele a tela trava até o horário voltar (o administrador não tem limite); o tick confere a cada minuto
  const acessoAgora = cfgOk ? acessoApp(cfg, usuario) : { horario: usuario.horario || null };
  const fora = usuario.papel === "admin" ? "" : foraDoHorario(acessoAgora.horario);
  if (fora) return html`<div class="app"><header class="cab"><div class="cab-linha"><img src="../icons/logo-branco-sm.png" alt="DTCar Centro Automotivo" /><button type="button" class="sair" onClick=${nativo.sair}><${Ic} n="exit" t=${22} /> Sair</button></div></header>
    <main class="folha inicio"><div class="vazio" id="fora-horario"><b>Fora do horário de uso.</b><br />${fora}</div></main></div>`;
  // telas liberadas: o que veio no login e, carregados os Ajustes, o que o administrador tem gravado agora (Sistema › Equipe)
  const telas = cfgOk ? acessoApp(cfg, usuario).telas : (usuario.telas || []);
  const ctx = { perfil: usuario, dados, cfg, telas, avisos, indicacoes, avisar, recarregar: carregar, recarregarOrcamentos, recarregarServicos, sair: nativo.sair, nativo };
  const Tela = (ROTAS[rota] && (rota === "inicio" || rota === "ajuda" || telas.includes(rota))) ? ROTAS[rota] : Inicio; // tela não liberada cai no Início
  return html`<${Ctx.Provider} value=${ctx}>
    ${dados.erro && !semAviso ? html`<div class="toast erro" role="alert" style="bottom:auto;top:8px" onClick=${() => setSemAviso(true)}>
      ${rota === "obd" ? "Sem internet agora: a leitura do carro funciona do mesmo jeito (ela sai do adaptador, não do servidor). Só as buscas do sistema ficam incompletas." : dados.erro}
      <span class="toast-fechar">toque para fechar</span></div>` : null}
    <${Tela} key=${rota} />
    ${toast ? html`<div class=${"toast" + (toast.erro ? " erro" : "")} role="status">${toast.msg}</div>` : null}</${Ctx.Provider}>`;
}

/** chamado pelo app.js depois do login (e da digital) */
export function montar(usuario, nativo) {
  if (!ROTAS_RE.test(location.hash)) location.hash = "#/inicio";
  const raiz = document.getElementById("raiz"); raiz.innerHTML = "";
  render(html`<${App} usuario=${usuario} nativo=${nativo} />`, raiz);
}
export function desmontar() { limparPlacaGuardada(); pilha.length = 0; render(null, document.getElementById("raiz")); }
/** botão Voltar do celular (app.js): fecha o quadro aberto; senão vai para o Início; no Início devolve false (o app sai) */
export function voltar() {
  if (quadros.length) { quadros[quadros.length - 1](); return true; }
  if (rotaAtual() === "inicio") return false;   // no Início o Voltar deixa o app de lado, sempre
  if (pilha.length > 1 && pilha[pilha.length - 1] === rotaAtual()) { pilha.pop(); voltando = true; location.hash = "#/" + pilha[pilha.length - 1]; return true; }
  if (rotaAtual() !== "inicio") { ir("inicio"); return true; }
  return false;
}

