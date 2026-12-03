import { html, render, useState, useEffect, useCallback, useRef } from "./lib.js";
import { api, definirSemRede, estaSemRede } from "./api.js";
import { replicar, replicaDisponivel } from "./replica.js";
import { local, erroDeRede, pedirPersistencia, sessaoGuardada } from "./local.js";
import { fmtDataHora, lsGet, lsSet, hojeISO } from "./util.js";
import { fila } from "./fila.js";
import { ehAlteracao, replicarComFila, definirGeracaoEspelho } from "./alteracoes.js";
import { sessaoDoPC, sairDoPC, temAcessoGuardado } from "./acesso.js";
import { iniciarPasta, gravarDadosNaPasta, lerDaPasta, ouvirPasta, pastaSuportada, gravarBackupNaPasta, backupDaPasta } from "./pasta.js";
import { AssistentePasta } from "./telas/dadoslocais.js";
import { OSPendente } from "./telas/pendente.js";
import { Ctx, Modal, I } from "./ui.js";
import { cfgCompleta, pode, etapaOS } from "./regras.js";
import { Conexao, Login, Pendente, GuardarAcessoModal } from "./telas/login.js";
import { Painel, Ordens } from "./telas/painel.js";
import { NovaOS, ChecklistOS } from "./telas/entrada.js";
import { Ordem } from "./telas/ordem.js";
import { Cadastros, ClienteTela, VeiculoTela } from "./telas/cadastros.js";
import { Mais, Equipe, Ajustes } from "./telas/admin.js";
import { AppMecanico } from "./telas/appmecanico.js";
import { Recibos } from "./telas/recibos.js";
import { ContasReceber, diasAte } from "./telas/receber.js";
import { Boletos } from "./telas/boletos.js";
import { PrevisaoCaixa } from "./telas/caixa.js";
import { PainelFinanceiro } from "./telas/painelfin.js";
import { DRE } from "./telas/dre.js";
import { FluxoDiario } from "./telas/fluxodiario.js";
import { Inteligencia } from "./telas/inteligencia.js";
import { Imprimir } from "./telas/imprimir.js";
import { Importar } from "./telas/importar.js";
import { Balcao } from "./telas/balcao.js";
import { EntradaNFe } from "./telas/compras.js";
import { Relatorios } from "./telas/relatorios.js";
import { Financeiro } from "./telas/financeiro.js";
import { PedidosCompra } from "./telas/pedidos.js";
import { Orcamentos, Orcamento } from "./telas/orcamentos.js";
import { Agenda, ligarPendentes } from "./telas/agenda.js";
import { Backup, montarBackup } from "./telas/backup.js";
import { NotasSefaz } from "./telas/sefaz.js";
import { WhatsApp } from "./telas/whatsapp.js";
import { WhatsAppPessoal } from "./telas/whatsapppessoal.js";
import { Email } from "./telas/email.js";
import { Robo } from "./telas/robo.js";
import { Funcionarios, FuncionarioTela } from "./telas/funcionarios.js";
import { DocumentosRH } from "./telas/rh.js";
import { Comissao } from "./telas/comissao.js";
import { BarraTopo, Sino } from "./telas/topo.js";
import { DadosLocais } from "./telas/dadoslocais.js";
import { OleoFiltros } from "./telas/oleofiltros.js";
import { Compras } from "./telas/compraspecas.js";
import { PecasCatalogo } from "./telas/pecascatalogo.js";
import { Historico } from "./telas/historico.js";
import { modoApp, voltarAoApp } from "./modoapp.js";

try { localStorage.removeItem("dtcar-modo"); } catch (e) {} // o visual "modo balcão" foi substituído pela interface única

// Faixa amarela "Período de transição": só aparece com o espelho LIGADO de verdade nos Ajustes (espelhoLegado === true).
// Pedido do Danilo em 12/11/2026: a virada foi em 02/11 e a faixa ainda piscava a cada abertura (antes de os Ajustes carregarem)
// e ficava na tela quando os Ajustes não podiam ser lidos. Sem a informação, não mostra.
const lerRota = () => { const h = (location.hash || "").replace(/^#/, "") || "/painel"; return h.startsWith("/") ? h : "/" + h; };
const TITULOS = { compras: "Compras", pecas: "Peças por catálogo", historico: "Histórico de serviços", "app-mecanico": "App do celular (APK)", "oleo-filtros": "Óleo e filtros", agenda: "Agenda", orcamentos: "Orçamentos", orcamento: "Orçamento", painel: "Painel", entrada: "Nova O.S.", ordens: "Ordens de serviço", os: "Ordem de serviço", cadastros: "Cadastros", cliente: "Cliente", veiculo: "Veículo", mais: "Mais", equipe: "Equipe", ajustes: "Ajustes", recibos: "Recibos", importar: "Importar do OS Oficina", balcao: "Venda de balcão", nfe: "Entrada de nota fiscal", relatorios: "Relatórios", financeiro: "Contas a pagar", pedidos: "Pedidos de compra", receber: "Contas a receber", boletos: "Boletos Sicredi", caixa: "Previsão de caixa", "painel-financeiro": "Painel Financeiro", dre: "DRE gerencial", "fluxo-diario": "Fluxo de Caixa Diário", inteligencia: "Inteligência do Negócio", backup: "Backup", sefaz: "Notas da SEFAZ", funcionarios: "Funcionários", funcionario: "Funcionário", comissao: "Comissão", rh: "Documentos do RH", "dados-locais": "Dados neste computador", whatsapp: "WhatsApp", "meu-numero": "Meu número no WhatsApp", email: "E-mail da oficina", robo: "Robô do e-mail" };
const SINC = ["ordens", "clientes", "veiculos", "produtos", "fornecedores"];
// menu do celular (barra inferior) e menu lateral do computador
// no programa com banco no PC, estas telas leem do banco do PC sem internet (consulta)
const LE_DO_BANCO = ["agenda", "orcamentos", "orcamento", "financeiro", "caixa", "recibos", "sefaz", "funcionarios", "funcionario", "backup"];
// telas que dependem do servidor (sem cópia no aparelho nesta etapa)
const SO_ONLINE = { compras: "Os preços dos fornecedores, o carrinho e os pedidos ficam no servidor.", agenda: "A agenda fica no servidor.", orcamentos: "Os orçamentos ficam no servidor.", orcamento: "Os orçamentos ficam no servidor.", boletos: "Os boletos são registrados no banco e ficam no servidor.", financeiro: "As contas a pagar ficam no servidor.", pedidos: "Os pedidos de compra ficam no servidor.", caixa: "A previsão de caixa usa contas, recibos e parcelas do servidor.", "painel-financeiro": "O painel financeiro usa O.S., recibos e contas do servidor.", dre: "A DRE usa O.S., vendas e contas do servidor.", "fluxo-diario": "O fluxo diário usa recibos, vendas e contas do servidor.", inteligencia: "A análise usa O.S., recibos e contas do servidor.", recibos: "Os recibos ficam no servidor.",
  sefaz: "As notas da SEFAZ chegam pelo servidor.", nfe: "A entrada de nota grava estoque e custos no servidor.", relatorios: "Os relatórios são calculados no servidor.",
  comissao: "A comissão lê os apontamentos do app e lança na O.S. e na folha, tudo no servidor.", funcionarios: "Funcionários e lançamentos ficam no servidor.", funcionario: "Funcionários e lançamentos ficam no servidor.", rh: "Os documentos do RH ficam no servidor.", backup: "O backup lê tudo do servidor.",
  importar: "A carga do sistema antigo grava no servidor.", whatsapp: "A conexão do WhatsApp fica no servidor.", "meu-numero": "O robô do seu número fica no servidor.", email: "O e-mail da oficina fica no servidor.", robo: "O robô lê o e-mail no servidor.", equipe: "A equipe e os acessos ficam no servidor." };
const NAV = [["/painel", "Painel", "painel"], ["/ordens", "O.S.", "lista"], ["+", "Novo", "mais"], ["/cadastros", "Cadastros", "pessoas"], ["/mais", "Mais", "menu"]];
const LATERAL = [
  ["Operação", [["/painel", "Painel", "painel"], ["/ordens", "Ordens de serviço", "lista"], ["/entrada", "Nova O.S.", "mais", "entrada"], ["/orcamentos", "Orçamentos", "nota", "orcar"], ["/agenda", "Agenda", "calendario"], ["/balcao", "Venda de balcão", "carrinho", "verValores"], ["/compras", "Compras", "carrinho", "verValores"]]],
  ["Cadastros", [["/cadastros", "Clientes", "pessoas"], ["/cadastros?aba=veiculos", "Veículos", "carro"], ["/cadastros?aba=produtos", "Produtos e estoque", "caixa"], ["/cadastros?aba=fornecedores", "Fornecedores", "fabrica"]]],
  ["Financeiro", [["/painel-financeiro", "Painel Financeiro", "grafico", "financeiro"], ["/dre", "DRE gerencial", "grafico", "financeiro"], ["/fluxo-diario", "Fluxo de Caixa Diário", "grafico", "financeiro"], ["/inteligencia", "Inteligência do Negócio", "grafico", "financeiro"], ["/receber", "Contas a receber", "dinheiro", "verValores"], ["/financeiro", "Contas a pagar", "dinheiro", "financeiro"], ["/caixa", "Previsão de caixa", "grafico", "financeiro"], ["/recibos", "Recibos", "recibo", "verValores"], ["/sefaz", "Notas da SEFAZ", "nuvem", "cadastrar"], ["/relatorios", "Relatórios", "grafico", "verValores"]]],
  ["RH", [["/funcionarios", "Funcionários e folha", "pessoas", "financeiro"], ["/comissao", "Comissão", "dinheiro", "financeiro"], ["/rh", "Documentos do RH", "nota", "financeiro"]]],
  ["Sistema", [["/ajustes", "Ajustes", "ajuste", "ajustes"], ["/whatsapp", "WhatsApp e e-mail", "whats", "ajustes"], ["/app-mecanico", "App do celular (APK)", "carro", "ajustes"], ["/dados-locais", "Dados no computador", "caixa"]]],
];

// Selo do menu "Contas a pagar" (v45, pedido do Danilo em 08/11/2026): vencidas, vencem hoje e vencem amanhã.
// Na sexta (e no fim de semana) "amanhã" vai até a segunda, como o aviso do WhatsApp (contas_aviso_ate no v45).
export function alertaPagar(lista, hoje = hojeISO()) {
  const d = new Date(hoje + "T12:00:00"); d.setDate(d.getDate() + 1);
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  const ate = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const ab = (lista || []).filter(c => c.status === "aberta" && c.vencimento);
  return { vencidas: ab.filter(c => c.vencimento < hoje).length, hoje: ab.filter(c => c.vencimento === hoje).length,
           amanha: ab.filter(c => c.vencimento > hoje && c.vencimento <= ate).length };
}

function App() {
  const [sessao, setSessao] = useState(undefined);
  const [perfil, setPerfil] = useState(undefined);
  const [rota, setRota] = useState(lerRota());
  const [modoSenha, setModoSenha] = useState(/type=recovery/.test(location.hash));
  const [dados, setDados] = useState({ clientes: [], veiculos: [], produtos: [], fornecedores: [], ordens: [], perfis: [], receber: [], carregado: false });
  const [novoMenu, setNovoMenu] = useState(false);
  const [transAberta, setTransAberta] = useState(false);
  // grupo "Sistema" do menu lateral: recolhido por padrão (o menu cabe na tela sem barra de rolagem); a escolha fica guardada no aparelho
  const [sistemaAberto, setSistemaAberto] = useState(() => lsGet("dtcar-menu-sistema") === true); // faixa do período de transição: no celular fica recolhida em uma linha
  const [cfg, setCfg] = useState(cfgCompleta({}));
  const [toast, setToast] = useState(null);
  const [conf, setConf] = useState(null);
  const ultimaCarga = useRef(0);
  const [offline, setOffline] = useState(null); // { desde, copia } quando o servidor não responde
  const [voltouInternet, setVoltouInternet] = useState(false); // entrou sem internet e a conexão voltou: pedir para entrar de novo
  const [acessoNoPC, setAcessoNoPC] = useState(true), [guardarAcesso, setGuardarAcesso] = useState(false); // senha conferida neste PC?
  const doServidor = useRef(false);
  const [pend, setPend] = useState([]); // fila de envio deste aparelho (O.S. abertas sem internet)
  const [pasta, setPasta] = useState(null), [assistente, setAssistente] = useState(false);
  const [novaVersao, setNovaVersao] = useState(() => !!window.__dtcarNovaVersao || !!(window.dtcarDesktop && window.dtcarDesktop.novaVersao && window.dtcarDesktop.novaVersao()));
  // tamanho da tela: quem põe é a barra de cima, pela escolha de cada aba (Proporcao em telas/topo.js, 28/11/2026)
  useEffect(() => { const f = () => setNovaVersao(true); window.addEventListener("dtcar-nova-versao", f); return () => window.removeEventListener("dtcar-nova-versao", f); }, []);
  useEffect(() => ouvirPasta(setPasta), []);
  useEffect(() => { iniciarPasta().then(async st => {
    if (st.configurada && st.permissao === "granted") { const p = await lerDaPasta().catch(() => null); if (p && await fila.restaurar(p.fila)) atualizarPendentes(); }
    const instalado = matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: window-controls-overlay)").matches;
    if (!st.configurada && pastaSuportada() && instalado && !lsGet("dtcar-pasta-adiada")) setAssistente(true);
  }); }, []);
  const atualizarPendentes = useCallback(async () => { const l = await fila.listar(); setPend(l); return l; }, []);
  useEffect(() => { const f = () => atualizarPendentes(); window.addEventListener("dtcar-fila", f); return () => window.removeEventListener("dtcar-fila", f); }, []);

  // posição de cada tela no histórico do navegador (history.state.dtcarIdx): permite desfazer um "voltar" e ficar onde estava
  const posHist = useRef(0), ignorarHash = useRef(false);
  useEffect(() => {
    const marca = n => { try { history.replaceState({ ...(history.state || {}), dtcarIdx: n }, ""); } catch (e) {} };
    posHist.current = history.state && typeof history.state.dtcarIdx === "number" ? history.state.dtcarIdx : 0; marca(posHist.current);
    const f = () => {
      if (ignorarHash.current) { ignorarHash.current = false; return; } // era o "desfazer" da saída cancelada
      const destino = location.hash;
      const guardado = history.state && typeof history.state.dtcarIdx === "number";
      const cur = guardado ? history.state.dtcarIdx : posHist.current + 1; // sem marca: tela nova (clique); com marca: voltar/avançar
      if (!guardado) marca(cur);
      const liberada = window.__saidaLiberada; window.__saidaLiberada = false;
      // tela com alteração não salva (O.S.): desfaz o movimento no histórico e pergunta antes de sair
      if (!liberada && window.dtcarSaida && window.dtcarSaida.pendente()) {
        const volta = posHist.current - cur; // quantas posições para voltar ao ponto de partida
        if (volta !== 0) { ignorarHash.current = true; setTimeout(() => history.go(volta), 0); } // depois do movimento atual terminar
        confirmar({ titulo: "Alterações não salvas", texto: "Esta O.S. tem alterações que ainda não foram salvas. Salvar antes de sair?", botao: "Salvar e sair", botao2: "Sair sem salvar" }).then(async r => {
          if (r === false) return;
          if (r === true) { try { await window.dtcarSaida.salvar(); } catch (e) { avisar(e.message || "Não foi possível salvar.", true); return; } }
          window.__saidaLiberada = true;
          if (guardado) history.go(cur - posHist.current); else location.hash = destino;
        });
        return;
      }
      posHist.current = cur;
      setRota(lerRota()); setConf(c => { if (c) c.res(false); return null; }); window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", f); return () => window.removeEventListener("hashchange", f);
  }, []);
  useEffect(() => {
    if (!api) return;
    (async () => {
      // login guardado e vencido (ou sem rede): confere o servidor antes; se não responder, abre direto com o login guardado,
      // sem esperar as tentativas de renovação (que podiam durar ~30 s e terminar na tela de login)
      // entrou sem internet (senha conferida no PC): abre com o banco do PC, sem falar com o servidor
      const doPC = !sessaoGuardada() && sessaoDoPC();
      if (doPC) { definirSemRede(true); setSessao(doPC); return; }
      const guardada = sessaoGuardada();
      if (guardada && (!navigator.onLine || (api.auth.guardadaVencida && api.auth.guardadaVencida(guardada))) && api.testarConexao && !(await api.testarConexao())) {
        definirSemRede(true); setSessao(guardada); return;
      }
      try {
        const d = api.auth.sessaoDetalhada ? await api.auth.sessaoDetalhada() : { sessao: await api.auth.sessao() };
        // servidor de login fora do ar (5xx/sem resposta) com login guardado: abre com a cópia; ao reconectar, renova ou pede login
        if (!d.sessao && guardada && (d.falhaDeRede || !navigator.onLine || estaSemRede())) { definirSemRede(true); setSessao(guardada); }
        else setSessao(d.sessao || null);
      }
      catch (e) { setSessao(guardada || null); }
    })();
    pedirPersistencia();
    return api.auth.aoMudar((s, ev) => {
      if (ev === "PASSWORD_RECOVERY") setModoSenha(true);
      // sem internet a renovação do login falha e a biblioteca avisa "sem sessão": continua com o login guardado (só "Sair" desloga)
      if (!s && ev !== "SIGNED_OUT") { const g = sessaoGuardada(); if (g && (estaSemRede() || !navigator.onLine)) return setSessao(g);
        const p = sessaoDoPC(); if (p) { definirSemRede(true); return setSessao(p); } }
      setSessao(s || null);
    });
  }, []);
  useEffect(() => {
    if (!api || sessao === undefined) return;
    if (!sessao) { setPerfil(null); return; }
    const uid = sessao.user.id;
    api.meuPerfil(uid).then(async p => {
      if (!p && estaSemRede()) p = await local.ler("perfil:" + uid); // sem internet, nunca "aguardando liberação" por falta de cópia
      setPerfil(p || { id: uid, nome: sessao.user.email, email: sessao.user.email, papel: "pendente" }); if (p) local.gravar("perfil:" + uid, p); })
      .catch(async e => { if (erroDeRede(e)) definirSemRede(true); setPerfil(erroDeRede(e) ? (await local.ler("perfil:" + uid)) || null : null); });
  }, [sessao && sessao.user && sessao.user.id]);

  // login de agora (a tela usa nas conferências que rodam depois: cargas, réplica, reconexão, saída)
  const sessaoAtual = useRef(sessao); sessaoAtual.current = sessao;
  const loginOnline = () => !!(sessaoAtual.current && sessaoAtual.current.user && !sessaoAtual.current.pc && !sessaoDoPC());
  const membro = perfil && perfil.ativo !== false && ["admin", "consultor", "mecanico"].includes(perfil.papel);
  // contas a pagar (só quem vê o financeiro): relê ao trocar de tela e a cada 2 min, para o selo do menu sumir logo depois da baixa
  const [pagar, setPagar] = useState(null);
  const vePagar = !!(membro && pode(perfil, "financeiro"));
  useEffect(() => { if (!vePagar) { setPagar(null); return; } let vivo = true;
    const ler = () => api.contas.abertas().then(l => { if (vivo) setPagar(alertaPagar(l)); }).catch(() => {});
    ler(); const t = setInterval(ler, 120000); return () => { vivo = false; clearInterval(t); }; }, [vePagar, rota]);
  // programa para Windows: o acesso deste usuário está guardado para entrar sem internet?
  useEffect(() => { if (membro && sessao && sessao.user && sessao.user.email && window.dtcarDesktop) temAcessoGuardado(sessao.user.email).then(setAcessoNoPC).catch(() => {}); }, [membro, sessao && sessao.user && sessao.user.id]);
  const marcas = useRef({}); // maior atualizado_em já recebido por tabela (relógio do servidor)
  const marcar = (k, linhas) => { for (const l of linhas) if (l.atualizado_em && (!marcas.current[k] || l.atualizado_em > marcas.current[k])) marcas.current[k] = l.atualizado_em; };
  /** Carrega tabelas. Para O.S., clientes, veículos e produtos já carregados, busca só o que mudou (rápido);
   *  use { completo: true } depois de excluir registros. */
  const recarregar = useCallback(async (quais, opt = {}) => {
    // sem login com internet (saiu, ou entrou sem internet) o servidor devolveria listas vazias: nunca trocar os dados por elas
    if (!estaSemRede() && !loginOnline()) return;
    const todos = ["clientes", "veiculos", "produtos", "fornecedores", "ordens", "perfis", "config", "receber"];
    const lista = quais && quais.length ? quais : todos;
    // se o servidor demorar, confere a conexão em paralelo: sem resposta, entra no modo sem rede e usa a cópia do aparelho na hora
    let terminou = false;
    const vigia = setTimeout(async () => { if (api.testarConexao && !estaSemRede() && !(await api.testarConexao()) && !terminou) definirSemRede(true); }, 3000);
    try {
      // com banco no PC as leituras não falham sem internet (vêm do banco do PC): então o "sem rede" é conferido aqui
      if (api.bancoDoPC && estaSemRede()) throw new Error("Failed to fetch (sem internet)");
      const res = await Promise.all(lista.map(k => {
        if (k === "config") return api.config();
        if (k === "perfis") return api.perfis();
        if (k === "receber") return api.receber ? api.receber.abertas().catch(() => []) : [];
        const desde = !opt.completo && SINC.includes(k) && marcas.current[k];
        if (desde) return k === "ordens" ? api.ordens(desde) : api.alterados(k, desde);
        return k === "ordens" ? api.ordens() : api[k].listar(k === "clientes" ? "nome" : k === "produtos" ? "descricao" : k === "fornecedores" ? "razao" : "criado_em");
      }));
      if (api.bancoDoPC && estaSemRede()) throw new Error("Failed to fetch (sem internet)"); // caiu durante a carga
      const novo = {}, parcial = {};
      lista.forEach((k, n) => {
        if (k === "config") return setCfg(cfgCompleta(res[n]));
        const parc = !opt.completo && SINC.includes(k) && marcas.current[k];
        if (SINC.includes(k)) marcar(k, res[n]);
        (parc ? parcial : novo)[k] = res[n];
      });
      setDados(d => {
        const r = { ...d, ...novo, carregado: true };
        for (const [k, linhas] of Object.entries(parcial)) {
          if (!linhas.length) continue;
          const m = new Map(d[k].map(x => [x.id, x])); for (const l of linhas) m.set(l.id, { ...m.get(l.id), ...l });
          r[k] = k === "ordens" ? [...m.values()].sort((a, b) => b.numero - a.numero) : [...m.values()];
        }
        return r;
      });
      ultimaCarga.current = Date.now();
      terminou = true; clearTimeout(vigia); doServidor.current = true; definirSemRede(false); setOffline(null); setTimeout(() => enviarFila(), 500);
    } catch (e) {
      terminou = true; clearTimeout(vigia);
      if (!erroDeRede(e)) return setToast({ msg: "Erro ao carregar dados: " + e.message, erro: true });
      definirSemRede(true); // daqui em diante as telas usam a cópia do aparelho sem esperar o servidor
      // programa com banco no PC: carrega tudo do banco do PC (mais completo que a cópia do navegador)
      if (api.bancoDoPC && !opt.doBanco) {
        try {
          const [cl, ve, pr, fo, or, pe, cf, re] = await Promise.all([api.clientes.listar(), api.veiculos.listar(), api.produtos.listar(), api.fornecedores.listar(), api.ordens(), api.perfis(), api.config(), api.receber.abertas()]);
          if (or.length || cl.length) {
            setDados(d => ({ ...d, clientes: cl, veiculos: ve, produtos: pr, fornecedores: fo, ordens: or, perfis: pe, receber: re, carregado: true }));
            if (cf && Object.keys(cf).length) setCfg(cfgCompleta(cf));
            const ult = await window.dtcarDesktop.banco.meta("ultima");
            setOffline(o => o || { desde: new Date().toISOString(), copia: ult, banco: true });
            return;
          }
        } catch (x) { /* banco do PC vazio ou com erro: usa a cópia do navegador abaixo */ }
      }
      // sem internet: usa a cópia guardada neste aparelho (só na primeira carga; depois mantém o que já está na tela)
      let copia = await local.ler("dados");
      if (!copia) { const p = await lerDaPasta().catch(() => null); if (p && p.copia && p.copia.dados) { copia = p.copia; local.gravar("dados", { salvoEm: copia.salvoEm, dados: copia.dados, config: copia.config }); } }
      setDados(d => d.carregado ? d : copia ? { ...d, ...copia.dados, carregado: true } : d);
      if (copia && copia.config) setCfg(cfgCompleta(copia.config));
      setOffline(o => ({ desde: new Date().toISOString(), copia: copia ? copia.salvoEm : null, ...(o || {}), semCopia: !copia }));
    }
  }, []);
  useEffect(() => { if (membro) recarregar(); }, [membro]);
  // guarda a cópia local sempre que chegam dados do servidor (3 s depois da última mudança)
  useEffect(() => {
    if (!dados.carregado || !doServidor.current || offline) return;
    const t = setTimeout(() => { const { carregado, ...listas } = dados; const copia = { salvoEm: new Date().toISOString(), dados: listas, config: cfg }; local.gravar("dados", copia); gravarDadosNaPasta(copia); }, 3000);
    return () => clearTimeout(t);
  }, [dados, cfg, offline]);
  // O.S. em aberto (orçamento, execução e aguardando pagamento) ficam guardadas por inteiro neste aparelho,
  // logo depois de entrar, para abrir e imprimir sem internet. O progresso aparece no topo e em "Dados no computador".
  const [guardadas, setGuardadas] = useState(null); // { feitas, total }
  useEffect(() => {
    if (!dados.carregado || !doServidor.current || offline || !api.guardarOrdem) return;
    let vivo = true;
    const t = setTimeout(async () => {
      const lista = dados.ordens.filter(x => !x._pendente && ["orcamento", "execucao", "pagamento"].includes(etapaOS(x)));
      let feitas = 0, falhas = 0; setGuardadas({ feitas, falhas, total: lista.length });
      const fila = [...lista];
      const trabalhar = async () => {
        while (vivo && fila.length) {
          const o = fila.shift();
          const c = await api.ordemNoAparelho(o.id);
          if (!c || c.atualizado_em !== o.atualizado_em) {
            try { const r = await api.guardarOrdem(o.id), g = await api.ordemNoAparelho(o.id); if (!g || !r || g.atualizado_em !== r.atualizado_em) throw new Error("não gravou"); }
            catch (e) { if (erroDeRede(e)) { vivo = false; return; } falhas++; if (vivo) setGuardadas({ feitas, falhas, total: lista.length }); continue; }
          }
          feitas++; if (vivo) setGuardadas({ feitas, falhas, total: lista.length }); // só conta o que ficou gravado de verdade
        }
      };
      await Promise.all([trabalhar(), trabalhar(), trabalhar()]); // 3 de cada vez
      local.gravar("os:guardadas", { feitas, falhas, total: lista.length, em: new Date().toISOString() });
    }, 1500);
    return () => { vivo = false; clearTimeout(t); };
  }, [dados.ordens, offline]);
  // geração da carga do sistema antigo que a tela está usando (marca as alterações feitas sem internet)
  useEffect(() => { if (dados.carregado) definirGeracaoEspelho(cfg.ultimoEspelho && cfg.ultimoEspelho.em); }, [dados.carregado, cfg.ultimoEspelho && cfg.ultimoEspelho.em]);
  // banco do PC (programa para Windows): mantém a réplica de todas as tabelas igual ao online (3 s após carregar, depois a cada 5 min)
  useEffect(() => {
    if (!replicaDisponivel() || !dados.carregado || !doServidor.current || offline) return;
    const rodar = async () => {
      if (estaSemRede() || !loginOnline()) return; // réplica só com login feito com internet
      // alterações feitas sem internet ainda na fila: envia primeiro; o que sobrar (conflito) é aplicado de novo no banco do PC
      // depois da réplica, que traz a versão do online (a tela continua mostrando o trabalho pendente)
      if ((await fila.listar()).some(ehAlteracao)) await enviarFila();
      await replicarComFila(() => replicar(api, { espelho: cfg.espelhoLegado !== false && cfg.ultimoEspelho ? cfg.ultimoEspelho.em : null, config: cfg }));
    };
    const t = setTimeout(rodar, 3000), i = setInterval(rodar, 5 * 60000);
    return () => { clearTimeout(t); clearInterval(i); };
  }, [dados.carregado, offline, cfg.ultimoEspelho && cfg.ultimoEspelho.em]);
  // v32: alertas do WhatsApp (motor sem sinal, desvinculado, fila parada) — só o administrador, a cada 5 min
  const [zapAlertas, setZapAlertas] = useState(null);
  useEffect(() => {
    if (!membro || !pode(perfil, "ajustes") || offline || api.tipo !== "supabase" || !api.whatsapp || !api.whatsapp.alertas) return;
    let vivo = true;
    const ler = async () => { try { const a = await api.whatsapp.alertas(); if (vivo) setZapAlertas(a); } catch (e) { /* sem o v32 ou sem rede: sem faixa */ } };
    const t = setTimeout(ler, 4000), i = setInterval(ler, 5 * 60000);
    return () => { vivo = false; clearTimeout(t); clearInterval(i); };
  }, [membro, perfil && perfil.papel, offline]);
  // backup COMPLETO do servidor na pasta do computador, uma vez por dia (proteção se o online falhar)
  useEffect(() => {
    // só o administrador: para os outros papéis as regras de acesso devolvem tabelas vazias (sem erro) e o "backup completo" sairia incompleto
    if (!dados.carregado || !doServidor.current || offline || !pasta || !pasta.configurada || pasta.permissao !== "granted" || api.tipo !== "supabase" || !pode(perfil, "ajustes")) return;
    let vivo = true, fazendo = false;
    const fazer = async () => {
      if (fazendo || estaSemRede()) return; fazendo = true;
      try {
        const ult = await backupDaPasta(), dia = new Date().toISOString().slice(0, 10);
        if (!vivo || (ult && ult.dia === dia)) return;
        // sem modo tolerante: se alguma tabela falhar, não grava um "backup completo" pela metade (tenta de novo depois)
        const b = await montarBackup({ perfil, origem: "servidor" }); delete b.feito; delete b.puladas; if (vivo) await gravarBackupNaPasta(JSON.stringify(b));
      } catch (e) { /* sem internet ou erro: tenta de novo na próxima verificação */ } finally { fazendo = false; }
    };
    const t = setTimeout(fazer, 20000), h = setInterval(fazer, 60 * 60000); // confere de hora em hora (programa aberto de um dia para o outro)
    return () => { vivo = false; clearTimeout(t); clearInterval(h); };
  }, [dados.carregado, offline, pasta && pasta.configurada, pasta && pasta.permissao]);
  // envia a fila: ao abrir, ao reconectar e a cada minuto enquanto houver pendências
  const enviarFila = useCallback(async () => {
    const l = await atualizarPendentes(); if (!l.length || !api.sincronizarAbertura || sessaoDoPC()) return; // entrou sem internet: envia depois de entrar com internet
    const r = await fila.processar(api); if (!r) return;
    await atualizarPendentes();
    const numeradas = r.enviadas.filter(x => x.op.tipo === "abrir_os"), alteradas = r.enviadas.filter(x => ehAlteracao(x.op));
    if (r.enviadas.length) {
      const msgs = numeradas.map(x => x.op.provisorio + " virou O.S. " + x.res.numero);
      if (alteradas.length) msgs.push(alteradas.length + " alteração(ões) feita(s) sem internet enviada(s) ao online");
      setToast({ msg: msgs.join(" · "), erro: false });
      await recarregar(["clientes", "veiculos", "ordens", "produtos"]);
      const aqui = numeradas.find(x => location.hash === "#/os/" + x.op.id);
      if (aqui && aqui.res.id !== aqui.op.id) location.hash = "#/os/" + aqui.res.id;
      if (alteradas.length) window.dispatchEvent(new Event("dtcar-fila-enviada")); // a O.S. aberta na tela recarrega
    }
    const errOS = r.comErro.filter(x => x.tipo === "abrir_os"), errAlt = r.comErro.filter(ehAlteracao);
    if (errOS.length) setToast({ msg: errOS.length + " O.S. sem internet não puderam ser enviadas. Abra a O.S. para ver o motivo.", erro: true });
    else if (errAlt.length) setToast({ msg: errAlt.length + " alteração(ões) feita(s) sem internet não puderam ser enviadas (conflito com o online). Resolva em Sistema › Dados no computador.", erro: true });
  }, []);
  // agenda (v54): O.S. aberta sem internet a partir da agenda — liga ao agendamento assim que a O.S. recebe o número definitivo,
  // em qualquer tela (o envio da fila recarrega as O.S.); a tela da agenda, se estiver aberta, é avisada para recarregar
  useEffect(() => { if (!membro || !dados.carregado) return;
    ligarPendentes(dados.ordens).then(m => { if (m) window.dispatchEvent(new Event("dtcar-agenda")); }).catch(() => {}); }, [membro, dados.ordens]);
  useEffect(() => { if (!membro) return; enviarFila(); const t = setInterval(() => { if (navigator.onLine) enviarFila(); }, 60000); return () => clearInterval(t); }, [membro]);
  // gravação com internet que entrou na fila (a O.S. tinha alteração pendente): envia na hora
  useEffect(() => { const f = () => enviarFila(); window.addEventListener("dtcar-enviar-fila", f); return () => window.removeEventListener("dtcar-enviar-fila", f); }, []);
  // internet voltou: confere o servidor e recarrega tudo (enquanto estiver sem rede, confere a cada 30 s)
  const reconectar = useCallback(async (avisarSeFalhar) => {
    const ok = api.testarConexao ? await api.testarConexao() : navigator.onLine;
    if (!ok) { if (avisarSeFalhar) setToast({ msg: "Ainda sem conexão com o servidor.", erro: true }); setVoltouInternet(false); return false; }
    if (sessaoDoPC()) { setVoltouInternet(true); return false; } // entrou sem internet: é preciso entrar de novo com a senha
    if (!loginOnline()) return false; // saiu: nada a recarregar
    definirSemRede(false); await recarregar(null, { completo: true }); setTimeout(enviarFila, 1500); window.dispatchEvent(new Event("dtcar-conectado")); return true;
  }, []);
  useEffect(() => { if (!offline) return; const t = setInterval(() => reconectar(false), 30000); return () => clearInterval(t); }, [offline]);
  // com "Conectado" na tela, confere o servidor a cada 30 s: o Windows pode dizer que há rede (outros adaptadores) sem haver internet
  useEffect(() => {
    if (!membro || offline || !api.testarConexao) return;
    const t = setInterval(async () => { if (!estaSemRede() && !(await api.testarConexao())) definirSemRede(true); }, 30000);
    return () => clearInterval(t);
  }, [membro, offline]);
  useEffect(() => {
    if (!membro) return;
    const volta = () => reconectar(false);
    const caiu = () => { definirSemRede(true); setOffline(o => o || { desde: new Date().toISOString(), copia: null }); };
    // uma leitura caiu para o banco do PC (a rede falhou no meio): a tela mostra "Sem internet" e passa a usar o banco do PC
    const semRede = async () => { const ult = replicaDisponivel() ? await window.dtcarDesktop.banco.meta("ultima").catch(() => null) : null;
      setOffline(o => o || { desde: new Date().toISOString(), copia: ult, banco: !!ult }); };
    window.addEventListener("dtcar-sem-rede", semRede);
    window.addEventListener("online", volta); window.addEventListener("offline", caiu);
    return () => { window.removeEventListener("online", volta); window.removeEventListener("offline", caiu); window.removeEventListener("dtcar-sem-rede", semRede); };
  }, [membro]);
  useEffect(() => {
    if (!membro) return;
    let ultimaCompleta = Date.now();
    const atualiza = () => {
      if (document.visibilityState !== "visible" || Date.now() - ultimaCarga.current < 30000) return;
      const completo = Date.now() - ultimaCompleta > 15 * 60000; if (completo) ultimaCompleta = Date.now();
      recarregar(SINC, { completo });
    };
    document.addEventListener("visibilitychange", atualiza); const t = setInterval(atualiza, 60000);
    return () => { document.removeEventListener("visibilitychange", atualiza); clearInterval(t); };
  }, [membro]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.erro ? 6000 : 3000); return () => clearTimeout(t); }, [toast]);

  const avisar = useCallback((msg, erro) => setToast({ msg, erro: !!erro }), []);
  const confirmar = useCallback(o => new Promise(res => setConf({ ...o, res })), []);
  const ir = useCallback(r => { if (lerRota() === r) { setRota(r); window.scrollTo(0, 0); } else location.hash = r; }, []);
  const sair = useCallback(async () => {
    const semNet = estaSemRede() || !navigator.onLine || !!sessaoDoPC();
    const atual = sessaoAtual.current, email = atual && atual.user && atual.user.email;
    const pendentes = (await fila.listar()).length, guardado = !!email && await temAcessoGuardado(email);
    if (semNet || pendentes) {
      const texto = [semNet ? (guardado ? "Sem internet: para entrar de novo, use a mesma senha (este computador confere)." : "Sem internet e sem acesso guardado neste computador: depois de sair, só dá para entrar de novo com internet.") : "",
        pendentes ? pendentes + " alteração(ões)/O.S. feitas sem internet continuam guardadas neste computador e vão para o online quando alguém entrar com internet." : ""].filter(Boolean).join(" ");
      if (!(await new Promise(res => setConf({ titulo: "Sair do sistema", texto, botao: "Sair mesmo assim", perigo: !guardado && semNet, res })))) return;
    }
    await sairAgora();
  }, []);
  // recarrega a tela: para as cargas, a réplica e as conferências que estavam rodando com o login que saiu
  const sairAgora = useCallback(async () => { sairDoPC(); await api.auth.sair().catch(() => {}); setPerfil(null); setSessao(null); location.hash = "#/painel"; location.reload(); }, []);

  if (!api) return html`<${Conexao} />`;
  if (sessao === undefined || (sessao && perfil === undefined)) return html`<div class="carregando">Carregando…</div>`;
  if (modoSenha && sessao) return html`<${Login} modo="nova" />`;
  if (!sessao && modoApp()) { voltarAoApp(); return html`<div class="carregando">Abrindo o app…</div>`; } // no app, quem entra é a tela de botões
  if (!sessao) return html`<${Login} />`;
  if (!membro) return html`<${Pendente} perfil=${perfil} sair=${sairAgora} semInternet=${estaSemRede() || !navigator.onLine} />`;

  const [caminho, qs] = rota.split("?");
  const [, base, param, sub] = caminho.split("/");
  const params = Object.fromEntries(new URLSearchParams(qs || ""));
  const restrito = { compras: "verValores", orcamentos: "orcar", orcamento: "orcar", whatsapp: "ajustes", "meu-numero": "ajustes", email: "ajustes", robo: "ajustes", ajustes: "ajustes", "app-mecanico": "ajustes", equipe: "ajustes", importar: "ajustes", entrada: "entrada", recibos: "verValores", balcao: "verValores", nfe: "cadastrar", relatorios: "verValores", financeiro: "financeiro", pedidos: "financeiro", receber: "verValores", boletos: "financeiro", caixa: "financeiro", "painel-financeiro": "financeiro", dre: "financeiro", "fluxo-diario": "financeiro", inteligencia: "financeiro", backup: "ajustes", sefaz: "cadastrar", funcionarios: "financeiro", funcionario: "financeiro", comissao: "financeiro", rh: "financeiro" };
  const pendOS = pend.filter(op => op.tipo === "abrir_os");
  const pendAlt = pend.filter(ehAlteracao), conflitos = pendAlt.filter(op => op.conflito || (op.erro && op.tentativas >= 3));
  const dadosVis = !pendOS.length ? dados : {
    ...dados,
    ordens: [...pendOS.map(op => ({ ...op.ordem, numero: op.provisorio, total: 0, desconto: 0, atualizado_em: op.criado_em, _pendente: true, _provisorio: op.provisorio }))
      .filter(o => !dados.ordens.some(x => x.id === o.id)), ...dados.ordens],
    clientes: [...dados.clientes, ...pendOS.filter(op => op.cliente && !dados.clientes.some(c => c.id === op.cliente.id)).map(op => ({ ...op.cliente, _pendente: true }))],
    veiculos: [...dados.veiculos, ...pendOS.filter(op => op.veiculo && !dados.veiculos.some(v => v.id === op.veiculo.id || v.placa === op.veiculo.placa)).map(op => ({ ...op.veiculo, _pendente: true }))],
  };
  const ctx = { guardadas, pasta, abrirAssistentePasta: () => setAssistente(true), sessao, perfil, cfg, dados: dadosVis, recarregar, avisar, confirmar, ir, sair, atualizarPendentes, pendentes: pend, enviarFila, aba: base || "painel" };
  if (base === "imprimir" && dados.carregado) return html`<${Ctx.Provider} value=${ctx}><${Imprimir} tipo=${param} id=${sub} params=${params} key=${rota} /></${Ctx.Provider}>`;
  let corpo;
  if (restrito[base] && !pode(perfil, restrito[base])) corpo = html`<div class="pagina"><div class="aviso">Seu papel não tem acesso a esta tela.</div></div>`;
  // sem internet e sem nenhuma cópia dos dados neste computador: avisa em vez de ficar em "Carregando" sem fim
  else if (!dados.carregado && offline && offline.semCopia) corpo = html`<div class="pagina"><section class="card so-online"><h2>Sem internet e sem cópia dos dados</h2>
    <p>Este computador ainda não tem a cópia dos dados para trabalhar sem internet. Conecte à internet e abra o programa uma vez; depois ele abre sem internet.</p>
    <button type="button" class="btn" onClick=${() => reconectar(true)}>Tentar de novo</button></section></div>`;
  else if (!dados.carregado) corpo = html`<div class="carregando">Carregando dados…</div>`;
  // telas que ainda não têm cópia no aparelho (etapa 2 do programa): sem internet, avisam em vez de ficar carregando
  else if (offline && SO_ONLINE[base] && !(api.bancoDoPC && api.bancoPronto && LE_DO_BANCO.includes(base))) corpo = html`<div class="pagina"><section class="card so-online"><h2>${TITULOS[base] || "Esta tela"} precisa de internet</h2>
    <p>${SO_ONLINE[base]} ${api.bancoDoPC && api.bancoPronto ? "Ela volta a funcionar sozinha quando a internet voltar." : "Os dados desta tela não ficam guardados neste aparelho."} A cópia de segurança completa continua na pasta Documentos\DTCar Gestão.</p>
    <p class="sub">${api.bancoDoPC && api.bancoPronto
      ? "Sem internet, funcionam (consulta): painel, todas as O.S. com impressão, Nova O.S. com número provisório, clientes, veículos, produtos, contas a pagar e a receber, previsão de caixa, recibos, funcionários, Notas da SEFAZ e backup."
      : "Sem internet, funcionam: painel, ordens de serviço (consulta e impressão das O.S. guardadas), Nova O.S. com número provisório, clientes, veículos, produtos e contas a receber (consulta)."}</p>
    <div class="acoes"><button type="button" class="btn btn-pri" onClick=${() => reconectar(true)}>Tentar conectar</button><button type="button" class="btn" onClick=${() => ir("/painel")}>Ir para o painel</button></div></section></div>`;
  else corpo = {
    painel: () => html`<${Painel} />`, ordens: () => html`<${Ordens} params=${params} key=${qs || ""} />`, entrada: () => html`<${NovaOS} />`,
    os: () => pendOS.some(op => op.id === param) ? html`<${OSPendente} o=${dadosVis.ordens.find(o => o.id === param)} op=${pendOS.find(op => op.id === param)} key=${param} />` : sub === "checklist" ? (pode(perfil, "entrada") ? html`<${ChecklistOS} id=${param} key=${param} />` : html`<div class="pagina"><div class="aviso">Seu papel não pode fazer checklist.</div></div>`) : html`<${Ordem} id=${param} params=${params} key=${param} />`,
    cliente: () => html`<${ClienteTela} id=${param} key=${param} />`, veiculo: () => html`<${VeiculoTela} id=${param} key=${param} />`,
    cadastros: () => html`<${Cadastros} params=${params} key=${qs || ""} />`, catalogo: () => html`<${Cadastros} params=${{ aba: "produtos" }} />`,
    "dados-locais": () => html`<${DadosLocais} />`, "oleo-filtros": () => html`<${OleoFiltros} />`, pecas: () => html`<${PecasCatalogo} />`, historico: () => html`<${Historico} />`, compras: () => html`<${Compras} params=${params} key=${qs || ""} />`,
    mais: () => html`<${Mais} />`, equipe: () => html`<${Equipe} />`, ajustes: () => html`<${Ajustes} params=${params} key=${qs || ""} />`, "app-mecanico": () => html`<${AppMecanico} />`,
    recibos: () => html`<${Recibos} />`, importar: () => html`<${Importar} />`,
    balcao: () => html`<${Balcao} params=${params} key=${qs || ""} />`, nfe: () => html`<${EntradaNFe} params=${params} key=${qs || ""} />`, sefaz: () => html`<${NotasSefaz} />`, whatsapp: () => html`<${WhatsApp} />`, "meu-numero": () => html`<${WhatsAppPessoal} />`, email: () => html`<${Email} params=${params} key=${qs || ""} />`, robo: () => html`<${Robo} />`, relatorios: () => html`<${Relatorios} params=${params} key=${qs || ""} />`,
    financeiro: () => html`<${Financeiro} params=${params} key=${qs || ""} />`, pedidos: () => html`<${PedidosCompra} />`, agenda: () => html`<${Agenda} params=${params} key=${qs || ""} />`, orcamentos: () => html`<${Orcamentos} />`, orcamento: () => html`<${Orcamento} id=${param} key=${param} />`, receber: () => html`<${ContasReceber} />`, boletos: () => html`<${Boletos} />`, caixa: () => html`<${PrevisaoCaixa} />`, "painel-financeiro": () => html`<${PainelFinanceiro} />`, dre: () => html`<${DRE} />`, "fluxo-diario": () => html`<${FluxoDiario} />`, inteligencia: () => html`<${Inteligencia} />`, backup: () => html`<${Backup} />`,
    funcionarios: () => html`<${Funcionarios} params=${params} key=${qs || ""} />`, comissao: () => html`<${Comissao} key=${qs || ""} />`, rh: () => html`<${DocumentosRH} />`, funcionario: () => html`<${FuncionarioTela} id=${param} params=${params} key=${param + (qs || "")} />`,
  }[base]?.() || html`<${Painel} />`;

  const vencidasRec = (dados.receber || []).filter(p => p.status === "aberta" && diasAte(p.vencimento) < 0).length;
  const modais = html`
    ${toast ? html`<div class=${"toast" + (toast.erro ? " erro" : "")} role="status">${toast.msg}</div>` : null}
    ${conf ? html`<${Modal} titulo=${conf.titulo} onFechar=${() => { conf.res(false); setConf(null); }}><p>${conf.texto}</p>
      <div class="acoes"><span class="espaco"></span><button type="button" class="btn" onClick=${() => { conf.res(false); setConf(null); }}>Voltar</button>
      ${conf.botao2 ? html`<button type="button" class="btn btn-perigo" onClick=${() => { conf.res("descartar"); setConf(null); }}>${conf.botao2}</button>` : null}
      <button type="button" class=${"btn " + (conf.perigo ? "btn-perigo" : "btn-pri")} onClick=${() => { conf.res(true); setConf(null); }}>${conf.botao}</button></div></${Modal}>` : null}`;

  return html`<${Ctx.Provider} value=${ctx}>
    <aside class="lateral" aria-label="Menu">
      <button type="button" class="lateral-marca" onClick=${() => ir("/painel")} aria-label="Painel"><img src="icons/logo-branco-sm.png" alt="DTCar Centro Automotivo" /></button>
      <button type="button" class="lat-direto" aria-current=${base === "painel" ? "page" : undefined} onClick=${() => ir("/painel")}>Painel</button>
      <button type="button" class="lat-direto" aria-current=${["ordens", "os", "entrada"].includes(base) ? "page" : undefined} onClick=${() => ir("/ordens")}>O.S.</button>
      ${LATERAL.map(([grupo, itens]) => { const vis = itens.filter(it => !it[3] || pode(perfil, it[3])); if (!vis.length) return null;
        const noGrupo = vis.some(([r]) => rota === r || "/" + base === r.split("?")[0] || (r === "/whatsapp" && ["email", "robo", "meu-numero"].includes(base)) || (r === "/ajustes" && ["equipe", "backup", "importar"].includes(base)));
        const nbG = grupo === "Financeiro" ? (pagar ? pagar.vencidas + pagar.hoje + pagar.amanha : 0) + (vencidasRec || 0) : 0;
        return html`<nav key=${grupo} class="lateral-grupo">
        <button type="button" class="lateral-grupo-tit" aria-haspopup="true" aria-current=${noGrupo ? "page" : undefined}>${grupo}<i aria-hidden="true">▾</i>${nbG ? html`<em class=${"lat-badge" + ((pagar && pagar.vencidas) || vencidasRec ? "" : " lat-badge-aviso")} aria-label=${nbG + " conta(s) para olhar"}>${nbG}</em>` : null}</button>
        <div class="lat-menu">
        ${vis.map(([r, t, ic]) => { const [rb, rq] = r.split("?"); const ativo = rota === r || (!rq && "/" + base === rb && (!qs || rb !== "/cadastros")) || (rb === "/cadastros" && !rq && (base === "cliente" || (base === "cadastros" && !qs))) || (rb === "/cadastros" && rq && base === "cadastros" && qs === rq) || (r === "/cadastros?aba=veiculos" && base === "veiculo") || (r === "/whatsapp" && ["email", "robo", "meu-numero"].includes(base)) || (r === "/funcionarios" && base === "funcionario") || (r === "/sefaz" && base === "nfe") || (r === "/ajustes" && ["equipe", "backup", "importar"].includes(base));
          const pg = r === "/financeiro" && pagar ? pagar : null, nb = r === "/receber" ? vencidasRec : pg ? pg.vencidas + pg.hoje + pg.amanha : 0;
          const dica = pg ? [pg.vencidas && pg.vencidas + " vencida(s)", pg.hoje && pg.hoje + " vence(m) hoje", pg.amanha && pg.amanha + " vence(m) amanhã"].filter(Boolean).join(", ") : nb + " parcela(s) vencida(s)";
          return html`<button type="button" key=${r} aria-current=${ativo ? "page" : undefined} onClick=${() => ir(r)}>${I[ic]}<span>${t}</span>${nb ? html`<em class=${"lat-badge" + (pg && !pg.vencidas ? " lat-badge-aviso" : "")} title=${dica} aria-label=${dica}>${nb}</em>` : null}</button>`; })}
        </div></nav>`; })}
      <div class="lateral-pe"><span class="lateral-user"><b>${perfil.nome}</b><small>${{ admin: "Administrador", consultor: "Consultor", mecanico: "Mecânico" }[perfil.papel]}</small></span><button type="button" class="btn-link" onClick=${sair}>Sair</button></div>
    </aside>
    <header class="topo"><div class="topo-in">${modoApp() ? html`<button type="button" class="app-voltar" onClick=${voltarAoApp} aria-label="Voltar ao início do app">‹ Início</button>` : html`<button type="button" class="marca marca-logo" onClick=${() => ir("/painel")} aria-label="DTCar Centro Automotivo · Painel"><img src="icons/logo-branco-sm.png" alt="DTCar Centro Automotivo" /></button>`}
      <div class="titulo">${TITULOS[base] || ""}</div>${modoApp() ? null : html`<${Sino} classe="sino-cel" />`}</div></header>
    ${modoApp() ? null : html`<${BarraTopo} titulo=${TITULOS[base] || "Painel"} offline=${offline} pend=${pend} enviarFila=${enviarFila} />`}
    <main>${cfg.espelhoLegado === true ? html`<div class=${"faixa-transicao" + (transAberta ? " aberta" : "")} role="note"><b>Período de transição: o sistema oficial ainda é o OS Oficina.</b> Lance O.S., recibos e cadastros reais no OS Oficina; aqui é consulta e treino. A próxima carga substitui clientes, veículos, produtos, O.S., recibos, vendas, estoque e contas a receber. Contas a pagar, fornecedores e funcionários <b>não</b> são limpos: não lance testes nessas áreas.${pode(perfil, "ajustes") ? html` <button type="button" class="btn-link" onClick=${() => ir("/importar")}>Carga e virada</button>` : null}<button type="button" class="faixa-trans-mais" aria-expanded=${transAberta ? "true" : "false"} onClick=${() => setTransAberta(!transAberta)}>${transAberta ? "Recolher" : "Ver detalhes"}</button></div>` : null}${novaVersao ? html`<div class="faixa-versao" role="status"><b>Nova versão do DTCar Gestão disponível.</b> Salve o que estiver fazendo e clique em atualizar. <button type="button" class="btn btn-sm btn-pri" onClick=${() => location.reload()}>Atualizar agora</button></div>` : null}${!offline && pendOS.length ? html`<div class="faixa-offline" role="status"><b>${pendOS.length} O.S. aberta(s) sem internet aguardando envio</b> (${pendOS.map(x => x.provisorio).join(", ")}). <button type="button" class="btn-link" onClick=${enviarFila}>Enviar agora</button></div>` : null}${!offline && pendAlt.length ? html`<div class="faixa-offline" role="status">${conflitos.length
      ? html`<b>${conflitos.length} alteração(ões) feita(s) sem internet com conflito</b>: alguém mudou a mesma O.S. no online. <button type="button" class="btn-link" onClick=${() => ir("/dados-locais")}>Resolver</button>`
      : html`<b>${pendAlt.length} alteração(ões) feita(s) sem internet aguardando envio.</b> <button type="button" class="btn-link" onClick=${enviarFila}>Enviar agora</button>`}</div>` : null}
    ${zapAlertas && Object.keys(zapAlertas).length && base !== "whatsapp" ? html`<div class="faixa-zap" role="alert"><b>WhatsApp da oficina:</b> ${Object.values(zapAlertas)[0].texto}${Object.keys(zapAlertas).length > 1 ? " (e mais " + (Object.keys(zapAlertas).length - 1) + ")" : ""} <button type="button" class="btn-link" onClick=${() => ir("/whatsapp")}>Ver</button></div>` : null}
    ${voltouInternet ? html`<div class="faixa-offline" role="status"><b>A internet voltou.</b> Você entrou sem internet: entre de novo com a sua senha para o sistema voltar a falar com o online${pend.length ? " e enviar o que foi feito sem internet (" + pend.length + ")" : ""}. <button type="button" class="btn btn-sm btn-pri" onClick=${() => { sairDoPC(); location.reload(); }}>Entrar com internet</button></div>` : null}
    ${!offline && !acessoNoPC && sessao && sessao.user ? html`<div class="faixa-versao" role="status"><b>Entrar sem internet:</b> confirme a sua senha uma vez para este computador deixar você entrar mesmo sem internet. <button type="button" class="btn btn-sm btn-pri" onClick=${() => setGuardarAcesso(true)}>Confirmar senha</button></div>` : null}
    ${guardarAcesso ? html`<${GuardarAcessoModal} email=${sessao.user.email} onFechar=${() => setGuardarAcesso(false)} onFeito=${() => { setGuardarAcesso(false); setAcessoNoPC(true); setToast({ msg: "Pronto: neste computador dá para entrar sem internet.", erro: false }); }} />` : null}
    ${offline ? html`<div class="faixa-offline" role="status"><b>Sem internet.</b>${pend.length ? " " + pend.length + " aguardando envio." : ""} ${api.bancoDoPC && api.bancoPronto ? "Banco de dados do PC" : "Modo consulta"}: ${offline.copia ? "dados salvos neste aparelho em " + fmtDataHora(offline.copia) : "dados carregados antes da queda"}. ${api.bancoDoPC && api.bancoPronto ? "Dá para abrir O.S. nova (número provisório) e, nas O.S. abertas, lançar peças e serviços, alterar dados e mudar a etapa: tudo vai para o online quando a conexão voltar. Entregar, receber, recibos e fotos só com internet." : "Dá para abrir O.S. nova (número provisório); as demais alterações só com internet."}${api.bancoDoPC && !api.bancoPronto ? " O banco de dados do PC ainda não foi carregado: abra o programa uma vez com internet e espere a carga (Sistema › Dados no computador)." : ""} <button type="button" class="btn-link" onClick=${() => reconectar(true)}>Tentar de novo</button></div>` : null}${corpo}</main>
    <nav class="nav" aria-label="Navegação principal"><div class="nav-in">${NAV.map(([r, t, ic]) => html`<button key=${r} type="button" class=${r === "+" ? "nav-novo" : ""} aria-current=${"/" + base === r ? "page" : undefined} onClick=${() => r === "+" ? setNovoMenu(true) : ir(r)}>
      ${r === "+" ? html`<span class="circ">${I[ic]}</span>` : I[ic]}<span>${t}</span></button>`)}</div></nav>
    ${novoMenu ? html`<${Modal} titulo="Novo" onFechar=${() => setNovoMenu(false)}><div class="lista">
      ${[["/entrada", "Nova ordem de serviço", "Abrir O.S. para um veículo", "lista", "entrada"], ["/balcao", "Venda de balcão", "Vender peças ou serviços sem O.S.", "carrinho", "verValores"], ["/nfe", "Entrada de nota fiscal", "Importar o XML de uma compra", "nota", "cadastrar"], ["/financeiro?nova=pdf", "Conta a pagar", "Lançar boleto, duplicata ou despesa", "dinheiro", "financeiro"]]
        .filter(x => pode(perfil, x[4])).map(([r, t, d, ic]) => html`<button type="button" key=${r} class="linha" onClick=${() => { setNovoMenu(false); ir(r); }}><span class="ic">${I[ic]}</span><span class="meio"><strong>${t}</strong><span>${d}</span></span></button>`)}</div></${Modal}>` : null}
    ${modais}
    ${assistente ? html`<${AssistentePasta} onFechar=${() => setAssistente(false)} />` : null}
  </${Ctx.Provider}>`;
}

render(html`<${App} />`, document.getElementById("raiz"));
window.__dtcarMontou = true; // o aviso de "não abriu" do index.html só vale se o sistema nem chegou a montar
