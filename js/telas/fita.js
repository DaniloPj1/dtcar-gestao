// Faixa de ícones do computador (barra superior nova, pedido do Danilo em 05/12/2026).
// Fica logo abaixo da barra preta: cinco grupos com o nome escrito embaixo (Operação, Cadastros, Dinheiro, Equipe) e
// Configurações à direita. "Análises" e "Configurações" abrem uma lista pequena; o resto vai direto para a tela.
// Só PC (a partir de 900 px): o celular continua com o menu de baixo.
import { html, useState, useEffect, useRef } from "../lib.js";
import { I } from "../ui.js";
import { pode } from "../regras.js";

// [rota, rótulo, ícone, permissão, outras telas que deixam o item marcado]
export const FITA = [
  ["Operação", [["/painel", "Painel", "painel"], ["/ordens", "O.S.", "lista", null, ["os", "entrada", "orcamentos", "orcamento"]], ["/agenda", "Agenda", "calendario"], ["/balcao", "Balcão", "carrinho", "verValores"], ["/compras", "Compras", "carrinho", "verValores"]]],
  ["Cadastros", [["/cadastros", "Clientes", "pessoas", null, ["cliente"]], ["/cadastros?aba=veiculos", "Veículos", "carro", null, ["veiculo"]], ["/cadastros?aba=produtos", "Estoque", "caixa"], ["/cadastros?aba=fornecedores", "Fornecedores", "fabrica"]]],
  ["Dinheiro", [["/receber", "A receber", "dinheiro", "verValores"], ["/financeiro", "A pagar", "dinheiro", "financeiro"], ["/recibos", "Recibos", "recibo", "verValores"], ["ANALISES", "Análises", "grafico"]]],
  ["Equipe", [["/funcionarios", "Folha", "pessoas", "financeiro", ["funcionario"]], ["/comissao", "Comissão", "dinheiro", "financeiro"], ["/rh", "Docs RH", "nota", "financeiro"], ["/equipe", "Equipe e app", "pessoas", "ajustes", ["app-mecanico"]]]],
];
export const ANALISES = [["/painel-financeiro", "Painel Financeiro", "grafico", "financeiro"], ["/caixa", "Previsão de caixa", "grafico", "financeiro"], ["/fluxo-diario", "Fluxo de Caixa Diário", "grafico", "financeiro"], ["/dre", "DRE gerencial", "grafico", "financeiro"], ["/inteligencia", "Inteligência do Negócio", "grafico", "financeiro"], ["/relatorios", "Relatórios", "grafico", "verValores"]];
export const CONFIG = [["/ajustes", "Ajustes", "ajuste", "ajustes", ["backup", "importar"]], ["/whatsapp", "WhatsApp e e-mail", "whats", "ajustes", ["email", "robo"]], ["/central", "Central do número", "central", "ajustes", ["meu-numero"]], ["/dados-locais", "Dados no computador", "caixa"]];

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
function IconeComLista({ rotulo, icone, itens, perfil, base, rota, qs, ir, direita }) {
  const [aberto, setAberto] = useState(false), ref = useRef(null);
  const vis = itens.filter(it => !it[3] || pode(perfil, it[3]));
  const ativo = vis.some(it => itemAtivo(it, base, rota, qs));
  useEffect(() => {
    if (!aberto) return;
    const fora = e => { if (ref.current && !ref.current.contains(e.target)) setAberto(false); };
    const esc = e => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  if (!vis.length) return null;
  return html`<span class="fita-lista-pai" ref=${ref}>
    <button type="button" class=${"fita-ib" + (ativo ? " on" : "")} aria-haspopup="true" aria-expanded=${aberto ? "true" : "false"} aria-current=${ativo ? "page" : undefined} onClick=${() => setAberto(!aberto)}>${I[icone]}<span>${rotulo}</span></button>
    ${aberto ? html`<div class=${"fita-pop" + (direita ? " dir" : "")} role="menu"><${Lista} itens=${vis} perfil=${perfil} base=${base} rota=${rota} qs=${qs} ir=${ir} fechar=${() => setAberto(false)} /></div>` : null}
  </span>`;
}

export function Fita({ perfil, base, rota, qs, ir, pagar, vencidasRec }) {
  const props = { perfil, base, rota, qs, ir };
  return html`<nav class="fita" aria-label="Menu">
    ${FITA.map(([grupo, itens]) => { const vis = itens.filter(it => !it[3] || pode(perfil, it[3])); if (!vis.length) return null;
      return html`<div class="fita-gp" key=${grupo} role="group" aria-label=${grupo}><div class="fita-bt">
        ${vis.map(it => { const [r, t, ic] = it;
          if (r === "ANALISES") return html`<${IconeComLista} key=${r} rotulo=${t} icone=${ic} itens=${ANALISES} ...${props} />`;
          const pg = r === "/financeiro" && pagar ? pagar : null, nb = r === "/receber" ? vencidasRec : pg ? pg.vencidas + pg.hoje + pg.amanha : 0;
          const dica = pg ? [pg.vencidas && pg.vencidas + " vencida(s)", pg.hoje && pg.hoje + " vence(m) hoje", pg.amanha && pg.amanha + " vence(m) amanhã"].filter(Boolean).join(", ") : nb + " parcela(s) vencida(s)";
          return html`<button type="button" key=${r} class=${"fita-ib" + (itemAtivo(it, base, rota, qs) ? " on" : "")} aria-current=${itemAtivo(it, base, rota, qs) ? "page" : undefined} onClick=${() => ir(r)}>${I[ic]}<span>${t}</span>
            ${nb ? html`<em class=${"fita-bd" + (pg && !pg.vencidas ? " aviso" : "")} title=${dica} aria-label=${dica}>${nb}</em>` : null}</button>`; })}
      </div><div class="fita-nm">${grupo}</div></div>`; })}
    <div class="fita-gp fita-fim" role="group" aria-label="Sistema"><div class="fita-bt"><${IconeComLista} rotulo="Configurações" icone="ajuste" itens=${CONFIG} direita=${true} ...${props} /></div><div class="fita-nm">Sistema</div></div>
  </nav>`;
}
