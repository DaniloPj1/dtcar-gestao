// Sistema › WhatsApp › Meu número — LINHA PESSOAL (v72, pedido do Danilo em 03/12/2026).
//
// O número pessoal dele, que ele também usa para o trabalho, monitorado pelo robô do tablet: ele cria aqui os GRUPOS DE
// CONTATOS e marca, em cada um, se o robô lê e se ele responde. Fora do expediente, o robô se apresenta como assistente,
// pega o assunto e avisa ele. Quem está fora dos grupos marcados não é lido nem guardado.
//
// As regras são as de js/zappessoal.js (as mesmas do v72 no banco): esta tela só mostra e grava.
import { html, useState, useEffect, useRef } from "../lib.js";
import { api } from "../api.js";
import { useApp, useQuadrosDobraveis } from "../ui.js";
import { AbasMensagens } from "./email.js";
import { fmtDataHora, fmtTel } from "../util.js";
import { cfgPessoal, grupoNovo, resumoPessoal, noExpediente, noSilencio, pausaValida, RESPOSTA_PADRAO, RESPOSTA_LIGACAO } from "../zappessoal.js";

const CMD_INSTALAR = "curl -fsSL https://raw.githubusercontent.com/DaniloPj1/dtcar-gestao/main/motor-zap/instalar_pessoal.sh -o instalar_pessoal.sh && bash instalar_pessoal.sh";
const SIT = { desligado: ["Desligado", "muted"], pareando: ["Pareando…", "info"], conectado: ["Vinculado", "ok"], erro: ["Com problema", "bad"] };
const FILA = { pendente: ["Na fila", "info"], enviando: ["Enviando", "info"], enviada: ["Enviada", "ok"], erro: ["Erro", "bad"], cancelada: ["Cancelada", "muted"] };
const DIAS = [[1, "seg"], [2, "ter"], [3, "qua"], [4, "qui"], [5, "sex"], [6, "sáb"], [7, "dom"]];
const seg = iso => iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000)) : null;
const haQuanto = iso => { const s = seg(iso); if (s === null) return "nunca"; if (s < 60) return "há " + s + " s"; if (s < 3600) return "há " + Math.round(s / 60) + " min"; return fmtDataHora(iso); };
const tel55 = d => (d.length === 10 || d.length === 11 ? "55" + d : d);
// o dia de Brasília: das 21h à meia-noite o dia em UTC já virou, e a contagem do dia aparecia zerada
const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

// ---------------------------------------------------------------------------------------------------------------
// 5. Contatos (v76): a agenda do WhatsApp, os clientes do cadastro e quem já escreveu, numa lista só, uma linha por pessoa.
// Cada pessoa pode ser posta num grupo e marcada "padrão do grupo", "sempre responde" ou "nunca responde".
// ---------------------------------------------------------------------------------------------------------------
const ORIGEM = { agenda: "Agenda", cliente: "Cliente", mensagem: "Escreveu", manual: "Adicionado" };
const POR_PAGINA = 50;
const RESPOSTAS = [["padrao", "Padrão do grupo"], ["sempre", "Sempre responde"], ["nunca", "Nunca responde"]];

function CartaoContatos({ cfg, grupos, temV76, fazendo, gravar, avisar, confirmar }) {
  const [lista, setLista] = useState(null), [busca, setBusca] = useState(""), [filtro, setFiltro] = useState("");
  const [pag, setPag] = useState(0), [erro, setErro] = useState(""), [salvando, setSalvando] = useState("");
  const [novoNome, setNovoNome] = useState(""), [novoTel, setNovoTel] = useState("");
  const tempo = useRef(null), seq = useRef(0);

  const ler = async (b = busca, f = filtro, p = pag) => {
    if (!temV76) return;
    const meu = ++seq.current;
    try { const r = await api.zapPessoal.contatos(b, f, POR_PAGINA, p * POR_PAGINA);
      if (meu !== seq.current) return;
      if (!r.itens.length && p > 0 && r.total > 0) { setPag(Math.ceil(r.total / POR_PAGINA) - 1); return; }   // a página sumiu (mudou de grupo com filtro)
      setLista(r); setErro(""); }
    catch (e) { if (meu === seq.current) setErro(e.message); }
  };
  useEffect(() => { ler(); }, [temV76, filtro, pag]);
  useEffect(() => () => clearTimeout(tempo.current), []);
  const digitou = v => { setBusca(v); setPag(0); clearTimeout(tempo.current); tempo.current = setTimeout(() => ler(v, filtro, 0), 350); };

  const salvar = async (ct, patch) => {
    const novo = { grupo_id: ct.grupo_id, resposta: ct.resposta, ...patch };
    if (!novo.grupo_id || novo.grupo_id === "-") novo.resposta = "padrao";   // sem grupo não há o que responder
    setSalvando(ct.chave); setErro("");
    try { await api.zapPessoal.contatoSalvar(ct.telefone, ct.nome, novo.grupo_id, novo.resposta); await ler(); }
    catch (e) { setErro(e.message); } finally { setSalvando(""); }
  };
  const adicionar = async () => {
    const tel = tel55(novoTel.replace(/\D/g, ""));
    if (!/^55\d{10,11}$/.test(tel)) { setErro("Número inválido. Use DDD + número (ex.: 27 99999-0000)."); return; }
    setSalvando("novo"); setErro("");
    try { await api.zapPessoal.contatoSalvar(tel, novoNome.trim(), "-", "padrao");
      setNovoNome(""); setNovoTel(""); avisar("Contato adicionado em Sem grupo: escolha o grupo na lista."); await ler(); }
    catch (e) { setErro(e.message); } finally { setSalvando(""); }
  };
  const limpar = async () => {
    if (!await confirmar({ titulo: "Apagar a agenda importada?", botao: "Apagar agenda",
      texto: "Somem do sistema os contatos que vieram da agenda do WhatsApp e que você não pôs em grupo nem marcou como sempre/nunca. Os que você classificou ficam." })) return;
    setSalvando("limpar"); setErro("");
    try { const n = await api.zapPessoal.limparAgenda(); avisar(n + " contato(s) da agenda apagado(s)."); setPag(0); await ler(busca, filtro, 0); }
    catch (e) { setErro(e.message); } finally { setSalvando(""); }
  };

  const total = lista ? lista.total : 0, paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  return html`<div class="card zp-contatos">
    <h3>5. Contatos</h3>
    <p class="sub">Sua agenda do WhatsApp, os clientes do cadastro e quem já escreveu para você, numa lista só. Ponha cada pessoa
      num grupo (é o grupo que diz se o robô <b>lê</b> e se <b>responde</b>) e, se quiser, abra uma exceção: <b>sempre
      responde</b> ou <b>nunca responde</b>. Quem fica em <b>Sem grupo</b> não é lido pelo robô.</p>
    ${!temV76 ? html`<div class="aviso">Falta rodar o <b>supabase/v76.sql</b> no Supabase para usar os contatos.</div>` : html`
    <label class="zp-chave"><input type="checkbox" checked=${!!cfg.sincronizar_contatos} disabled=${!!fazendo}
      onChange=${e => gravar({ sincronizar_contatos: e.target.checked },
        e.target.checked ? "Agenda ligada: ela chega em alguns minutos, depois que o robô se reconectar." : "Agenda desligada: nada novo sobe do tablet.", "agenda")} />
      <span>Puxar a <b>agenda do WhatsApp</b> do meu número (só nome e número, nunca mensagem)</span></label>
    <p class="sub">Com isso ligado, o nome e o número de <b>toda a sua agenda</b> ficam guardados no sistema — só o administrador
      vê — para você poder classificar. As <b>mensagens</b> de quem está em "Sem grupo" continuam <b>não saindo do tablet</b>.
      Desligando, nada novo sobe; use "Apagar a agenda importada" para limpar o que já subiu.</p>
    <div class="zp-ct-filtros">
      <input class="inp" type="search" placeholder="Buscar por nome ou número" value=${busca} aria-label="Buscar contato"
        onInput=${e => digitou(e.target.value)} />
      <select class="inp" value=${filtro} aria-label="Mostrar só um grupo" onChange=${e => { setFiltro(e.target.value); setPag(0); }}>
        <option value="">Todos os grupos</option>
        <option value="-">Sem grupo</option>
        ${grupos.map(g => html`<option value=${g.id} key=${g.id}>${g.nome}</option>`)}
      </select>
    </div>
    ${erro ? html`<div class="aviso aviso-erro">${erro}</div>` : null}
    ${!lista && !erro ? html`<p class="sub">Carregando…</p>` : null}
    ${lista && !lista.itens.length ? html`<p class="sub">Nenhum contato${busca || filtro ? " com esse filtro" : " ainda"}.${!busca && !filtro && !cfg.sincronizar_contatos ? " Ligue a agenda acima ou adicione um contato abaixo." : ""}</p>` : null}
    ${lista && lista.itens.length ? html`<div class="zp-ct-lista" role="list">
      <div class="zp-ct-lin zp-ct-cab" aria-hidden="true"><span>Contato</span><span>Origem</span><span>Grupo</span><span>Resposta do robô</span></div>
      ${lista.itens.map(ct => html`<div class="zp-ct-lin" role="listitem" key=${ct.chave}>
        <span class="zp-ct-nome"><b>${ct.nome || "Sem nome"}</b> <small>${fmtTel(ct.telefone.replace(/^55/, ""))}</small></span>
        <span class="zp-ct-origem">${ORIGEM[ct.origem] || ct.origem}</span>
        <select class="inp" aria-label=${"Grupo de " + (ct.nome || ct.telefone)} value=${ct.grupo_id || (ct.efetivo_id ? "auto" : "")}
          disabled=${!!fazendo || salvando === ct.chave}
          onChange=${e => { const v = e.target.value; if (v === "auto") return; salvar(ct, { grupo_id: v || null }); }}>
          ${ct.efetivo_id && !ct.grupo_id ? html`<option value="auto">${ct.efetivo_nome} (automático)</option>` : null}
          <option value=${ct.efetivo_id && !ct.grupo_id ? "-" : ""}>${ct.efetivo_id && !ct.grupo_id ? "Tirar do grupo (sem grupo)" : "Sem grupo"}</option>
          ${ct.grupo_id === "-" ? html`<option value="-">Sem grupo</option>` : null}
          ${grupos.map(g => html`<option value=${g.id} key=${g.id}>${g.nome}</option>`)}
        </select>
        <select class="inp" aria-label=${"Resposta do robô para " + (ct.nome || ct.telefone)} value=${ct.resposta}
          disabled=${!!fazendo || salvando === ct.chave || ((!ct.grupo_id || ct.grupo_id === "-") && !ct.efetivo_id && ct.resposta === "padrao")}
          onChange=${e => salvar(ct, { resposta: e.target.value })}>
          ${RESPOSTAS.map(([v, t]) => html`<option value=${v} key=${v}>${t}</option>`)}
        </select>
      </div>`)}
    </div>
    <div class="zp-ct-pag">
      <button type="button" class="btn" disabled=${pag <= 0} onClick=${() => setPag(pag - 1)}>‹ Anteriores</button>
      <span>${total} contato(s) · página ${pag + 1} de ${paginas}</span>
      <button type="button" class="btn" disabled=${pag + 1 >= paginas} onClick=${() => setPag(pag + 1)}>Próximos ›</button>
    </div>` : null}
    <div class="acoes zp-novo zp-ct-novo">
      <input class="inp" placeholder="Nome (opcional)" value=${novoNome} aria-label="Nome do contato novo" onInput=${e => setNovoNome(e.target.value)} />
      <input class="inp" placeholder="DDD + número" inputmode="tel" value=${novoTel} aria-label="Número do contato novo" onInput=${e => setNovoTel(e.target.value)} />
      <button type="button" class="btn btn-pri" disabled=${!!fazendo || salvando === "novo"} onClick=${adicionar}>+ Adicionar contato</button>
      <button type="button" class="btn btn-perigo" disabled=${!!fazendo || salvando === "limpar"} onClick=${limpar}>Apagar a agenda importada</button>
    </div>`}
  </div>`;
}

export function WhatsAppPessoal() {
  useQuadrosDobraveis("whatsapp-pessoal");
  const { avisar, confirmar } = useApp();
  const [st, setSt] = useState(null), [erro, setErro] = useState(""), [fazendo, setFazendo] = useState("");
  const [cfg, setCfg] = useState(null), [resumo, setResumo] = useState(null), [chave, setChave] = useState("");
  const [abrirMsgs, setAbrirMsgs] = useState(false), [conversa, setConversa] = useState(null), [nomeNovo, setNomeNovo] = useState("");
  const [temV73, setTemV73] = useState(true);   // até conferir, não assusta à toa
  const [temV74, setTemV74] = useState(true);
  const [temV76, setTemV76] = useState(true);
  const vivo = useRef(true), msgsRef = useRef(false);
  msgsRef.current = abrirMsgs;

  const lerSt = async () => { try { const s = await api.zapPessoal.situacao(); if (vivo.current) { setSt(s); setErro(""); } }
    catch (e) { if (vivo.current) setErro(e.message); } };
  const lerCfg = async () => { try { const c = await api.config(); if (vivo.current) setCfg(cfgPessoal(c)); } catch (e) { /* a tela segue */ } };
  // As conversas só são buscadas com o quadro ABERTO: mensagem do número pessoal dele não fica à vista de quem passa
  // na recepção, e fechado nada é lido do servidor.
  const lerResumo = async () => { if (!msgsRef.current) return;
    try { const r = await api.zapPessoal.resumo(); if (vivo.current) setResumo(r); } catch (e) { /* sem o v72 */ } };

  useEffect(() => {
    lerSt(); lerCfg();
    api.zapPessoal.temPausa().then(v => vivo.current && setTemV73(v)).catch(() => {});
    api.zapPessoal.temLigacao().then(v => vivo.current && setTemV74(v)).catch(() => {});
    api.zapPessoal.temContatos().then(v => vivo.current && setTemV76(v)).catch(() => {});
    const t = setInterval(() => { lerSt(); lerResumo(); }, 20000);
    return () => { vivo.current = false; clearInterval(t); };
  }, []);
  useEffect(() => { if (abrirMsgs) lerResumo(); else { setResumo(null); setConversa(null); } }, [abrirMsgs]);

  const gravar = async (patch, msg, qual) => {
    setFazendo(qual); setErro("");
    try {
      const atual = await api.config();
      const novo = { ...atual, zapPessoal: { ...cfgPessoal(atual), ...patch } };
      await api.salvarConfig(novo);
      setCfg(cfgPessoal(novo));
      if (msg) avisar(msg);
    } catch (e) { setErro(e.message); } finally { setFazendo(""); }
  };
  const acao = async (fn, msg, qual) => {
    setFazendo(qual); setErro("");
    try { const r = await fn(); await lerSt(); if (msg) avisar(msg); return r; }
    catch (e) { setErro(e.message); } finally { setFazendo(""); }
  };
  const copiar = async (txt, msg) => { try { await navigator.clipboard.writeText(txt); avisar(msg); }
    catch (e) { setErro("Não deu para copiar. Selecione o texto e copie à mão."); } };

  const c = cfg || cfgPessoal({});
  const [rot, cor] = SIT[(st && st.situacao) || "desligado"] || SIT.desligado;
  const info = (st && st.motor_info) || null;
  const roboVivo = !!(st && st.motor_visto && seg(st.motor_visto) < 180);
  const temV72 = !!st && !erro.includes("v72");
  const grupos = c.grupos || [];

  const trocarGrupo = (i, patch) => {
    const novos = grupos.map((g, j) => (j === i ? { ...g, ...patch } : g));
    gravar({ grupos: novos }, "", "grupo" + i);
  };
  const salvarNumeros = (i, texto) => {
    // um número por linha, por vírgula ou por ponto e vírgula; dentro de cada um, só os dígitos valem
    // (escrito "(27) 99999-0000" ou "27999990000" dá no mesmo)
    const lista = texto.split(/[,;\n]+/).map(x => x.replace(/\D/g, "")).filter(Boolean).map(tel55);
    const ruim = lista.find(d => !/^55\d{10,11}$/.test(d));
    if (ruim) { setErro("Número inválido: " + ruim + ". Use DDD + número (ex.: 27 99999-0000)."); return; }
    setErro(""); trocarGrupo(i, { numeros: [...new Set(lista)] });
  };
  const novoGrupo = async () => {
    const nome = (nomeNovo || "").trim();
    if (!nome) { setErro("Escreva o nome do grupo (ex.: Clientes, Fornecedores, Parceiros)."); return; }
    setNomeNovo("");
    await gravar({ grupos: [...grupos, { ...grupoNovo(nome) }] }, "Grupo criado.", "novo-grupo");
  };
  const apagarGrupo = async i => {
    if (!await confirmar({ titulo: `Apagar o grupo "${grupos[i].nome}"?`, botao: "Apagar grupo",
      texto: "Os contatos dele deixam de ser lidos e de receber resposta. As mensagens já guardadas somem em até 30 dias." })) return;
    await gravar({ grupos: grupos.filter((_, j) => j !== i) }, "Grupo apagado.", "apagar" + i);
  };

  return html`<div class="tela">
    <${AbasMensagens} ativa="meu-numero" />

    <div class="card">
      <h3>Meu número no robô</h3>
      <p class="sub">O seu número pessoal, que você também usa para o trabalho, entra no robô do tablet para <b>monitorar as
        mensagens que você recebe</b>. Você diz aqui quais contatos são de trabalho; o robô lê só esses, avisa você e, fora do
        expediente, responde se apresentando como assistente. O WhatsApp continua no seu celular: aqui ele entra como
        aparelho conectado, igual ao WhatsApp Web.</p>
      <div class="aviso">Conexão <b>não oficial</b>: o WhatsApp pode bloquear um número se perceber uso automático — e aqui o
        número exposto é o <b>seu</b>. Por isso o robô nunca começa conversa, só responde quem escreveu para você, uma vez por
        contato e com intervalo entre as respostas.</div>
      <div class="aviso">Contato que não estiver num grupo marcado para ler <b>não é guardado</b> e nem sai do tablet: conversa
        de família fica fora do sistema. O número da oficina e o seu próprio número nunca são lidos nem respondidos.</div>
      ${!st && !erro ? html`<p class="sub">Carregando…</p>` : null}
      ${st ? html`<ul class="res-lista">
        <li>Meu número: <span class=${"pill p-" + cor}>${rot}</span> · robô no tablet <span class=${"pill p-" + (roboVivo ? "ok" : "bad")}>${roboVivo ? "funcionando" : "sem sinal"}</span></li>
        <li>Número vinculado: <b>${st.numero ? fmtTel(st.numero) : "—"}</b></li>
        <li>Agora: ${noExpediente({ zapPessoal: c }) ? "dentro do expediente" : "fora do expediente"}${noSilencio({ zapPessoal: c }) ? " · silêncio da madrugada" : ""}</li>
        <li>O robô: ${resumoPessoal({ zapPessoal: c })}</li>
        <li>Respostas automáticas hoje: <b>${st.respostas_data === hojeBR() ? (st.respostas_dia || 0) : 0}</b> de ${c.por_dia}</li>
        <li>Último aviso: ${st.detalhe || "—"}</li>
      </ul>` : null}
      ${!st || temV72 ? null : html`<div class="aviso aviso-erro" role="alert">Falta rodar o <b>supabase/v72.sql</b> no Supabase.
        Até lá o robô não lê nem responde nada — os grupos que você montar aqui ficam guardados e passam a valer depois.</div>`}
      ${erro && temV72 ? html`<div class="aviso" role="alert">${erro}</div>` : null}
    </div>

    <div class="card">
      <h3>1. Ligar e desligar</h3>
      <p class="sub">Enquanto o robô está desligado, nada do seu número é lido, guardado ou respondido.</p>
      <label class="zp-chave"><input type="checkbox" checked=${c.ligado} disabled=${!!fazendo}
        onChange=${e => gravar({ ligado: e.target.checked }, e.target.checked ? "Robô ligado." : "Robô desligado.", "ligado")} />
        <span><b>Ligar o robô do meu número</b> — ler e guardar as mensagens dos contatos de trabalho</span></label>
      <label class="zp-chave"><input type="checkbox" checked=${c.avisar} disabled=${!!fazendo}
        onChange=${e => gravar({ avisar: e.target.checked }, "", "avisar")} />
        <span>Me avisar pelo WhatsApp da oficina quando chegar mensagem de trabalho</span></label>
      <label class="zp-chave"><input type="checkbox" checked=${c.responder} disabled=${!!fazendo}
        onChange=${e => gravar({ responder: e.target.checked }, e.target.checked ? "Resposta automática ligada." : "Resposta automática desligada.", "responder")} />
        <span><b>Deixar o robô responder</b> com as respostas gravadas dos grupos</span></label>
      <label class="zp-chave"><input type="checkbox" checked=${c.so_fora_horario} disabled=${!!fazendo || !c.responder}
        onChange=${e => gravar({ so_fora_horario: e.target.checked }, "", "sofora")} />
        <span>Responder <b>só fora do expediente</b> (dentro do horário quem responde é você)</span></label>
      <label class="zp-campo">Avisar mensagem sem resposta depois de
        <input class="inp inp-num" type="number" min="1" max="48" value=${c.sem_resposta_h} disabled=${!!fazendo}
          onChange=${e => gravar({ sem_resposta_h: Number(e.target.value) }, "", "semresp")} /> horas</label>
      <label class="zp-campo">Não responder o mesmo contato por
        <input class="inp inp-num" type="number" min="1" max="72" value=${c.espera_resposta_h} disabled=${!!fazendo}
          onChange=${e => gravar({ espera_resposta_h: Number(e.target.value) }, "", "espera")} /> horas</label>
      <label class="zp-campo">No máximo
        <input class="inp inp-num" type="number" min="1" max="200" value=${c.por_dia} disabled=${!!fazendo}
          onChange=${e => gravar({ por_dia: Number(e.target.value) }, "", "pordia")} /> respostas automáticas por dia</label>
    </div>

    <div class="card">
      <h3>2. Expediente e silêncio</h3>
      <p class="sub">Fora do expediente é quando o robô responde no seu lugar. No silêncio da madrugada ele não responde nem avisa.</p>
      <div class="zp-dias">${DIAS.map(([n, nome]) => html`<label key=${n}><input type="checkbox" checked=${(c.horario.dias || []).includes(n)}
        disabled=${!!fazendo} onChange=${e => {
          const dias = e.target.checked ? [...new Set([...(c.horario.dias || []), n])].sort() : (c.horario.dias || []).filter(d => d !== n);
          gravar({ horario: { ...c.horario, dias } }, "", "dias");
        }} /> ${nome}</label>`)}</div>
      <div class="zp-horas">
        <label>Das <input class="inp inp-hora" type="time" value=${c.horario.inicio} disabled=${!!fazendo}
          onChange=${e => gravar({ horario: { ...c.horario, inicio: e.target.value } }, "", "hini") } /></label>
        <label>às <input class="inp inp-hora" type="time" value=${c.horario.fim} disabled=${!!fazendo}
          onChange=${e => gravar({ horario: { ...c.horario, fim: e.target.value } }, "", "hfim") } /></label>
        <label>sábado até <input class="inp inp-hora" type="time" value=${c.horario.sabado_fim} disabled=${!!fazendo}
          onChange=${e => gravar({ horario: { ...c.horario, sabado_fim: e.target.value } }, "", "hsab") } /></label>
      </div>
      <div class="zp-horas zp-pausa">
        <label>Pausa do almoço: das <input class="inp inp-hora" type="time" value=${(c.horario.pausa || {}).de || ""} disabled=${!!fazendo}
          onChange=${e => gravar({ horario: { ...c.horario, pausa: { de: e.target.value, ate: (c.horario.pausa || {}).ate || "" } } }, "", "pde") } /></label>
        <label>às <input class="inp inp-hora" type="time" value=${(c.horario.pausa || {}).ate || ""} disabled=${!!fazendo}
          onChange=${e => gravar({ horario: { ...c.horario, pausa: { de: (c.horario.pausa || {}).de || "", ate: e.target.value } } }, "", "pate") } /></label>
        ${c.horario.pausa ? html`<button type="button" class="btn" disabled=${!!fazendo}
          onClick=${() => gravar({ horario: { ...c.horario, pausa: null } }, "Pausa do almoço retirada.", "psem")}>Tirar a pausa</button>` : null}
      </div>
      <p class="sub">Na pausa a oficina está fechada, então para o robô é <b>fora do expediente</b>: é quando ele responde, porque não tem ninguém
        aí para responder. Em branco, o expediente é uma faixa só, das ${c.horario.inicio} às ${c.horario.fim}.
        ${c.horario.pausa && c.horario.pausa.de && c.horario.pausa.ate && !pausaValida(c.horario.pausa)
          ? html` <b>Essa pausa não vale: o fim tem de ser depois do começo, no mesmo dia.</b>` : null}
        ${!temV73 ? html` <b>Para a pausa valer, falta rodar o supabase/v73.sql.</b>` : null}</p>
      <div class="zp-horas">
        <label>Silêncio das <input class="inp inp-hora" type="time" value=${c.silencio.de} disabled=${!!fazendo}
          onChange=${e => gravar({ silencio: { ...c.silencio, de: e.target.value } }, "", "sde") } /></label>
        <label>às <input class="inp inp-hora" type="time" value=${c.silencio.ate} disabled=${!!fazendo}
          onChange=${e => gravar({ silencio: { ...c.silencio, ate: e.target.value } }, "", "sate") } /></label>
      </div>
    </div>

    <div class="card zp-ligacoes">
      <h3>3. Ligações não atendidas</h3>
      <p class="sub">Ligação pelo WhatsApp que tocou e você não atendeu: o assistente responde <b>por escrito</b> para a pessoa
        (o texto abaixo). Valem a chave geral "Deixar o robô responder" do quadro 1 e os mesmos grupos: só contato de grupo
        marcado para ler e responder, uma resposta por contato a cada ${c.espera_resposta_h} h, nunca no silêncio da madrugada.</p>
      <label class="zp-chave"><input type="checkbox" checked=${c.ligacao.responder} disabled=${!!fazendo}
        onChange=${e => gravar({ ligacao: { ...c.ligacao, responder: e.target.checked } },
          e.target.checked ? "Resposta a ligação ligada." : "Resposta a ligação desligada.", "ligresp")} />
        <span><b>Responder ligação perdida</b> (tocou e ninguém atendeu)</span></label>
      <label class="zp-campo">Quando:
        <select class="inp" disabled=${!!fazendo || !c.ligacao.responder} value=${c.ligacao.so_fora_horario ? "fora" : "sempre"}
          onChange=${e => gravar({ ligacao: { ...c.ligacao, so_fora_horario: e.target.value === "fora" } }, "", "ligqdo")}>
          <option value="sempre">em qualquer horário (quem ligou está acordado; só a madrugada segura)</option>
          <option value="fora">só fora do expediente, como as mensagens</option>
        </select></label>
      <label class="zp-chave"><input type="checkbox" checked=${c.ligacao.recusada} disabled=${!!fazendo || !c.ligacao.responder}
        onChange=${e => gravar({ ligacao: { ...c.ligacao, recusada: e.target.checked } }, "", "ligrec")} />
        <span>Responder também a ligação que eu <b>recusei</b>, se eu não falar com a pessoa em
        <input class="inp inp-num" type="number" min="1" max="30" value=${c.ligacao.recusada_min}
          disabled=${!!fazendo || !c.ligacao.responder || !c.ligacao.recusada}
          onClick=${e => e.preventDefault()}
          onChange=${e => gravar({ ligacao: { ...c.ligacao, recusada_min: Math.max(1, Math.min(30, Number(e.target.value) || 2)) } }, "", "ligmin")} />
        minutos (mensagem ou reação sua cancela a resposta)</span></label>
      <label class="zp-campo zp-ligtexto">Texto da resposta à ligação
        <textarea class="inp" rows="4" maxlength="1200" placeholder=${RESPOSTA_LIGACAO} disabled=${!!fazendo}
          value=${c.ligacao.texto}
          onChange=${e => gravar({ ligacao: { ...c.ligacao, texto: e.target.value.slice(0, 1200) } }, "Texto da ligação salvo.", "ligtxt")} /></label>
      <p class="sub">Em branco, vale o texto padrão acima (aparece acinzentado). Ligação de quem não está em grupo nenhum
        — família, por exemplo — não é registrada e não recebe nada.
        ${!temV74 ? html` <b>Para a resposta a ligação valer, falta rodar o supabase/v74.sql e publicar a motor-v3.12.</b>` : null}</p>
    </div>

    <div class="card">
      <h3>4. Grupos de contatos</h3>
      <p class="sub">É aqui que você separa trabalho de pessoal. Em cada grupo você diz se o robô <b>lê</b> (guarda e avisa) e
        se ele <b>responde</b>, e escreve a resposta gravada que vai para esses contatos fora do expediente. Quem não está em
        nenhum grupo marcado para ler fica totalmente de fora.</p>
      <p class="sub">Vale o <b>primeiro grupo da lista</b> em que o contato cair. Se um cliente do cadastro também estiver num
        grupo que você não quer ler, ponha esse grupo antes (apague e crie de novo na ordem que quiser).</p>
      ${!grupos.length ? html`<div class="aviso">Nenhum grupo criado: o robô não lê ninguém. Crie o primeiro, por exemplo
        "Clientes", e marque <b>todos os clientes do sistema</b> para ele reconhecer quem já está no cadastro.</div>` : null}
      ${grupos.map((g, i) => html`<div class="zp-grupo" key=${g.id || i}>
        <div class="zp-grupo-topo">
          <input class="inp zp-nome" value=${g.nome} aria-label="Nome do grupo" disabled=${!!fazendo}
            onChange=${e => trocarGrupo(i, { nome: e.target.value.slice(0, 40) })} />
          <button type="button" class="btn btn-perigo" disabled=${!!fazendo} onClick=${() => apagarGrupo(i)}>Apagar grupo</button>
        </div>
        <label class="zp-chave"><input type="checkbox" checked=${g.ler !== false} disabled=${!!fazendo}
          onChange=${e => trocarGrupo(i, { ler: e.target.checked })} /> <span>O robô <b>lê</b> estes contatos (guarda 30 dias e me avisa)</span></label>
        <label class="zp-chave"><input type="checkbox" checked=${!!g.responder} disabled=${!!fazendo || g.ler === false}
          onChange=${e => trocarGrupo(i, { responder: e.target.checked })} /> <span>O robô <b>responde</b> estes contatos</span></label>
        <label class="zp-chave"><input type="checkbox" checked=${!!g.clientes} disabled=${!!fazendo}
          onChange=${e => trocarGrupo(i, { clientes: e.target.checked })} /> <span>Entram também <b>todos os clientes do sistema</b> (pelo telefone do cadastro)</span></label>
        <label class="zp-campo zp-bloco">Números deste grupo (um por linha ou separados por vírgula)
          <textarea class="inp" rows="2" disabled=${!!fazendo}
            value=${(g.numeros || []).map(n => fmtTel(n.replace(/^55/, ""))).join(", ")}
            onBlur=${e => salvarNumeros(i, e.target.value)} /></label>
        <label class="zp-campo zp-bloco">Resposta gravada deste grupo
          <textarea class="inp" rows="4" disabled=${!!fazendo || !g.responder} placeholder=${RESPOSTA_PADRAO}
            value=${g.resposta || ""} onBlur=${e => trocarGrupo(i, { resposta: e.target.value.slice(0, 1200) })} /></label>
        <p class="sub">Em branco, vai o texto de exemplo acima. Escreva sempre dizendo que é o assistente: quem recebe precisa
          saber que não é você.</p>
      </div>`)}
      <div class="acoes zp-novo">
        <input class="inp" placeholder="Nome do grupo novo (ex.: Clientes)" value=${nomeNovo} disabled=${!!fazendo}
          aria-label="Nome do grupo novo" onInput=${e => setNomeNovo(e.target.value)} />
        <button type="button" class="btn btn-pri" disabled=${!!fazendo} onClick=${novoGrupo}>+ Criar grupo</button>
      </div>
    </div>

    <${CartaoContatos} cfg=${c} grupos=${grupos} temV76=${temV76} fazendo=${fazendo} gravar=${gravar} avisar=${avisar} confirmar=${confirmar} />

    <div class="card">
      <h3>6. Vincular o meu número</h3>
      ${!temV72 ? html`<div class="aviso">Falta rodar o supabase/v72.sql no Supabase.</div>` : null}
      ${st && st.situacao === "conectado" ? html`<p class="sub">Seu número está vinculado. Para tirar o robô do seu WhatsApp,
          desconecte aqui (a sessão é apagada) ou retire o aparelho em WhatsApp › Aparelhos conectados, no seu celular.</p>
        <div class="acoes"><button type="button" class="btn btn-perigo" disabled=${!!fazendo}
          onClick=${async () => { if (await confirmar({ titulo: "Desconectar o seu número?", botao: "Desconectar",
            texto: "O robô para de ler e de responder as suas mensagens. Para voltar, é preciso ler o QR Code outra vez." }))
            acao(() => api.zapPessoal.pedir("desconectar"), "Pedido enviado ao tablet.", "desconectar"); }}>Desconectar o meu número</button></div>`
      : st && st.situacao === "pareando" ? html`<p>No <b>seu</b> celular, abra <b>WhatsApp › Aparelhos conectados › Conectar
          aparelho</b> e aponte a câmera para o QR Code abaixo.</p>
        ${st.qr_svg ? html`<img class="qr-pareamento qr-pessoal" alt="QR Code para vincular o seu número" src=${"data:image/svg+xml;charset=utf-8," + encodeURIComponent(st.qr_svg)} />`
          : html`<p class="sub">${roboVivo ? "Gerando o QR Code…" : "Esperando o robô do tablet responder. Confira se o tablet está ligado e com internet."}</p>`}
        <p class="sub">O QR Code muda sozinho a cada 20–60 segundos; a tela acompanha. Esta tela avisa quando o celular terminar.</p>`
      : html`<p class="sub">O robô do tablet mostra aqui um QR Code para você ler com o <b>seu</b> celular. Nada é enviado a
          ninguém nesse momento.</p>
        <div class="acoes"><button type="button" class="btn btn-pri" disabled=${!!fazendo || !roboVivo}
          onClick=${() => acao(() => api.zapPessoal.pedir("parear"), "Pedido enviado: o QR Code aparece aqui em alguns segundos.", "parear")}>
          ${fazendo === "parear" ? "Pedindo…" : "Vincular o meu número"}</button></div>
        ${!roboVivo ? html`<p class="sub">O robô do tablet está sem sinal. Instale ou ligue o robô (quadro 6) antes de vincular.</p>` : null}`}
    </div>

    <div class="card">
      <h3>7. Robô no tablet</h3>
      <p class="sub">É um segundo programa no mesmo tablet do WhatsApp da oficina, com chave e sessão próprias. O motor da
        oficina não muda e não para por causa dele.</p>
      ${st ? html`<ul class="res-lista">
        <li>Robô: <span class=${"pill p-" + (roboVivo ? "ok" : "bad")}>${roboVivo ? "funcionando" : "sem sinal"}</span> · último sinal ${haQuanto(st.motor_visto)}</li>
        ${info ? html`<li>Aparelho: <b>${info.aparelho || "—"}</b> · versão ${info.versao || "?"}</li>
          <li>Mensagens recebidas desde que ligou: <b>${info.recebidas || 0}</b> · guardadas <b>${info.guardadas || 0}</b> · fora do filtro <b>${info.fora_do_filtro || 0}</b></li>
          <li>Respostas enviadas: <b>${info.enviadas || 0}</b></li>` : null}
        <li>Chave do robô: ${st.motor_chave_em ? "gerada em " + fmtDataHora(st.motor_chave_em) : "nenhuma"}</li>
        ${st.pedido ? html`<li><span class="pill p-info">Pedido "${st.pedido}" aguardando o robô</span></li>` : null}
      </ul>` : null}
      ${chave ? html`<div class="aviso chave-motor">
          <p><b>Chave nova do robô — aparece só agora.</b> Cole no tablet quando a instalação pedir. Não mande por WhatsApp.</p>
          <input class="inp" readonly value=${chave} onFocus=${e => e.target.select()} aria-label="Chave do robô" />
          <div class="acoes"><button type="button" class="btn btn-pri" onClick=${() => copiar(chave, "Chave copiada.")}>Copiar chave</button>
            <button type="button" class="btn" onClick=${() => setChave("")}>Pronto, já colei</button></div>
        </div>` : null}
      <details class="motor-instalar">
        <summary>Como instalar no tablet (uns 5 minutos)</summary>
        <ol>
          <li>Toque em <b>Gerar chave do robô</b> e em <b>Copiar chave</b>.</li>
          <li>No tablet, abra o <b>Termux</b> (o mesmo do WhatsApp da oficina), cole o comando abaixo e toque Enter.</li>
          <li>Quando pedir, cole a chave. O robô liga sozinho quando o tablet reinicia.</li>
          <li>Volte aqui e toque em <b>Vincular o meu número</b> para ler o QR Code com o seu celular.</li>
        </ol>
        <input class="inp" readonly value=${CMD_INSTALAR} onFocus=${e => e.target.select()} aria-label="Comando de instalação" />
        <div class="acoes"><button type="button" class="btn" onClick=${() => copiar(CMD_INSTALAR, "Comando copiado. Cole no Termux.")}>Copiar comando</button></div>
        <p class="sub">Ver o robô trabalhando: <code>tail -f ~/dtcar-pessoal.log</code>. Parar só ele: <code>bash ~/dtcar-gestao/motor-zap/parar_pessoal.sh</code>.</p>
      </details>
      <div class="acoes">
        <button type="button" class="btn btn-pri" disabled=${!!fazendo} onClick=${async () => {
          const k = await acao(() => api.zapPessoal.novaChave(), "", "chave"); if (k) setChave(k); }}>
          ${fazendo === "chave" ? "Gerando…" : st && st.motor_chave_em ? "Gerar nova chave" : "Gerar chave do robô"}</button>
        ${st && st.motor_chave_em ? html`<button type="button" class="btn btn-perigo" disabled=${!!fazendo}
          onClick=${async () => { if (await confirmar({ titulo: "Revogar a chave do robô?", botao: "Revogar",
            texto: "O robô do tablet para na hora. Para voltar, gere outra chave e rode a instalação de novo." }))
            acao(() => api.zapPessoal.revogar(), "Chave revogada.", "revogar"); }}>Revogar chave</button>` : null}
      </div>
    </div>

    <div class="card">
      <h3>8. Mensagens do meu número</h3>
      <p class="sub">Só os contatos dos grupos marcados para ler, guardados por 30 dias. Fica fechado por padrão: assim a sua
        conversa não aparece para quem passa na recepção, e nada é buscado do servidor enquanto estiver fechado.</p>
      <div class="acoes"><button type="button" class="btn" onClick=${() => setAbrirMsgs(!abrirMsgs)}>
        ${abrirMsgs ? "Esconder as mensagens" : "Mostrar as mensagens"}</button></div>
      ${!abrirMsgs ? null : !resumo ? html`<p class="sub">Carregando…</p>` : html`
        ${(resumo.sem_resposta || []).length ? html`<div class="aviso aviso-erro" role="alert">
          <p><b>Sem resposta há mais de ${c.sem_resposta_h} h:</b></p>
          <ul class="res-lista">${resumo.sem_resposta.map(x => html`<li key=${x.chave_tel}>
            ${x.nome || fmtTel(x.telefone)} · última mensagem ${haQuanto(x.ultima)}</li>`)}</ul></div>` : null}
        <ul class="res-lista zp-conversas">${(resumo.conversas || []).map(x => html`<li key=${x.chave_tel}>
          <button type="button" class="btn-link" onClick=${async () => {
            try { setConversa({ tel: x.telefone, nome: x.nome, msgs: await api.zapPessoal.mensagensDe(x.telefone) }); }
            catch (e) { setErro(e.message); } }}>
            <b>${x.nome || fmtTel(x.telefone)}</b></button>
          ${x.grupo ? html` <span class="pill p-muted">${x.grupo}</span>` : null}
          · ${x.quantas} mensagem${x.quantas > 1 ? "s" : ""} · ${haQuanto(x.ultima)}
          <span class="sub"> ${x.de_mim ? "você: " : ""}${(x.texto || "").slice(0, 80)}</span></li>`)}</ul>
        ${!(resumo.conversas || []).length ? html`<p class="sub">Nada guardado ainda.</p>` : null}
        ${conversa ? html`<div class="zp-conversa">
          <h4>${conversa.nome || fmtTel(conversa.tel)}</h4>
          <ul class="res-lista">${(conversa.msgs || []).map(m => html`<li key=${m.id} class=${m.de_mim ? "zp-minha" : ""}>
            <b>${m.de_mim ? "Você" : (m.nome || "Contato")}</b> · ${fmtDataHora(m.em)}<br />${m.texto}
            ${m.resposta_fila_id ? html` <span class="pill p-info">o assistente respondeu</span>` : null}</li>`)}</ul>
          <div class="acoes"><button type="button" class="btn" onClick=${() => setConversa(null)}>Fechar</button></div>
        </div>` : null}
        ${(resumo.fila || []).length ? html`<h4>Respostas automáticas</h4>
          <ul class="res-lista">${resumo.fila.map(f => html`<li key=${f.id}>
            <span class=${"pill p-" + (FILA[f.situacao] || FILA.pendente)[1]}>${(FILA[f.situacao] || FILA.pendente)[0]}</span>
            ${fmtTel(f.telefone)} · ${fmtDataHora(f.em)}${f.erro ? " · " + f.erro : ""}</li>`)}</ul>` : null}`}
    </div>
  </div>`;
}
