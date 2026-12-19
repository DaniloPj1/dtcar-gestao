// Aba "Ordens de serviço" no COMPUTADOR (largura a partir de 900 px) — protótipo aprovado pelo Danilo em 05/12/2026.
// O celular NÃO passa por aqui: continua com o desenho de sempre em painel.js. Este arquivo só desenha; as regras (filtros,
// avanço de etapa, cancelar, receber) continuam sendo as de painel.js e chegam prontas em `c`.
//  - topo em 3 faixas dentro de um cartão branco: título + total em aberto + criar / abas de etapa / busca, ordem, filtro e visão;
//  - Orçamentos (ORC) como última aba, FORA dos totais em aberto (orçamento não é dinheiro a receber);
//  - cartões todos do mesmo tamanho, alinhados por linha, com a placa no canto e a figura inteira do carro;
//  - clicar num cartão ou linha abre uma janela flutuante com a prévia (e o mecânico escolhido no rodapé).
import { html, useState, useEffect, useMemo, useRef } from "../lib.js";
import { api } from "../api.js";
import { local } from "../local.js";
import { useApp, Placa, TrocaVisao, Vazio } from "../ui.js";
import { reais, numOS, numORC, fmtData, fmtTel, tempoDesde, linkWhats, totalItem, qtdFmt, norm, normPlaca, hojeISO } from "../util.js";
import { ETAPAS, etapaOS, situacaoOS, SITUACOES_ORC, situacaoORC, pode } from "../regras.js";
import { figuraDoCarro } from "../carfig.js";
import { MenuOS } from "./acoesos.js";

const n = v => Number(v) || 0;
const COR_ETAPA = { orcamento: "orc", execucao: "exe", pagamento: "pag", fechada: "fec", recusado: "rec", cancelado: "can" };
const ESPECIAIS = ["atrasadas", "rec-vencido", "recusado", "cancelado", "herdadas", "todas", "finalizadas"];
const ETAPAS_UNICAS = ["orcamento", "execucao", "pagamento"];

/* ---------------- figura do carro (ou o link discreto para adicionar a foto) ----------------
   A foto adicionada à mão vale para todas as O.S. e orçamentos daquele carro (reduzida para ficar leve). Desde o v91 ela mora na
   tabela veiculo_figuras (placa → foto), lida só por esta tela e guardada no aparelho; antes ficava em cfg.figurasVeiculo, dentro da
   config que o sistema baixa a cada abertura (450 KB com 19 fotos). Sem o v91 rodado (api.temV91() falso) continua tudo na config.
   Na transição vale a junção: o que está na config e, por cima, o que está na tabela. */
let figurasMem = null, figurasLendo = null, figurasEm = 0; const ouvintes = new Set();
const avisarFiguras = m => { figurasMem = m; local.gravar("figuras", m); ouvintes.forEach(f => f(m)); };
// uma leitura por vez e no máximo uma a cada 5 min (foto posta em outro computador aparece na próxima); antes, a cópia do aparelho
function lerFiguras() {
  if (figurasLendo || Date.now() - figurasEm < 300000) return figurasLendo;
  figurasLendo = (async () => {
    if (!figurasMem) { const c = await local.ler("figuras"); if (c && !figurasMem) { figurasMem = c; ouvintes.forEach(f => f(c)); } }
    try { const m = api.figuras ? await api.figuras.listar() : null; if (m) avisarFiguras(m); figurasEm = Date.now(); } catch (e) { /* sem rede: fica a cópia do aparelho */ }
  })().finally(() => { figurasLendo = null; });
  return figurasLendo;
}
function useFiguras() {
  const [m, setM] = useState(figurasMem);
  useEffect(() => { ouvintes.add(setM); lerFiguras(); return () => ouvintes.delete(setM); }, []);
  return m;
}
const figuraDe = (v, cfg, tab) => { const p = v && normPlaca(v.placa);
  return (p && ((tab && tab[p]) || (cfg && cfg.figurasVeiculo && cfg.figurasVeiculo[p]))) || figuraDoCarro(v); };
function reduzirFoto(arquivo) {
  return new Promise((ok, falha) => {
    const url = URL.createObjectURL(arquivo), img = new Image();
    img.onload = () => { const k = Math.min(1, 420 / img.width, 280 / img.height), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.85)); };
    img.onerror = () => { URL.revokeObjectURL(url); falha(new Error("Não consegui abrir essa imagem.")); };
    img.src = url; });
}
function Figura({ v, grande }) {
  const { cfg, perfil, avisar, recarregar } = useApp(), tab = useFiguras();
  const src = figuraDe(v, cfg, tab), [quebrou, setQuebrou] = useState(false), [salvando, setSalvando] = useState(false), campo = useRef(null);
  useEffect(() => setQuebrou(false), [src]);
  const placa = normPlaca(v && v.placa);
  const escolheu = async e => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
    setSalvando(true);
    try { const foto = await reduzirFoto(f);
      if (api.temV91 && api.temV91()) { await api.figuras.salvar(placa, foto); avisarFiguras({ ...(figurasMem || {}), [placa]: foto }); }
      else { await api.salvarConfig({ ...cfg, figurasVeiculo: { ...(cfg.figurasVeiculo || {}), [placa]: foto } }); await recarregar(["config"]); }
      avisar("Foto do carro salva: vale para todas as O.S. e orçamentos dele."); }
    catch (er) { avisar(er.message || "Não consegui salvar a foto.", true); } finally { setSalvando(false); } };
  if (src && !quebrou) return html`<span class=${"oc-carro" + (grande ? " g" : "")}><img src=${src} alt="" loading="lazy" onError=${() => setQuebrou(true)} /></span>`;
  // sem figura: só o administrador grava a foto (tabela veiculo_figuras ou, sem o v91, a config); os demais veem o espaço vazio
  if (!placa || !pode(perfil, "ajustes")) return html`<span class=${"oc-carro vazio" + (grande ? " g" : "")}></span>`;
  return html`<span class=${"oc-carro sem" + (grande ? " g" : "")}>
    <button type="button" class="oc-addimg" disabled=${salvando} title="Adicionar a foto deste carro (vale para todas as O.S. e orçamentos dele)" onClick=${e => { e.stopPropagation(); campo.current && campo.current.click(); }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 8h3l2-2h6l2 2h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>
      <span>${salvando ? "Salvando…" : "Adicionar foto"}</span></button>
    <input ref=${campo} type="file" accept="image/*" hidden onChange=${escolheu} /></span>`;
}

/* ---------------- itens "neutros": o mesmo desenho serve a O.S. e ao orçamento ---------------- */
function itemDeOS(o, c) {
  const { ver, prox, faltaReceber } = c, hoje = hojeISO();
  const e = o._pendente ? "prov" : COR_ETAPA[etapaOS(o)] || "can", st = situacaoOS(o);
  const atrasada = ["diagnostico", "aguardando", "execucao"].includes(o.status) && o.previsao_entrega && o.previsao_entrega < hoje;
  // falta a receber vale em qualquer etapa em aberto (regra do Danilo em 11/12/2026)
  const aReceber = !["cancelado", "recusado"].includes(o.status) && o.recebido !== undefined && !o.finalizada_em;
  const parcVencida = ver && prox[o.id] && prox[o.id].vencimento < hoje;
  const falta = aReceber ? faltaReceber(o) : 0;
  const mecBox = [o.mecanico_nome || "sem mecânico", o.box ? "Box " + o.box : ""].filter(Boolean).join(" · ");
  return { kind: "os", id: o.id, raw: o, e, num: o._provisorio || numOS(o.numero), veiculo: o.veiculo || {}, cliente: (o.cliente || {}).nome || "", tel: (o.cliente || {}).telefone || "", recl: o.reclamacao || "",
    etapa: o._pendente ? "Aguardando número" : st.curto, etapaLonga: o._pendente ? "Aguardando número" : st.t,
    tempo: atrasada ? "previsão vencida" : parcVencida ? "recebimento vencido" : o.status === "entregue" && o.entregue_em ? "entregue em " + fmtData(o.entregue_em) : "há " + tempoDesde(o.criado_em), tempoRuim: !!(atrasada || parcVencida),
    valor: ver && n(o.total) > 0 ? (aReceber ? falta : n(o.total)) : null, sub: aReceber && falta < n(o.total) ? "falta receber" : mecBox, subRuim: aReceber && falta < n(o.total),
    mec: o.mecanico_nome || "—", entrada: o.criado_em, previsao: ABERTOS_PREV(o), previsaoRuim: !!atrasada };
}
const ABERTOS_PREV = o => ["diagnostico", "aguardando", "execucao", "pronto"].includes(o.status) && o.previsao_entrega ? fmtData(o.previsao_entrega) : "";
function itemDeORC(o, ver) {
  const s = situacaoORC(o), hoje = hojeISO(), v = o.veiculo || {};
  const e = { elaboracao: "el", enviado: "en", vencido: "vc", aprovado: "exe", recusado: "rec" }[s] || "el";
  return { kind: "orc", id: o.id, raw: o, e, s, num: numORC(o.numero), veiculo: v, cliente: (o.cliente || {}).nome || "", tel: (o.cliente || {}).telefone || "", recl: o.reclamacao || "",
    etapa: (SITUACOES_ORC[s] || { t: s }).t, etapaLonga: (SITUACOES_ORC[s] || { t: s }).t,
    tempo: s === "vencido" ? "venceu em " + fmtData(o.validade) : s === "enviado" && o.validade ? "válido até " + fmtData(o.validade) : o.os_numero ? "virou O.S. " + o.os_numero : "há " + tempoDesde(o.criado_em), tempoRuim: s === "vencido",
    valor: ver ? n(o.total) : null, sub: o.consultor_nome ? "por " + o.consultor_nome : "", subRuim: false, mec: o.consultor_nome || "—", entrada: o.criado_em,
    previsao: o.validade && s !== "recusado" && s !== "aprovado" ? fmtData(o.validade) : "", previsaoRuim: s === "vencido" };
}

/* ---------------- cartão ---------------- */
function Cartao({ it, acoes, abrir }) {
  return html`<article class=${"oc-c e-" + it.e} tabindex="0" onClick=${e => { if (!e.target.closest("button, input, .menu-os-lista")) abrir(it); }} onKeyDown=${e => e.key === "Enter" && e.target === e.currentTarget && abrir(it)}>
    <div class="oc-l1"><span class="oc-idn"><b class="oc-num">${it.num}</b><small class=${it.tempoRuim ? "ruim" : ""}>${it.tempo}</small></span><${Placa} placa=${it.veiculo.placa} /></div>
    <div class="oc-veic"><${Figura} v=${it.veiculo} />
      <span class="oc-mm"><strong>${[it.veiculo.marca, it.veiculo.modelo].filter(Boolean).join(" ") || "Veículo"}</strong><span>${[it.veiculo.ano, it.veiculo.cor].filter(Boolean).join(" · ")}</span></span></div>
    <div class="oc-cb"><b>${it.cliente || "Sem nome"}</b>${it.recl ? html`<span class="oc-recl">${it.recl}</span>` : null}</div>
    <div class="oc-rod"><div class="oc-val">${it.valor !== null ? reais(it.valor) : null}<small class=${it.subRuim ? "ruim" : ""}>${it.sub}</small></div><span class="oc-esp"></span>${acoes(it)}</div></article>`;
}
const Vazia = ({ txt }) => html`<div class="oc-vazio">${txt}</div>`;

function ListaLinhas({ itens, acoes, abrir }) {
  return html`<div class="oc-lista">${itens.map(it => html`<div key=${it.kind + it.id} class=${"oc-lin e-" + it.e} tabindex="0" onClick=${e => { if (!e.target.closest("button, input, .menu-os-lista")) abrir(it); }} onKeyDown=${e => e.key === "Enter" && e.target === e.currentTarget && abrir(it)}>
    <${Figura} v=${it.veiculo} /><${Placa} placa=${it.veiculo.placa} />
    <span class="oc-lin-m"><b>${it.num} · ${[it.veiculo.marca, it.veiculo.modelo].filter(Boolean).join(" ") || "Veículo"}</b><span>${[it.veiculo.ano, it.cliente].filter(Boolean).join(" · ")}</span></span>
    <span class="oc-lin-r">${it.recl}</span>
    <span class="oc-lin-e"><span class=${"oc-pill e-" + it.e}>${it.etapa}</span><small class=${it.tempoRuim ? "ruim" : ""}>${it.tempo}</small></span>
    <span class="oc-lin-v">${it.valor !== null ? html`<b>${reais(it.valor)}</b>` : null}${it.subRuim ? html`<small class="ruim">${it.sub}</small>` : null}</span>
    <span class="oc-lin-a">${acoes(it)}</span></div>`)}</div>`;
}
function TabelaItens({ itens, soma, ver, acoesTabela, abrir, rotulo }) {
  return html`<div class="oc-tabela-w"><table class="oc-tab"><thead><tr><th>${rotulo}</th><th>Placa</th><th>Veículo</th><th>Cliente</th><th>Etapa</th><th class="c-mec">Mecânico</th><th class="c-ent">Entrada</th><th>${rotulo === "ORC" ? "Validade" : "Previsão"}</th>${ver ? html`<th class="num">Valor</th>` : null}<th></th></tr></thead>
    <tbody>${itens.map(it => html`<tr key=${it.kind + it.id} class=${"e-" + it.e} tabindex="0" onClick=${e => { if (!e.target.closest("button, .menu-os-lista")) abrir(it); }} onKeyDown=${e => e.key === "Enter" && e.target === e.currentTarget && abrir(it)}>
      <td class="n">${it.num}</td><td><${Placa} placa=${it.veiculo.placa} /></td><td><b>${[it.veiculo.marca, it.veiculo.modelo].filter(Boolean).join(" ")}</b> <span class="mut">${it.veiculo.ano || ""}</span></td><td>${it.cliente}</td>
      <td><span class=${"oc-pill e-" + it.e}>${it.etapa}</span></td><td class="c-mec">${it.mec}</td><td class="c-ent">${it.entrada ? fmtData(it.entrada) : ""}</td><td class=${it.previsaoRuim ? "ruim" : ""}>${it.previsaoRuim && it.kind === "os" ? "vencida" : it.previsao}</td>
      ${ver ? html`<td class="num">${it.valor !== null ? reais(it.valor) : ""}</td>` : null}<td class="a" onClick=${e => e.stopPropagation()}>${acoesTabela(it)}</td></tr>`)}</tbody>
    <tfoot><tr><td colspan="8">${itens.length} ${rotulo === "ORC" ? "orçamento" + (itens.length === 1 ? "" : "s") : "O.S."}</td>${ver ? html`<td class="num">${reais(soma)}</td>` : null}<td></td></tr></tfoot></table></div>`;
}

/* ---------------- janela flutuante com a prévia ---------------- */
function Janela({ it, c, onFechar }) {
  const { ir, perfil, dados, cfg, avisar, recarregar } = useApp(), ver = c.ver;
  const [o, setO] = useState(null), [itens, setItens] = useState(null), [okMec, setOkMec] = useState(""), [tecnicos, setTecnicos] = useState(null), [salvandoMec, setSalvandoMec] = useState(false), [kMec, setKMec] = useState(0);
  const fechar = useRef(onFechar); fechar.current = onFechar;
  useEffect(() => { const k = e => e.key === "Escape" && !document.querySelector(".fundo-modal, .mol-lista") && fechar.current(); document.addEventListener("keydown", k); document.body.classList.add("sem-rolagem");
    return () => { document.removeEventListener("keydown", k); document.body.classList.remove("sem-rolagem"); }; }, []);
  useEffect(() => { let vivo = true; setItens(null); setOkMec("");
    if (it.kind === "os") { if (api.tecnicos) api.tecnicos().then(l => vivo && setTecnicos(l || null)).catch(() => {});
      api.ordem(it.id).then(r => { if (!vivo) return; setO(r || null); setItens((r && r.itens) || []); }).catch(() => vivo && setItens([])); }
    else api.orcamentos.um(it.id).then(r => { if (!vivo) return; setO(r || null); setItens((r && r.itens) || []); }).catch(() => vivo && setItens([]));
    return () => { vivo = false; }; }, [it.kind, it.id]);
  // dados vivos: a lista (recarregada depois de cada ação) mais o que a janela buscou (itens, previsão, KM…)
  const ao = it.kind === "os" ? (dados.ordens || []).find(x => x.id === it.id) : null;
  const base = it.kind === "os" ? { ...(o || {}), ...(ao || {}) } : (o || it.raw);
  const cli = base.cliente || it.raw.cliente || {}, vei = base.veiculo || it.veiculo || {};
  const cur = it.kind === "os" ? c.itemDeOS(base.id ? base : it.raw) : it;
  const orc = it.kind === "orc", total = n(base.total);
  const aReceber = !orc && !["cancelado", "recusado"].includes(base.status) && base.recebido !== undefined && !base.finalizada_em, falta = aReceber ? c.faltaReceber(base) : 0;
  // ----- mecânico (grava pelo mesmo caminho da tela da O.S.: api.atualizarOrdem → sincronizar_alteracao_os) -----
  const mecanicos = dados.perfis.filter(p => p.ativo !== false && ["mecanico", "admin", "consultor"].includes(p.papel));
  const listaTec = tecnicos ? tecnicos.map(t => ({ v: (t.tipo === "funcionario" ? "f:" : "p:") + t.id, nome: t.nome + (t.apelido ? " (" + t.apelido + ")" : ""), t }))
    : mecanicos.map(p => ({ v: "p:" + p.id, nome: p.nome, t: { tipo: "acesso", id: p.id, nome: p.nome, perfil_id: p.id } }));
  const valorTec = base.tecnico_id ? "f:" + base.tecnico_id : base.mecanico_id ? ((listaTec.find(x => x.t.perfil_id === base.mecanico_id) || {}).v || "p:" + base.mecanico_id) : "";
  const tecFora = valorTec && !listaTec.some(x => x.v === valorTec) ? { v: valorTec, nome: base.mecanico_nome || "técnico anterior" } : null;
  const podeMec = !orc && pode(perfil, "aprovar") && base.status !== "cancelado";
  const salvarMec = async v => { const x = listaTec.find(y => y.v === v), t = x ? x.t : null;
    const patch = { mecanico_id: t ? t.perfil_id || null : null, mecanico_nome: t ? t.nome : "", ...(tecnicos || "tecnico_id" in base ? { tecnico_id: t && t.tipo === "funcionario" ? t.id : null } : {}) };
    setSalvandoMec(true); setOkMec("");
    try { await api.atualizarOrdem(base.id, patch); api.evento(base.id, "mecanico", "Técnico responsável: " + (t ? t.nome : "nenhum") + ".", perfil.nome).catch(() => {});
      setO(y => ({ ...(y || {}), ...patch })); await recarregar(["ordens"]); setOkMec("✓ Salvo na O.S."); }
    catch (e) { setKMec(k => k + 1); avisar(e.message || "Não consegui salvar o mecânico.", true); } finally { setSalvandoMec(false); } };
  const wa = cli.telefone ? () => window.open(linkWhats(cli.telefone, "Olá, " + String(cli.nome || "").split(" ")[0] + "! "), "_blank", "noopener") : null;
  const grade = orc
    ? [["Criado", base.criado_em ? fmtData(base.criado_em) : "—"], ["Validade", it.s === "vencido" ? "vencida" : base.validade ? fmtData(base.validade) : "—"], ["Elaborado por", base.consultor_nome || "—"], ["Tabela de preço", base.tabela_preco === "vista" ? "À vista" : base.tabela_preco || "Padrão"]]
    : [["Entrada", base.criado_em ? fmtData(base.criado_em) : "—"], ["Previsão", cur.previsao || "a combinar"], ["Box", base.box || "—"], ["KM", base.km_entrada ? n(base.km_entrada).toLocaleString("pt-BR") : "—"]];
  return html`<div class="oc-fundo" onPointerDown=${e => { e.currentTarget._ini = e.target === e.currentTarget; }} onClick=${e => { if (e.target === e.currentTarget && e.currentTarget._ini) onFechar(); }}>
    <div class=${"oc-jan e-" + cur.e} role="dialog" aria-modal="true" aria-label=${"Prévia " + it.num}>
      <header class="oc-jcab"><h2>${it.num}</h2><span class=${"oc-pill e-" + cur.e}>${cur.etapaLonga}</span><small class=${cur.tempoRuim ? "ruim" : ""}>${cur.tempo}</small>
        <button type="button" class="oc-x" aria-label="Fechar a prévia" onClick=${onFechar} autofocus>×</button></header>
      <div class="oc-jcorpo">
        <div class="oc-jid"><${Figura} v=${vei} grande=${true} /><div class="oc-jid-t"><h3>${[vei.marca, vei.modelo].filter(Boolean).join(" ") || "Veículo"}</h3><p>${[vei.ano, vei.cor].filter(Boolean).join(" · ")}</p>
            <p><b>${cli.nome || "Sem nome"}</b>${cli.telefone ? " · " + fmtTel(cli.telefone) : ""}</p></div><${Placa} placa=${vei.placa} /></div>
        <div class="oc-jgrade">${grade.map(([r, v]) => html`<div key=${r}><small>${r}</small><b>${v}</b></div>`)}</div>
        ${base.reclamacao ? html`<div><h4>Reclamação</h4><p class="oc-jtxt">${base.reclamacao}</p></div>` : null}
        <div><h4>${orc ? "Itens do orçamento" : "Itens"}</h4>
          ${itens === null ? html`<span class="dica">Carregando os itens…</span>` : itens.length ? html`<table class="oc-jit">${itens.map(i => html`<tr key=${i.id} class=${i.aprovado === false ? "fora" : ""}><td>${i.descricao}${i.aprovado === false ? html` <small>(não aprovado)</small>` : null}</td>${ver ? html`<td>${reais(totalItem(i))}${n(i.qtd) !== 1 || n(i.desconto) ? html`<small class="oc-conta">${qtdFmt(i.qtd) + " × " + reais(n(i.valor_unit)) + (n(i.desconto) ? " − " + reais(n(i.desconto)) : "")}</small>` : null}</td>` : n(i.qtd) !== 1 ? html`<td>${qtdFmt(i.qtd)} ×</td>` : null}</tr>`)}
              ${ver ? html`<tr class="tot"><td>Total</td><td>${reais(total)}</td></tr>${falta ? html`<tr class="tot ruim"><td>Falta receber</td><td>${reais(falta)}</td></tr>` : null}` : null}</table>` : html`<${Vazio}>Nenhum item lançado ainda.<//>`}</div>
      </div>
      <footer class="oc-jrod">
        ${!orc ? html`<label class="oc-jmec"><span>Mecânico</span>${podeMec
          ? html`<select key=${kMec} class="inp" disabled=${salvandoMec} value=${valorTec} onChange=${e => salvarMec(e.target.value)} aria-label="Mecânico responsável">
              <option value="">Sem mecânico</option>${tecFora ? html`<option value=${tecFora.v}>${tecFora.nome}</option>` : null}${listaTec.map(m => html`<option key=${m.v} value=${m.v}>${m.nome}</option>`)}</select>`
          : html`<b>${base.mecanico_nome || "Sem mecânico"}</b>`}<span class="oc-okmec" role="status">${okMec}</span></label>` : null}
        <button type="button" class="btn btn-pri" onClick=${() => ir(orc ? "/orcamento/" + it.id : "/os/" + it.id)}>${orc ? "Abrir orçamento completo" : "Abrir O.S. completa"}</button>
        ${c.acoesDe(cur.raw)}
        <span class="oc-esp"></span>
        ${!orc ? html`<button type="button" class="btn" onClick=${() => ir(`/imprimir/os/${it.id}?vias=${cfg.impressaoVias || 1}&valores=${ver ? 1 : 0}&formato=a4`)}>Imprimir</button>` : null}
        ${wa ? html`<button type="button" class="btn" onClick=${wa}>WhatsApp</button>` : null}
        ${!orc && c.podeCancelar(cur.raw) ? html`<button type="button" class="btn btn-perigo" onClick=${() => c.pedirCancelar(cur.raw)}>Cancelar O.S.</button>` : null}</footer>
    </div></div>`;
}

/* ---------------- a aba ---------------- */
export function OrdensPC({ c }) {
  const { perfil, ir, dados } = useApp();
  const { ver, lista, q, setQ, filtro, setFiltro, ordem, setOrdem, visao: visaoSalva, setVisao, totalAberto, resumo, nAbertas, atrasadas, nRecVenc, soma, acoesDe, acoesTabela, grade, limite, linhas, setLinhas, lim, setLim, ORDENS } = c;
  // o Danilo escolheu "Cards por etapa" como visão principal: vale enquanto ele não escolher outra neste aparelho
  let temEscolha = false; try { temEscolha = !!localStorage.getItem("dtcar-visao-os"); } catch (e) {}
  const visao = temEscolha ? visaoSalva : "cards";
  const gestor = pode(perfil, "orcar");
  // tela cheia (1800 px ou mais): 4 colunas; abaixo disso, 3 (pedido do Danilo em 05/12/2026)
  // 4 colunas só em tela cheia (1800 px+) E com a proporção da aba em "Largo"/padrão; em Compacto ou Médio ficam 3 (05/12/2026)
  const calc4 = () => matchMedia("(min-width: 1800px)").matches && !["compacto", "medio"].includes(document.documentElement.dataset.tela || "");
  const [larga4, setLarga4] = useState(calc4);
  useEffect(() => { const m = matchMedia("(min-width: 1800px)"), f = () => setLarga4(calc4()); m.addEventListener("change", f);
    const ob = new MutationObserver(f); ob.observe(document.documentElement, { attributes: true, attributeFilter: ["data-tela"] }); f();
    return () => { m.removeEventListener("change", f); ob.disconnect(); }; }, []);
  const [orcAba, setOrcAba] = useState(false), [orcs, setOrcs] = useState(null), [orcErro, setOrcErro] = useState(false);
  const [fs, setFs] = useState(""), [fe, setFe] = useState(""), [fo, setFo] = useState("rec");
  const [jan, setJan] = useState(null);
  // orçamentos ficam no servidor: carregam ao abrir a tela (e de novo ao entrar na aba) e nunca entram nos totais de O.S.
  const carregarOrc = () => { if (!gestor) return; api.orcamentos.listar().then(l => { setOrcs(l || []); setOrcErro(false); }).catch(() => { setOrcs(x => x || []); setOrcErro(true); }); };
  useEffect(carregarOrc, [gestor]);
  useEffect(() => { if (orcAba) carregarOrc(); }, [orcAba]);
  const orcAtivos = useMemo(() => (orcs || []).filter(o => ["elaboracao", "enviado", "vencido"].includes(situacaoORC(o))), [orcs]);
  const orcFiltrados = useMemo(() => { const nq = norm(q), p = normPlaca(q), d = String(q || "").replace(/\D/g, "");
    const l = (orcs || []).filter(o => { const s = situacaoORC(o);
      return (fs ? s === fs : ["elaboracao", "enviado", "vencido"].includes(s)) && (!fe || o.consultor_nome === fe)
        && (!nq || norm((o.cliente || {}).nome).includes(nq) || (p.length >= 3 && String((o.veiculo || {}).placa || "").includes(p)) || norm((o.veiculo || {}).modelo).includes(nq) || norm(o.reclamacao).includes(nq) || (d && String(o.numero) === String(+d))); });
    const cmp = { rec: (a, b) => n(b.numero) - n(a.numero), ven: (a, b) => (a.validade || "9999").localeCompare(b.validade || "9999"), val: (a, b) => n(b.total) - n(a.total) }[fo];
    return [...l].sort(cmp); }, [orcs, q, fs, fe, fo]);
  const autores = useMemo(() => [...new Set((orcs || []).map(o => o.consultor_nome).filter(Boolean))].sort(), [orcs]);
  const contaORC = s => (orcs || []).filter(o => situacaoORC(o) === s).length;

  // itens neutros
  const itens = useMemo(() => orcAba ? orcFiltrados.map(o => itemDeORC(o, ver)) : lista.map(o => itemDeOS(o, c)), [orcAba, orcFiltrados, lista, c.prox, ver]);
  const itensMostrados = itens.slice(0, !orcAba && grade ? limite : lim);
  const somaORC = orcFiltrados.reduce((s, o) => s + n(o.total), 0);
  const abrir = it => setJan({ kind: it.kind, id: it.id, num: it.num, veiculo: it.veiculo, raw: it.raw, s: it.s });
  const acoes = it => it.kind === "os" ? acoesDe(it.raw) : acoesORC(it);
  const acoesTab = it => it.kind === "os" ? acoesTabela(it.raw) : acoesORC(it, true);
  const acoesORC = (it, tab) => { const o = it.raw, tel = (o.cliente || {}).telefone;
    const rot = { elaboracao: "Abrir e enviar →", enviado: "Abrir e aprovar →", vencido: "Reabrir →", aprovado: "Abrir →", recusado: "Abrir →" }[it.s] || "Abrir →";
    const menu = [["Abrir orçamento", () => ir("/orcamento/" + o.id)], tel ? ["WhatsApp do cliente", () => window.open(linkWhats(tel, "Olá, " + String((o.cliente || {}).nome || "").split(" ")[0] + "! "), "_blank", "noopener")] : null];
    if (tab) return html`<${MenuOS} o=${o} rotulo="Opções ▾" itens=${[[rot, () => ir("/orcamento/" + o.id)], ...menu]} />`;
    return html`<button type="button" class=${"btn btn-sm " + (it.s === "vencido" || it.s === "aprovado" || it.s === "recusado" ? "" : "btn-avancar")} onClick=${() => ir("/orcamento/" + o.id)}>${rot}</button><${MenuOS} o=${o} itens=${menu} />`; };

  // abas
  const aba = orcAba ? "orc" : ETAPAS_UNICAS.includes(filtro) || filtro === "fechada" ? filtro : "abertas";
  const conta = k => (resumo.find(r => r.k === k) || { n: 0 }).n;
  const TABS = [["abertas", "Em aberto", "t-all", nAbertas, reais(totalAberto)], ["orcamento", "O.S. em orçamento", "t-orc", conta("orcamento"), reais(n((resumo.find(r => r.k === "orcamento") || {}).v)) + " · fora do total"], ["execucao", "Em execução", "t-exe", conta("execucao"), reais(n((resumo.find(r => r.k === "execucao") || {}).v))], ["pagamento", "Aguardando pagamento", "t-pag", conta("pagamento"), "a receber " + reais(n((resumo.find(r => r.k === "pagamento") || {}).v))], ["fechada", "Fechadas no mês", "t-all", conta("fechada"), reais(n((resumo.find(r => r.k === "fechada") || {}).v))]];
  const total = (resumo.find(r => r.k === aba) || {}).v;
  const especial = ESPECIAIS.includes(filtro) ? filtro : "";
  const nAtraso = atrasadas + nRecVenc;
  const subTxt = orcAba ? orcFiltrados.length + " orçamento" + (orcFiltrados.length === 1 ? "" : "s") + (ver ? " · " + reais(somaORC) : "")
    : aba === "abertas" && !especial ? "" : lista.length + " O.S." + (ver && soma ? " · " + reais(soma) : "");
  const novoOrc = () => ir("/orcamento/novo");

  // corpo
  const col = (cls, titulo, its, vazioTxt) => html`<section key=${titulo} class=${"oc-col " + cls}><div class="oc-col-t"><h3>${titulo}</h3><span>${its.length}</span></div>
    <div class="oc-col-l">${its.length ? its.map(it => html`<${Cartao} key=${it.kind + it.id} it=${it} acoes=${acoes} abrir=${abrir} />`) : html`<${Vazia} txt=${vazioTxt} />`}</div></section>`;
  let corpo;
  if (orcAba && orcs === null) corpo = html`<div class="esqueleto"></div>`;
  else if (orcAba && orcErro && !orcs.length) corpo = html`<${Vazio}>Os orçamentos ficam no servidor. Sem conexão (ou sem o supabase/v52.sql), não dá para listá-los agora.<//>`;
  else if (!itens.length && visao !== "cards") corpo = html`<${Vazio}>${orcAba ? "Nenhum orçamento com esses filtros." : c.temOrdens ? "Nenhuma O.S. com esse filtro." : "Nenhuma O.S. ainda."}<//>`;
  else if (visao === "tabela") corpo = html`<${TabelaItens} itens=${itensMostrados} soma=${orcAba ? somaORC : soma} ver=${ver} acoesTabela=${acoesTab} abrir=${abrir} rotulo=${orcAba ? "ORC" : "O.S."} />`;
  else if (visao === "lista") corpo = html`<${ListaLinhas} itens=${itensMostrados} acoes=${acoes} abrir=${abrir} />`;
  else if (orcAba) {
    const so = ["recusado", "aprovado"].includes(fs);
    corpo = so ? html`<div class="oc-grade4">${itensMostrados.map(it => html`<${Cartao} key=${it.id} it=${it} acoes=${acoes} abrir=${abrir} />`)}</div>`
      : html`<div class="oc-cols">${[["elaboracao", "Em elaboração", "el"], ["enviado", "Enviado · aguardando cliente", "en"], ["vencido", "Vencido", "vc"]].map(([s, t, k]) => col("e-" + k, t, itens.filter(i => i.s === s), "Nenhum orçamento"))}</div>`;
  } else if (grade) corpo = html`<div class="oc-grade4">${itensMostrados.map(it => html`<${Cartao} key=${it.id} it=${it} acoes=${acoes} abrir=${abrir} />`)}</div>`;
  else if (ETAPAS_UNICAS.includes(filtro)) corpo = html`<div class=${"oc-cols" + (larga4 ? " c4" : "")}>${(larga4 ? [0, 1, 2, 3] : [0, 1, 2]).map(i => html`<div key=${i} class="oc-col-solta">${itensMostrados.filter((_, k) => k % (larga4 ? 4 : 3) === i).map(it => html`<${Cartao} key=${it.id} it=${it} acoes=${acoes} abrir=${abrir} />`)}</div>`)}</div>`;
  else {
    const por = { orcamento: [], execucao: [], pagamento: [] }, resto = [];
    for (const it of itensMostrados) (por[etapaOS(it.raw)] || resto).push(it);
    const recentes = !resto.length && !especial && aba === "abertas" && larga4 ? dados.ordens.filter(o => etapaOS(o) === "fechada" && !o._pendente).sort((a, b) => String(b.finalizada_em || b.atualizado_em || "").localeCompare(String(a.finalizada_em || a.atualizado_em || ""))).slice(0, 3).map(o => itemDeOS(o, c)) : null;
    corpo = html`<div class=${"oc-cols" + (resto.length || recentes ? " c4" : "")}>${col("e-orc", "O.S. em orçamento", por.orcamento, "Nenhuma O.S. nesta etapa.")}${col("e-exe", "Aprovado · em execução", por.execucao, "Nenhuma O.S. nesta etapa.")}${col("e-pag", "Aguardando pagamento", por.pagamento, "Nenhuma O.S. nesta etapa.")}
      ${resto.length ? col("e-fec", "Fechadas, recusadas e canceladas", resto, "") : null}${recentes ? col("e-fec", "Fechadas recentes", recentes, "Nenhuma fechada ainda.") : null}</div>`;
  }
  const maisLinhas = !orcAba && grade && lista.length > limite ? html`<div class="oc-mais"><button type="button" class="btn" id="os-ver-mais" onClick=${() => setLinhas(linhas + 6)}>Ver mais 6 linhas (${lista.length - limite} ${lista.length - limite === 1 ? "O.S. restante" : "O.S. restantes"})</button></div>`
    : (orcAba ? orcFiltrados.length : lista.length) > lim && !grade ? html`<div class="oc-mais"><button type="button" class="btn" onClick=${() => setLim(lim + 100)}>Mostrar mais (${(orcAba ? orcFiltrados.length : lista.length) - lim} restantes)</button></div>` : null;

  return html`<div class="oc">
    <div class="oc-topo">
      <div class="oc-th"><div class="oc-tt"><h1>Ordens de serviço</h1>${ver ? html`<span class="oc-tot"><b>${reais(totalAberto)}</b> em aberto <small>(sem orçamentos)</small></span>` : null}</div>
        <div class="oc-tb">${gestor ? html`<button type="button" class="btn" onClick=${novoOrc}>+ Novo orçamento</button>` : null}${c.podeNova ? html`<button type="button" class="btn btn-pri" onClick=${() => ir("/entrada")}>+ Nova O.S.</button>` : null}</div></div>
      <div class="oc-kpis" role="tablist">${TABS.map(([k, t, cls, num, sub]) => html`<button type="button" role="tab" aria-selected=${aba === k ? "true" : "false"} key=${k} class=${"oc-kpi " + cls + (aba === k ? " on" : "")} onClick=${() => { setOrcAba(false); setFiltro(k); }}><span class="kn">${t}</span><b>${num}</b>${ver && sub !== null ? html`<small>${sub}</small>` : null}</button>`)}
        ${gestor ? html`<span class="oc-kpi-sep"></span><button type="button" role="tab" aria-selected=${orcAba ? "true" : "false"} class=${"oc-kpi t-orc" + (orcAba ? " on" : "")} title="Orçamentos separados da O.S.: não entram no total em aberto" onClick=${() => setOrcAba(true)}><span class="kn">Orçamentos (ORC)</span><b>${orcs === null ? "…" : orcAtivos.length}</b>${ver && orcs ? html`<small>${reais(orcAtivos.reduce((t, o) => t + n(o.total), 0))}</small>` : null}</button>` : null}</div>
      <div class="oc-ferr">
        <input id="busca-os" class="inp oc-busca" type="search" aria-label=${orcAba ? "Buscar orçamento" : "Buscar O.S."} placeholder="Buscar placa, cliente, modelo, nº, mecânico ou reclamação" value=${q} onInput=${e => setQ(e.target.value)} />
        ${orcAba ? html`<select class="inp" aria-label="Ordenar" value=${fo} onChange=${e => setFo(e.target.value)}><option value="rec">Mais recentes</option><option value="ven">Validade mais próxima</option><option value="val">Maior valor</option></select>
          <select class="inp" aria-label="Situação do orçamento" value=${fs} onChange=${e => setFs(e.target.value)}><option value="">Todas as situações (${orcAtivos.length})</option><option value="elaboracao">Em elaboração (${contaORC("elaboracao")})</option><option value="enviado">Enviado (${contaORC("enviado")})</option><option value="vencido">⚠ Vencido (${contaORC("vencido")})</option><option value="recusado">Recusado (${contaORC("recusado")})</option><option value="aprovado">Aprovado (${contaORC("aprovado")})</option></select>
          <select class="inp" aria-label="Quem elaborou" value=${fe} onChange=${e => setFe(e.target.value)}><option value="">Todos os autores</option>${autores.map(a => html`<option key=${a} value=${a}>${a}</option>`)}</select>
          ${fs || fe ? html`<button type="button" class="btn" onClick=${() => { setFs(""); setFe(""); }}>Limpar filtros</button>` : null}`
        : html`<select class="inp" aria-label="Ordenar" value=${ordem} onChange=${e => setOrdem(e.target.value)}>${ORDENS.map(([k, t]) => html`<option key=${k} value=${k}>${t}</option>`)}</select>
          <select class="inp" aria-label="Filtrar" value=${especial} onChange=${e => setFiltro(e.target.value || (ETAPAS_UNICAS.includes(aba) || aba === "fechada" ? aba : "abertas"))}>
            <option value="">${nAtraso ? "⚠ Filtrar (" + nAtraso + (nAtraso === 1 ? " atraso)" : " atrasos)") : "Filtrar"}</option>
            ${atrasadas ? html`<option value="atrasadas">⚠ Previsão vencida (${atrasadas})</option>` : null}${nRecVenc ? html`<option value="rec-vencido">⚠ Recebimento vencido (${nRecVenc})</option>` : null}
            <option value="recusado">Orçamento recusado</option><option value="cancelado">Canceladas</option><option value="herdadas">Herdadas do sistema antigo (abertas)</option><option value="todas">Todas as O.S.</option></select>`}
        <span class="oc-sub">${subTxt}</span>
        <span class="oc-visao"><${TrocaVisao} visao=${visao} onTroca=${setVisao} cards /></span>
      </div></div>
    ${corpo}${maisLinhas}
    ${jan ? html`<${Janela} it=${jan} c=${{ ...c, itemDeOS: o => itemDeOS(o, c) }} onFechar=${() => setJan(null)} />` : null}</div>`;
}
