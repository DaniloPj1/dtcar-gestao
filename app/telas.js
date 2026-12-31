// Telas do app DTCar (celular), feitas a partir do protótipo aprovado pelo Danilo em 16/11/2026 (gen_proto.py / Design "App DTCar").
// Cada tela usa as MESMAS regras do sistema (js/api.js, js/placa.js, js/cpf.js, js/cep.js, js/catalogo.js, js/pecas.js), só com o
// desenho do app: cabeçalho azul, abas, título com ícone, cartões com faixa azul, campos grandes, rodapé com ação e Início/Ajuda.
// Regras do Danilo (16/11/2026): o app NÃO abre O.S. e NÃO lança item nem preço; o orçamento pelo app é um PEDIDO (o mecânico escreve o que é
// para orçar e envia; o Danilo monta o orçamento no sistema; a O.S. e o orçamento abertos aceitam "mais coisas a orçar"); a placa digitada vale
// só na tela em que foi digitada (sair da tela sem gravar limpa tudo); o botão Voltar do celular volta de tela em tela e só sai do app no Início;
// NENHUMA tela do sistema abre dentro do app: tudo (O.S., histórico, orçamento) é desenhado aqui, no leiaute do app, e sem preço para o mecânico.
import { html, render, useState, useEffect, useRef, useMemo } from "../js/lib.js";
import { api, definirPapel } from "../js/api.js";
import { soDig, norm, normPlaca, exPlaca, fmtTel, fmtData, fmtKm, hojeISO, numOS, numORC, reais, fmtDoc, lsGet, lsSet, linkWhats } from "../js/util.js";
import { carregarCatalogo, pesquisar, pesquisarVeiculo, indiceEstoque, filtroParaMostrar, resumoOleo, periodoTexto, TIPOS_FILTRO, MARCAS_PRINCIPAIS } from "../js/catalogo.js";
import { copiaClienteDig } from "../js/clientedig.js";
import { pode, STATUS, situacaoOS, cfgCompleta } from "../js/regras.js";
import { ICONE_D, catalogoDoApp, nomeItemApp, opcoesPosicao } from "../js/appmecanico.js";
import { acessoApp, foraDoHorario, ehPrime } from "../js/appacesso.js";
import { MAIUSC } from "../js/maiusculas.js";
import { novoVocabulario, corrigirFrase } from "../js/corretor.js";
import { Ctx, useApp, Ic, TELAS, ROTAS_RE, ir, rotaAtual, Cabecalho, Cartao, KV, Campo, Rodape, Quadro, nomeVeic, usarPlaca, BuscaPlaca, PlacaMercosul, levarCarro, definirVoltar, ModeloAMao, Tela, quadros, usarPasso, limparPlacaGuardada, arte, Foto, fotoDe, PlacaMini, PlacaGrande, Heroi, BotaoTema, Marca } from "./comum.js?v=2";
import { Obd, Modulos, Atuadores, Aprendizados, Bico } from "./diag.js?v=2";
export { limparPlacaGuardada };

const LS_VISTOS = "dtcar-app-avisos-vistos";   // ids dos orçamentos aprovados/recusados que a pessoa já viu (avisos do app)
const ABERTA = o => !["entregue", "cancelado", "recusado"].includes(o.status);   // O.S. em andamento (orçamento, execução ou aguardando pagamento)
const ORC_ABERTO = o => o.situacao === "elaboracao" || o.situacao === "enviado";
/** Regra do Danilo (17/11/2026): o mecânico só vê os orçamentos que ele mesmo abriu; administrador e consultor veem todos */
const ORC_MEU = (o, perfil) => perfil.papel !== "mecanico" || o.consultor_id === perfil.id || o.criado_por === perfil.id;
const etapaTexto = o => (situacaoOS(o) || STATUS[o.status] || {}).t || o.status;
const SIT_ORC = { elaboracao: "Em elaboração no sistema", enviado: "Enviado ao cliente", aprovado: "Aprovado · virou O.S.", recusado: "Recusado" };
/* ---------------- LINHAS DE O.S. (etapa sempre escrita, cor de um significado só) ---------------- */
const classeEtapa = o => o.status === "recusado" || o.status === "cancelado" ? "rec" : o.status === "entregue" ? "fec" : o.status === "pronto" || o.status === "aguardando" ? "pag" : o.status === "execucao" ? "exec" : "orc";
function LinhaOS({ o, onAbrir, extra }) {
  return html`<button type="button" class="os" key=${o.id} data-os=${o.id} onClick=${() => onAbrir(o)}><span class="n">${o.numero}</span>
    <span class="m"><b>${o.reclamacao ? String(o.reclamacao).split("\n")[0].slice(0, 60) : etapaTexto(o)}</b><span>${fmtData((o.criado_em || "").slice(0, 10))}${o.mecanico_nome ? " · " + o.mecanico_nome : ""}${o.km_entrada ? " · " + fmtKm(o.km_entrada) : ""}${extra || ""}</span></span>
    <span class=${"et " + classeEtapa(o)}>${etapaTexto(o)}</span></button>`;
}
/** gancho do termo de motor (etapa seguinte): por ora só marca o pedido com SERVIÇO DE MOTOR */
function BlocoMotor({ ligado, onMuda }) {
  return html`<section class="cartao" id="bloco-motor"><div class="chave"><span>Serviço de motor</span><button type="button" role="switch" aria-checked=${ligado ? "true" : "false"} aria-label="Serviço de motor" data-acao="chave-motor" onClick=${() => onMuda(!ligado)}></button></div>
    ${ligado ? html`<div class="nota motor-nota" style="margin-top:4px">O pedido segue marcado como SERVIÇO DE MOTOR. O termo de autorização, assinado na tela, chega na próxima atualização do app.</div>` : null}</section>`;
}
const comMotor = (texto, motor) => [String(texto || "").trim(), motor ? "SERVIÇO DE MOTOR" : ""].filter(Boolean).join("\n");

/* ---------------- ENTRADA NO PÁTIO ----------------
 * O app NÃO abre O.S. A entrada cadastra o dono e o carro (se ainda não existem) e manda o pedido para o sistema, que monta o orçamento:
 * é o mesmo pedido da tela Orçamentos, com a marca "ENTRADA PELO APP" e o KM. Nome vazio grava DIVERSOS; KM vazio grava 0; tudo em CAIXA ALTA. */
function usarEntrada(v, depois) {
  const { dados, avisar, recarregar } = useApp();
  const [e, setE] = useState({ nome: "", whats: "", rec: "", km: "", motor: false });
  const [salvando, setSalvando] = useState(false), trava = useRef(false);
  const feitos = useRef({ placa: "", cli: null, vei: null });   // o que já foi criado nesta entrada: se a tentativa falhar no meio, a próxima reaproveita (não duplica cliente nem bate na placa única)
  const set = p => setE(o => ({ ...o, ...p }));
  const cli = v ? v.cliente : null;
  const abertas = useMemo(() => v ? ordensDoVeiculo(dados, v).filter(ABERTA) : [], [dados.ordens, v]);
  const enviar = async () => {
    if (trava.current || !v) return;
    const tel = soDig(e.whats); if (!cli && tel && (tel.length < 10 || tel.length > 11)) return avisar("Informe o WhatsApp com DDD (10 ou 11 números).", true);
    trava.current = true; setSalvando(true);
    try {
      const km = parseInt(soDig(e.km), 10) || 0;
      if (feitos.current.placa !== v.placa) feitos.current = { placa: v.placa, cli: null, vei: null };
      const nomeC = MAIUSC((e.nome || "").trim() || "DIVERSOS");
      // cliente: o do carro; senão o que esta entrada já criou; senão um DIVERSOS que já exista no cadastro (só sem telefone); senão cria
      const c = cli || feitos.current.cli || (nomeC === "DIVERSOS" && !tel && (dados.clientes || []).find(x => x.nome === "DIVERSOS")) || (feitos.current.cli = await api.clientes.salvar({ nome: nomeC, telefone: tel }));
      let vei = v;
      if (!v.id && feitos.current.vei) vei = feitos.current.vei;
      else if (!v.id) vei = feitos.current.vei = await api.veiculos.salvar({ placa: v.placa, marca: (v.marca || "").toUpperCase(), modelo: (v.modelo || "").toUpperCase(), ano: v.ano || "", ano_fab: +v.ano_fab || null, ano_mod: +v.ano_mod || null,
        ...(v.chassi ? { chassi: v.chassi } : {}), ...(v.renavam ? { renavam: v.renavam } : {}), cor: (v.cor || "").toUpperCase(), motor: (v.motor || "").toUpperCase(), combustivel: (v.combustivel || "").toUpperCase(), cliente_id: c.id, km_atual: km });
      else if (!cli || km > (v.km_atual || 0)) vei = { ...v, ...(await api.veiculoEntrada(v.id, c.id, km)) };
      const texto = [e.rec.trim(), "ENTRADA PELO APP · KM " + km, e.motor ? "SERVIÇO DE MOTOR" : ""].filter(Boolean).join("\n").toUpperCase();
      const r = await api.pedido.novo({ texto, placa: v.placa, veiculo_id: vei.id || "", cliente_id: c.id,
        veiculo: { marca: v.marca || "", modelo: v.modelo || "", ano: String(v.ano || "") }, cliente: { nome: c.nome, telefone: c.telefone || tel || "" }, itens: [] });
      avisar("Entrada registrada: " + exPlaca(v.placa) + " · " + c.nome + (r && r.numero ? " · " + numORC(r.numero) + " no sistema" : "") + ".");
      setE({ nome: "", whats: "", rec: "", km: "", motor: false }); feitos.current = { placa: "", cli: null, vei: null };
      await recarregar();
      depois({ ...v, id: vei.id || v.id, cliente: { id: c.id, nome: c.nome, telefone: c.telefone || tel || "" }, origem: "cadastro" });
    } catch (x) { avisar("Não foi possível registrar a entrada: " + (x.message || x), true); }
    finally { trava.current = false; setSalvando(false); }
  };
  return { e, set, salvando, enviar, abertas, cli };
}
/** campos da entrada: dono (se o carro ainda não tem), o que o cliente pediu, KM e a chave do motor */
function CamposEntrada({ v, en, onAbrirOS }) {
  const { e, set, cli, abertas } = en;
  return html`${abertas.length ? html`<div class="aviso-orc" id="ent-aviso"><div><b>Este carro já tem ${numOS(abertas[0].numero)} aberta.</b><br /><span class="nota">${etapaTexto(abertas[0])}. Se for outra entrada, siga mesmo assim.</span></div><button type="button" onClick=${() => onAbrirOS(abertas[0])}>Ver O.S.</button></div>` : null}
    <${Cartao} titulo="Dono do carro" id="ent-dono">${cli ? html`<${KV} a="Nome" b=${cli.nome} p />${cli.telefone ? html`<${KV} a="WhatsApp" b=${fmtTel(cli.telefone)} p />` : null}`
      : html`<div class="grade2"><${Campo} id="ent-nome" rotulo="Nome"><input id="ent-nome" class="inp" autocomplete="off" placeholder="Vazio = DIVERSOS" value=${e.nome} onInput=${x => set({ nome: x.target.value })} /></${Campo}>
        <${Campo} id="ent-whats" rotulo="WhatsApp"><input id="ent-whats" class="inp livre" inputmode="tel" autocomplete="off" placeholder="(27) 90000-0000" value=${e.whats} onInput=${x => set({ whats: x.target.value })} onBlur=${() => { const d = soDig(e.whats); if (d.length >= 10) set({ whats: fmtTel(d) }); }} /></${Campo}></div>`}</${Cartao}>
    <${Cartao} titulo="Entrada" id="ent-entrada"><div class="grade-cep"><${Campo} id="ent-rec" rotulo="Reclamação / o que fazer"><input id="ent-rec" class="inp" autocomplete="off" placeholder="Ex.: motor falhando, fumaça" value=${e.rec} onInput=${x => set({ rec: x.target.value })} /></${Campo}>
      <${Campo} id="ent-km" rotulo="KM"><input id="ent-km" class="inp livre" inputmode="numeric" placeholder="0" value=${e.km} onInput=${x => set({ km: x.target.value.replace(/\D/g, "").slice(0, 7) })} /></${Campo}></div></${Cartao}>
    <${BlocoMotor} ligado=${e.motor} onMuda=${m => set({ motor: m })} />`;
}
function Entrada() {
  const pl = usarPlaca();
  const v = pl.veic;
  const [osAberta, setOsAberta] = useState(null);
  const en = usarEntrada(v, () => { pl.limpar(); ir("inicio"); });
  const acao = v ? html`<div class="acao"><button type="button" class="btn-acao" id="ent-registrar" disabled=${en.salvando} onClick=${en.enviar}>${en.salvando ? "Registrando…" : v.id ? "Registrar entrada" : "Cadastrar e dar entrada"}</button></div>` : null;
  return html`<${Tela} tela="entrada" acao=${acao} ajuda="Digite a placa do carro que está entrando. O app cadastra o dono e o carro (se ainda não existem) e manda a entrada para o sistema, que monta o orçamento. Nome vazio grava DIVERSOS e KM vazio grava 0. Serviço de motor fica marcado no pedido.">
    <${BuscaPlaca} id="ent-placa" pl=${pl} />
    ${v ? html`<${CamposEntrada} v=${v} en=${en} onAbrirOS=${setOsAberta} />` : null}
    ${osAberta ? html`<${OSDetalhe} o=${osAberta} onFechar=${() => setOsAberta(null)} />` : null}
  </${Tela}>`;
}

function Inicio() {
  const { perfil, telas, dados, avisos, indicacoes, recarregarServicos } = useApp();
  const { placa, buscar, limpar, usar } = usarPlaca(true);
  useEffect(() => { recarregarServicos(); }, []);   // ao voltar ao Início, atualiza serviços abertos e indicações (a bolinha)
  const [t, setT] = useState(placa.texto || "");
  useEffect(() => { setT(placa.texto || ""); }, [placa.texto]);
  const [osAberta, setOsAberta] = useState(null), [ajuda, setAjuda] = useState(false);
  const v = placa.veic;
  // consulta rápida da placa (pedido do Danilo, 16/11/2026): O.S. e orçamentos em aberto do carro e o histórico, tudo sem preço
  const ordens = useMemo(() => v ? ordensDoVeiculo(dados, v) : [], [dados.ordens, v]);
  const abertas = ordens.filter(ABERTA), fechadas = ordens.filter(o => !ABERTA(o));
  const orcs = useMemo(() => v ? (dados.orcamentos || []).filter(o => ORC_ABERTO(o) && ORC_MEU(o, perfil) && (o.veiculo_id && o.veiculo_id === v.id || normPlaca((o.veiculo || {}).placa) === v.placa)) : [], [dados.orcamentos, v]);
  const novo = v && !v.id;   // placa que o sistema ainda não conhece (veio da consulta)
  const en = usarEntrada(novo ? v : null, usar);
  const rodape = placa.buscando ? "Consultando a placa…" : placa.erro || placa.motivo || (v ? (v.id ? "Placa do cadastro · sem custo" : "Placa consultada · sem cadastro no sistema") : "Digite a placa: o carro aparece aqui");
  /* Ordem aprovada pelo Danilo: Entrada, Iniciar serviço, Meus serviços, Orçamentos, Agendar, Agenda, Óleo, Histórico, Consultar O.S. e,
   * por ÚLTIMO, Ler o carro (30/12/2026). */
  const bola = r => r === "orcamento" ? avisos.length : r === "servico" ? indicacoes.length : r === "meus" ? (dados.meusAbertos || []).length : 0;
  const da = r => telas.includes(r) ? TELAS.find(b => b.r === r) : null;
  const CARTOES = [["entrada", "Cadastra o carro e o dono.", "entrada-patio", true], ["servico", "Serviços em andamento e pausados.", "iniciar-servico"], ["meus", "Por quinzena.", "meus-servicos", true],
    ["orcamento", "Pedidos de orçamento.", "orcamentos"], ["agendar", "Marcar um carro.", "agenda"], ["agenda", "Carros agendados.", "agenda"]];
  const cartoes = CARTOES.filter(c => da(c[0]));
  const linhas = [["oleo", "oleo-filtros"], ["historico", "historico"], ["osconsulta", "consultar-os"]].filter(c => da(c[0]));
  const obd = da("obd");
  const bolha = r => bola(r) ? html`<span class="bol contagem" aria-label=${bola(r) + " aviso(s)"}>${bola(r)}</span>` : null;
  const cartao = ([r, sub, nome, sempre], i) => { const b = da(r);
    const classe = "tile acao-arte" + (r === "entrada" && !v ? " grande" : "") + (r === "servico" || r === "orcamento" || (r === "agenda" && da("agendar")) ? " invertida" : "");
    return html`<button type="button" key=${r} class=${classe} data-tela=${r} onClick=${() => levarCarro(r)}><span class="acao-arte-texto"><b>${b.barra}</b>${!v || sempre ? html`<small>${sub}</small>` : null}</span><img src=${arte(nome)} alt="" />${bolha(r)}</button>`; };
  const meuAndamento = telas.includes("servico") ? (dados.meusAbertos || []).find(x => x.situacao === "andamento") : null;
  const ordemDe = x => dados.ordens.find(o => o.id === x.ordem_id) || { id: x.ordem_id, numero: x.os_numero, veiculo: {}, cliente: {} };
  const palco = (carro, topo) => fotoDe(carro) ? html`<div class="veiculo-palco"><div class="veiculo-palco-topo">${topo}</div><${Foto} v=${carro} classe="veiculo-foto" /></div>` : html`<div class="veiculo-topo-sem-foto">${topo}</div>`;
  return html`<div class="app">
    <${Cabecalho} inicio ajuda=${() => setAjuda(true)} />
    <main class="folha inicio">
      <div class="saudacao"><h1>Olá, ${perfil.nome.split(" ")[0]}</h1><span class="funcao">${{ admin: "Administrador", consultor: "Consultor", mecanico: "Mecânico" }[perfil.papel] || ""}</span></div>
      ${v ? null : meuAndamento ? html`<${ServicoAberto} key=${meuAndamento.id} s=${meuAndamento} o=${ordemDe(meuAndamento)} onMudou=${recarregarServicos} noInicio />`
        : html`<${Heroi} sobre="Oficina" titulo="Qual é o carro?" sub="Comece pela placa." nome="assinatura-oficina" classe="heroi-grafite heroi-compacto" />`}
      <${PlacaMercosul} id="ini-placa" valor=${t} onMuda=${setT} onBuscar=${buscar} rodape=${rodape} limpar=${t || v ? () => { setT(""); limpar(); } : null} />
      ${v && v.id ? html`<article class="veiculo" id="ini-carro">${palco(v, html`<span class="sobretitulo">Veículo</span><span class="situacao ativa">Cadastrado</span>`)}
          <div class="veiculo-corpo"><div class="pilha-curta"><h2 class="veiculo-nome" id="veic">${nomeVeic(v) || "Carro sem modelo"}</h2><p class="veiculo-meta">${[v.ano, v.cor, v.km_atual ? fmtKm(v.km_atual) : ""].filter(Boolean).join(" · ")}</p></div>
            <div class="placa-conjunto"><${PlacaGrande} p=${v.placa} /></div>
            <div class="veiculo-proprietario">${v.cliente ? html`<strong>${v.cliente.nome}</strong>${v.cliente.telefone ? html`<span>${fmtTel(v.cliente.telefone)}</span>` : null}` : html`<strong>Sem dono no cadastro</strong>`}</div>
            <div class="veiculo-acoes">${telas.includes("entrada") ? html`<button type="button" class="botao botao-primario botao-grande" data-ini="entrada" onClick=${() => levarCarro("entrada")}>Dar entrada</button>` : null}
              ${telas.includes("orcamento") ? html`<button type="button" class="botao botao-secundario" data-ini="orcamento" onClick=${() => levarCarro("orcamento")}>Abrir orçamento</button>` : null}
              ${telas.includes("historico") ? html`<button type="button" class="botao botao-secundario" data-ini="historico" onClick=${() => levarCarro("historico")}>Ver histórico</button>` : null}</div></div></article>
        <${Cartao} titulo="Situação do carro" id="ini-situacao">
          ${!abertas.length && !orcs.length ? html`<div class="nota">Nenhuma O.S. nem orçamento em aberto para esta placa.</div>` : null}
          ${abertas.map(o => html`<${LinhaOS} key=${o.id} o=${o} onAbrir=${setOsAberta} />`)}
          ${orcs.map(o => html`<button type="button" key=${o.id} class="os" onClick=${() => ir("orcamento")}><span class="n">${numORC(o.numero)}</span><span class="m"><b>${String(o.reclamacao || "").split("\n")[0].slice(0, 60)}</b><span>${fmtData((o.criado_em || "").slice(0, 10))}</span></span><span class="et orc">${SIT_ORC[o.situacao] || o.situacao}</span></button>`)}</${Cartao}>
        ${fechadas.length ? html`<${Cartao} titulo="Últimos serviços" id="ini-ultimos">${fechadas.slice(0, 2).map(o => html`<${LinhaOS} key=${o.id} o=${o} onAbrir=${setOsAberta} />`)}
          ${fechadas.length > 2 ? html`<button type="button" class="botao botao-texto botao-largo" onClick=${() => levarCarro("historico")}>Ver todo o histórico</button>` : null}</${Cartao}>` : null}` : null}
      ${novo ? html`<article class="veiculo" id="ini-novo">${palco(v, html`<span class="sobretitulo">Veículo</span><span class="situacao pendente">Sem cadastro no sistema</span>`)}
          <div class="veiculo-corpo"><div class="pilha-curta"><h2 class="veiculo-nome" id="veic">${nomeVeic(v) || "Carro sem modelo"}</h2><p class="veiculo-meta">${[v.ano, v.cor, "pela consulta da placa"].filter(Boolean).join(" · ")}</p></div>
            <div class="placa-conjunto"><${PlacaGrande} p=${v.placa} /></div></div></article>
        ${telas.includes("entrada") ? html`<${CamposEntrada} v=${v} en=${en} onAbrirOS=${setOsAberta} />
        <button type="button" class="btn-acao" id="ini-cadastrar" disabled=${en.salvando} onClick=${en.enviar}>${en.salvando ? "Cadastrando…" : "Cadastrar e dar entrada"}</button>` : null}` : null}
      ${cartoes.length || linhas.length ? html`<div class="grp-t titulo-secao"><h2>Na oficina</h2></div><div class="grade acoes-editoriais">${cartoes.map(cartao)}
        ${linhas.length ? html`<section class="cartao linhas-arte"><div class="lista">${linhas.map(([r, nome]) => html`<button type="button" key=${r} class="tile item-lista" data-tela=${r} onClick=${() => levarCarro(r)}><img class="miniatura" src=${arte(nome)} alt="" /><b class="crescer">${da(r).barra}</b><${Ic} n="seta" t=${22} />${bolha(r)}</button>`)}</div></section>` : null}</div>` : null}
      ${obd ? html`<div class="grp-t sr-only"><h2>No carro</h2></div><div class="grade acoes-editoriais"><button type="button" class="tile acao-arte grande tecnica" data-tela="obd" onClick=${() => levarCarro("obd")}><span class="acao-arte-texto"><span class="sobretitulo">No carro</span><b>${obd.barra}</b><small>Falhas, dados ao vivo, módulos, atuadores, bico.</small></span><img src=${arte("scanner")} alt="" /></button></div>` : null}
      ${osAberta ? html`<${OSDetalhe} o=${osAberta} onFechar=${() => setOsAberta(null)} />` : null}
      ${!cartoes.length && !linhas.length && !obd ? html`<div class="estado vazio"><h2>Sem telas liberadas</h2><p>Nenhuma tela liberada para o seu login. Peça ao administrador (Sistema › Equipe).</p></div>` : null}
    </main>
    <${Rodape} tela="inicio" />
    ${ajuda ? html`<${Quadro} titulo="Como usar o Início" onFechar=${() => setAjuda(false)}>
      <p>Digite a placa: o carro aparece aqui com as O.S. e os orçamentos em aberto e os últimos serviços (sem preço). Carro cadastrado: Dar entrada, Abrir orçamento ou Ver histórico. Placa sem cadastro: o carro é consultado e você cadastra o dono e dá a entrada aqui mesmo.</p>
      <p class="nota">Placa que está no cadastro não custa nada. Placa nova é consultada uma vez e fica gravada no banco da DTCar. Tocando num botão com o carro buscado, o carro vai junto para a tela.</p>
      <button type="button" class="btn-acao" onClick=${() => setAjuda(false)}>Entendi</button></${Quadro}>` : null}
  </div>`;
}

function BuscaClienteQuadro({ onEscolha, onFechar }) {
  const { dados } = useApp(); const [q, setQ] = useState("");
  const n = norm(q), d = soDig(q), p = normPlaca(q);
  const res = n.length < 2 && d.length < 4 ? [] : dados.clientes.filter(x => norm(x.nome).includes(n) || (d.length >= 4 && (soDig(x.telefone).includes(d) || soDig(x.doc).includes(d)))
    || (p.length >= 5 && dados.veiculos.some(v => v.cliente_id === x.id && (v.placa || "").includes(p)))).slice(0, 8);
  return html`<${Quadro} titulo="Buscar cliente no cadastro" onFechar=${onFechar}>
    <input id="bc-q" class="inp livre" autocomplete="off" placeholder="Nome, telefone, CPF ou placa" value=${q} onInput=${e => setQ(e.target.value)} />
    <div class="lista-itens">${res.map(c => html`<button type="button" key=${c.id} class="item-linha toque" onClick=${() => onEscolha(c)}>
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

function PedidoForm({ onFeito }) {
  const { avisar } = useApp(); const pl = usarPlaca();
  // veio de "Iniciar serviço" (carro sem O.S.): a placa já chega buscada; contato continua opcional
  useEffect(() => { let p = ""; try { p = sessionStorage.getItem(CH_PLACA_PEDIDO) || ""; sessionStorage.removeItem(CH_PLACA_PEDIDO); } catch (e) { /* nada */ } if (p) pl.buscar(p); }, []);
  const [mao, setMao] = useState({ modelo: "", ano: "" }), [nome, setNome] = useState(""), [whats, setWhats] = useState(""), [texto, setTexto] = useState(""), [erro, setErro] = useState(""), [salvando, setSalvando] = useState(false), [itens, setItens] = useState([]);
  const [motor, setMotor] = useState(false), [sis, setSis] = useState(false);
  const v = pl.veic, trava = useRef(false);
  // Corretor do app do mecânico, agora aqui (22/11/2026: o App DTCar absorve o app antigo).
  // O vocabulário vem das descrições já lançadas; sem internet ou sem resposta, vale o glossário fixo.
  const vocRef = useRef(novoVocabulario([]));
  useEffect(() => { let vivo = true; api.descricoesItens && api.descricoesItens().then(l => { if (vivo && l && l.length) vocRef.current = novoVocabulario(l); }).catch(() => {}); return () => { vivo = false; }; }, []);
  const arrumar = () => setTexto(t => String(t || "").split("\n").map(l => l.trim() && !l.startsWith("— ") ? corrigirFrase(vocRef.current, l) : l).join("\n"));
  const temCarro = !!v || normPlaca(pl.placa.texto).length === 7 || mao.modelo.trim().length >= 2;
  const temTexto = texto.trim().length >= 3 || itens.length > 0;
  const enviar = async () => {
    if (trava.current) return;
    if (!temCarro) return setErro("Busque a placa do carro (ou escreva o modelo).");
    if (!temTexto) return setErro("Escreva o que é para orçar (ou marque os itens nos sistemas do carro).");
    if (itens.some(i => i.falta)) return setErro("Escolha a posição dos itens marcados (dianteira, traseira…).");
    const tel = soDig(whats); if (tel && (tel.length < 10 || tel.length > 11)) return setErro("Informe o WhatsApp com DDD.");
    setErro(""); trava.current = true; setSalvando(true);
    try {
      const cli = v && v.cliente ? v.cliente : null;
      const r = await api.pedido.novo({ texto: comMotor(texto, motor).toUpperCase(), itens: itens.map(i => ({ descricao: i.descricao, qtd: i.qtd })), placa: v ? v.placa : normPlaca(pl.placa.texto), veiculo_id: v && v.id ? v.id : "", cliente_id: cli ? cli.id : "",
        veiculo: v ? { marca: v.marca || "", modelo: v.modelo || "", ano: String(v.ano || "") } : { marca: "", modelo: mao.modelo.trim().toUpperCase(), ano: mao.ano },
        cliente: cli ? { nome: cli.nome, telefone: cli.telefone || "" } : { nome: MAIUSC(nome.trim()) || "DIVERSOS", telefone: tel } });
      onFeito(r);
    } catch (x) { avisar("Não foi possível enviar o pedido: " + (x.message || x), true); }
    finally { trava.current = false; setSalvando(false); }
  };
  const rotulo = salvando ? "Enviando…" : !temCarro ? "Busque a placa para começar" : !temTexto ? "Escreva o pedido para criar" : "Criar orçamento";
  const acao = html`<div class="acao"><button type="button" class="btn-acao" id="pd-enviar" disabled=${salvando || !temCarro || !temTexto} onClick=${enviar}>${rotulo}</button></div>`;
  return { acao, corpo: html`${erro ? html`<div class="erro" role="alert">${erro}</div>` : null}
    <${BuscaPlaca} id="pd-placa" pl=${pl} modelo />
    ${!v ? html`<${ModeloAMao} valor=${mao} onMuda=${setMao} />` : null}
    ${!(v && v.cliente) ? html`<${Cartao} titulo="Cliente"><div class="grade2"><${Campo} id="pd-nome" rotulo="Nome"><input id="pd-nome" class="inp" autocomplete="off" placeholder="Vazio = DIVERSOS" value=${nome} onInput=${e => setNome(e.target.value)} /></${Campo}>
      <${Campo} id="pd-whats" rotulo="WhatsApp"><input id="pd-whats" class="inp livre" inputmode="tel" autocomplete="off" placeholder="(27) 90000-0000" value=${whats} onInput=${e => setWhats(e.target.value)} onBlur=${() => { const d = soDig(whats); if (d.length >= 10) setWhats(fmtTel(d)); }} /></${Campo}></div>
      <div class="nota">Sem o cliente na hora? Deixe em branco: grava como DIVERSOS e você acerta no sistema.</div></${Cartao}>` : null}
    <${BlocoMotor} ligado=${motor} onMuda=${setMotor} />
    <${Cartao} titulo="O que é para orçar" id="pd-texto">
      <textarea id="pd-area" class="area" rows="4" placeholder="O que o cliente pediu ou o que você viu no carro" value=${texto} onInput=${e => setTexto(e.target.value)}></textarea>
      <div class="fala-linha"><button type="button" class="btn-barra claro curto" id="pd-arrumar" onClick=${arrumar} disabled=${!String(texto).trim()}>Arrumar a escrita</button></div></${Cartao}>
    <${Cartao} titulo="Sistemas do carro (opcional)" id="pd-sistemas">${!sis ? html`<button type="button" class="btn-barra claro" id="pd-sis-abrir" onClick=${() => setSis(true)}><${Ic} n="sliders" t=${20} />Marcar pelos sistemas do carro${itens.length ? " (" + itens.length + ")" : ""}</button>`
        : html`<div class="nota" style="margin-bottom:4px">Toque no sistema e marque o que precisa. Os itens chegam ao orçamento sem preço; os valores são lançados no sistema.</div><${SistemasCarro} onMuda=${setItens} />`}
      ${itens.length ? html`<div class="lista-marcados" id="pd-marcados"><b>Marcados (${itens.length})</b>${itens.map((i, n) => html`<div key=${n} class=${i.falta ? "falta" : ""}>${i.qtd > 1 ? i.qtd + "× " : ""}${i.descricao}${i.falta ? " — falta a posição" : ""}</div>`)}</div>` : null}</${Cartao}>` };
}
function OrcamentosCorpo({ onFeito }) {
  const { dados, avisos, avisar, recarregarOrcamentos, perfil } = useApp();
  // aviso que apareceu nesta tela foi lido: ao sair dela, não volta mais (item 2.6)
  const mostrados = useRef([]);
  useEffect(() => () => { if (mostrados.current.length) { marcarVisto(mostrados.current); recarregarOrcamentos(); } }, []);
  const [abertoId, setAbertoId] = useState("");   // barra de uma linha: o conteúdo só aparece ao tocar (regra do Danilo, 17/11/2026)
  const [acrescentar, setAcrescentar] = useState(null), [texto, setTexto] = useState(""), [salvando, setSalvando] = useState(false), [q, setQ] = useState("");
  const abertos = useMemo(() => (dados.orcamentos || []).filter(ORC_ABERTO).filter(o => ORC_MEU(o, perfil)).filter(o => { const n = norm(q), p = normPlaca(q); return !q.trim() || norm((o.cliente || {}).nome).includes(n) || (p.length >= 3 && normPlaca((o.veiculo || {}).placa).includes(p)) || String(o.numero) === soDig(q) || norm(o.reclamacao).includes(n); }).sort((a, b) => b.numero - a.numero), [dados.orcamentos, q]);
  const [acrItens, setAcrItens] = useState([]), [acrSis, setAcrSis] = useState(false);
  const [aba, setAba] = useState("novo");
  const gravarAcrescimo = async () => {
    const t = texto.trim(); if (t.length < 3 && !acrItens.length) return avisar("Marque os itens ou escreva o que é para acrescentar.", true);
    if (acrItens.some(i => i.falta)) return avisar("Escolha a posição dos itens marcados.", true);
    setSalvando(true);
    try { await api.pedido.acrescentar(acrescentar.id, t.toUpperCase(), acrItens.map(i => ({ descricao: i.descricao, qtd: i.qtd }))); avisar("Acrescentado ao " + numORC(acrescentar.numero) + ". O sistema foi avisado."); setAcrescentar(null); setTexto(""); await recarregarOrcamentos(); }
    catch (x) { avisar("Não foi possível acrescentar: " + (x.message || x), true); } finally { setSalvando(false); }
  };
  const veicTxt = o => [exPlaca((o.veiculo || {}).placa), (o.veiculo || {}).marca, (o.veiculo || {}).modelo].filter(Boolean).join(" ");
  const f = PedidoForm({ onFeito: async r => { avisar((r && r.numero ? numORC(r.numero) : "Orçamento") + " criado no sistema. O preço é montado lá."); onFeito(); await recarregarOrcamentos(); } });
  return html`  <${Tela} tela="orcamento" heroi=${false} acao=${aba === "novo" ? f.acao : null} ajuda="Abre direto no cadastro: placa, cliente (vazio grava DIVERSOS) e o que orçar. O preço é montado no sistema. Os orçamentos abertos ficam embaixo até serem aprovados ou recusados, e você pode acrescentar mais coisas. Quando o orçamento que você pediu for aprovado, o aviso aparece aqui com o número da O.S.">
    ${avisos.length ? (mostrados.current = [...new Set(mostrados.current.concat(avisos.map(o => o.id)))], html`<${Cartao} titulo="Avisos" id="orc-avisos">${avisos.map(o => html`<div class="aviso-orc" key=${o.id}>
      <div><b>${numORC(o.numero)} ${o.situacao === "aprovado" ? "aprovado" : "recusado"}</b>${o.situacao === "aprovado" && o.os_numero ? html` · virou a <b>${numOS(o.os_numero)}</b>` : null}<br /><span class="nota">${veicTxt(o)}${(o.cliente || {}).nome ? " · " + o.cliente.nome : ""}${o.situacao === "recusado" && o.motivo ? " · motivo: " + o.motivo : ""}</span></div>
      <button type="button" data-visto=${o.id} onClick=${() => { marcarVisto(o.id); recarregarOrcamentos(); }}>OK</button></div>`)}</${Cartao}>`) : null}
    <div class="abas abas2" role="tablist">${[["novo", "Novo pedido"], ["abertos", "Em aberto · " + (dados.orcamentos || []).filter(ORC_ABERTO).filter(o => ORC_MEU(o, perfil)).length]].map(([k, t]) => html`<button type="button" key=${k} class="aba" role="tab" data-aba=${k} aria-selected=${aba === k ? "true" : "false"} onClick=${() => setAba(k)}>${t}</button>`)}</div>
    <div class="pilha" hidden=${aba !== "novo"}><${Heroi} sobre="Orçamento" titulo="Novo pedido" sub="Sem preço: os valores são lançados no sistema." nome="orcamentos" />${f.corpo}</div>
    <div class="pilha" hidden=${aba !== "abertos"}><div class="grp-t titulo-secao"><h2>Meus pedidos em aberto</h2></div>
    <${Cartao} titulo="Orçamentos abertos" id="orc-abertos">
      <input id="orc-busca" class="inp livre" autocomplete="off" placeholder="Buscar por placa, cliente ou número" value=${q} onInput=${e => setQ(e.target.value)} />
      ${!abertos.length ? html`<div class="vazio">${q ? "Nenhum orçamento aberto com esse texto." : perfil.papel === "mecanico" ? "Nenhum pedido de orçamento seu em aberto." : "Nenhum orçamento em aberto."}</div>` : html`<div class="nota">Toque num orçamento para ver o pedido.</div>`}</${Cartao}>
    ${abertos.map(o => html`<section class=${"orc-item" + (abertoId === o.id ? " aberto" : "")} key=${o.id}>
      <button type="button" class="orc-barra" data-orc=${o.id} aria-expanded=${abertoId === o.id ? "true" : "false"} onClick=${() => setAbertoId(abertoId === o.id ? "" : o.id)}>
        <b>${numORC(o.numero)}</b><span class="orc-veic">${veicTxt(o) || (o.cliente || {}).nome || "—"}</span><span class="orc-sit">${o.situacao === "elaboracao" ? "Em elaboração" : o.situacao === "enviado" ? "Enviado" : (SIT_ORC[o.situacao] || o.situacao)}</span><${Ic} n="down" t=${18} /></button>
      ${abertoId === o.id ? html`<div class="orc-corpo">
        <${KV} a="Veículo" b=${veicTxt(o) || "—"} p />${(o.cliente || {}).nome ? html`<${KV} a="Cliente" b=${o.cliente.nome} p />` : null}
        <${KV} a="Pedido em" b=${fmtData((o.criado_em || "").slice(0, 10)) + (o.consultor_nome ? " · " + o.consultor_nome : "")} p />
        <${Pedido} texto=${o.reclamacao} />
        ${o.validade ? html`<div class="nota">Válido até ${fmtData(o.validade)}.</div>` : null}
        <button type="button" class="btn-barra claro" data-acrescentar=${o.id} onClick=${() => { setAcrescentar(o); setTexto(""); setAcrItens([]); setAcrSis(false); }}><${Ic} n="orc" t=${20} />+ Acrescentar ao pedido</button></div>` : null}</section>`)}</div>
    ${acrescentar ? html`<${Quadro} titulo=${"Acrescentar ao " + numORC(acrescentar.numero)} onFechar=${() => setAcrescentar(null)}>
      <p class="nota">${veicTxt(acrescentar)}. O que mais é para orçar neste carro?</p>
      ${acrSis ? html`<${SistemasCarro} onMuda=${setAcrItens} />` : html`<button type="button" class="btn-barra claro" id="ac-sis-abrir" onClick=${() => setAcrSis(true)}><${Ic} n="sliders" t=${20} />Marcar pelos sistemas do carro</button>`}
      ${acrItens.length ? html`<div class="lista-marcados"><b>Marcados (${acrItens.length})</b>${acrItens.map((i, n) => html`<div key=${n} class=${i.falta ? "falta" : ""}>${i.qtd > 1 ? i.qtd + "× " : ""}${i.descricao}</div>`)}</div>` : null}
      <textarea id="ac-area" class="area" rows="3" placeholder="Observação (opcional): o que não está na lista" value=${texto} onInput=${e => setTexto(e.target.value)}></textarea>
      <button type="button" class="btn-acao" id="ac-gravar" disabled=${salvando} onClick=${gravarAcrescimo}>${salvando ? "Gravando…" : "Acrescentar"}</button>
      <button type="button" class="link" onClick=${() => setAcrescentar(null)}>Cancelar</button></${Quadro}>` : null}
  </${Tela}>`;
}
/** o formulário abre direto no cadastro; depois de enviar ele recomeça limpo (a chave troca) */
function Orcamentos() { const [versao, setVersao] = useState(0); return html`<${OrcamentosCorpo} key=${versao} onFeito=${() => setVersao(x => x + 1)} />`; }

/* ---------------- SISTEMAS DO CARRO: marcar os itens do orçamento (o mesmo do app do mecânico; pedido do Danilo, 18/11/2026) ----------------
 * A lista vem de js/appmecanico.js (padrão + ajustes do administrador em Sistema › Equipe e app › App do sistema). Sem preço: os itens vão para o
 * orçamento com valor zero e o Danilo põe os valores no sistema. onMuda recebe [{ descricao, qtd }]. */
/** arte de cada sistema e de cada peça (protótipo aprovado). Sistema ou peça novos, sem arte, ficam com o desenho de traço */
const ARTE_SISTEMA = { fr: "freios", sd: "suspensao-dianteira", st: "suspensao-traseira", di: "direcao", mo: "motor", tr: "transmissao" };
const artePeca = n => /PASTILHA/i.test(n) ? "pastilhas-freio" : /SAPATA|LONA/i.test(n) ? "sapatas-freio" : /TAMBOR/i.test(n) ? "tambor-freio" : /CILINDRO DE RODA/i.test(n) ? "cilindro-roda" : /DISCO/i.test(n) ? "discos-freio" : /FREIO|PIN[ÇC]A|FLUIDO/i.test(n) ? "freios" : /[ÓO]LEO|FILTRO/i.test(n) ? "oleo-filtros" : /AMORTEC|BIELETA|BANDEJA|PIV[ÔO]|SUSPENS|BUCHA|MOLA/i.test(n) ? "suspensao-dianteira" : /DIRE[ÇC]|TERMINAL|ALINHA/i.test(n) ? "direcao" : /EMBREAGEM|C[ÂA]MBIO|TRANSM/i.test(n) ? "transmissao" : "motor";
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
  if (!sis) return html`<div class="sis-carro sistemas" id="sis-carro">${sistemas.map(s => html`<button type="button" key=${s.id} class="sistema" data-sis=${s.id} onClick=${() => setAtivo(s.id)}>
      ${ARTE_SISTEMA[s.id] ? html`<img src=${arte(ARTE_SISTEMA[s.id])} alt="" />` : html`<${IcPeca} nome=${s.icone} t=${64} />`}<span>${s.nome}</span>${marcadosEm(s) ? html`<em class="bolinha">${marcadosEm(s)}</em>` : null}</button>`)}</div>`;
  return html`<div class="sis-pecas" id="sis-pecas">
    <button type="button" class="voltar-sistemas" aria-label="Voltar aos sistemas" onClick=${() => setAtivo("")}><${Ic} n="back" t=${22} />Voltar aos sistemas</button>
    <section class="heroi heroi-grafite heroi-compacto"><div class="heroi-texto"><span class="sobretitulo">Sistema</span><h2 class="res-titulo">${sis.nome.toUpperCase()}</h2></div>${ARTE_SISTEMA[sis.id] ? html`<img class="heroi-arte" src=${arte(ARTE_SISTEMA[sis.id])} alt="" />` : null}</section>
    ${sis.pecas.map(p => { const k = chave(sis, p), v = pick[k], op = opcoesPosicao(p);
      const qtd = p.tipo === "par" ? html`<div class="peca-q">${[1, 2].map(n => html`<button type="button" key=${n} aria-pressed=${v && v.q === n ? "true" : "false"} onClick=${() => muda(k, v && v.q === n ? null : { q: n, pos: v ? v.pos : "" })}>${n}</button>`)}</div>`
        : p.tipo === "cont" ? html`<div class="peca-q"><button type="button" aria-label="Menos" onClick=${() => muda(k, v && v.q > 1 ? { ...v, q: v.q - 1 } : null)}>−</button><b>${v ? v.q : 0}</b><button type="button" aria-label="Mais" onClick=${() => muda(k, { q: (v ? v.q : 0) + 1, pos: v ? v.pos : "" })}>+</button></div>` : null;
      return html`<div key=${k} class=${"peca-app" + (v ? " on" : "")} data-peca=${p.orig}>
        <button type="button" class="peca-topo" aria-pressed=${v ? "true" : "false"} onClick=${() => { if (p.tipo === "par" || p.tipo === "cont") muda(k, v ? null : { q: 1, pos: "" }); else muda(k, v ? null : { q: 1, pos: "" }); }}>
          ${artePeca(p.nome) !== ARTE_SISTEMA[sis.id] ? html`<img class="peca-arte" src=${arte(artePeca(p.nome))} alt="" />` : html`<span class="peca-ic"><${IcPeca} nome=${p.icone} t=${30} /></span>`}<span class="peca-nome">${p.nome}</span><span class="peca-cx">${v ? html`<${Ic} n="check" t=${16} sw=${2.6} />` : null}</span></button>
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
    try { await api.evento(o.id, "a_orcar", t.toUpperCase(), perfil.nome); avisar("Itens a orçar enviados ao sistema para a " + numOS(o.numero) + "."); setTexto(""); setOsItens([]); setEscrevendo(false); await carregar(); }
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
      ${admin ? html`<button type="button" class=${"zap-mini" + (a.aviso ? " on" : "")} aria-pressed=${a.aviso ? "true" : "false"} title=${a.aviso ? "Vai abrir a confirmação no WhatsApp" : "Avisar o cliente pelo WhatsApp"} aria-label="Avisar o cliente pelo WhatsApp" onClick=${() => set({ aviso: !a.aviso })}><span>Avisar o cliente por WhatsApp</span><span class="interruptor" aria-hidden="true"></span></button>` : null}</div>
    <button type="button" class="btn-acao" disabled=${salvando} onClick=${gravar}>${salvando ? "Gravando…" : avisa ? "Agendar e avisar o cliente" : "Agendar serviço"}</button></div>`;
  return html`<${Tela} tela="agendar" acao=${acao} ajuda="Busque a placa (opcional), informe o cliente, escolha o serviço, o dia no calendário (feriados em laranja; o número no canto é quantos serviços já tem no dia) e o horário. Com “Avisar o cliente” marcado, a mensagem de confirmação abre pronta no WhatsApp para você enviar.">
    ${erro ? html`<div class="erro" role="alert">${erro}</div>` : null}
    <${BuscaPlaca} id="ag-placa" pl=${pl} obrigatoria=${false} />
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
    <${BuscaPlaca} id="ol-placa" pl=${pl} obrigatoria=${false} modelo />
    ${!v ? html`<${ModeloAMao} valor=${mao} onMuda=${setMao} />` : null}
    ${erro ? html`<div class="erro">${erro}</div>` : !cat ? html`<div class="carregando">Carregando o catálogo…</div>` : null}
    ${cat && r && !oleos.length && !r.filtros.length ? html`<div class="vazio">Nada no catálogo para ${v ? nomeVeic(v) : mao.modelo}. ${v ? "Tente digitar o modelo de outro jeito, sem a placa." : "Tente só o nome do modelo."}</div>` : null}
    ${cat && oleos.length ? html`<${Cartao} titulo="Óleo do motor" id="ol-oleo">
      ${oleos.map((g, i) => html`<div key=${i} class=${"oleo-linha" + (i ? " outra" : "")}>${i ? html`<div class="nota">Outra resposta do catálogo:</div>` : null}
        <div class="visc"><div><small>Viscosidade</small><b>${g.viscosidade || "—"}</b></div><div><small>Quantidade</small><b>${g.litros ? g.litros + " L" : "—"}</b></div></div><${KV} a="Litragem" b=${g.litros ? g.litros + " L" : "—"} /><${KV} a="Viscosidade" b=${g.viscosidade || "—"} />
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

/** carro do cadastro pela placa (para a foto: precisa de cor e ano) */
const carroDaPlaca = (dados, v) => (v && v.placa && (dados.veiculos || []).find(x => normPlaca(x.placa) === normPlaca(v.placa))) || v || {};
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
    <${BuscaPlaca} id="hs-placa" pl=${pl} />
    ${erro ? html`<div class="nota" style="padding:0 6px">${erro}</div>` : null}
    ${!v ? html`<div class="vazio">Digite a placa para ver o histórico de serviços.</div>` : !ordens.length ? html`<div class="vazio">Nenhuma O.S. deste veículo no sistema.</div>` : null}
    ${ordens.map(o => html`<${Cartao} key=${o.id} titulo=${fmtData((o.criado_em || "").slice(0, 10)) + (o.km_entrada ? " · " + fmtKm(o.km_entrada) : "")}>
      ${servicos(o).length ? servicos(o).map((s, i) => html`<div class="check" key=${i}><${Ic} n="check" t=${16} sw=${2.4} />${s}</div>`) : html`<div class="nota">${itens[o.id] ? "Sem serviço lançado." : "Carregando…"}</div>`}
      <${LinhaOS} o=${o} onAbrir=${() => setAberta(o)} /></${Cartao}>`)}
    ${aberta ? html`<${OSDetalhe} o=${aberta} onFechar=${() => setAberta(null)} />` : null}
  </${Tela}>`;
}

function OSConsulta() {
  const { dados, perfil } = useApp(); const pl = usarPlaca();
  const v = pl.veic, ver = pode(perfil, "verValores");
  const ordens = useMemo(() => v ? ordensDoVeiculo(dados, v) : [], [dados.ordens, v]);
  const [q, setQ] = useState(""), [aberta, setAberta] = useState(null), [modo, setModo] = useState("placa");
  const porNumero = useMemo(() => { const d = soDig(q); if (!d) return []; return dados.ordens.filter(o => String(o.numero) === String(+d)).slice(0, 3); }, [q, dados.ordens]);
  const lista = v ? ordens : modo === "numero" ? porNumero : [];
  return html`<${Tela} tela="osconsulta" ajuda="Busque a placa (ou digite o número da O.S.) e veja as O.S. do carro com abertura, situação e serviços. “Ver O.S.” mostra os serviços e as peças; na O.S. em andamento, o responsável acrescenta itens a orçar.">
    ${!v ? html`<div class="segmentado" role="group" aria-label="Forma de busca">${[["placa", "Pela placa"], ["numero", "Pelo número"]].map(([k, t]) => html`<button type="button" key=${k} data-modo=${k} aria-pressed=${modo === k ? "true" : "false"} onClick=${() => setModo(k)}>${t}</button>`)}</div>` : null}
    ${v || modo === "placa" ? html`<${BuscaPlaca} id="oc-placa" pl=${pl} />` : null}
    ${!v && modo === "numero" ? html`<${Cartao} titulo="Ou pelo número da O.S."><input id="oc-num" class="inp livre" inputmode="numeric" autocomplete="off" placeholder="Ex.: 1927" value=${q} onInput=${e => setQ(e.target.value)} /></${Cartao}>` : null}
    ${!lista.length ? html`<div class="vazio">${v ? "Nenhuma O.S. deste veículo." : "Digite a placa ou o número da O.S."}</div>` : null}
    ${lista.map(o => html`<${Cartao} key=${o.id} titulo=${numOS(o.numero)}>
      <${KV} a="Abertura" b=${fmtData((o.criado_em || "").slice(0, 10))} /><${KV} a="Situação" b=${etapaTexto(o)} />
      <${KV} a="Serviços" b=${o.reclamacao ? String(o.reclamacao).slice(0, 80) : "—"} p />
      ${ver ? html`<${KV} a="Total" b=${reais(o.total)} />` : null}
      ${!v && (o.veiculo || {}).placa ? html`<${KV} a="Veículo" b=${[(o.veiculo || {}).modelo, exPlaca(o.veiculo.placa)].filter(Boolean).join(" · ")} p />` : null}
      <button type="button" class="btn-barra" data-os=${o.id} onClick=${() => setAberta(o)}><${Ic} n="os" t=${22} />Ver O.S.</button></${Cartao}>`)}
    ${aberta ? html`<${OSDetalhe} o=${aberta} onFechar=${() => setAberta(null)} />` : null}
  </${Tela}>`;
}

/* ---------------- INICIAR SERVIÇO ---------------- */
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
function ServicoAberto({ s, o, onMudou, soFim, noInicio }) {   // soFim (bloco "Na fila"): só o quadro de finalizar; o apontamento só é gravado ao confirmar
  const { perfil, dados, avisar } = useApp();
  const os = usarOS(o);
  const [pausar, setPausar] = useState(false), [motivo, setMotivo] = useState(""), [outro, setOutro] = useState(""), [finalizar, setFinalizar] = useState(!!soFim), [feitos, setFeitos] = useState({}), [resp, setResp] = useState({}), [salvando, setSalvando] = useState(false);
  const [feitoTxt, setFeitoTxt] = useState(s.feito_texto || "");
  const semOS = !s.ordem_id;   // começou pela placa e a O.S. ainda não foi aberta
  const veic = semOS ? (dados.veiculos.find(v => v.id === s.veiculo_id) || dados.veiculos.find(v => normPlaca(v.placa) === normPlaca(s.placa)) || { placa: s.placa }) : (o.veiculo || {});
  const semServico = !semOS && !!os.det && !os.servicos.length;   // O.S. sem serviço lançado: o app pergunta qual foi (pedido do Danilo, 22/12/2026)
  const doOutro = s.perfil_id !== perfil.id;   // o administrador mexendo no serviço de um mecânico
  const pessoas = (dados.perfis || []).filter(p => p.id !== s.perfil_id && p.ativo !== false && p.papel !== "pendente");
  const agora = () => new Date().toISOString();
  const gravar = async (patch, msg) => { setSalvando(true); try { await api.apontamentos.atualizar(s.id, patch); avisar(msg); await onMudou(); } catch (x) { avisar("Não deu: " + (x.message || x), true); } finally { setSalvando(false); } };
  const confirmarPausa = () => { const m = motivo === "Outro motivo" ? outro.trim() : motivo; if (!m) return avisar("Escolha o motivo da pausa.", true);
    setPausar(false); gravar({ situacao: "pausado", motivo_pausa: m, pausas: (Array.isArray(s.pausas) ? s.pausas : []).concat([{ em: agora(), motivo: m }]) }, "Serviço pausado: " + m + "."); };
  const retomar = async () => { const rodando = (dados.meusAbertos || []).find(x => x.situacao === "andamento" && x.perfil_id === s.perfil_id && x.id !== s.id);
    if (rodando) { try { await pausarAuto(rodando); } catch (x) { return avisar("Não deu para pausar o outro serviço: " + (x.message || x), true); } }
    const ps = (Array.isArray(s.pausas) ? s.pausas : []).map((p, i, l) => i === l.length - 1 && !p.retomado_em ? { ...p, retomado_em: agora() } : p);
    gravar({ situacao: "andamento", motivo_pausa: "", pausas: ps }, "Serviço retomado."); };
  const confirmarFim = async () => {
    const txt = feitoTxt.trim();
    if (semOS && !txt) return avisar("Escreva o que você fez no carro: é com isso que o serviço entra na O.S. depois.", true);
    if (semServico && !txt) return avisar("Escreva qual foi o serviço feito neste carro.", true);
    const exec = os.servicos.filter(i => feitos[i.id]);
    const ind = os.servicos.filter(i => !feitos[i.id] && !i.executado && resp[i.id]).map(i => { const p = pessoas.find(x => x.id === resp[i.id]); return { item_id: i.id, descricao: i.descricao, para_id: p.id, para_nome: p.nome, em: agora(), visto_em: null }; });
    setFinalizar(false); setSalvando(true);
    try {
      // os itens feitos ficam marcados na O.S. (só a marca de executado, os_itens_feitos do v102); se falhar, o apontamento ainda guarda a lista e o aviso fica
      const id = s.id || (await api.apontamentos.abrir({ ordem_id: o.id, os_numero: o.numero, perfil_id: s.perfil_id, perfil_nome: s.perfil_nome })).id;
      let semMarca = ""; if (exec.length) { try { await api.itensFeitos(o.id, exec.map(i => i.id)); } catch (e) { semMarca = e.message || String(e); } }
      const ps = (Array.isArray(s.pausas) ? s.pausas : []).map((p, i, l) => i === l.length - 1 && !p.retomado_em ? { ...p, retomado_em: agora() } : p);
      const fim = { situacao: "finalizado", fim: agora(), motivo_pausa: "", pausas: ps, itens_executados: exec.map(i => i.id), indicacoes: (Array.isArray(s.indicacoes) ? s.indicacoes : []).concat(ind) };
      if (s.avulso || semServico) fim.feito_texto = txt;
      await api.apontamentos.atualizar(id, fim);
      avisar(semMarca ? "Serviço finalizado, mas os itens não foram marcados na O.S. (" + semMarca + "). Avise o consultor." : "Serviço finalizado" + (ind.length ? ": " + ind.length + " etapa(s) indicada(s) a outro responsável." : "."), !!semMarca); await onMudou();
    } catch (x) { avisar("Não deu para finalizar: " + (x.message || x), true); if (soFim) await onMudou(); } finally { setSalvando(false); }
  };
  const fecharFim = () => { setFinalizar(false); if (soFim) onMudou(); };
  const quadro = finalizar && (!soFim || os.det || os.erro) ? html`<${Quadro} titulo="Finalizar o serviço" onFechar=${fecharFim}>
      ${semOS ? html`<p class="nota">${doOutro ? "Escreva o que " + s.perfil_nome + " fez. Quando a O.S. for aberta, o serviço entra nela no nome dele." : "Escreva o que você fez. Quando a O.S. for aberta, o serviço entra nela no seu nome."}</p>
        <textarea id="sv-feito" class="inp livre" rows="4" placeholder="Ex.: troca da embreagem, peça trazida pela empresa" value=${feitoTxt} onInput=${e => setFeitoTxt(e.target.value)}></textarea>`
      : html`<p class="nota">${doOutro ? "Marque o que " + s.perfil_nome + " executou." : "Marque o que você executou."} O que não é ${doOutro ? "dele" : "seu"}, indique o responsável: a pessoa recebe o aviso no app.</p>`}
      ${semOS ? null : os.servicos.length ? os.servicos.map(i => html`<div class="fim-item" key=${i.id}>
        <label class="marcar" style="min-height:40px"><input type="checkbox" data-feito=${i.id} checked=${!!feitos[i.id] || !!i.executado} disabled=${!!i.executado} onChange=${e => setFeitos(f => ({ ...f, [i.id]: e.target.checked }))} /><span>${i.descricao}${i.executado ? " (já feito)" : ""}</span></label>
        ${!feitos[i.id] && !i.executado ? html`<select class="inp livre" data-resp=${i.id} value=${resp[i.id] || ""} onChange=${e => setResp(r => ({ ...r, [i.id]: e.target.value }))}><option value="">Responsável: ninguém indicado</option>${pessoas.map(p => html`<option key=${p.id} value=${p.id}>${p.nome}</option>`)}</select>` : null}</div>`)
        : !os.det ? null : html`<label class="nota" for="sv-feito">Qual foi o serviço neste carro?</label>
          <textarea id="sv-feito" class="inp livre" rows="4" placeholder="Ex.: troca das pastilhas e bieletas dianteiras" value=${feitoTxt} onInput=${e => setFeitoTxt(e.target.value)}></textarea>`}
      <button type="button" class="btn-acao" id="sv-fim-ok" onClick=${confirmarFim}>Finalizar serviço</button>
      <button type="button" class="link" onClick=${fecharFim}>Cancelar</button></${Quadro}>` : null;
  if (soFim) return quadro;
  const quadroPausa = pausar ? html`<${Quadro} titulo="Pausar o serviço" onFechar=${() => setPausar(false)}>
      <p class="nota">Por que está pausando? O sistema fica sabendo.</p>
      <div class="chips" role="group" aria-label="Motivo">${MOTIVOS_PAUSA.map(m => html`<button type="button" key=${m} class="btn-chip" aria-pressed=${motivo === m ? "true" : "false"} onClick=${() => setMotivo(m)}>${m}</button>`)}</div>
      ${motivo === "Outro motivo" ? html`<input id="sv-outro" class="inp livre" autocomplete="off" placeholder="Qual?" value=${outro} onInput=${e => setOutro(e.target.value)} />` : null}
      <button type="button" class="btn-acao" id="sv-pausar-ok" onClick=${confirmarPausa}>Pausar</button>
      <button type="button" class="link" onClick=${() => setPausar(false)}>Cancelar</button></${Quadro}>` : null;
  if (noInicio) {
    const carro = { ...(dados.veiculos.find(x => normPlaca(x.placa) === normPlaca(veic.placa)) || {}), ...Object.fromEntries(Object.entries(veic).filter(([, x]) => x)) };
    return html`<article class="servico-atual" id=${"sv-" + s.id}>
      ${fotoDe(carro) ? html`<div class="veiculo-palco"><div class="veiculo-palco-topo"><span class="situacao ativa">Em andamento</span><${PlacaMini} p=${carro.placa || ""} /></div><${Foto} v=${carro} classe="veiculo-foto" /></div>`
        : html`<div class="veiculo-topo-sem-foto"><span class="situacao ativa">Em andamento</span><${PlacaMini} p=${carro.placa || ""} /></div>`}
      <div class="servico-corpo"><div class="linha entre quebrar"><span class="sobretitulo">${semOS ? "Sem O.S." : numOS(o.numero)}</span><span class="nota">Desde ${hhmm(s.inicio)}</span></div>
        <div class="pilha-curta"><h2>${nomeVeic(carro) || exPlaca(carro.placa || "") || "Veículo a confirmar"}</h2>${o.reclamacao ? html`<p>${String(o.reclamacao).split("\n")[0]}</p>` : null}${(o.cliente || {}).nome ? html`<p class="nota">Cliente · ${o.cliente.nome}</p>` : null}</div>
        <div class="tempo-servico"><span class="ponto-ativo" aria-hidden="true"></span><strong>${tempoTxt(minutosAp(s))}</strong><span class="nota">trabalhados</span></div>
        <div class="dupla"><button type="button" class="botao botao-secundario" data-pausar=${s.id} disabled=${salvando} onClick=${() => setPausar(true)}><${Ic} n="pause" t=${22} />Pausar</button>
          <button type="button" class="botao botao-primario" data-finalizar=${s.id} disabled=${salvando || !os.det} onClick=${() => setFinalizar(true)}><${Ic} n="check" t=${22} />Finalizar</button></div></div>
      ${quadroPausa}${quadro}</article>`;
  }
  return html`<${Cartao} titulo=${(s.situacao === "pausado" ? "Pausado · " : "Em andamento · ") + (semOS ? "sem O.S." : numOS(o.numero))} id=${"sv-" + s.id}>
    ${doOutro ? html`<${KV} a="Mecânico" b=${s.perfil_nome} p />` : null}
    <${KV} a="Veículo" b=${[exPlaca(veic.placa), veic.marca, veic.modelo].filter(Boolean).join(" ") || "—"} p />
    ${(o.cliente || {}).nome ? html`<${KV} a="Cliente" b=${o.cliente.nome} p />` : null}
    ${semOS ? html`<div class="nota" data-sem-os>Começou sem O.S. Quando a O.S. deste carro for aberta, este serviço entra nela sozinho.</div>` : null}
    <${KV} a="Início" b=${new Date(s.inicio).toLocaleDateString("pt-BR") + " " + hhmm(s.inicio) + " · " + tempoTxt(minutosAp(s)) + " trabalhados"} p />
    ${s.situacao === "pausado" ? html`<div class="nota"><span class="selo atencao">Pausado</span>${s.motivo_pausa}</div>` : null}
    ${semOS ? null : html`<${OQueFazer} o=${o} os=${os} />`}
    <div class="linha" style="gap:8px;flex-wrap:wrap">
      ${s.situacao === "pausado" ? html`<button type="button" class="btn-barra claro" data-retomar=${s.id} disabled=${salvando} onClick=${retomar}><${Ic} n="play" t=${20} />Retomar</button>`
        : html`<button type="button" class="btn-barra claro" data-pausar=${s.id} disabled=${salvando} onClick=${() => setPausar(true)}><${Ic} n="pause" t=${20} />Pausar</button>`}
      <button type="button" class="btn-barra" data-finalizar=${s.id} disabled=${salvando || !os.det} onClick=${() => setFinalizar(true)}><${Ic} n="check" t=${20} />Finalizar</button></div>
    ${quadroPausa}
    ${quadro}
  </${Cartao}>`;
}
/** pausa o serviço que estava rodando quando a pessoa pega outro carro (regra do app 2.0: iniciar outro pausa o anterior sozinho) */
const MOTIVO_AUTO = "Iniciou outro carro";
const pausarAuto = s => api.apontamentos.atualizar(s.id, { situacao: "pausado", motivo_pausa: MOTIVO_AUTO, pausas: (Array.isArray(s.pausas) ? s.pausas : []).concat([{ em: new Date().toISOString(), motivo: MOTIVO_AUTO, automatico: true }]) });
function Servico() {
  const { perfil, dados, avisar, indicacoes, recarregarServicos } = useApp(); const pl = usarPlaca();
  useEffect(() => { recarregarServicos(); }, []);
  const v = pl.veic;
  const meus = dados.meusAbertos || [], andamento = meus.find(x => x.situacao === "andamento"), pausados = meus.filter(x => x.situacao === "pausado");
  // administrador (pedido do Danilo, 07/12/2026): inicia o serviço INDICANDO o mecânico — o serviço entra no nome dele (aparece em "Meus serviços"
  // e em "Iniciar serviço" no app dele) — e também pausa e finaliza os serviços dos mecânicos. Sem SQL: é o mesmo apontamento do v60/v66.
  const admin = perfil.papel === "admin";
  const [mec, setMec] = useState(""), [outros, setOutros] = useState([]), [cli, setCli] = useState({ nome: "", whats: "" }), [serv, setServ] = useState("");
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
  const placaSem = v ? v.placa : (pl.placa.naoAchou ? normPlaca(pl.placa.texto) : "");   // carro sem O.S. (ou placa fora do cadastro): vira orçamento no sistema
  const placaDe = s => exPlaca(s.placa || (ordemDe(s).veiculo || {}).placa || "");
  /** o serviço que estava em andamento pausa sozinho; devolve o aviso para juntar ao do novo serviço */
  const pausarAnterior = async () => { if (!andamentoAlvo) return ""; await pausarAuto(andamentoAlvo); return placaDe(andamentoAlvo) + " pausado automaticamente. "; };
  // qualquer avulso ainda aberto deste carro (solto ou já ligado numa O.S. que não está mais aberta) conta como começado
  const jaComecei = placaSem && doAlvo.some(s => s.avulso && normPlaca(s.placa) === normPlaca(placaSem));
  /** carro sem O.S. aberta (pedido do Danilo em 28/11/2026, refeito no 2.0): entra no sistema como orçamento e o tempo começa a contar */
  const iniciarNovo = async () => {
    if (!alvo) return avisar("Escolha o mecânico que vai fazer o serviço.", true);
    if (!/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(normPlaca(placaSem))) return avisar("Confira a placa: são 3 letras e 4 caracteres (ex.: ABC1D23).", true);
    const txt = serv.trim().toUpperCase(); if (txt.length < 3) return avisar("Escreva o serviço que vai fazer.", true);
    const tel = soDig(cli.whats); if (!(v && v.cliente) && tel && (tel.length < 10 || tel.length > 11)) return avisar("Informe o WhatsApp com DDD.", true);
    setIniciando(true);
    try {
      const c = v && v.cliente ? v.cliente : null;
      // primeiro o apontamento (se o banco recusar, nada foi criado); depois o orçamento no sistema
      await api.apontamentos.abrir({ placa: placaSem, veiculo_id: v && v.id ? v.id : null, perfil_id: alvo.id, perfil_nome: alvo.nome });
      let semOrc = "";
      try {
        await api.pedido.novo({ texto: txt + "\n(ABERTO PELO MECÂNICO AO INICIAR O SERVIÇO)", placa: placaSem, veiculo_id: v && v.id ? v.id : "", cliente_id: c ? c.id : "",
          veiculo: v ? { marca: v.marca || "", modelo: v.modelo || "", ano: String(v.ano || "") } : { marca: "", modelo: "", ano: "" },
          cliente: c ? { nome: c.nome, telefone: c.telefone || "" } : { nome: MAIUSC(cli.nome.trim()) || "DIVERSOS", telefone: tel }, itens: [] });
      } catch (x) { semOrc = " O orçamento NÃO foi criado (" + (x.message || x) + "): faça o pedido em Orçamentos."; }
      let aviso = "";
      try { aviso = await pausarAnterior(); }   // só depois de o novo ter entrado: se algo falhar antes, nada muda no que já estava rodando
      catch (x) { await atualizar(); return avisar("O serviço novo já começou; o anterior continua em andamento (não deu para pausá-lo: " + (x.message || x) + "). Pause-o à mão.", true); }
      avisar(aviso + "Entrou no sistema como orçamento para " + exPlaca(placaSem) + (c ? "" : (cli.nome.trim() ? "" : " (cliente DIVERSOS)")) + ". " + (admin ? "Aparece em Meus serviços de " + nomeAlvo + "." : "O tempo começou a contar.") + semOrc, !!semOrc);
      pl.limpar(); setServ(""); setCli({ nome: "", whats: "" }); await atualizar();
    } catch (x) { avisar("Não deu para iniciar: " + (x.message || x), true); } finally { setIniciando(false); }
  };
  const iniciar = async o => {
    if (!alvo) return avisar("Escolha o mecânico que vai fazer o serviço.", true);
    setIniciando(true);
    try {
      await api.apontamentos.abrir({ ordem_id: o.id, os_numero: o.numero, perfil_id: alvo.id, perfil_nome: alvo.nome });
      let aviso = "";
      try { aviso = await pausarAnterior(); }
      catch (x) { await atualizar(); return avisar("O serviço novo já começou; o anterior continua em andamento (não deu para pausá-lo: " + (x.message || x) + "). Pause-o à mão.", true); }
      if (admin) await api.evento(o.id, "servico", "Serviço iniciado para " + alvo.nome + " por " + perfil.nome + " (app).", perfil.nome).catch(() => {});
      avisar(aviso + (admin ? "Serviço iniciado na " + numOS(o.numero) + " para " + nomeAlvo + ". Aparece em Meus serviços dele." : "Serviço iniciado na " + numOS(o.numero) + ".")); pl.limpar(); await atualizar(); }
    catch (x) { avisar("Não deu para iniciar: " + (x.message || x), true); } finally { setIniciando(false); }
  };
  const verIndicacao = async i => { try { await api.apontamentos.visto(i.apontamento_id); await recarregarServicos(); } catch (x) { avisar("Não deu: " + (x.message || x), true); } };
  const ajuda = "Carro chegou: placa, mecânico e o serviço. Carro com O.S. aberta mostra o que precisa ser feito e o botão Iniciar serviço. Carro sem O.S. entra no sistema como orçamento (cliente DIVERSOS se você não souber) e o tempo começa. Pegou outro carro? Só inicie: o anterior pausa sozinho, sem precisar clicar em Pausar. Ao finalizar, marque o que você fez e indique o responsável pelo resto.";
  const semOS = placaSem && !abertas.length;
  const motivoTrava = !alvo ? "Escolha o mecânico para iniciar" : serv.trim().length < 3 ? "Escreva o serviço para iniciar" : "";
  const acao = semOS && !jaComecei ? html`<div class="acao"><button type="button" class="btn-acao" id="sv-sem-os" disabled=${iniciando || !!motivoTrava} onClick=${iniciarNovo}>${motivoTrava ? motivoTrava : iniciando ? "Iniciando…" : "Iniciar e registrar no sistema"}</button></div>` : null;
  return html`<${Tela} tela="servico" acao=${acao} ajuda=${ajuda}>
    ${indicacoes.length ? html`<${Cartao} titulo="Avisos" id="sv-avisos">${indicacoes.map(i => html`<div class="aviso-orc" key=${i.apontamento_id + i.item_id + i.em}>
      <div><b>${i.de_nome}</b> indicou você: <b>${i.descricao}</b>${i.os_numero ? " · " + numOS(i.os_numero) : ""}<br /><span class="nota">${new Date(i.em).toLocaleDateString("pt-BR")} ${hhmm(i.em)}</span></div>
      <button type="button" data-indicacao=${i.apontamento_id} onClick=${() => verIndicacao(i)}>OK</button></div>`)}</${Cartao}>` : null}
    ${andamento ? html`<${ServicoAberto} s=${andamento} o=${ordemDe(andamento)} onMudou=${atualizar} />` : null}
    ${pausados.length ? html`<div class="grp-t" id="sv-pausados">Pausados · ${pausados.length}</div>` : null}
    ${pausados.map(s => html`<${ServicoAberto} key=${s.id} s=${s} o=${ordemDe(s)} onMudou=${atualizar} />`)}
    ${admin && outros.length ? html`<div class="sec" id="sv-dos-mecanicos"><h3>Com os mecânicos agora</h3><div class="nota">Você pode pausar e finalizar no nome deles.</div></div>` : null}
    ${admin ? outros.map(s => html`<${ServicoAberto} key=${s.id} s=${s} o=${ordemDe(s)} onMudou=${atualizar} />`) : null}
    ${andamento ? html`<div class="nota" style="padding:0 4px">Pegou outro carro? Só inicie: o serviço em andamento pausa sozinho, sem precisar clicar em Pausar.</div>` : null}
    ${admin ? html`<${Cartao} titulo="Quem vai fazer o serviço?" id="sv-mecanico"><label class="rot" for="sv-mec">Mecânico</label>
      <select id="sv-mec" class="inp" value=${mec} onChange=${e => setMec(e.target.value)}><option value="">Escolha o mecânico</option>${mecanicos.map(p => html`<option key=${p.id} value=${p.id}>${p.nome}</option>`)}</select>
      <div class="nota">O serviço entra no nome dele e aparece em Meus serviços, no app dele. Você pausa e finaliza por aqui também.</div></${Cartao}>` : null}
    <${BuscaPlaca} id="sv-placa" titulo="Qual carro vai mexer?" pl=${pl} />
    ${semOS ? html`<${Cartao} titulo=${v ? "Carro cadastrado, sem O.S. aberta" : "Carro sem registro"} id="sv-novo">${jaComecei
      ? html`<div class="nota">${admin ? nomeAlvo + " já está com o serviço" : "Você já iniciou o serviço"} neste carro (acima).</div>`
      : html`${v && v.cliente ? html`<${KV} a="Cliente" b=${v.cliente.nome} p />` : html`<div class="grade2"><${Campo} id="sv-cli" rotulo="Cliente"><input id="sv-cli" class="inp" autocomplete="off" placeholder="Vazio = DIVERSOS" value=${cli.nome} onInput=${e => setCli(c => ({ ...c, nome: e.target.value }))} /></${Campo}>
          <${Campo} id="sv-tel" rotulo="WhatsApp"><input id="sv-tel" class="inp livre" inputmode="tel" autocomplete="off" placeholder="(27) 90000-0000" value=${cli.whats} onInput=${e => setCli(c => ({ ...c, whats: e.target.value }))} /></${Campo}></div>`}
        <${Campo} id="sv-servico" rotulo="Serviço que vai fazer"><textarea id="sv-servico" class="area" rows="3" placeholder="Ex.: troca de pastilhas e discos dianteiros" value=${serv} onInput=${e => setServ(e.target.value)}></textarea></${Campo}>
        <div class="nota">Ao iniciar, entra no sistema como orçamento com a placa e este serviço${v && v.cliente ? "" : " (cliente DIVERSOS até você acertar)"}. O tempo começa a contar.${andamentoAlvo ? " O serviço em andamento pausa sozinho." : ""}</div>`}</${Cartao}>` : null}
    ${abertas.filter(o => !doAlvo.some(s => s.ordem_id === o.id)).map(o => html`<${CartaoOS} key=${o.id} o=${o} iniciar=${() => iniciar(o)} bloqueado=${iniciando || (admin && !alvo)} pausaAuto=${!!andamentoAlvo} />`)}
  </${Tela}>`;
}
function CartaoOS({ o, iniciar, bloqueado, pausaAuto }) {
  const { perfil } = useApp();
  const os = usarOS(o);
  return html`<${Cartao} titulo=${numOS(o.numero) + " · " + etapaTexto(o)}>
    ${o.mecanico_nome ? html`<${KV} a="Responsável" b=${o.mecanico_nome} p />` : null}
    <${OQueFazer} o=${o} os=${os} />
    <button type="button" class="btn-acao" data-iniciar=${o.id} disabled=${bloqueado} onClick=${iniciar}>${html`<${Ic} n="play" t=${20} />`}Iniciar serviço</button>
    ${pausaAuto && !bloqueado ? html`<div class="nota">O serviço em andamento pausa sozinho.</div>` : null}
    ${bloqueado && perfil.papel === "admin" ? html`<div class="nota">Escolha o mecânico para iniciar este.</div>` : null}</${Cartao}>`;
}

const SIT_AG = { agendado: "Agendado", confirmado: "Confirmado", chegou: "Chegou", faltou: "Faltou", cancelado: "Cancelado" };
function AgendaLista() {
  const { perfil, dados } = useApp();
  const [lista, setLista] = useState(null), [erro, setErro] = useState("");
  useEffect(() => { let vivo = true; api.agenda.listar({ de: hojeISO() }).then(l => vivo && setLista(l)).catch(e => vivo && setErro("Não deu para carregar a agenda (" + (e.message || "sem internet") + ").")); return () => { vivo = false; }; }, []);
  const admin = perfil.papel === "admin";
  const minha = (lista || []).filter(a => a.situacao !== "cancelado" && (admin || a.mecanico_id === perfil.id));
  const dias = [...new Set(minha.map(a => a.data))];
  const diaTxt = d => { const x = new Date(d + "T12:00:00"); return SEM_EXT[x.getDay()] + ", " + d.slice(8, 10) + "/" + d.slice(5, 7); };
  return html`<${Tela} tela="agenda" ajuda=${admin ? "Todos os carros agendados daqui para a frente, por dia, com o mecânico de cada um." : "Os carros agendados para você mexer, por dia. O administrador define o mecânico no sistema."}>
    <div class="chips"><button type="button" class="btn-chip" id="ag-novo" onClick=${() => ir("agendar")}>+ Agendar</button></div>
    ${erro ? html`<div class="erro">${erro}</div>` : !lista ? html`<div class="carregando">Carregando a agenda…</div>` : null}
    ${lista && !dias.length ? html`<div class="vazio">${admin ? "Nenhum serviço agendado daqui para a frente." : "Nenhum carro agendado para você. Quando o administrador marcar um agendamento no seu nome, ele aparece aqui."}</div>` : null}
    ${dias.map(d => html`<${Cartao} key=${d} titulo=${diaTxt(d)}>${minha.filter(a => a.data === d).map(a => { const v = a.veiculo || {}; return html`<div class="ag-item" key=${a.id}>
      <div class="ag-hora">${a.hora ? String(a.hora).slice(0, 5) : "sem hora"}</div>
      <div class="ag-meio"><b>${[exPlaca(v.placa), v.marca, v.modelo].filter(Boolean).join(" ") || "Veículo a confirmar"}</b><span>${(a.cliente || {}).nome || ""}</span><span>${a.servico}</span>
        <span class="nota">${SIT_AG[a.situacao] || a.situacao}${admin ? " · " + (a.mecanico_nome || "mecânico não definido") : ""}</span></div><${Foto} v=${carroDaPlaca(dados, v)} classe="mini-carro" /></div>`; })}</${Cartao}>`)}
  </${Tela}>`;
}

/* ---------------- MEUS SERVIÇOS: carros em que a pessoa mexeu, por quinzena ---------------- */

/* ---------------- MEUS SERVIÇOS: o espelho da comissão por quinzena (v93: meus_servicos_quinzena) ----------------
 * A mesma lista da comissão do sistema, um carro por linha, inclusive o que o administrador colocou no nome da pessoa. Sem valores:
 * só O.S., placa, serviço, tempo e se já foi lançado. Sem o v93, o administrador vê o aviso e os demais a lista dos apontamentos. */
const dia0 = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
function periodosMeus() {
  const h = new Date(), a = h.getFullYear(), m = h.getMonth(), q1 = h.getDate() <= 15;
  const q = (ano, mes, p) => p === 1 ? { ini: dia0(new Date(ano, mes, 1)), fim: dia0(new Date(ano, mes, 15)), nome: "1 a 15 de " + MESES[((mes % 12) + 12) % 12] } : { ini: dia0(new Date(ano, mes, 16)), fim: dia0(new Date(ano, mes + 1, 0)), nome: "16 a " + new Date(ano, mes + 1, 0).getDate() + " de " + MESES[((mes % 12) + 12) % 12] };
  const atual = q(a, m, q1 ? 1 : 2), anterior = q1 ? q(m === 0 ? a - 1 : a, m === 0 ? 11 : m - 1, 2) : q(a, m, 1);
  const mesAnt = { ini: dia0(new Date(a, m - 1, 1)), fim: dia0(new Date(a, m, 0)), nome: MESES[(m + 11) % 12] };
  return [{ id: "atual", ...atual, rotulo: atual.nome, titulo: "Quinzena atual" }, { id: "anterior", ...anterior, rotulo: anterior.nome, titulo: "Quinzena passada" }, { id: "mes", ...mesAnt, rotulo: mesAnt.nome.charAt(0).toUpperCase() + mesAnt.nome.slice(1) + " ›", titulo: "Mês passado" }];
}
function MeusServicos() {
  const { perfil, dados } = useApp();
  const periodos = useMemo(periodosMeus, []);
  const [pid, setPid] = useState("atual"), [lista, setLista] = useState(null), [erro, setErro] = useState(""), [semV93, setSemV93] = useState(false);
  const p = periodos.find(x => x.id === pid);
  useEffect(() => { let vivo = true; setLista(null); setErro(""); setSemV93(false);
    (async () => {
      try {
        const r = await api.meusServicos(p.ini, p.fim);
        if (!vivo) return;
        if (r === null) {   // função do v93 ausente: o mecânico segue com a lista dos apontamentos
          setSemV93(true);
          const ap = await api.apontamentos.listar({ perfil_id: perfil.id, desde: new Date(p.ini + "T00:00:00").toISOString() });
          if (vivo) setLista((ap || []).filter(s => dia0(new Date(s.inicio)) <= p.fim).map(s => { const o = dados.ordens.find(x => x.id === s.ordem_id) || {}; return { ordem_id: s.ordem_id, os_numero: s.os_numero || o.numero, placa: s.placa || (o.veiculo || {}).placa, descricao: s.feito_texto || "", ja: false, automatico: false, _min: minutosAp(s), _sit: s.situacao }; }));
        } else setLista(Array.isArray(r) ? r : []);
      } catch (e) { if (vivo) setErro("Não deu para carregar (" + (e.message || "sem internet") + ")."); }
    })(); return () => { vivo = false; }; }, [pid]);
  // um carro por linha: junta os serviços da mesma O.S. (ou da mesma placa, quando ainda não há O.S.)
  const carros = useMemo(() => { const m = new Map(); (lista || []).forEach(i => { const k = i.ordem_id || "placa:" + normPlaca(i.placa); (m.get(k) || m.set(k, { k, os: i.os_numero, placa: i.placa, itens: [] }).get(k)).itens.push(i); });
    return [...m.values()].sort((a, b) => (b.os || 0) - (a.os || 0)); }, [lista]);
  const aberto = (dados.meusAbertos || []).filter(s => s.situacao === "andamento");
  // NA FILA (pedido do Danilo, 22/12/2026): carros em que a pessoa é o responsável e ainda não finalizou. Sem valores e sem contar comissão:
  // só entra na comissão quando for finalizado.
  const { avisar, recarregarServicos } = useApp();
  const [feitas, setFeitas] = useState(null), [fim, setFim] = useState(null);
  const lerFeitas = () => api.apontamentos.listar({ perfil_id: perfil.id }).then(l => setFeitas(new Set((l || []).filter(a => a.situacao === "finalizado").map(a => a.ordem_id)))).catch(() => {});
  useEffect(() => { lerFeitas(); recarregarServicos(); }, []);
  const fila = feitas ? dados.ordens.filter(o => o.mecanico_id === perfil.id && ABERTA(o) && o.status !== "pronto" && !feitas.has(o.id) && !aberto.some(s => s.ordem_id === o.id))
    .sort((a, b) => a.numero - b.numero) : [];
  const finalizarDaFila = o => setFim({ o, s: (dados.meusAbertos || []).find(s => s.ordem_id === o.id) || { id: null, ordem_id: o.id, os_numero: o.numero, perfil_id: perfil.id, perfil_nome: perfil.nome, situacao: "andamento", inicio: new Date().toISOString(), pausas: [], indicacoes: [] } });
  const fimFeito = async () => { setFim(null); await Promise.all([lerFeitas(), recarregarServicos()]); try { const r = await api.meusServicos(p.ini, p.fim); if (r) setLista(r); } catch (e) { avisar("A lista não atualizou (sem internet?).", true); } };
  const veicDe = c => { const x = dados.veiculos.find(v => normPlaca(v.placa) === normPlaca(c.placa)); return x ? nomeVeic(x) : ""; };
  const admin = perfil.papel === "admin";
  return html`<${Tela} tela="meus" heroi=${false} ajuda="A mesma lista da comissão do sistema, por quinzena: cada carro uma vez, inclusive o que foi colocado no seu nome pelo sistema. Sem valores. “A lançar” é o que ainda não entrou na comissão; “Pago” já foi lançado.">
    <${Heroi} sobre=${perfil.nome} titulo="Meus serviços" sub=${p.nome} nome="meus-servicos" />
    <div class="abas" id="mv-periodos">${periodos.map(x => html`<button type="button" key=${x.id} class="aba btn-chip" data-periodo=${x.id} aria-pressed=${pid === x.id ? "true" : "false"} onClick=${() => setPid(x.id)}>${x.rotulo}</button>`)}</div>
    ${aberto.length ? html`<${Cartao} titulo="Em andamento agora" id="mv-agora">${aberto.map(s => { const o = dados.ordens.find(x => x.id === s.ordem_id) || {}; return html`<div class="os" key=${s.id}><span class="n">${s.os_numero || "—"}</span><span class="m"><b>${exPlaca(s.placa || (o.veiculo || {}).placa || "")}</b><span>Desde ${hhmm(s.inicio)} · ${tempoTxt(minutosAp(s))} trabalhados</span></span><span class="et exec">Em andamento</span></div>`; })}</${Cartao}>` : null}
    ${fila.length ? html`<${Cartao} titulo=${"Na fila · " + fila.length + (fila.length === 1 ? " carro" : " carros")} id="mv-fila">
      ${fila.map(o => { const v = o.veiculo || {}; return html`<div class="mv-item" key=${o.id} data-fila=${o.id}>
        <div class="os"><span class="n">${o.numero}</span><span class="m"><b>${[exPlaca(v.placa || ""), v.modelo].filter(Boolean).join(" · ") || "Veículo a confirmar"}</b><span>${o.reclamacao || "Sem pedido escrito"}</span></span><span class="et orc">Pendente</span></div>
        <button type="button" class="btn-barra claro" data-fila-fim=${o.id} onClick=${() => finalizarDaFila(o)}><${Ic} n="check" t=${20} />Finalizar</button></div>`; })}</${Cartao}>` : null}
    ${fim ? html`<${ServicoAberto} key=${fim.o.id} s=${fim.s} o=${fim.o} onMudou=${fimFeito} soFim />` : null}
    ${erro ? html`<div class="erro">${erro}</div>` : !lista ? html`<div class="carregando">Carregando…</div>` : null}
    ${semV93 && admin ? html`<div class="info" id="mv-sem-v93">Falta rodar o <b>supabase/v93.sql</b> no banco: sem ele esta tela mostra só os seus apontamentos, não a lista da comissão.</div>` : null}
    ${lista && !carros.length ? html`<div class="vazio">Nenhum serviço neste período. Use “Iniciar serviço” quando pegar um carro.</div>` : null}
    ${lista && carros.length ? html`<${Cartao} titulo=${p.titulo + " · " + carros.length + (carros.length === 1 ? " carro" : " carros")} id="mv-lista">
      <div class="nota" style="margin-bottom:4px">A mesma lista da comissão no sistema: um carro por linha, inclusive o que o administrador colocou no seu nome por lá.</div>
      ${carros.map(c => { const ja = c.itens.every(i => i.ja), auto = c.itens.some(i => i.automatico); const min = c.itens.reduce((t, i) => t + (i._min || 0), 0);
        return html`<div class="os" key=${c.k} data-carro=${c.k}><${Foto} v=${carroDaPlaca(dados, c)} classe="mini-carro" /><span class="n">${c.os || "—"}</span><span class="m"><b>${exPlaca(c.placa || "")}${veicDe(c) ? " · " + veicDe(c) : ""}</b>
          <span>${c.itens.length} ${c.itens.length === 1 ? "item" : "itens"}${min ? " · " + tempoTxt(min) : ""}${auto ? " · adicionado pelo sistema" : ""}${c.itens.some(i => i._sit === "andamento") ? " · em andamento" : ""}</span></span>
          ${semV93 ? null : html`<span class=${"et " + (ja ? "pag" : "orc")}>${ja ? "Pago" : "A lançar"}</span>`}</div>`; })}
      <div class="kv" style="margin-top:6px"><span>Total do período:</span><i></i><b>${carros.length} ${carros.length === 1 ? "carro" : "carros"}</b></div></${Cartao}>` : null}
  </${Tela}>`;
}

/* ---------------- MAIS: telas que não são do dia a dia, seu acesso, a digital e a versão ---------------- */
function Mais() {
  const { perfil, sair, nativo, telas } = useApp();
  const [disp, setDisp] = useState(false), [ligada, setLigada] = useState(nativo.digital.ligada());
  useEffect(() => { nativo.digital.disponivel().then(setDisp); }, []);
  const alternar = async () => { if (ligada) { nativo.digital.desligar(); setLigada(false); } else { const ok = await nativo.digital.ativar(); setLigada(!!ok); } };
  const itens = [["meus", "meus-servicos", "Meus serviços", "por quinzena"], ["oleo", "oleo-filtros", "Óleo e filtros", ""], ["historico", "historico", "Histórico de serviços", ""], ["osconsulta", "consultar-os", "Consultar O.S.", ""], ["obd", "scanner", "Ler o carro (OBD)", ""]].filter(([r]) => telas.includes(r));
  // tema: quem aplica e guarda é o app.js (no aparelho); aqui só a escolha marcada
  const [tema, setTema] = useState(() => (window.DTCarTema ? window.DTCarTema.ler() : "sistema"));
  const trocarTema = x => { setTema(x); if (window.DTCarTema) window.DTCarTema.trocar(x); };
  return html`<${Tela} tela="mais" ajuda="Telas que não são do dia a dia, o seu acesso e a digital. As telas do app chegam pelo site: não precisa instalar de novo quando algo muda.">
    <div class="saudacao"><h1>${perfil.nome}</h1><span class="funcao">${{ admin: "Administrador", consultor: "Consultor", mecanico: "Mecânico" }[perfil.papel] || perfil.papel}</span></div>
    ${itens.length ? html`<div class="titulo-secao"><h2>Consultas</h2></div><section class="cartao mais-lista" id="mais-lista"><div class="lst lista">${itens.map(([r, a, t, sub]) => html`<button type="button" key=${r} class="item-lista" data-tela=${r} onClick=${() => ir(r)}><img class="miniatura" src=${arte(a)} alt="" /><b class="crescer">${t}${sub ? html` <small>· ${sub}</small>` : null}</b><${Ic} n="seta" t=${22} /></button>`)}</div></section>` : null}
    <${Cartao} titulo="Seu acesso"><div class="linha-valor"><span>Nome</span><b>${perfil.nome}</b></div><div class="linha-valor"><span>E-mail</span><b>${perfil.email || ""}</b></div><div class="linha-valor"><span>Acesso</span><b>${{ admin: "Administrador", consultor: "Consultor", mecanico: "Mecânico" }[perfil.papel] || perfil.papel}</b></div>
      <div class="linha-valor"><span>Telas liberadas</span><b>${telas.length ? TELAS.filter(t => telas.includes(t.r) && t.g === "oficina" || telas.includes(t.r) && t.r === "obd").map(t => t.aba).join(", ") : "nenhuma"}</b></div>
      ${disp ? html`<div class="chave" id="bloco-digital"><span>Entrar com a digital</span><button type="button" role="switch" aria-label="Entrar com a digital" aria-checked=${ligada ? "true" : "false"} data-acao="chave-digital" onClick=${alternar}></button></div>` : null}
      <div class="nota">Neste app ninguém altera O.S. nem lança preço: o orçamento é um pedido que o sistema monta. Na O.S. em andamento, o responsável acrescenta itens a orçar.</div></${Cartao}>
    <${Cartao} titulo="Aparência"><div class="segmentado" role="group" aria-label="Tema">${[["claro", "Claro"], ["escuro", "Escuro"], ["sistema", "Sistema"]].map(([k, t]) => html`<button type="button" key=${k} data-tema-opcao=${k} aria-pressed=${tema === k ? "true" : "false"} onClick=${() => trocarTema(k)}>${t}</button>`)}</div></${Cartao}>
    <${Cartao} titulo="Sobre o app"><div class="linha-valor"><span>Versão</span><b>${nativo.VERSAO}</b></div><div class="nota">DTCar Centro Automotivo. As telas chegam pelo site: não precisa instalar de novo quando algo muda.</div></${Cartao}>
    <button type="button" class="botao botao-secundario botao-largo" id="mais-sair" onClick=${sair}><${Ic} n="exit" t=${20} />Sair do app</button>
  </${Tela}>`;
}

const ROTAS = { inicio: Inicio, ajuda: Mais, servico: Servico, oleo: Oleo, orcamento: Orcamentos, agendar: Agendar, agenda: AgendaLista, entrada: Entrada, mais: Mais, historico: Historico, meus: MeusServicos, osconsulta: OSConsulta,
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
  const tToast = useRef(null);   // o relógio do aviso fica guardado entre as telas: um aviso velho não apaga o novo
  const avisar = (msg, erro) => { setToast({ msg, erro }); clearTimeout(tToast.current); tToast.current = setTimeout(() => setToast(null), 4500); };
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
  useEffect(() => { definirVoltar(voltar); }, []);
  const acessoAgora = cfgOk ? acessoApp(cfg, usuario) : { horario: usuario.horario || null };
  const fora = usuario.papel === "admin" ? "" : foraDoHorario(acessoAgora.horario);
  if (fora) return html`<div class="app"><header class="cab topo topo-marca"><${Marca} /><span class="topo-acoes"><${BotaoTema} /><button type="button" class="icone-btn ib sair" aria-label="Sair" onClick=${nativo.sair}><${Ic} n="exit" t=${24} sw=${1.8} /></button></span></header>
    <main class="folha inicio"><div class="estado estado-tela vazio" id="fora-horario"><img src=${arte("fora-horario")} alt="" /><h2>Fora do horário de uso.</h2><p>${fora}</p></div></main></div>`;
  // telas liberadas: o que veio no login e, carregados os Ajustes, o que o administrador tem gravado agora (Sistema › Equipe)
  const liberadas = cfgOk ? acessoApp(cfg, usuario).telas : (usuario.telas || []);
  // app 2.0: "Entrada no pátio" acompanha quem tem Iniciar serviço ou Orçamento (sem mexer no cadastro de acessos do sistema); "Mais" é de todos
  const telas = [...new Set([...liberadas.filter(t => t !== "peca"), "mais", ...(liberadas.includes("servico") || liberadas.includes("orcamento") ? ["entrada"] : [])])];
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
  definirPapel(usuario.papel);   // mecânico: as leituras vêm sem valores (v102)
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

