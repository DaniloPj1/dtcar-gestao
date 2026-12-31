// Faixa de ícones do computador (barra superior nova, pedido do Danilo em 05/12/2026).
// Fica logo abaixo da barra preta: cinco grupos com o nome escrito embaixo (Operação, Cadastros, Dinheiro, Equipe) e
// Configurações à direita. "Análises" e "Configurações" abrem uma lista pequena; o resto vai direto para a tela.
// Só PC (a partir de 900 px): o celular continua com o menu de baixo.
import { html, useState, useEffect, useRef } from "../lib.js";
import { I } from "../ui.js";
import { pode } from "../regras.js";
import { usarPosicaoNaBancada } from "./topo.js";

// [rota, rótulo, ícone, permissão, outras telas que deixam o item marcado]
export const FITA = [
  ["Operação", [["/painel", "Painel", "painel"], ["/ordens", "O.S.", "lista", null, ["os", "entrada", "orcamentos", "orcamento"]], ["/agenda", "Agenda", "calendario"], ["/balcao", "Balcão", "carrinho", "verValores"], ["/compras", "Compras", "carrinho", "verValores"]]],
  ["Cadastros", [["/cadastros", "Clientes", "pessoas", null, ["cliente"]], ["/cadastros?aba=veiculos", "Veículos", "carro", null, ["veiculo"]], ["/cadastros?aba=produtos", "Estoque", "caixa"], ["/cadastros?aba=fornecedores", "Fornecedores", "fabrica"]]],
  ["Dinheiro", [["/receber", "A receber", "dinheiro", "verValores"], ["/financeiro", "A pagar", "dinheiro", "financeiro"], ["/recibos", "Recibos", "recibo", "verValores"], ["ANALISES", "Análises", "grafico"]]],
  ["Equipe", [["/funcionarios", "Folha", "pessoas", "financeiro", ["funcionario"]], ["/comissao", "Comissão", "dinheiro", "financeiro"], ["/rh", "Docs RH", "nota", "financeiro"], ["/equipe", "Equipe e app", "pessoas", "ajustes", ["app-mecanico"]]]],
];
export const ANALISES = [["/painel-financeiro", "Painel Financeiro", "grafico", "financeiro"], ["/caixa", "Previsão de caixa", "grafico", "financeiro"], ["/fluxo-diario", "Fluxo de Caixa Diário", "grafico", "financeiro"], ["/dre", "DRE gerencial", "grafico", "financeiro"], ["/inteligencia", "Inteligência do Negócio", "grafico", "financeiro"], ["/relatorios", "Relatórios", "grafico", "verValores"]];
export const CONFIG = [["/ajustes", "Ajustes", "ajuste", "ajustes", ["backup"]], ["/whatsapp", "WhatsApp e e-mail", "whats", "ajustes", ["email", "robo"]], ["/central", "Central do número", "central", "ajustes", ["meu-numero"]], ["/dados-locais", "Dados no computador", "caixa"]];

// nome da classe e da arte de cada comando (icons/barra/<nome>.webp), pela rota
const NOMES = { "/painel": "painel", "/ordens": "os", "/agenda": "agenda", "/balcao": "balcao", "/compras": "compras", "/cadastros": "clientes", "/cadastros?aba=veiculos": "veiculos", "/cadastros?aba=produtos": "estoque", "/cadastros?aba=fornecedores": "fornecedores", "/receber": "receber", "/financeiro": "pagar", "/recibos": "recibos", ANALISES: "analises", "/funcionarios": "folha", "/comissao": "comissao", "/rh": "docs-rh", "/equipe": "equipe", CONFIG: "config" };
const DICAS = { "/ordens": "O.S. em aberto — F4", "/cadastros?aba=produtos": "Estoque — F6 Produtos" };
const CHEVRON = html`<svg class="tb-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>`;
const podeVer = perfil => it => !it[3] || pode(perfil, it[3]);
/** quantos comandos o perfil vê na barra (com 9 ou menos o desenho não estica os botões) */
export const contarComandos = perfil => FITA.flatMap(([, itens]) => itens.filter(podeVer(perfil))).filter(it => it[0] !== "ANALISES" || ANALISES.some(podeVer(perfil))).length + (CONFIG.some(podeVer(perfil)) ? 1 : 0);

/** botão da faixa: a arte só aparece depois de carregar; sem ela (falha ou sem rede) fica o desenho de sempre */
function BotaoFita({ nome, arte, icone, rotulo, classe, children, ...attrs }) {
  const [ok, setOk] = useState(false);
  return html`<button type="button" class=${"fita-ib tb-" + nome + (classe ? " " + classe : "") + (ok ? " tb-arte-ok" : "")} ...${attrs}>${I[icone]}${arte ? html`<img class="tb-arte" src=${"icons/barra/" + nome + ".webp"} alt="" draggable="false" onLoad=${() => setOk(true)} onError=${() => setOk(false)} />` : null}<span>${rotulo}</span>${children}</button>`;
}

/** a tela atual (rota/base/qs) é a deste item? */
export function itemAtivo([r, , , , outras], base, rota, qs) {
  const [rb, rq] = r.split("?");
  if (rota === r) return true;
  if (outras && outras.includes(base)) return true;
  if (rb === "/cadastros") return rq ? base === "cadastros" && qs === rq : base === "cadastros" && !qs;
  return !rq && "/" + base === rb;
}

function Lista({ itens, perfil, base, rota, qs, ir, fechar }) {
  return itens.filter(it => !it[3] || pode(perfil, it[3])).map(it => html`<button type="button" key=${it[0]} class="fita-it" aria-current=${itemAtivo(it, base, rota, qs) ? "page" : undefined} onClick=${() => { fechar(); ir(it[0]); }}>${I[it[2]]}<span>${it[1]}</span></button>`);
}

/** ícone que abre uma lista pequena (Análises, Configurações) */
function IconeComLista({ nome, arte, inicio, rotulo, icone, itens, perfil, base, rota, qs, ir, direita }) {
  const [aberto, setAberto] = useState(false), ref = useRef(null);
  const vis = itens.filter(it => !it[3] || pode(perfil, it[3]));
  const ativo = vis.some(it => itemAtivo(it, base, rota, qs));
  const posLista = usarPosicaoNaBancada(".fita-ib", direita ? "direita" : "esquerda");
  useEffect(() => {
    if (!aberto) return;
    const fora = e => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    const esc = e => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  if (!vis.length) return null;
  return html`<span class=${"fita-lista-pai tb-" + nome + (inicio ? " tb-inicio-grupo" : "")} ref=${ref}>
    <${BotaoFita} nome=${nome} arte=${arte} icone=${icone} rotulo=${rotulo} classe=${ativo ? "on" : ""} aria-haspopup="true" aria-expanded=${aberto ? "true" : "false"} aria-current=${ativo ? "page" : undefined} onClick=${() => setAberto(!aberto)}>${CHEVRON}</${BotaoFita}>
    ${aberto ? html`<div class=${"fita-pop" + (direita ? " dir" : "")} role="menu" ref=${posLista}><${Lista} itens=${vis} perfil=${perfil} base=${base} rota=${rota} qs=${qs} ir=${ir} fechar=${() => setAberto(false)} /></div>` : null}
  </span>`;
}

export function Fita({ perfil, base, rota, qs, ir, pagar, vencidasRec, arte }) {
  const props = { perfil, base, rota, qs, ir, arte };
  const grupos = FITA.map(([grupo, itens]) => [grupo, itens.filter(podeVer(perfil))]).filter(([, vis]) => vis.length);
  return html`<nav class="fita" aria-label="Menu">
    ${grupos.map(([grupo, vis], g) => html`<div class="fita-gp" key=${grupo} role="group" aria-label=${grupo}><div class="fita-bt">
        ${vis.map((it, n) => { const [r, t, ic] = it, inicio = g > 0 && n === 0;
          if (r === "ANALISES") return html`<${IconeComLista} key=${r} nome=${NOMES[r]} inicio=${inicio} rotulo=${t} icone=${ic} itens=${ANALISES} ...${props} />`;
          const pg = r === "/financeiro" && pagar ? pagar : null, nb = r === "/receber" ? vencidasRec : pg ? pg.vencidas + pg.hoje + pg.amanha : 0;
          const dica = pg ? [pg.vencidas && pg.vencidas + " vencida(s)", pg.hoje && pg.hoje + " vence(m) hoje", pg.amanha && pg.amanha + " vence(m) amanhã"].filter(Boolean).join(", ") : nb + " parcela(s) vencida(s)";
          return html`<${BotaoFita} key=${r} nome=${NOMES[r]} arte=${arte} icone=${ic} rotulo=${t} title=${DICAS[r]} classe=${(itemAtivo(it, base, rota, qs) ? "on" : "") + (inicio ? " tb-inicio-grupo" : "")} aria-current=${itemAtivo(it, base, rota, qs) ? "page" : undefined} onClick=${() => ir(r)}>
            ${nb ? html`<em class=${"fita-bd" + (pg && !pg.vencidas ? " aviso" : "")} title=${dica} aria-label=${dica}>${nb}</em>` : null}</${BotaoFita}>`; })}
      </div><div class="fita-nm">${grupo}</div></div>`)}
    <div class="fita-gp fita-fim" role="group" aria-label="Sistema"><div class="fita-bt"><${IconeComLista} nome=${NOMES.CONFIG} inicio=${grupos.length > 0} rotulo="Configurações" icone="ajuste" itens=${CONFIG} direita=${true} ...${props} /></div><div class="fita-nm">Sistema</div></div>
  </nav>`;
}
