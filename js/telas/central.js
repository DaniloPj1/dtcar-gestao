// Sistema › WhatsApp › Central do número (v77, pedido do Danilo em 08/12/2026).
// Primeira aba da Central: as CONVERSAS REAIS do número pessoal dele (as que o robô do tablet já guarda, v72) e um
// campo para responder POR ELE. O texto entra na fila do robô (origem "danilo") e sai pelo número dele, só texto.
// Privacidade como na tela "Meu número": fechada por padrão e, fechada, nada é buscado do servidor.
import { html, useState, useEffect, useRef } from "../lib.js";
import { api } from "../api.js";
import { useApp } from "../ui.js";
import { AbasMensagens } from "./email.js";
import { fmtDataHora, fmtTel } from "../util.js";

const SIT = { pendente: "Na fila", enviando: "Enviando", enviada: "Enviada", erro: "Não saiu", cancelada: "Cancelada" };
const hora = iso => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
const dia = iso => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
const hojeStr = () => dia(new Date().toISOString());
const quando = iso => (dia(iso) === hojeStr() ? hora(iso) : dia(iso));
const inicial = n => (String(n || "?").trim()[0] || "?").toUpperCase();
const soDigitos = v => String(v || "").replace(/\D/g, "");

/** mistura as mensagens guardadas com o que o Danilo escreveu e ainda não voltou do WhatsApp */
export function juntarConversa(msgs, fila) {
  const base = (msgs || []).map(m => ({ k: "m" + m.id, de_mim: !!m.de_mim, texto: m.texto, tipo: m.tipo, em: m.em, robo: !!m.resposta_fila_id || false, nome: m.nome }));
  const minhas = base.filter(m => m.de_mim);
  const extra = (fila || []).filter(f => {
    if (f.situacao === "enviada") {   // já voltou do WhatsApp como mensagem guardada? então não repete
      const t = new Date(f.enviada_em || f.em).getTime();
      return !minhas.some(m => m.texto === f.texto && Math.abs(new Date(m.em).getTime() - t) < 180000);
    }
    return true;
  }).map(f => ({ k: "f" + f.id, de_mim: true, texto: f.texto, tipo: "texto", em: f.em, fila: f.situacao, erro: f.erro }));
  return [...base, ...extra].sort((a, b) => new Date(a.em) - new Date(b.em));
}

export function Central() {
  const { avisar } = useApp();
  const [aberto, setAberto] = useState(false), [resumo, setResumo] = useState(null), [erro, setErro] = useState("");
  const [sel, setSel] = useState(null), [msgs, setMsgs] = useState([]), [fila, setFila] = useState([]);
  const [texto, setTexto] = useState(""), [enviando, setEnviando] = useState(""), [novoTel, setNovoTel] = useState("");
  const [temV77, setTemV77] = useState(true);
  const vivo = useRef(true), fim = useRef(null), selRef = useRef(null), abertoRef = useRef(false);
  selRef.current = sel; abertoRef.current = aberto;

  const lerResumo = async () => { if (!abertoRef.current) return;
    try { const r = await api.zapPessoal.resumo(); if (vivo.current && abertoRef.current) { setResumo(r); setErro(""); } }
    catch (e) { if (vivo.current) setErro(e.message); } };
  const lerConversa = async () => { const s = selRef.current; if (!s || !abertoRef.current) return;
    try { const [m, f] = await Promise.all([api.zapPessoal.mensagensDe(s.tel), temV77 ? api.zapPessoal.filaDe(s.tel).catch(() => []) : []]);
      if (vivo.current && abertoRef.current && selRef.current && selRef.current.tel === s.tel) { setMsgs(m || []); setFila(f || []); } }
    catch (e) { if (vivo.current) setErro(e.message); } };

  useEffect(() => {
    api.zapPessoal.temEnviar().then(v => vivo.current && setTemV77(v)).catch(() => {});
    const t = setInterval(() => { if (document.hidden) return; lerResumo(); lerConversa(); }, 7000);
    return () => { vivo.current = false; clearInterval(t); };
  }, []);
  useEffect(() => { if (aberto) lerResumo(); else { setResumo(null); setSel(null); setMsgs([]); setFila([]); } }, [aberto]);
  useEffect(() => { setMsgs([]); setFila([]); setTexto(""); if (sel) lerConversa(); }, [sel && sel.tel]);
  const linhas = juntarConversa(msgs, fila);
  useEffect(() => { if (fim.current) fim.current.scrollTop = fim.current.scrollHeight; }, [linhas.length, sel && sel.tel]);

  const abrir = x => setSel({ tel: x.telefone, nome: x.nome, grupo: x.grupo });
  const novaConversa = () => { const d = soDigitos(novoTel); if (d.length < 10) { setErro("Digite o DDD e o número."); return; }
    setErro(""); setSel({ tel: d.length <= 11 ? "55" + d : d, nome: "", grupo: "" }); setNovoTel(""); };
  const enviar = async () => {
    const t = texto.trim(); if (!t || !sel || enviando === sel.tel) return;
    const tel = sel.tel;
    setEnviando(tel); setErro("");
    try { await api.zapPessoal.enviar(tel, t);
      if (selRef.current && selRef.current.tel === tel) setTexto("");   // só limpa se ainda é a mesma conversa
      await lerConversa(); lerResumo(); }
    catch (e) { setErro(e.message); } finally { setEnviando(""); }
  };

  const conv = (resumo && resumo.conversas) || [];
  return html`<div class="tela central">
    <${AbasMensagens} ativa="central" />
    ${!temV77 ? html`<div class="aviso aviso-erro" role="alert"><p>Para responder por aqui falta rodar o <b>supabase/v77.sql</b> no Supabase. Ler as conversas já funciona.</p></div>` : null}
    ${erro ? html`<div class="aviso aviso-erro" role="alert"><p>${erro}</p></div>` : null}
    <div class="central-abas" role="tablist"><button type="button" role="tab" aria-selected="true">Conversas</button></div>
    ${!aberto ? html`<section class="card"><h3>Conversas do meu número</h3>
      <p class="sub">Ficam fechadas por padrão: a sua conversa não aparece para quem passa na recepção e nada é buscado do servidor enquanto estiver fechado.
        Aparecem só os contatos dos grupos marcados para o robô ler (Meu número › Contatos), guardados por 30 dias.</p>
      <div class="acoes"><button type="button" class="btn btn-pri" onClick=${() => setAberto(true)}>Mostrar as conversas</button></div></section>` : html`
    <div class=${"cn-grade" + (sel ? " cn-com-chat" : "")}>
      <section class="cn-lista card" aria-label="Lista de conversas">
        <div class="cn-topo"><b>Conversas</b>
          <button type="button" class="btn" onClick=${() => setAberto(false)}>Esconder</button></div>
        <div class="cn-novo"><input class="inp" placeholder="Nova conversa: DDD + número" inputmode="tel" aria-label="Número para uma conversa nova"
          value=${novoTel} onInput=${e => setNovoTel(e.target.value)} onKeyDown=${e => e.key === "Enter" && novaConversa()} />
          <button type="button" class="btn" onClick=${novaConversa}>Abrir</button></div>
        ${!resumo ? html`<p class="sub">Carregando…</p>` : !conv.length ? html`<p class="sub">Nada guardado ainda.</p>` : html`
        <ul class="cn-itens">${conv.map(x => html`<li key=${x.chave_tel}>
          <button type="button" class=${"cn-item" + (sel && sel.tel === x.telefone ? " ativa" : "")} onClick=${() => abrir(x)}>
            <span class="cn-av" aria-hidden="true">${inicial(x.nome || x.telefone)}</span>
            <span class="cn-meio"><b>${x.nome || fmtTel(x.telefone)}</b>
              <span class="cn-previa">${x.de_mim ? "Você: " : ""}${(x.texto || "").slice(0, 60)}</span></span>
            <span class="cn-hora">${quando(x.ultima)}${x.grupo ? html`<br /><span class="pill p-muted">${x.grupo}</span>` : null}</span>
          </button></li>`)}</ul>`}
      </section>
      <section class="cn-chat card" aria-label="Conversa">
        ${!sel ? html`<p class="sub cn-vazio">Escolha uma conversa à esquerda ou abra uma por número.</p>` : html`
        <div class="cn-cab"><button type="button" class="btn cn-volta" onClick=${() => setSel(null)} aria-label="Voltar para a lista">‹ Conversas</button>
          <div><b>${sel.nome || fmtTel(sel.tel)}</b>${sel.nome ? html`<span class="sub"> ${fmtTel(sel.tel)}</span>` : null}
            ${sel.grupo ? html` <span class="pill p-muted">${sel.grupo}</span>` : null}</div></div>
        <div class="cn-msgs" ref=${fim}>
          ${!linhas.length ? html`<p class="sub">Sem mensagens guardadas deste número. O que você escrever sai pelo seu WhatsApp.</p>` : null}
          ${linhas.map(m => html`<div key=${m.k} class=${"cn-bolha " + (m.de_mim ? "minha" : "dele")}>
            ${m.tipo && m.tipo !== "texto" && m.tipo !== "ligacao" && m.tipo !== "ligacao_recusada" ? html`<i class="cn-tipo">[${m.tipo}]</i> ` : null}
            ${m.tipo === "ligacao" ? html`<i class="cn-tipo">Ligação não atendida</i>` : m.tipo === "ligacao_recusada" ? html`<i class="cn-tipo">Ligação recusada</i>` : m.texto}
            <span class="cn-rodape">${m.robo ? "Robô · " : ""}${hora(m.em)}${m.fila ? " · " + (SIT[m.fila] || m.fila) : ""}${m.erro ? " · " + m.erro : ""}</span></div>`)}
        </div>
        <div class="cn-escrever">
          <textarea key=${sel.tel} class="inp" rows="2" maxlength="1200" placeholder=${temV77 ? "Escreva por você…" : "Falta rodar o v77 para responder"} aria-label="Mensagem"
            disabled=${!temV77} value=${texto} onInput=${e => setTexto(e.target.value)}
            onKeyDown=${e => { if (e.key === "Enter" && !e.shiftKey && window.innerWidth > 640) { e.preventDefault(); enviar(); } }}></textarea>
          <button type="button" class="btn btn-pri" disabled=${!temV77 || enviando === sel.tel || !texto.trim()} onClick=${enviar}>${enviando === sel.tel ? "Enviando…" : "Enviar"}</button>
        </div>
        <p class="sub cn-nota">Sai pelo seu número, só texto, em poucos segundos, pelo robô do tablet. Quem pediu PARAR não recebe. Atualiza sozinho a cada 7 s.</p>`}
      </section>
    </div>`}
  </div>`;
}
