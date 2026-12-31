// Barra superior do computador: título da tela, busca rápida (F3), situação da conexão e da pasta de dados,
// botão Nova O.S. e troca de tema. Atalhos: F2 nova O.S., F3 busca, F4 O.S. em aberto, F6 produtos.
import { html, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from "../lib.js";
import { useApp, I, Modal } from "../ui.js";
import { norm, soDig, normPlaca, exPlaca, fmtTel, fmtDataHora, numOS, numORC, lsGet, lsSet } from "../util.js";
import { api } from "../api.js";
import { pode, STATUS, situacaoOS, ABERTOS } from "../regras.js";
import { temaEfetivo, temaEscolhido, aplicarTema, ligarRelogioDoTema, CLARO_DE, CLARO_ATE } from "../tema.js";

const ICON_SOL = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`;
const ICON_LUA = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/></svg>`;
const ICON_BUSCA = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>`;

const ICON_HORA = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;
/**
 * Escolha do tema (pedido do Danilo em 10/12/2026: "quero os dois ali disponível, colocar um e clicar o outro").
 * Antes era um botão só que girava Claro → Escuro → Automático → Horário, e quem estava no "Automático" com o Windows escuro
 * ficava no escuro sem achar como voltar. Agora as opções ficam à vista, lado a lado, e a escolhida fica marcada.
 * "Automático" (segue o Windows) saiu da tela; quem já estava nele continua assim até escolher outra opção.
 */
export function EscolhaTema({ compacto, classeSeg }) {
  const [, setN] = useState(0);
  useEffect(() => { const f = () => setN(n => n + 1); window.addEventListener("dtcar-tema", f); const m = matchMedia("(prefers-color-scheme: dark)"); m.addEventListener && m.addEventListener("change", f);
    return () => { window.removeEventListener("dtcar-tema", f); m.removeEventListener && m.removeEventListener("change", f); }; }, []);
  useEffect(ligarRelogioDoTema, []);   // tema por horário: troca sozinho às 6h e às 18h com o sistema aberto
  const esc = temaEscolhido(), ef = temaEfetivo();
  const OPC = [["claro", "Claro", ICON_SOL, "Tema claro (dia)"], ["escuro", "Escuro", ICON_LUA, "Tema escuro (noite)"],
    ["horario", "Pelo horário", ICON_HORA, "Claro das " + CLARO_DE + "h às " + CLARO_ATE + "h, escuro no resto"]];
  return html`<div class=${"tema-esc" + (compacto ? " compacto" : "")}>
    <span class="tema-rot">Tema da tela</span>
    <div class=${"tema-seg" + (classeSeg ? " " + classeSeg : "")} role="radiogroup" aria-label="Tema da tela">
      ${OPC.map(([v, rot, ic, dica]) => html`<button type="button" role="radio" aria-checked=${esc === v ? "true" : "false"} class=${esc === v ? "on" : ""} title=${dica}
        onClick=${e => { e.stopPropagation(); aplicarTema(v); }}>${ic}<span>${rot}</span></button>`)}
    </div>
    ${esc === "auto" ? html`<small class="tema-obs">Hoje segue o Windows (${ef === "escuro" ? "escuro" : "claro"}). Escolha uma opção acima.</small>`
      : esc === "horario" ? html`<small class="tema-obs">Agora: ${ef === "escuro" ? "escuro" : "claro"} (claro das ${CLARO_DE}h às ${CLARO_ATE}h).</small>` : null}
  </div>`;
}

/**
 * Janelas suspensas da barra do PC (listas, busca, avisos, usuário): abaixo do botão que as abre e sempre dentro da tela.
 * Devolve o ref da janela; só age dentro de .tb-bancada (o sino do celular fica como sempre).
 * lado: "esquerda" alinha pela esquerda do botão, "direita" pela direita, "busca" alarga a lista até 440 px.
 */
export function usarPosicaoNaBancada(seletor, lado) {
  const [p, setP] = useState(null);
  useLayoutEffect(() => {
    if (!p || !p.closest(".tb-bancada")) return;
    const por = () => {
      const botao = p.parentNode.matches(seletor) ? p.parentNode : p.parentNode.querySelector(seletor); if (!botao) return;
      const r = botao.getBoundingClientRect(); let w = p.offsetWidth || 260;
      if (lado === "busca") { w = Math.min(Math.max(r.width, 440), innerWidth - 24); p.style.setProperty("--tb-busca-w", w + "px"); }
      const x = Math.max(12, Math.min(lado === "direita" ? r.right - w : r.left, innerWidth - w - 12)), y = r.bottom + 3;
      p.style.setProperty("--tb-pop-x", x + "px"); p.style.setProperty("--tb-pop-y", y + "px"); p.style.setProperty("--tb-pop-h", (innerHeight - y - 12) + "px");
    };
    por(); window.addEventListener("resize", por);
    return () => window.removeEventListener("resize", por);
  }, [p]);
  return useCallback(el => setP(el), []);
}

/* ---------- Busca geral (pedido do Danilo em 05/12/2026) ----------
 * Fica na barra preta e acha em todo o sistema: O.S., orçamentos, clientes (nome, fantasia, telefone, documento), veículos,
 * produtos, fornecedores e as telas (atalhos como Nova O.S., Novo orçamento, Óleo e filtros, Notas da SEFAZ).
 * Número de telefone: digitou parte dele e o cliente (ou fornecedor) cadastrado com aquele número aparece, com o trecho marcado. */
const sem = t => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
/** texto com o trecho achado marcado */
function destaca(txt, q) {
  const t = String(txt || ""), i = q ? sem(t).indexOf(sem(q)) : -1;
  if (i < 0 || sem(t).length !== t.length) return t;
  return [t.slice(0, i), html`<mark>${t.slice(i, i + q.length)}</mark>`, t.slice(i + q.length)];
}
/** telefone com os dígitos digitados marcados (aceita parênteses e traço no texto) */
function destacaFone(txt, q) {
  const t = String(txt || ""), d = soDig(q);
  if (d.length < 3) return t;
  const pos = []; for (let i = 0; i < t.length; i++) if (/\d/.test(t[i])) pos.push(i);
  const ix = soDig(t).indexOf(d); if (ix < 0) return t;
  const ini = pos[ix], fim = pos[ix + d.length - 1];
  return [t.slice(0, ini), html`<mark>${t.slice(ini, fim + 1)}</mark>`, t.slice(fim + 1)];
}
const TIPOS_BUSCA = [["os", "O.S.", "O.S."], ["orc", "Orçamentos", "Orçamento"], ["cli", "Clientes", "Cliente"], ["vei", "Veículos", "Veículo"], ["pro", "Produtos", "Produto"], ["for", "Fornecedores", "Fornecedor"], ["tela", "Telas", "Tela"]];
const TELAS_BUSCA = [["Nova O.S.", "/entrada", "entrada", "nova os abrir ordem de servico"], ["Novo orçamento", "/orcamento/novo", "orcar", "novo orcamento"], ["Óleo e filtros", "/oleo-filtros", null, "oleo filtros gota"], ["Notas da SEFAZ", "/sefaz", "cadastrar", "sefaz notas fiscais nota"], ["Entrada de nota fiscal", "/nfe", "cadastrar", "entrada nfe xml compra"], ["Orçamentos", "/orcamentos", "orcar", "orcamentos"], ["Backup", "/backup", "ajustes", "backup copia"], ["Peças por catálogo", "/pecas", "verValores", "pecas catalogo"], ["Painel Financeiro", "/painel-financeiro", "financeiro", "painel financeiro entradas saidas"], ["DRE gerencial", "/dre", "financeiro", "dre resultado"], ["Fluxo de Caixa Diário", "/fluxo-diario", "financeiro", "fluxo caixa"], ["Previsão de caixa", "/caixa", "financeiro", "previsao caixa"], ["Relatórios", "/relatorios", "verValores", "relatorios"], ["Venda de balcão", "/balcao", "verValores", "balcao venda"], ["Agenda", "/agenda", null, "agenda agendamentos"], ["Compras", "/compras", "verValores", "compras fornecedores pedidos"]];
function BuscaGeral() {
  const { dados, ir, perfil } = useApp();
  const [q, setQ] = useState(""), [aberta, setAberta] = useState(false), [sel, setSel] = useState(0), [orcs, setOrcs] = useState(null);
  const ref = useRef(null), inp = useRef(null);
  const posLista = usarPosicaoNaBancada(".busca-rapida-topo", "busca");
  useEffect(() => {
    const tecla = e => { if (e.key === "F3" || (e.key === "k" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); inp.current && inp.current.focus(); inp.current && inp.current.select(); } };
    const fora = e => { if (ref.current && !ref.current.contains(e.target)) setAberta(false); };
    document.addEventListener("keydown", tecla); document.addEventListener("pointerdown", fora);
    return () => { document.removeEventListener("keydown", tecla); document.removeEventListener("pointerdown", fora); };
  }, []);
  // os orçamentos não vêm na carga geral: lê uma vez, na primeira vez que a busca é usada (só quem orça)
  const carregouOrc = useRef(false);
  const lerOrcamentos = () => { if (carregouOrc.current || !pode(perfil, "orcar")) return; carregouOrc.current = true; Promise.resolve().then(() => api.orcamentos.listar()).then(l => setOrcs(l || [])).catch(() => { carregouOrc.current = false; }); };
  const grupos = useMemo(() => {
    const t = q.trim(); if (t.length < 2) return [];
    const n = norm(t), d = soDig(t), p = normPlaca(t), soNum = /^[\d\s()+.\-]+$/.test(t), fone = soNum && d.length >= 4;
    const g = { os: [], orc: [], cli: [], vei: [], pro: [], for: [], tela: [] };
    const telOk = x => fone && soDig(x).includes(d);
    dados.ordens.filter(o => (d && d === t && d.length <= 6 && String(o.numero) === String(+d)) || (p.length >= 3 && ((o.veiculo && o.veiculo.placa) || "").includes(p)) || (n.length >= 3 && norm((o.cliente && o.cliente.nome) || "").includes(n)) || (o.cliente && telOk(o.cliente.telefone)))
      .sort((x, y) => (ABERTOS.includes(y.status) ? 1 : 0) - (ABERTOS.includes(x.status) ? 1 : 0) || y.numero - x.numero).slice(0, 5)
      .forEach(o => g.os.push({ k: "os" + o.id, t: numOS(o.numero) + " · " + exPlaca(o.veiculo.placa), s: o.cliente.nome + " · " + (situacaoOS(o) || { t: o.status }).t, r: "/os/" + o.id }));
    (orcs || []).filter(o => (d && d === t && d.length <= 6 && String(o.numero) === String(+d)) || (p.length >= 3 && normPlaca((o.veiculo && o.veiculo.placa) || "").includes(p)) || (n.length >= 3 && norm((o.cliente && o.cliente.nome) || "").includes(n)) || (o.cliente && telOk(o.cliente.telefone)))
      .slice(0, 5).forEach(o => g.orc.push({ k: "orc" + o.id, t: numORC(o.numero) + (o.veiculo && o.veiculo.placa ? " · " + exPlaca(o.veiculo.placa) : ""), s: ((o.cliente && o.cliente.nome) || "sem nome") + " · " + ({ elaboracao: "Em elaboração", enviado: "Enviado", aprovado: "Aprovado", recusado: "Recusado", arquivado: "Arquivado" }[o.situacao] || o.situacao), r: "/orcamento/" + o.id }));
    dados.clientes.filter(c => norm(c.nome).includes(n) || norm(c.fantasia).includes(n) || norm(c.email).includes(n) || (soNum && d.length >= 4 && (telOk(c.telefone) || telOk(c.telefone2) || telOk(c.telefone3) || soDig(c.doc).includes(d))))
      .slice(0, 6).forEach(c => { const tels = [c.telefone, c.telefone2, c.telefone3].filter(Boolean); const ach = fone ? tels.find(x => soDig(x).includes(d)) : null;
        g.cli.push({ k: "c" + c.id, t: c.nome, fone: ach ? fmtTel(ach) : null, s: ach ? "" : [c.codigo ? "cód. " + c.codigo : "", tels[0] ? fmtTel(tels[0]) : ""].filter(Boolean).join(" · "), r: "/cliente/" + c.id }); });
    dados.veiculos.filter(v => (p.length >= 3 && v.placa && v.placa.includes(p)) || (n.length >= 3 && norm([v.marca, v.modelo].filter(Boolean).join(" ")).includes(n))).slice(0, 5)
      .forEach(v => g.vei.push({ k: "v" + v.id, t: exPlaca(v.placa) + " · " + [v.marca, v.modelo].filter(Boolean).join(" "), s: ((dados.clientes.find(c => c.id === v.cliente_id) || {}).nome) || "sem proprietário", r: "/veiculo/" + v.id }));
    if (n.length >= 3 && !soNum) dados.produtos.filter(x => x.ativo !== false && (norm(x.descricao).includes(n) || norm(x.referencia).includes(n) || norm(x.codigo_barras).includes(n))).slice(0, 5)
      .forEach(x => g.pro.push({ k: "p" + x.id, t: x.descricao, s: [x.referencia, "estoque " + (+x.estoque_atual || 0)].filter(Boolean).join(" · "), r: "/cadastros?aba=produtos&q=" + encodeURIComponent(x.referencia || x.descricao) }));
    (dados.fornecedores || []).filter(f => norm(f.nome).includes(n) || norm(f.fantasia).includes(n) || (soNum && telOk(f.telefone))).slice(0, 4)
      .forEach(f => { const ach = fone && telOk(f.telefone); g.for.push({ k: "f" + f.id, t: f.nome || f.fantasia, fone: ach ? fmtTel(f.telefone) : null, s: ach ? "" : (f.telefone ? fmtTel(f.telefone) : ""), r: "/cadastros?aba=fornecedores" }); });
    if (!soNum) TELAS_BUSCA.filter(([nome, , perm, kw]) => (!perm || pode(perfil, perm)) && (sem(nome).includes(n) || kw.includes(n))).slice(0, 4).forEach(([nome, r]) => g.tela.push({ k: "t" + r, t: nome, s: "abrir a tela", r }));
    return TIPOS_BUSCA.filter(([k]) => g[k].length).map(([k, nome, um]) => [k, nome, g[k], um]);
  }, [q, dados, orcs]);
  const plano = useMemo(() => grupos.flatMap(([, , l]) => l), [grupos]);
  useEffect(() => setSel(0), [q]);
  const abrir = r => { setQ(""); setAberta(false); inp.current && inp.current.blur(); ir(r.r); };
  const tecla = e => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel(s => Math.min(plano.length - 1, s + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel(s => Math.max(0, s - 1)); }
    else if (e.key === "Enter" && plano[sel]) { e.preventDefault(); abrir(plano[sel]); }
    else if (e.key === "Escape") { setQ(""); setAberta(false); e.target.blur(); }
  };
  const tt = q.trim(), soNum = /^[\d\s()+.\-]+$/.test(tt);
  let i = -1;
  return html`<div class="busca-rapida-topo" ref=${ref}>
    <span class="br-ic">${ICON_BUSCA}</span>
    <input ref=${inp} type="search" class="inp" id="busca-rapida" aria-label="Buscar em todo o sistema: O.S., placa, cliente, telefone, peça…" placeholder="Buscar O.S., placa, cliente ou peça…" value=${q}
      onInput=${e => { setQ(e.target.value); setAberta(true); }} onFocus=${() => { setAberta(true); lerOrcamentos(); }} onKeyDown=${tecla} />
    <kbd>F3</kbd>
    ${aberta ? html`<div class="br-lista" role="listbox" ref=${posLista}>${tt.length < 2
      ? html`<div class="br-vazio">Digite um nome, placa, nº de O.S., telefone ou peça.</div><div class="br-dica">Busca em: O.S. · orçamentos · clientes · veículos · produtos · fornecedores · telas</div>`
      : plano.length ? html`${grupos.map(([k, nome, l, um]) => html`<div class="br-cab" key=${k}><span>${nome}</span><span>${l.length}</span></div>
          ${l.map(r => { i++; const ix = i; return html`<button type="button" key=${r.k} role="option" aria-selected=${ix === sel ? "true" : "false"} class=${ix === sel ? "sel" : ""} onMouseEnter=${() => setSel(ix)} onClick=${() => abrir(r)}>
            <span class="br-tp">${um}</span><span class="br-nm">${soNum && k === "os" ? r.t : destaca(r.t, tt)}</span>
            <small>${r.fone ? html`${destacaFone(r.fone, tt)}` : destaca(r.s, tt)}</small></button>`; })}`)}
          <div class="br-dica">Enter abre o primeiro · Esc fecha</div>`
      : html`<div class="br-vazio">Nada encontrado para “${q}”.</div>`}</div>` : null}
  </div>`;
}

/** Relógio digital da barra preta (hora, segundos e data) */
function Relogio() {
  const [t, setT] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => setT(new Date()), 1000); return () => clearInterval(i); }, []);
  const p = n => String(n).padStart(2, "0");
  const dt = t.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");
  return html`<div class="rel" role="timer" title=${t.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}><span class="hh">${p(t.getHours())}:${p(t.getMinutes())}</span><span class="ss">:${p(t.getSeconds())}</span><small class="dt">${dt}</small></div>`;
}

/** Usuário da barra preta: nome, papel e uma lista com a escolha do tema, instalar no computador e sair */
function MenuUsuario() {
  const { perfil, sair } = useApp();
  const [aberto, setAberto] = useState(false), ref = useRef(null);
  const posMenu = usarPosicaoNaBancada(".usr-btn", "direita");
  useEffect(() => {
    if (!aberto) return;
    const fora = e => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    const esc = e => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const iniciais = String(perfil.nome || "?").trim().split(/\s+/).map(x => x[0]).slice(0, 2).join("").toUpperCase();
  const papel = { admin: "Administrador", consultor: "Consultor", mecanico: "Mecânico" }[perfil.papel] || "";
  return html`<div class="usr" ref=${ref}>
    <button type="button" class="usr-btn" aria-haspopup="true" aria-expanded=${aberto ? "true" : "false"} onClick=${() => setAberto(!aberto)}><span class="usr-av">${iniciais}</span><span class="usr-t"><b>${perfil.nome}</b><small>${papel}</small></span></button>
    ${aberto ? html`<div class="usr-pop" role="menu" ref=${posMenu}>
      <${EscolhaTema} classeSeg="tb-temas-menu" />
      <${BotaoInstalar} classe="usr-it" texto="Instalar no computador" />
      <div class="usr-sep"></div>
      <button type="button" class="usr-it usr-sair tb-sair" onClick=${sair}>${I.sair}<span>Sair</span></button>
    </div>` : null}
  </div>`;
}
/** Régua de baixo da barra do PC: busca geral, situação, relógio, avisos e usuário (o logo, o título e a largura vêm do app.js) */
export function BarraPreta({ offline, pend, enviarFila, onLogo }) {
  return html`<${BuscaGeral} /><${Situacao} offline=${offline} pend=${pend} enviarFila=${enviarFila} />
    <${Relogio} /><${Sino} /><${MenuUsuario} />`;
}

/** Situação da conexão, da fila e da pasta de dados */
function Situacao({ offline, pend, enviarFila }) {
  const { pasta, ir, guardadas } = useApp();
  const guardando = guardadas && guardadas.feitas + (guardadas.falhas || 0) < guardadas.total;
  const pastaRuim = pasta && pasta.configurada && pasta.permissao !== "granted";
  const [cls, txt, dica] = offline ? ["off", "Sem internet", "Modo consulta. Dá para abrir O.S. nova; ela recebe o número quando a conexão voltar."]
    : pend.length ? ["pend", pend.length + " aguardando envio", pend.some(op => op.conflito) ? "Há alteração com conflito: veja em Dados no computador." : "O.S. abertas e alterações feitas sem internet. Clique para enviar agora."]
    : pastaRuim ? ["pend", "Reconectar pasta", "O navegador pediu para confirmar o acesso à pasta de dados do PC."]
    : guardadas && guardadas.falhas && !guardando ? ["pend", guardadas.falhas + " O.S. não guardadas no PC", "Algumas O.S. não puderam ser copiadas para este computador. Veja em Dados no computador."]
    : guardando ? ["pend", "Guardando O.S. " + guardadas.feitas + "/" + guardadas.total, "Copiando as O.S. em aberto para este computador (para abrir sem internet). Não desligue a internet até terminar."]
    : ["on", "Conectado", pasta && pasta.ultimaGravacao ? "Pasta do PC gravada em " + fmtDataHora(pasta.ultimaGravacao) : "Dados sincronizados com o servidor"];
  const estado = offline ? "offline" : pend.length ? "envio" : pastaRuim ? "pasta" : guardadas && guardadas.falhas && !guardando ? "nao-guardadas" : guardando ? "guardando" : "conectado";
  return html`<button type="button" class=${"situacao s-" + cls} data-tb-estado=${estado} style=${guardando ? "--tb-progresso:" + Math.round(100 * guardadas.feitas / guardadas.total) + "%" : ""} title=${dica} onClick=${() => pend.length && !offline ? enviarFila() : ir("/dados-locais")}><i></i><span>${txt}</span></button>`;
}

/* ---------------- Sino: avisos que chegam do app do celular (pedido do Danilo, 16/11/2026) ----------------
 * Novo pedido de orçamento pelo app (e acréscimo a um pedido aberto) e "itens a orçar" escritos numa O.S. pelo app. Lidos a cada minuto
 * (api.avisosApp, só leitura); o que já foi visto fica guardado neste aparelho (dtcar-avisos-vistos). Só para quem orça (administrador e consultor). */
const LS_AVISOS = "dtcar-avisos-vistos";
/* "Limpar notificações" (pedido do Danilo em 25/11/2026): marcar como visto só tirava o número do sininho; a lista
   continuava cheia. Limpar guarda neste aparelho os avisos que ele já recebeu e tira da lista — sem apagar nada no
   banco, que é de onde a lista vem. Dá para ver de novo em "Ver os já recebidos". */
const LS_LIMPOS = "dtcar-avisos-limpos";
const avisosLimpos = () => lsGet(LS_LIMPOS) || [];
const vistosAvisos = () => { const l = lsGet(LS_AVISOS, []); return Array.isArray(l) ? l : []; };
const ICON_SINO = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>`;
/** Só um Sino consultando por vez: o do cabeçalho do celular (< 900px) ou o da barra do PC (revisão de 16/11/2026) */
export function usarLargo() {
  const mq = typeof matchMedia === "function" ? matchMedia("(min-width: 900px)") : null;
  const [largo, setLargo] = useState(mq ? mq.matches : true);
  useEffect(() => { if (!mq) return; const f = e => setLargo(e.matches); mq.addEventListener("change", f); return () => mq.removeEventListener("change", f); }, []);
  return largo;
}
export function Sino({ classe }) {
  const largo = usarLargo();
  if (classe === "sino-cel" ? largo : !largo) return null;
  return html`<${SinoVivo} classe=${classe} />`;
}
function SinoVivo({ classe }) {
  const { perfil, ir, avisar } = useApp();
  const [lista, setLista] = useState([]), [aberto, setAberto] = useState(false), [vistos, setVistos] = useState(vistosAvisos), [erro, setErro] = useState(false);
  const [limpos, setLimpos] = useState(avisosLimpos), [verTodos, setVerTodos] = useState(false);
  const ref = useRef(null), ultimo = useRef(null);
  const posLista = usarPosicaoNaBancada(".sino-btn", "direita");
  const ler = async () => { try { const l = await api.avisosApp(); setLista(l); setErro(false);
      // chegou pedido novo com o sistema aberto: aviso na tela
      const novos = l.filter(x => !vistosAvisos().includes(x.chave)).map(x => x.chave);
      if (ultimo.current && novos.some(k => !ultimo.current.includes(k))) avisar(l.find(x => x.chave === novos.find(k => !ultimo.current.includes(k))).tipo === "orcamento" ? "Novo pedido de orçamento pelo app do celular." : "Itens a orçar numa O.S., pelo app do celular.");
      ultimo.current = novos; } catch (e) { setErro(true); } };
  useEffect(() => { if (!pode(perfil, "orcar")) return; ler(); const i = setInterval(() => { if (navigator.onLine !== false && !document.hidden) ler(); }, 60000); return () => clearInterval(i); }, [perfil && perfil.id]);
  useEffect(() => { if (!aberto) return; const f = e => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); }; document.addEventListener("mousedown", f); return () => document.removeEventListener("mousedown", f); }, [aberto]);
  if (!pode(perfil, "orcar")) return null;
  const naLista = verTodos ? lista : lista.filter(x => !limpos.includes(x.chave));
  const novos = naLista.filter(x => !vistos.includes(x.chave));
  const escondidos = lista.length - lista.filter(x => !limpos.includes(x.chave)).length;
  const marcar = chaves => { const v = [...new Set(vistosAvisos().concat(chaves))].slice(-300); lsSet(LS_AVISOS, v); setVistos(v); };
  const limpar = () => { const c = lista.map(x => x.chave);
    const l = [...new Set(avisosLimpos().concat(c))].slice(-300); lsSet(LS_LIMPOS, l); setLimpos(l);
    marcar(c); setVerTodos(false); };
  const abrir = x => { marcar([x.chave]); setAberto(false); ir(x.tipo === "orcamento" ? "/orcamento/" + x.id : "/os/" + x.id); };
  const veic = x => [exPlaca(x.veiculo.placa), x.veiculo.marca, x.veiculo.modelo].filter(Boolean).join(" ");
  return html`<div class=${"sino" + (classe ? " " + classe : "")} ref=${ref}>
    <button type="button" class=${"btn-icone sino-btn" + (novos.length ? " tem" : "")} title=${novos.length ? novos.length + " aviso(s) do app do celular" : "Avisos do app do celular"} aria-label=${"Avisos do app: " + novos.length + " novo(s)"} aria-expanded=${aberto ? "true" : "false"} onClick=${() => setAberto(!aberto)}>${ICON_SINO}${classe === "sino-cel" ? null : html`<span>Avisos</span>`}${novos.length ? html`<span class="sino-n">${novos.length}</span>` : null}</button>
    ${aberto ? html`<div class="sino-lista" role="dialog" aria-label="Avisos do app do celular" ref=${posLista}>
      <div class="sino-cab"><b>Avisos do app do celular</b>
        ${naLista.length ? html`<button type="button" class="btn btn-sm" id="sino-limpar" title="Tira os avisos da lista neste aparelho; nada é apagado no sistema" onClick=${limpar}>Limpar notificações</button>` : null}</div>
      ${erro ? html`<div class="sub" style="padding:8px 12px">Não deu para ler os avisos (sem internet?).</div>` : null}
      ${!naLista.length && !erro ? html`<div class="sub" style="padding:10px 12px">${lista.length ? "Avisos limpos. Nada novo por aqui." : "Nenhum pedido pelo app por enquanto."}</div>` : null}
      ${naLista.slice(0, 30).map(x => html`<button type="button" key=${x.chave} class=${"sino-item" + (vistos.includes(x.chave) ? "" : " novo")} onClick=${() => abrir(x)}>
        <strong>${x.tipo === "orcamento" ? (x.acrescimo ? "Mais itens no pedido " : "Novo pedido de orçamento ") + numORC(x.numero) : "Itens a orçar na " + numOS(x.numero)}</strong>
        <span>${[veic(x), x.cliente.nome, x.quem ? "por " + x.quem : "", fmtDataHora(x.quando)].filter(Boolean).join(" · ")}</span>
        <span class="sino-texto">${String(x.texto).split("\n").slice(-1)[0].slice(0, 120)}</span></button>`)}
      ${escondidos ? html`<button type="button" class="sino-rodape" id="sino-ver-limpos" onClick=${() => setVerTodos(!verTodos)}>${verTodos ? "Esconder os já recebidos" : "Ver os " + escondidos + " já recebidos"}</button>` : null}
    </div>` : null}</div>`;
}

/* ---------------- Proporção da tela, uma por aba (pedido do Danilo em 25/11/2026; refeito em 28/11/2026) ----------------
 * Cada aba tem a sua escolha — Compacto, Médio ou Largo —, guardada neste aparelho (dtcar-proporcao, uma entrada por aba).
 * Em 28/11 ele mostrou dois problemas: no Painel apareciam DOIS controles (o antigo, dentro do Painel, e este) e os
 * botões "não respondiam" — o antigo, global, mandava no CSS com mais força e anulava este. Agora é um mecanismo só:
 * este controle põe o tamanho da aba no `data-tela` da página, que é o que o CSS aprovado em 23/11 já usa. A escolha
 * antiga (global, feita no Painel) vira a escolha da aba Painel, para nada mudar no que ele já tinha arrumado.
 * Sem escolha (nenhum botão marcado), a aba fica como a tela já era. Com escolha, os três tamanhos são fixos e mudam a
 * tela de verdade em qualquer monitor — inclusive no 1366 da recepção: Compacto 1040px < Médio 1180px < Largo (tudo).
 * Clicar de novo no botão marcado volta ao padrão da tela. Só no PC: no celular a tela é sempre a largura do aparelho. */
const LS_PROP = "dtcar-proporcao";
const PROPORCOES = [["compacto", "Compacto"], ["medio", "Médio"], ["largo", "Largo"]];
function mapaProporcao() {
  const m = lsGet(LS_PROP) || {};
  const antigo = lsGet("dtcar-tela");   // escolha global de antes (botão que ficava dentro do Painel)
  if (antigo && !m.painel && antigo !== "medio") { m.painel = antigo; lsSet(LS_PROP, m); }
  if (antigo) { try { localStorage.removeItem("dtcar-tela"); } catch (e) {} }
  return m;
}
const porTamanho = t => { const r = document.documentElement; if (t) r.dataset.tela = t; else delete r.dataset.tela; };
export function Proporcao() {
  const { aba } = useApp();
  const largo = usarLargo();
  const [mapa, setMapa] = useState(mapaProporcao);
  const atual = mapa[aba] || "";
  useEffect(() => { porTamanho(atual); }, [aba, atual]);
  if (!largo) return null;
  const escolher = k => { const novo = { ...mapa }; if (k === atual) delete novo[aba]; else novo[aba] = k; lsSet(LS_PROP, novo); setMapa(novo); porTamanho(novo[aba] || ""); };
  return html`<div class="tam-tela prop-seg" role="group" aria-label="Tamanho desta tela">
    ${PROPORCOES.map(([k, t]) => html`<button type="button" key=${k} aria-pressed=${atual === k ? "true" : "false"}
      title=${atual === k ? "Clique de novo para voltar ao tamanho padrão desta tela" : "Tamanho desta aba: " + t.toLowerCase()} onClick=${() => escolher(k)}>${t}</button>`)}
  </div>`;
}

/** F2 nova O.S., F4 O.S. em aberto, F6 produtos (F3 e Ctrl+K ficam na própria busca) */
function usarAtalhos() {
  const { perfil, ir } = useApp();
  useEffect(() => {
    const tecla = e => {
      if (document.querySelector(".fundo-modal")) return;
      const mapa = { F2: pode(perfil, "entrada") ? "/entrada" : null, F4: "/ordens?filtro=abertas", F6: "/cadastros?aba=produtos" };
      if (mapa[e.key]) { e.preventDefault(); ir(mapa[e.key]); }
    };
    document.addEventListener("keydown", tecla); return () => document.removeEventListener("keydown", tecla);
  }, []);
}
/** Cabeçalho abaixo de 900 px (o CSS o esconde): mantém os atalhos e a largura escolhida por aba */
export function BarraTopo({ titulo }) {
  usarAtalhos();
  return html`<header class="barra-topo">
    <h1 class="bt-titulo">${titulo}</h1>
    <div class="bt-dir"><${Proporcao} /></div>
  </header>`;
}
/** Título da tela dentro da régua da barra do PC */
export function TituloRegua({ titulo }) {
  usarAtalhos();
  return html`<header class="barra-topo"><h1 class=${"bt-titulo" + (titulo.length > 16 ? " tb-titulo-longo" : "")}>${titulo}</h1></header>`;
}
/** "Largura da tela" (Compacto, Médio, Largo) no fim da régua */
export function LarguraTela() {
  return html`<div class="bt-dir"><span class="tb-tam-label">Largura da tela</span><${Proporcao} /></div>`;
}

const ICON_INSTALAR = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4M12 7v6M9.5 10.5L12 13l2.5-2.5"/></svg>`;
export const URL_PROGRAMA = "https://github.com/DaniloPj1/dtcar-gestao/releases/latest/download/DTCar-Gestao-Setup.exe";
export const noPrograma = () => !!window.dtcarDesktop;
export const instalado = () => noPrograma() || matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: window-controls-overlay)").matches || navigator.standalone === true;

/** Botão "Instalar no computador": usa a instalação do Chrome/Edge; sem ela, mostra o passo a passo */
export function BotaoInstalar({ classe, texto }) {
  const [evt, setEvt] = useState(window.__dtcarInstalar || null), [ajuda, setAjuda] = useState(false);
  useEffect(() => { const f = () => setEvt(window.__dtcarInstalar || null); window.addEventListener("dtcar-instalavel", f); return () => window.removeEventListener("dtcar-instalavel", f); }, []);
  if (instalado()) return null;
  const windows = /Windows/.test(navigator.userAgent);
  const instalar = async () => {
    if (!evt || windows) return setAjuda(true); // no Windows, o recomendado é o programa (abre sempre, mesmo sem internet)
    evt.prompt(); const r = await evt.userChoice.catch(() => null);
    if (r && r.outcome === "accepted") { window.__dtcarInstalar = null; setEvt(null); }
  };
  const edge = /Edg\//.test(navigator.userAgent), cel = /Android|iPhone|iPad/i.test(navigator.userAgent), ios = /iPhone|iPad/i.test(navigator.userAgent);
  return html`<button type="button" class=${classe || "btn btn-sm botao-instalar"} title="Instalar o DTCar Gestão neste aparelho (ícone na área de trabalho, abre sem internet)" onClick=${instalar}>${ICON_INSTALAR}<span>${texto || "Instalar"}</span></button>
    ${ajuda ? html`<${Modal} titulo="Instalar o DTCar Gestão" onFechar=${() => setAjuda(false)}>
      ${windows ? html`<div class="info"><b>Recomendado no computador da oficina: o programa para Windows.</b> Ele abre sempre, com ou sem internet, e guarda a cópia dos dados em Documentos\DTCar Gestão.
        <ol class="passos-pasta"><li>Clique em <b>Baixar o programa</b> e abra o arquivo baixado.</li><li>Se o Windows mostrar “O Windows protegeu o computador”, clique em <b>Mais informações</b> › <b>Executar assim mesmo</b> (o programa ainda não tem assinatura digital paga).</li><li>Entre com o seu login. O ícone <b>DTCar Gestão</b> fica na área de trabalho. Desinstale o ícone antigo do navegador para não confundir.</li></ol>
        <div class="acoes"><a class="btn btn-pri" href=${URL_PROGRAMA}>Baixar o programa para Windows</a></div></div>
        ${evt ? html`<p class="sub">Ou instale pelo navegador (depende da memória do navegador para abrir sem internet): <button type="button" class="btn-link" onClick=${() => { setAjuda(false); evt.prompt(); }}>instalar pelo navegador</button></p>` : null}` : null}
      ${windows ? null : location.protocol !== "https:" ? html`<div class="aviso">A instalação só funciona no endereço com <b>https://</b>. Aguarde o certificado do endereço novo ou use o endereço atual.</div>` : null}
      ${ios ? html`<ol class="passos-pasta"><li>No <b>Safari</b>, toque em <b>Compartilhar</b> (quadrado com seta).</li><li>Escolha <b>Adicionar à Tela de Início</b> e confirme.</li></ol>`
      : cel ? html`<ol class="passos-pasta"><li>No <b>Chrome</b>, toque no menu <b>⋮</b>.</li><li>Escolha <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>) e confirme.</li></ol>`
      : edge && !windows ? html`<ol class="passos-pasta"><li>No <b>Edge</b>, clique no menu <b>…</b> (canto superior direito).</li><li>Vá em <b>Aplicativos</b> › <b>Instalar este site como um aplicativo</b>.</li><li>Confirme em <b>Instalar</b>. O ícone vai para a área de trabalho e o menu Iniciar.</li></ol>`
      : windows ? null : html`<ol class="passos-pasta"><li>No <b>Chrome</b>, clique no ícone de instalar na barra de endereço (um monitor com uma seta), ao lado da estrela de favoritos.</li><li>Se não aparecer: menu <b>⋮</b> › <b>Transmitir, salvar e compartilhar</b> › <b>Instalar página como app</b>.</li><li>Confirme em <b>Instalar</b>. O ícone vai para a área de trabalho.</li></ol>`}
      <p class="sub">Se o navegador não mostrar a opção, o sistema já pode estar instalado neste computador: procure “DTCar Gestão” no menu Iniciar.</p>
      <div class="acoes"><span class="espaco"></span><button type="button" class="btn btn-pri" onClick=${() => setAjuda(false)}>Entendi</button></div></${Modal}>` : null}`;
}
