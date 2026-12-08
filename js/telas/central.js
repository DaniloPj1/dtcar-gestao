// Sistema › Central do número (v77 + v78, pedido do Danilo em 08/12/2026).
// Tudo do número pessoal dele num lugar só, em 10 abas: Conversas (o "celular" com as conversas reais e a ficha do
// contato), Resumo, Regras, Robô, Horários, Ligações, Grupos, Contatos, Lidas e Conexão.
// Nada aqui é simulado: as conversas, os áudios e as marcações são as do banco; as regras são as de js/zappessoal.js
// (a mesma cópia que o banco usa). O que depende do supabase/v78.sql avisa e fica desligado enquanto o SQL não rodar.
import { html, useState, useEffect, useRef } from "../lib.js";
import { api } from "../api.js";
import { useApp } from "../ui.js";
import { fmtTel } from "../util.js";
import { cfgPessoal, efeitoContato } from "../zappessoal.js";
import { Ficha } from "./central_ui.js";
import { AbaResumo, AbaRegras, AbaRobo, AbaHorarios, AbaLigacoes, AbaGrupos, AbaContatos, AbaLidas, AbaConexao, AvisoSemV78, estiloEfeito } from "./central_abas.js";

const TABS = [["conversas", "Conversas"], ["resumo", "Resumo"], ["regras", "Regras"], ["robo", "Robô"], ["horarios", "Horários"], ["ligacoes", "Ligações"], ["grupos", "Grupos"], ["contatos", "Contatos"], ["lidas", "Lidas"], ["conexao", "Conexão"]];
const SIT = { pendente: "Na fila", enviando: "Enviando", enviada: "Enviada", erro: "Não saiu", cancelada: "Cancelada" };
const FUSO = "America/Sao_Paulo";
const hora = iso => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO });
const dia = iso => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: FUSO });
const hojeStr = () => dia(new Date().toISOString());
const quando = iso => (dia(iso) === hojeStr() ? hora(iso) : dia(iso));
const inicial = n => (String(n || "?").trim()[0] || "?").toUpperCase();
const soDigitos = v => String(v || "").replace(/\D/g, "");
const durTxt = s => { s = Math.max(0, Math.round(Number(s) || 0)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

/** Mistura as mensagens guardadas com a fila do robô: o que o Danilo escreveu na Central e o que o robô respondeu
 *  (o robô não guarda o que ele mesmo manda; o que já voltou do WhatsApp como mensagem guardada não aparece duas vezes). */
export function juntarConversa(msgs, fila) {
  const base = (msgs || []).map(m => ({ k: "m" + m.id, de_mim: !!m.de_mim, texto: m.texto, tipo: m.tipo, em: m.em, robo: !!m.robo || !!m.resposta_fila_id, nome: m.nome,
    audio_path: m.audio_path, audio_seg: m.audio_seg, audio_apagado: !!m.audio_apagado }));
  const minhas = base.filter(m => m.de_mim);
  const extra = (fila || []).filter(f => {
    if (f.situacao === "cancelada") return false;
    if (f.situacao === "enviada") {
      const t = new Date(f.enviada_em || f.em).getTime();
      return !minhas.some(m => m.texto === f.texto && Math.abs(new Date(m.em).getTime() - t) < 180000);
    }
    return true;
  }).map(f => ({ k: "f" + f.id, de_mim: true, texto: f.texto, tipo: "texto", em: f.enviada_em || f.em, robo: f.origem === "auto" || f.origem === "ligacao", fila: f.situacao, erro: f.erro, liberar_em: f.liberar_em }));
  return [...base, ...extra].sort((a, b) => new Date(a.em) - new Date(b.em));
}

/** Tocador do áudio que o contato mandou: pede o link temporário ao servidor só quando toca. */
function Audio({ m }) {
  const [url, setUrl] = useState(""), [tocando, setTocando] = useState(false), [prog, setProg] = useState(0), [erro, setErro] = useState(""), [busy, setBusy] = useState(false);
  const el = useRef(null);
  const tocar = async () => {
    if (tocando) { el.current && el.current.pause(); return; }
    setErro("");
    try { let u = url;
      if (!u) { setBusy(true); u = await api.zapPessoal.audioUrl(m.audio_path); setUrl(u); }
      setTimeout(() => { if (el.current) el.current.play().catch(() => setErro("Não deu para tocar este áudio.")); }, 0); }
    catch (e) { setErro(e.message); } finally { setBusy(false); }
  };
  if (m.audio_apagado) return html`<span class="ce-aud-off">Áudio apagado (prazo de guarda)</span>`;
  if (!m.audio_path) return html`<span class="ce-aud-off">Áudio ${m.audio_seg ? durTxt(m.audio_seg) : ""} · ainda sendo guardado</span>`;
  return html`<span class="ce-aud"><button type="button" class="ce-apl" aria-label=${tocando ? "Pausar áudio" : "Tocar áudio"} disabled=${busy} onClick=${tocar}>${tocando ? "❚❚" : "▶"}</button>
    <span class="ce-awv"><span class="ce-abar" style=${"width:" + Math.round(prog * 100) + "%"}></span></span>
    <em class="ce-adur">${durTxt(m.audio_seg)}</em>
    ${url ? html`<audio ref=${el} src=${url} preload="none" onPlay=${() => setTocando(true)} onPause=${() => setTocando(false)} onEnded=${() => { setTocando(false); setProg(0); }}
      onTimeUpdate=${e => setProg(e.target.duration ? e.target.currentTime / e.target.duration : 0)}></audio>` : null}
    ${erro ? html`<small class="ce-aud-erro">${erro}</small>` : null}</span>`;
}

function AbaConversas({ ctx, aberto, setAberto, ini }) {
  const { c, st, temCentral, temEnviar, avisar, setErro, fone } = ctx;
  const [conv, setConv] = useState(null), [sel, setSel] = useState(ini || null), [msgs, setMsgs] = useState([]), [fila, setFila] = useState([]);
  const [ficha, setFicha] = useState(null), [texto, setTexto] = useState(""), [enviando, setEnviando] = useState(""), [novoTel, setNovoTel] = useState(""), [ocupada, setOcupada] = useState(false);
  const vivo = useRef(true), fim = useRef(null), selRef = useRef(null), abertoRef = useRef(false);
  selRef.current = sel; abertoRef.current = aberto;

  const lerLista = async () => { if (!abertoRef.current) return;
    try { const r = temCentral ? await api.zapPessoal.conversas() : ((await api.zapPessoal.resumo()) || {}).conversas;
      if (vivo.current && abertoRef.current) setConv(r || []); } catch (e) { if (vivo.current) setErro(e.message); } };
  const lerConversa = async () => { const s = selRef.current; if (!s || !abertoRef.current) return;
    try { const [m, f, fi] = await Promise.all([api.zapPessoal.mensagensDe(s.tel), temEnviar ? api.zapPessoal.filaDe(s.tel).catch(() => []) : [],
        temCentral ? api.zapPessoal.contatoFicha(s.tel).catch(() => null) : null]);
      if (vivo.current && abertoRef.current && selRef.current && selRef.current.tel === s.tel) { setMsgs(m || []); setFila(f || []); setFicha(fi); } }
    catch (e) { if (vivo.current) setErro(e.message); } };
  useEffect(() => { const t = setInterval(() => { if (document.hidden) return; lerLista(); lerConversa(); }, 7000); return () => { vivo.current = false; clearInterval(t); }; }, []);
  useEffect(() => { if (aberto) lerLista(); else { setConv(null); setSel(null); setMsgs([]); setFila([]); setFicha(null); } }, [aberto]);
  useEffect(() => { setMsgs([]); setFila([]); setFicha(null); setTexto(""); if (sel) lerConversa(); }, [sel && sel.tel]);
  const linhas = juntarConversa(msgs, fila);
  useEffect(() => { if (fim.current) fim.current.scrollTop = fim.current.scrollHeight; }, [linhas.length, sel && sel.tel]);

  const abrir = x => setSel({ tel: x.telefone, nome: x.nome, grupo: x.grupo });
  const novaConversa = () => { const d = soDigitos(novoTel); if (d.length < 10) { setErro("Digite o DDD e o número."); return; }
    setErro(""); setSel({ tel: d.length <= 11 ? "55" + d : d, nome: "", grupo: "" }); setNovoTel(""); };
  const enviar = async () => {
    const t = texto.trim(); if (!t || !sel || enviando === sel.tel) return; const tel = sel.tel;
    setEnviando(tel); setErro("");
    try { await api.zapPessoal.enviar(tel, t); if (selRef.current && selRef.current.tel === tel) setTexto(""); await lerConversa(); lerLista(); }
    catch (e) { setErro(e.message); } finally { setEnviando(""); }
  };

  // ---- ficha do contato: as MESMAS marcações da aba Contatos (resposta, grupo e PARAR da linha pessoal)
  const nomeFicha = (ficha && ficha.nome) || (sel && sel.nome) || "";
  const grupos = c.grupos, grupoEf = ficha ? grupos.find(g => g.id === ficha.efetivo_id) : null;
  const efeito = ficha ? efeitoContato({ zapPessoal: c }, { resposta: ficha.resposta, parar: ficha.parar || ficha.parar_global }, grupoEf) : null;
  const gravarFicha = async fn => { if (!sel || ocupada) return; setOcupada(true); setErro("");
    try { await fn(); await lerConversa(); lerLista(); } catch (e) { setErro(e.message); } finally { setOcupada(false); } };
  const marcar = resp => gravarFicha(() => api.zapPessoal.contatoSalvar(sel.tel, nomeFicha, ficha.grupo_id, resp));
  const trocarGrupo = () => { const ids = grupos.map(g => g.id); if (!ids.length) { avisar("Crie um grupo na aba Grupos primeiro."); return; }
    const atual = ficha.grupo_id || ficha.efetivo_id; gravarFicha(() => api.zapPessoal.contatoSalvar(sel.tel, nomeFicha, ids[(ids.indexOf(atual) + 1) % ids.length], ficha.resposta)); };
  const alternarParar = () => gravarFicha(() => api.zapPessoal.contatoParar(sel.tel, nomeFicha, !ficha.parar));

  if (!aberto) return html`<div class="card"><h2>Conversas do meu número</h2>
    <p class="sub">Ficam fechadas por padrão: a sua conversa não aparece para quem passa na recepção e nada é buscado do servidor enquanto estiver fechado.
      Aparecem só os contatos dos grupos marcados para o robô ler (aba Grupos), guardados por ${c.guardar_dias} dias.</p>
    <div><button type="button" class="btn btn-pri" onClick=${() => setAberto(true)}>Mostrar as conversas</button></div></div>`;

  const fusoHora = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO });
  const subCab = ficha ? (ficha.parar ? "pediu PARAR" : "grupo " + (ficha.efetivo_nome || "nenhum")) : (sel && sel.grupo ? "grupo " + sel.grupo : "");
  return html`<div class=${"ce-cel-wrap" + (sel ? " ce-com-chat" : "")}>
    <div class="ce-phone" role="group" aria-label="Conversas do seu número, como no celular">
      <div class="ce-ph-status"><span>${fusoHora}</span><span>WhatsApp</span></div>
      ${!sel ? html`
        <div class="ce-ph-head"><span class="ce-ph-t"><b>Conversas</b><em>${fone}</em></span><button type="button" class="ce-ph-esc" onClick=${() => setAberto(false)}>Esconder</button></div>
        <div class="ce-ph-novo"><input class="inp" placeholder="Nova conversa: DDD + número" inputmode="tel" aria-label="Número para uma conversa nova" value=${novoTel}
          onInput=${e => setNovoTel(e.target.value)} onKeyDown=${e => e.key === "Enter" && novaConversa()} /><button type="button" class="btn" onClick=${novaConversa}>Abrir</button></div>
        <div class="ce-ph-list">${!conv ? html`<p class="sub ce-pad">Carregando…</p>` : !conv.length ? html`<p class="sub ce-pad">Nada guardado ainda.</p>` : conv.map(x => html`<button type="button" class="ce-ph-row" key=${x.chave_tel} onClick=${() => abrir(x)}>
          <span class="ce-av">${inicial(x.nome || x.telefone)}</span>
          <span class="ce-ph-t"><b>${x.nome || fmtTel(String(x.telefone).replace(/^55/, ""))}</b><em>${x.de_mim ? "✓✓ " : ""}${x.tipo === "audio" ? "Áudio" : x.tipo === "ligacao" || x.tipo === "ligacao_recusada" ? "Ligação" : (x.texto || "").slice(0, 60)}</em></span>
          <span class="ce-ph-h">${quando(x.ultima)}</span></button>`)}</div>` : html`
        <div class="ce-ph-head"><button type="button" class="ce-ph-back" aria-label="Voltar para as conversas" onClick=${() => setSel(null)}>‹</button><span class="ce-av">${inicial(nomeFicha || sel.tel)}</span>
          <span class="ce-ph-t"><b>${nomeFicha || fmtTel(String(sel.tel).replace(/^55/, ""))}</b><em>${subCab}</em></span></div>
        <div class="ce-ph-msgs" ref=${fim}>
          ${!linhas.length ? html`<p class="ce-wnota">Sem mensagens guardadas deste número. O que você escrever sai pelo seu WhatsApp.</p>` : null}
          ${linhas.map(m => m.tipo === "ligacao" || m.tipo === "ligacao_recusada"
            ? html`<div key=${m.k} class="ce-wsis">📞 Chamada de voz ${m.tipo === "ligacao" ? "perdida" : "recusada"} · ${hora(m.em)}</div>`
            : html`<div key=${m.k} class=${"ce-wb " + (m.de_mim ? "out" : "in")}>
              ${m.robo && m.de_mim ? html`<small class="ce-rot">🤖 enviada pelo robô</small>` : null}
              ${m.tipo === "audio" ? html`<${Audio} m=${m} />` : m.tipo && m.tipo !== "texto" ? html`<span class="ce-tipo">[${m.tipo}]</span>` : html`<span>${m.texto}</span>`}
              <i>${hora(m.em)} ${m.de_mim ? "✓✓" : ""}${m.fila ? " · " + (SIT[m.fila] || m.fila) : ""}${m.erro ? " · " + m.erro : ""}</i></div>`)}
        </div>
        <div class="ce-ph-bar"><input key=${sel.tel} class="inp ce-ph-in" aria-label="Escrever mensagem" maxlength="1200" disabled=${!temEnviar} placeholder=${temEnviar ? "Mensagem" : "Falta rodar o v77 para responder"}
          value=${texto} onInput=${e => setTexto(e.target.value)} onKeyDown=${e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
          <button type="button" class="btn ce-ph-env" disabled=${!temEnviar || enviando === sel.tel || !texto.trim()} onClick=${enviar}>${enviando === sel.tel ? "Enviando…" : "Enviar"}</button></div>`}
    </div>
    ${sel ? html`<div class="ce-ctl">
      ${!temCentral ? html`<${AvisoSemV78} />` : !ficha ? html`<div class="card"><p class="sub">Carregando a ficha…</p></div>` : html`
      <div class="card ce-ficha"><h2>${nomeFicha || fmtTel(String(sel.tel).replace(/^55/, ""))}</h2>
        <div class="ce-lin"><p><b>Número</b><span>${fmtTel(String(ficha.telefone || sel.tel).replace(/^55/, ""))}</span></p></div>
        <div class="ce-lin"><p><b>Grupo</b><span>${ficha.efetivo_nome || "Sem grupo"}</span></p><button type="button" class="btn" disabled=${ocupada} onClick=${trocarGrupo}>Trocar grupo</button></div>
        <div class="ce-lin"><p><b>Última mensagem</b><span>${ficha.ultimo ? quando(ficha.ultimo) + (dia(ficha.ultimo) === hojeStr() ? "" : " " + hora(ficha.ultimo)) : "—"}</span></p></div>
        <div class="ce-lin"><p><b>Hoje o robô</b></p><span class=${"ce-st " + estiloEfeito(efeito)}>${efeito.texto}</span></div>
      </div>
      <div class="card"><h2>Como o robô responde este contato</h2>
        <p class="sub">“Padrão” segue as regras e o grupo. “Sempre” responde mesmo que o grupo só leia. “Nunca” e “PARAR” valem sobre qualquer regra.</p>
        <div class="ce-fichas">${[["padrao", "Padrão"], ["sempre", "Sempre"], ["nunca", "Nunca"]].map(([v, n]) => html`<${Ficha} key=${v} nome=${n} on=${ficha.resposta === v} off=${ocupada} onClick=${() => marcar(v)} />`)}</div>
        <div class="ce-fichas"><button type="button" class="btn btn-perigo" disabled=${ocupada} onClick=${alternarParar}>${ficha.parar ? "Tirar o PARAR" : "Marcar PARAR"}</button></div>
        ${ficha.parar_global ? html`<p class="sub">Este contato também pediu PARAR para a oficina (vale para o robô do seu número do mesmo jeito).</p>` : null}
      </div>`}
    </div>` : null}
  </div>`;
}

export function Central() {
  const { avisar, confirmar } = useApp();
  const [tab, setTab] = useState("conversas"), [st, setSt] = useState(null), [cfg, setCfg] = useState(null), [erro, setErro] = useState(""), [fazendo, setFazendo] = useState("");
  const [temCentral, setTemCentral] = useState(true), [temEnviar, setTemEnviar] = useState(true), [temPausa, setTemPausa] = useState(true), [temLigacao, setTemLigacao] = useState(true), [temContatos, setTemContatos] = useState(true);
  const [resumoN, setResumoN] = useState(null), [aberto, setAberto] = useState(false), [ini, setIni] = useState(null);
  const vivo = useRef(true), filaGravar = useRef(Promise.resolve());

  const lerSt = async () => { try { const s = await api.zapPessoal.situacao(); if (vivo.current) { setSt(s); } } catch (e) { if (vivo.current) setErro(e.message); } };
  const lerCfg = async () => { try { const x = await api.config(); if (vivo.current) setCfg(cfgPessoal(x)); } catch (e) { /* a tela segue */ } };
  const lerResumo = async () => { try { if (tabRef.current === "resumo" && temRef.current) { const r = await api.zapPessoal.centralResumo(); if (vivo.current) setResumoN(r); } } catch (e) { /* sem o v78 */ } };
  const tabRef = useRef("conversas"), temRef = useRef(true); tabRef.current = tab; temRef.current = temCentral;

  useEffect(() => {
    lerSt(); lerCfg();
    api.zapPessoal.temCentral().then(v => { if (vivo.current) { setTemCentral(v); temRef.current = v; lerResumo(); } }).catch(() => {});
    api.zapPessoal.temEnviar().then(v => vivo.current && setTemEnviar(v)).catch(() => {});
    api.zapPessoal.temPausa().then(v => vivo.current && setTemPausa(v)).catch(() => {});
    api.zapPessoal.temLigacao().then(v => vivo.current && setTemLigacao(v)).catch(() => {});
    api.zapPessoal.temContatos().then(v => vivo.current && setTemContatos(v)).catch(() => {});
    const t = setInterval(() => { if (document.hidden) return; lerSt(); lerResumo(); }, 20000);
    return () => { vivo.current = false; clearInterval(t); };
  }, []);
  useEffect(() => { lerResumo(); }, [tab, temCentral]);

  /** Grava um pedaço da configuração. Uma gravação de cada vez: duas chaves tocadas juntas não se atropelam. */
  const gravar = (patch, msg, qual) => {
    filaGravar.current = filaGravar.current.then(async () => {
      setFazendo(qual || "x"); setErro("");
      try { const atual = await api.config(); const novo = { ...atual, zapPessoal: { ...cfgPessoal(atual), ...patch } };
        await api.salvarConfig(novo); if (vivo.current) setCfg(cfgPessoal(novo)); if (msg) avisar(msg); }
      catch (e) { setErro(e.message); } finally { setFazendo(""); } });
    return filaGravar.current;
  };
  const acao = async (fn, msg, qual) => { setFazendo(qual); setErro("");
    try { const r = await fn(); await lerSt(); if (msg) avisar(msg); return r; } catch (e) { setErro(e.message); } finally { setFazendo(""); } };

  const c = cfg || cfgPessoal({});
  const fone = st && st.numero ? "+" + String(st.numero).replace(/^(\d{2})(\d{2})(\d{4,5})(\d{4})$/, "$1 $2 $3-$4") : "";
  const irParaConversa = x => { setIni({ tel: x.telefone, nome: x.nome, grupo: x.grupo }); setAberto(true); setTab("conversas"); };
  const ctx = { c, st, gravar, fazendo, acao, avisar, confirmar, setErro, lerSt, temCentral, temEnviar, temPausa, temLigacao, temContatos, resumoN, fone, irParaConversa };
  const temV72 = !!st && !erro.includes("v72");

  return html`<div class="tela central ce">
    ${!st && !erro ? null : !temV72 ? html`<div class="aviso aviso-erro" role="alert"><p>Falta rodar o <b>supabase/v72.sql</b> no Supabase. Até lá o robô não lê nem responde nada.</p></div>` : null}
    ${erro && temV72 ? html`<div class="aviso aviso-erro" role="alert"><p>${erro}</p></div>` : null}
    ${temV72 && !temCentral && tab !== "regras" && tab !== "lidas" && tab !== "conversas" ? html`<${AvisoSemV78} />` : null}
    <div class="ce-tabs" role="tablist">${TABS.map(([k, n]) => html`<button type="button" key=${k} role="tab" class=${"ce-tab" + (tab === k ? " on" : "")} aria-selected=${tab === k ? "true" : "false"}
      onClick=${() => { setTab(k); if (k !== "conversas") setIni(null); }}>${n}</button>`)}</div>
    ${tab === "conversas" ? html`<${AbaConversas} ctx=${ctx} aberto=${aberto} setAberto=${setAberto} ini=${ini} key=${ini ? ini.tel : "x"} />`
      : tab === "resumo" ? html`<${AbaResumo} ctx=${ctx} />` : tab === "regras" ? html`<${AbaRegras} ctx=${ctx} />` : tab === "robo" ? html`<${AbaRobo} ctx=${ctx} />`
      : tab === "horarios" ? html`<${AbaHorarios} ctx=${ctx} />` : tab === "ligacoes" ? html`<${AbaLigacoes} ctx=${ctx} />` : tab === "grupos" ? html`<${AbaGrupos} ctx=${ctx} />`
      : tab === "contatos" ? html`<${AbaContatos} ctx=${ctx} />` : tab === "lidas" ? html`<${AbaLidas} ctx=${ctx} aberto=${aberto} setAberto=${setAberto} />` : html`<${AbaConexao} ctx=${ctx} />`}
  </div>`;
}
