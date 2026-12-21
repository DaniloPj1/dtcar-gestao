// Abas de configuração da Central do meu número: Resumo, Regras, Robô, Horários, Ligações, Grupos, Contatos, Lidas, Conexão.
// Tudo é real: lê e grava a configuração (config.dados.zapPessoal) e as funções do v72–v78. As regras do robô ficam
// em js/zappessoal.js (cópia das do banco).
import { html, useState, useEffect, useRef } from "../lib.js";
import { api } from "../api.js";
import { fmtTel, fmtDataHora } from "../util.js";
import { grupoNovo, regraLimpa, expandirTexto, efeitoContato, REGRA_EVENTOS, REGRA_QUANDO, REGRA_ACOES, REGRA_COLETA,
  RESPOSTA_PADRAO, RESPOSTA_LIGACAO } from "../zappessoal.js";
import { Chave, LinhaChave, Ficha, Texto, Numero, Hora } from "./central_ui.js";

const CMD_INSTALAR = "curl -fsSL https://raw.githubusercontent.com/DaniloPj1/dtcar-gestao/main/motor-zap/instalar_pessoal.sh -o instalar_pessoal.sh && bash instalar_pessoal.sh";
const DIAS = [[1, "Seg"], [2, "Ter"], [3, "Qua"], [4, "Qui"], [5, "Sex"], [6, "Sáb"], [7, "Dom"]];
const tel55 = d => (d.length === 10 || d.length === 11 ? "55" + d : d);
const seg = iso => iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000)) : null;
const haQuanto = iso => { const s = seg(iso); if (s === null) return "nunca"; if (s < 60) return "há " + s + " s"; if (s < 3600) return "há " + Math.round(s / 60) + " min"; return fmtDataHora(iso); };
const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const dataHoraCurta = iso => { const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
  const hh = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  return (dia === new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }) ? "hoje " : dia + " ") + hh; };

const Aviso = ({ children, erro }) => html`<div class=${"aviso" + (erro ? " aviso-erro" : "")} role=${erro ? "alert" : undefined}><p>${children}</p></div>`;
export const AvisoSemV78 = () => html`<${Aviso} erro=${true}>Falta rodar o <b>supabase/v78.sql</b> no Supabase. Até lá o que é novo nesta tela (regras, PARAR, áudio, PIN, ficha do contato) fica desligado; o resto continua funcionando como antes.<//>`;

/** Indicadores do topo (rótulo pequeno, valor grande). */
const Indicadores = ({ itens }) => html`<div class="ce-ind">${itens.map(i => html`<div key=${i.rot}><small>${i.rot}</small><strong class=${i.cls || ""}>${i.val}</strong><em>${i.sub}</em></div>`)}</div>`;

// ---------------------------------------------------------------------------------------------------------------
export function AbaResumo({ ctx }) {
  const { c, st, gravar, fazendo, temCentral, resumoN } = ctx;
  const conectado = !!st && st.situacao === "conectado";
  const hoje = st && st.respostas_data === hojeBR() ? (st.respostas_dia || 0) : 0;
  return html`<${Indicadores} itens=${[
    { rot: "Robô", val: c.ligado ? "Ligado" : "Desligado", cls: c.ligado ? "ok" : "bad", sub: conectado ? "número conectado" : "número desconectado" },
    { rot: "Respostas hoje", val: hoje + " de " + c.por_dia, sub: "teto por dia" },
    { rot: "Sem resposta há +" + c.sem_resposta_h + " h", val: resumoN ? String(resumoN.sem_resposta) : "—", cls: resumoN && resumoN.sem_resposta ? "bad" : "ok", sub: "ver na aba Lidas" },
    { rot: "Ligações respondidas", val: resumoN && resumoN.ligacoes_7d !== undefined ? String(resumoN.ligacoes_7d) : "—", sub: "últimos 7 dias" }]} />
    <div class="card"><h2>Chaves principais</h2>
      <${LinhaChave} titulo="Ligar o robô do meu número" desc="Ler e guardar as mensagens dos contatos de trabalho." on=${c.ligado} off=${!!fazendo}
        onChange=${() => gravar({ ligado: !c.ligado }, c.ligado ? "Robô desligado." : "Robô ligado.", "ligado")} />
      <${LinhaChave} titulo="Deixar o robô responder" desc="Com as respostas gravadas de cada grupo." on=${c.responder} off=${!!fazendo}
        onChange=${() => gravar({ responder: !c.responder }, c.responder ? "Resposta automática desligada." : "Resposta automática ligada.", "responder")} />
    </div>
    ${!temCentral ? html`<${AvisoSemV78} />` : null}`;
}

// ---------------------------------------------------------------------------------------------------------------
const novaId = () => "r" + Date.now().toString(36) + Math.floor(Math.random() * 99);
const BASE_REGRA = { on: true, evento: "mensagem", grupo: "*", quando: "qualquer", de: "", ate: "", palavras: "", acao: "responder", texto: "", col: ["placa", "problema"], atraso: 0, espera: 12 };

export function AbaRegras({ ctx }) {
  const { c, gravar, fazendo, temCentral, confirmar } = ctx;
  const [aberta, setAberta] = useState("");
  const regras = c.regras;
  const nomeGr = id => id === "*" ? "qualquer grupo" : ((c.grupos.find(g => g.id === id) || {}).nome || "grupo apagado");
  const salvar = (novas, msg) => gravar({ regras: novas }, msg || "", "regras");
  const mut = (i, patch) => salvar(regras.map((r, j) => (j === i ? regraLimpa({ ...r, ...patch }) : r)));
  const add = o => () => { const id = novaId(); salvar([...regras, regraLimpa({ ...BASE_REGRA, id, ...o })], "Regra criada. Ela entra por último e vale quando você ligar."); setAberta(id); };
  const modelos = [
    ["Regra em branco", { nome: "Nova regra", texto: "{saudacao}, {nome}! " }],
    ["Responder fora do horário", { nome: "Fora do horário", quando: "fora", texto: "{saudacao}, {nome}! Sou o assistente do Danilo. Ele já vê a sua mensagem no próximo expediente." }],
    ["Palavra-chave → perguntar dados", { nome: "Pediu orçamento", palavras: "orçamento, preço, valor", acao: "coletar", col: ["placa", "problema", "intencao"], texto: "{saudacao}, {nome}! Para o orçamento, me diga a placa e o que o carro está apresentando." }],
    ["Ligação recusada", { nome: "Ligação recusada", evento: "recusada", texto: "Oi, {nome}! Não consegui atender. Me diga o assunto que eu retorno." }]];
  const mover = (i, d) => { const n = [...regras]; [n[i], n[i + d]] = [n[i + d], n[i]]; salvar(n); };
  return html`<fieldset class="ce-campos-todos" disabled=${!temCentral || !!fazendo}>
    ${!temCentral ? html`<${AvisoSemV78} />` : null}
    <div class="card"><h2>Programar o robô</h2>
      <p class="sub">Cada regra diz: quando chega algo, de quem, em que horário, e o que o robô faz no seu lugar. A primeira regra ligada que combinar é a que vale; se nenhuma combinar, vale o padrão do grupo. O silêncio da madrugada, o PARAR e o “robô desligado” continuam mandando sobre todas as regras.</p>
      <div class="ce-fichas">${modelos.map(([n, o]) => html`<button type="button" class="btn" key=${n} onClick=${add(o)}>+ ${n}</button>`)}</div>
    </div>
    ${!regras.length ? html`<p class="sub">Nenhuma regra ainda: vale só o padrão de cada grupo.</p>` : null}
    ${regras.map((r, i) => {
      const aberto = aberta === r.id;
      return html`<div class="card" key=${r.id}>
        <div class="ce-regra-topo"><span class="ce-st b">Regra ${i + 1}</span>
          <${Chave} on=${r.on} onChange=${() => mut(i, { on: !r.on })} ligada="Ligada" desligada="Desligada" rotulo=${"Regra " + (i + 1) + ": " + r.nome} />
          <b class="ce-regra-nome">${r.nome}</b>
          <button type="button" class="btn" disabled=${i === 0} onClick=${() => mover(i, -1)}>Subir</button>
          <button type="button" class="btn" disabled=${i === regras.length - 1} onClick=${() => mover(i, 1)}>Descer</button>
          <button type="button" class="btn" onClick=${() => setAberta(aberto ? "" : r.id)}>${aberto ? "Fechar" : "Editar"}</button></div>
        <p class="sub">Quando chegar ${REGRA_EVENTOS[r.evento].replace("Chegou mensagem", "MENSAGEM").replace("Ligação não atendida", "LIGAÇÃO PERDIDA").replace("Ligação recusada", "LIGAÇÃO RECUSADA")} de ${nomeGr(r.grupo)} · ${REGRA_QUANDO[r.quando].toLowerCase()}${r.evento === "mensagem" && r.palavras.trim() ? " · com “" + r.palavras.trim() + "”" : ""} → ${REGRA_ACOES[r.acao].toUpperCase()}.</p>
        ${aberto ? html`<div class="ce-col">
          <label class="ce-lbl">Nome da regra<${Texto} valor=${r.nome} max=${60} onGravar=${t => mut(i, { nome: t })} /></label>
          <div class="ce-lbl">Quando chegar<div class="ce-fichas">${Object.entries(REGRA_EVENTOS).map(([k, n]) => html`<${Ficha} key=${k} nome=${n} on=${r.evento === k} onClick=${() => mut(i, { evento: k })} />`)}</div></div>
          <div class="ce-lbl">De quem<div class="ce-fichas">${[["*", "Qualquer grupo"], ...c.grupos.map(g => [g.id, g.nome])].map(([k, n]) => html`<${Ficha} key=${k} nome=${n} on=${r.grupo === k} onClick=${() => mut(i, { grupo: k })} />`)}</div></div>
          <div class="ce-lbl">Em que horário<div class="ce-fichas">${Object.entries(REGRA_QUANDO).map(([k, n]) => html`<${Ficha} key=${k} nome=${k === "almoco" ? "Pausa do almoço" : n} on=${r.quando === k} onClick=${() => mut(i, { quando: k })} />`)}</div></div>
          ${r.quando === "custom" ? html`<div class="ce-campos"><label>Das<${Hora} valor=${r.de} onGravar=${t => mut(i, { de: t })} /></label><label>às<${Hora} valor=${r.ate} onGravar=${t => mut(i, { ate: t })} /></label></div>` : null}
          ${r.evento === "mensagem" ? html`<label class="ce-lbl">Só se a mensagem tiver uma destas palavras (separe por vírgula; vazio = qualquer mensagem)<${Texto} valor=${r.palavras} max=${300} onGravar=${t => mut(i, { palavras: t })} /></label>` : null}
          <div class="ce-lbl">Então o robô<div class="ce-fichas">${[["responder", "Responde com um texto"], ["coletar", "Responde e pergunta dados"], ["avisar", "Só me avisa"], ["ignorar", "Ignora"]].map(([k, n]) => html`<${Ficha} key=${k} nome=${n} on=${r.acao === k} onClick=${() => mut(i, { acao: k })} />`)}</div></div>
          ${r.acao === "responder" || r.acao === "coletar" ? html`<${TextoDaRegra} r=${r} onGravar=${patch => mut(i, patch)} />` : null}
          ${r.acao === "coletar" ? html`<div class="ce-lbl">O robô pergunta e grava<div class="ce-fichas">${Object.entries(REGRA_COLETA).map(([k, n]) => html`<${Ficha} key=${k} nome=${k === "intencao" ? "Orçamento ou agendar" : n} on=${r.col.includes(k)}
              onClick=${() => mut(i, { col: r.col.includes(k) ? r.col.filter(v => v !== k) : [...r.col, k] })} />`)}</div>
            <span class="sub">O que o contato responder vira um pedido pendente na Agenda, sem horário, e você recebe o aviso.</span></div>` : null}
          <div class="ce-fichas"><button type="button" class="btn" onClick=${() => { const o = { ...r, id: novaId(), nome: (r.nome + " (cópia)").slice(0, 60) }; const n = [...regras]; n.splice(i + 1, 0, regraLimpa(o)); salvar(n, "Regra duplicada."); }}>Duplicar regra</button>
            <button type="button" class="btn btn-perigo" onClick=${async () => { if (await confirmar({ titulo: "Apagar a regra “" + r.nome + "”?", botao: "Apagar regra", texto: "Ela deixa de valer na hora." })) salvar(regras.filter((_, j) => j !== i), "Regra apagada."); }}>Apagar regra</button></div>
        </div>` : null}
      </div>`; })}
  </fieldset>`;
}

function TextoDaRegra({ r, onGravar }) {
  const [vivo, setVivo] = useState(r.texto);
  useEffect(() => { setVivo(r.texto); }, [r.texto]);
  return html`<div class="ce-col">
    <label class="ce-lbl">O que ele escreve<${Texto} area=${true} valor=${r.texto} onVivo=${setVivo} onGravar=${t => onGravar({ texto: t })} /></label>
    <div class="ce-fichas">${["nome", "saudacao", "hora", "oficina"].map(v => html`<button type="button" class="ce-chip" key=${v}
      onClick=${() => onGravar({ texto: (r.texto + " {" + v + "}").slice(0, 1200) })}>Inserir {${v}}</button>`)}</div>
    <div class="ce-previa"><b>Prévia:</b> ${expandirTexto(vivo, "Marcos", new Date()) || "(texto vazio)"}</div>
    <div class="ce-campos">
      <label>Esperar antes de responder<span><${Numero} valor=${r.atraso} min=${0} max=${60} onGravar=${n => onGravar({ atraso: n })} /> minutos</span></label>
      <label>Não repetir para o mesmo contato por<span><${Numero} valor=${r.espera} min=${1} max=${72} onGravar=${n => onGravar({ espera: n })} /> horas</span></label>
    </div></div>`;
}

// ---------------------------------------------------------------------------------------------------------------
export function AbaRobo({ ctx }) {
  const { c, gravar, fazendo } = ctx;
  const num = (rot, suf, k, min, max) => html`<label>${rot}<span><${Numero} valor=${c[k]} min=${min} max=${max} onGravar=${n => gravar({ [k]: n }, "", k)} /> ${suf}</span></label>`;
  return html`<div class="card"><h2>Robô e respostas</h2>
      <${LinhaChave} titulo="Ligar o robô do meu número" desc="Ler e guardar as mensagens dos contatos de trabalho." on=${c.ligado} off=${!!fazendo} onChange=${() => gravar({ ligado: !c.ligado }, "", "ligado")} />
      <${LinhaChave} titulo="Me avisar pelo WhatsApp" desc="Aviso quando chegar mensagem de trabalho." on=${c.avisar} off=${!!fazendo} onChange=${() => gravar({ avisar: !c.avisar }, "", "avisar")} />
      <${LinhaChave} titulo="Deixar o robô responder" desc="Chave geral; cada grupo ainda decide." on=${c.responder} off=${!!fazendo} onChange=${() => gravar({ responder: !c.responder }, "", "responder")} />
      <${LinhaChave} titulo="Responder só fora do expediente" desc="Dentro do horário quem responde é você." on=${c.so_fora_horario} off=${!!fazendo || !c.responder} onChange=${() => gravar({ so_fora_horario: !c.so_fora_horario }, "", "sofora")} />
    </div>
    <div class="card"><h2>Limites</h2><div class="ce-campos">
      ${num("Avisar mensagem sem resposta depois de", "horas", "sem_resposta_h", 1, 48)}
      ${num("Não responder o mesmo contato por", "horas", "espera_resposta_h", 1, 72)}
      ${num("No máximo", "respostas automáticas por dia", "por_dia", 1, 200)}
      ${num("Ignorar mensagem mais velha que", "minutos", "idade_max_min", 5, 240)}
      ${num("Guardar as mensagens por", "dias", "guardar_dias", 1, 90)}
    </div><p class="sub">Passado o prazo, o sistema apaga as mensagens e os áudios. Os áudios também saem se passarem de cerca de 900 MB no total (os mais antigos primeiro).</p></div>`;
}

// ---------------------------------------------------------------------------------------------------------------
export function AbaHorarios({ ctx }) {
  const { c, gravar, fazendo, temPausa } = ctx;
  const h = c.horario, p = h.pausa || { de: "", ate: "" };
  const hora = (rot, valor, patch, qual) => html`<label>${rot}<${Hora} valor=${valor} disabled=${!!fazendo} onGravar=${t => gravar(patch(t), "", qual)} /></label>`;
  return html`<div class="card"><h2>Dias e expediente</h2>
      <div class="ce-fichas">${DIAS.map(([n, nome]) => html`<${Ficha} key=${n} nome=${nome} on=${(h.dias || []).includes(n)} off=${!!fazendo}
        onClick=${() => gravar({ horario: { ...h, dias: (h.dias || []).includes(n) ? h.dias.filter(d => d !== n) : [...h.dias, n].sort() } }, "", "dias")} />`)}</div>
      <div class="ce-campos">${hora("Expediente: das", h.inicio, t => ({ horario: { ...h, inicio: t } }), "hini")}${hora("às", h.fim, t => ({ horario: { ...h, fim: t } }), "hfim")}${hora("Sábado até", h.sabado_fim, t => ({ horario: { ...h, sabado_fim: t } }), "hsab")}</div>
    </div>
    <div class="card"><h2>Pausa do almoço</h2><p class="sub">Dentro da pausa a oficina está fechada: o robô trata como fora do expediente. Deixe em branco para não ter pausa.</p>
      <div class="ce-campos">${hora("Pausa do almoço: das", p.de, t => ({ horario: { ...h, pausa: { de: t, ate: p.ate } } }), "pde")}${hora("às", p.ate, t => ({ horario: { ...h, pausa: { de: p.de, ate: t } } }), "pate")}</div>
      <div><button type="button" class="btn" disabled=${!!fazendo || !h.pausa} onClick=${() => gravar({ horario: { ...h, pausa: null } }, "Pausa do almoço retirada.", "psem")}>Tirar a pausa</button></div>
      ${!temPausa ? html`<${Aviso} erro=${true}>Para a pausa valer, falta rodar o <b>supabase/v73.sql</b>.<//>` : null}
    </div>
    <div class="card"><h2>Silêncio da madrugada</h2><p class="sub">Nesta faixa o robô não responde nem avisa.</p>
      <div class="ce-campos">${hora("Silêncio das", c.silencio.de, t => ({ silencio: { ...c.silencio, de: t } }), "sde")}${hora("às", c.silencio.ate, t => ({ silencio: { ...c.silencio, ate: t } }), "sate")}</div>
    </div>`;
}

// ---------------------------------------------------------------------------------------------------------------
export function AbaLigacoes({ ctx }) {
  const { c, gravar, fazendo, temLigacao } = ctx;
  const l = c.ligacao, off = !!fazendo;
  return html`<div class="card"><h2>Ligações não atendidas</h2>
    <${LinhaChave} titulo="Responder ligação perdida" desc="Tocou e ninguém atendeu." on=${l.responder} off=${off} onChange=${() => gravar({ ligacao: { ...l, responder: !l.responder } }, "", "ligresp")} />
    <${LinhaChave} titulo="Só fora do expediente" desc="Desligado: responde a perdida em qualquer horário." on=${l.so_fora_horario} off=${off || !l.responder} onChange=${() => gravar({ ligacao: { ...l, so_fora_horario: !l.so_fora_horario } }, "", "ligqdo")} />
    <${LinhaChave} titulo="Responder ligação recusada" desc="Espera os minutos abaixo; se você falar com a pessoa, cancela." on=${l.recusada} off=${off || !l.responder} onChange=${() => gravar({ ligacao: { ...l, recusada: !l.recusada } }, "", "ligrec")} />
    <label class="ce-lbl">Esperar quantos minutos antes de responder a ligação recusada<span><${Numero} valor=${l.recusada_min} min=${1} max=${30} disabled=${off || !l.responder || !l.recusada}
      onGravar=${n => gravar({ ligacao: { ...l, recusada_min: n } }, "", "ligmin")} /> minutos (mensagem ou reação sua cancela a resposta)</span></label>
    <label class="ce-lbl">Texto da resposta à ligação<${Texto} area=${true} valor=${l.texto} placeholder=${RESPOSTA_LIGACAO} disabled=${off}
      onGravar=${t => gravar({ ligacao: { ...l, texto: t } }, "Texto da ligação salvo.", "ligtxt")} /></label>
    <p class="sub">Em branco, vale o texto padrão (aparece acinzentado). Ligação de quem não está em grupo nenhum não é registrada e não recebe nada.
      ${!temLigacao ? html` <b>Para a resposta a ligação valer, falta rodar o supabase/v74.sql e publicar o robô novo.</b>` : null}</p>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------------------
export function AbaGrupos({ ctx }) {
  const { c, gravar, fazendo, confirmar, setErro } = ctx;
  const [nomeNovo, setNomeNovo] = useState("");
  const grupos = c.grupos, off = !!fazendo;
  const troca = (i, patch, msg) => gravar({ grupos: grupos.map((g, j) => (j === i ? { ...g, ...patch } : g)) }, msg || "", "grupo" + i);
  const salvarNumeros = (i, texto) => {
    const lista = texto.split(/[,;\n]+/).map(x => x.replace(/\D/g, "")).filter(Boolean).map(tel55);
    const ruim = lista.find(d => !/^55\d{10,11}$/.test(d));
    if (ruim) { setErro("Número inválido: " + ruim + ". Use DDD + número (ex.: 27 99999-0000)."); return; }
    setErro(""); troca(i, { numeros: [...new Set(lista)] });
  };
  const criar = async () => { const n = nomeNovo.trim(); if (!n) { setErro("Escreva o nome do grupo (ex.: Clientes, Fornecedores, Parceiros)."); return; }
    setNomeNovo(""); await gravar({ grupos: [...grupos, grupoNovo(n.slice(0, 40))] }, "Grupo criado.", "novo-grupo"); };
  const apagar = async i => { if (!await confirmar({ titulo: `Apagar o grupo "${grupos[i].nome}"?`, botao: "Apagar grupo",
    texto: "Os contatos dele deixam de ser lidos e de receber resposta. As mensagens já guardadas somem no fim do prazo de guarda." })) return;
    await gravar({ grupos: grupos.filter((_, j) => j !== i) }, "Grupo apagado.", "apagar" + i); };
  return html`<div class="card"><h2>Grupos de contatos</h2><p class="sub">Quem não está num grupo que o robô lê não é guardado. Vale o primeiro grupo da lista em que o contato aparecer.</p>
    ${!grupos.length ? html`<${Aviso}>Nenhum grupo criado: o robô não lê ninguém. Crie o primeiro, por exemplo "Clientes", e marque <b>todos os clientes do sistema</b>.<//>` : null}
    ${grupos.map((g, i) => html`<div class="ce-gr" key=${g.id}>
      <div class="ce-fichas"><${Texto} class="inp ce-gr-nome" max=${40} valor=${g.nome} aria-label="Nome do grupo" disabled=${off} onGravar=${t => troca(i, { nome: t })} />
        <button type="button" class="btn btn-perigo" disabled=${off} onClick=${() => apagar(i)}>Apagar grupo</button></div>
      <${LinhaChave} titulo="O robô lê estes contatos (guarda e me avisa)" on=${g.ler} off=${off} onChange=${() => troca(i, { ler: !g.ler })} />
      <${LinhaChave} titulo="O robô responde estes contatos" on=${g.responder} off=${off || !g.ler} onChange=${() => troca(i, { responder: !g.responder })} />
      <${LinhaChave} titulo="Entram todos os clientes do sistema (pelo telefone do cadastro)" on=${g.clientes} off=${off} onChange=${() => troca(i, { clientes: !g.clientes })} />
      <label class="ce-lbl">Números deste grupo (um por linha)<${Texto} area=${true} valor=${(g.numeros || []).map(n => fmtTel(n.replace(/^55/, ""))).join("\n")} disabled=${off} onGravar=${t => salvarNumeros(i, t)} /></label>
      <label class="ce-lbl">Resposta gravada deste grupo<${Texto} area=${true} valor=${g.resposta} placeholder=${RESPOSTA_PADRAO} disabled=${off || !g.responder} onGravar=${t => troca(i, { resposta: t })} /></label>
    </div>`)}
    <div class="ce-fichas"><input class="inp ce-novo" aria-label="Nome do grupo novo" placeholder="Nome do grupo novo (ex.: Parceiros)" value=${nomeNovo} disabled=${off}
        onInput=${e => setNomeNovo(e.target.value)} onKeyDown=${e => e.key === "Enter" && criar()} />
      <button type="button" class="btn btn-pri" disabled=${off} onClick=${criar}>Criar grupo</button></div>
  </div>`;
}

// ---------------------------------------------------------------------------------------------------------------
const POR_PAGINA = 50;
/** O texto e a cor do efeito de hoje para uma pessoa (a mesma regra da ficha da aba Conversas). */
export const estiloEfeito = e => ({ nao: "r", sim: "g", so: "c" }[e.tom] || "c");

export function AbaContatos({ ctx }) {
  const { c, gravar, fazendo, temCentral, temContatos, avisar, confirmar, setErro } = ctx;
  const [lista, setLista] = useState(null), [busca, setBusca] = useState(""), [filtro, setFiltro] = useState("*"), [pag, setPag] = useState(0);
  const [resumo, setResumo] = useState(null), [novoNome, setNovoNome] = useState(""), [novoFone, setNovoFone] = useState(""), [salvando, setSalvando] = useState("");
  const tempo = useRef(null), seqRef = useRef(0);
  const filtroApi = f => (f === "*" ? "" : f);
  const ler = async (b = busca, f = filtro, p = pag) => {
    if (!temContatos) return; const meu = ++seqRef.current;
    try { const r = await api.zapPessoal.contatos(b, filtroApi(f), POR_PAGINA, p * POR_PAGINA); if (meu !== seqRef.current) return;
      if (!r.itens.length && p > 0 && r.total > 0) { setPag(Math.ceil(r.total / POR_PAGINA) - 1); return; }
      setLista(r); if (temCentral) setResumo(await api.zapPessoal.contatosResumo().catch(() => null)); }
    catch (e) { if (meu === seqRef.current) setErro(e.message); } };
  useEffect(() => { ler(); }, [temContatos, temCentral, filtro, pag]);
  useEffect(() => () => clearTimeout(tempo.current), []);
  const digitou = v => { setBusca(v); setPag(0); clearTimeout(tempo.current); tempo.current = setTimeout(() => ler(v, filtro, 0), 350); };
  const salvar = async (ct, patch) => {
    const novo = { grupo_id: ct.grupo_id, resposta: ct.resposta, ...patch };
    if (!novo.grupo_id || novo.grupo_id === "-") novo.resposta = novo.resposta;
    setSalvando(ct.chave); setErro("");
    try { await api.zapPessoal.contatoSalvar(ct.telefone, ct.nome, novo.grupo_id, novo.resposta); await ler(); } catch (e) { setErro(e.message); } finally { setSalvando(""); } };
  const parar = async ct => { setSalvando(ct.chave); setErro("");
    try { await api.zapPessoal.contatoParar(ct.telefone, ct.nome, !ct.parar); await ler(); } catch (e) { setErro(e.message); } finally { setSalvando(""); } };
  const tirar = async ct => { if (!await confirmar({ titulo: "Tirar " + (ct.nome || fmtTel(ct.telefone)) + " da lista?", botao: "Tirar",
      texto: "Some da lista do robô (grupo e marcações). Se a pessoa escrever de novo, ela volta como quem escreveu." })) return;
    setSalvando(ct.chave); try { await api.zapPessoal.contatoTirar(ct.telefone); await ler(); } catch (e) { setErro(e.message); } finally { setSalvando(""); } };
  const proximoGrupo = ct => { const ids = c.grupos.map(g => g.id); if (!ids.length) return; const atual = ct.grupo_id || ct.efetivo_id; salvar(ct, { grupo_id: ids[(ids.indexOf(atual) + 1) % ids.length] }); };
  const adicionar = async () => {
    const d = novoFone.replace(/\D/g, ""), tel = tel55(d);
    if (!novoNome.trim() || !/^55\d{10,11}$/.test(tel)) { avisar("Escreva o nome e o número com DDD."); return; }
    setSalvando("novo"); setErro("");
    try { await api.zapPessoal.contatoSalvar(tel, novoNome.trim().slice(0, 40), (c.grupos[0] || {}).id || "-", "padrao"); setNovoNome(""); setNovoFone(""); avisar("Contato adicionado."); await ler(); }
    catch (e) { setErro(e.message); } finally { setSalvando(""); } };
  const limparAgenda = async () => { if (!await confirmar({ titulo: "Apagar a agenda importada?", botao: "Apagar agenda",
      texto: "Somem do sistema os contatos que vieram da agenda do WhatsApp e que você não pôs em grupo nem marcou. Os que você classificou ficam." })) return;
    try { const n = await api.zapPessoal.limparAgenda(); avisar(n + " contato(s) da agenda apagado(s)."); setPag(0); await ler(busca, filtro, 0); } catch (e) { setErro(e.message); } };
  const total = lista ? lista.total : 0, paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const grupoNome = id => (c.grupos.find(g => g.id === id) || {}).nome;
  if (!temContatos) return html`<${Aviso} erro=${true}>Falta rodar o <b>supabase/v76.sql</b> no Supabase para usar os contatos.<//>`;
  return html`${resumo ? html`<${Indicadores} itens=${[
      { rot: "Contatos", val: String(resumo.total), sub: "na lista" }, { rot: "Robô responde", val: String(resumo.responde), cls: "ok", sub: "pessoas" },
      { rot: "Nunca responde", val: String(resumo.nunca), sub: "marcados por você" }, { rot: "Pediram PARAR", val: String(resumo.parar), cls: "bad", sub: "bloqueados" }]} />` : null}
    ${!temCentral ? html`<${AvisoSemV78} />` : null}
    <div class="card"><h2>Meus contatos</h2>
      <p class="sub">Aqui você decide, pessoa por pessoa, se o robô responde. “Padrão” segue as regras e o grupo. “Nunca responde” e “PARAR” valem sobre qualquer regra. “Sempre responde” vale mesmo que o grupo só leia, mas ainda respeita o silêncio da madrugada.</p>
      <${LinhaChave} titulo="Puxar a agenda do WhatsApp" desc="Traz nome e número dos contatos do seu celular para esta lista (nunca as mensagens)." on=${!!c.sincronizar_contatos} off=${!!fazendo}
        onChange=${() => gravar({ sincronizar_contatos: !c.sincronizar_contatos }, !c.sincronizar_contatos ? "Agenda ligada: ela chega em alguns minutos, depois que o robô se reconectar." : "Agenda desligada: nada novo sobe do tablet.", "agenda")} />
      <div><button type="button" class="btn btn-perigo" onClick=${limparAgenda}>Apagar a agenda importada</button></div>
      <div class="ce-campos"><label>Buscar por nome ou número<input class="inp" value=${busca} onInput=${e => digitou(e.target.value)} /></label></div>
      <div class="ce-fichas">${[["*", "Todos"], ["-", "Sem grupo"], ...c.grupos.map(g => [g.id, g.nome])].map(([k, n]) => html`<${Ficha} key=${k} nome=${n} on=${filtro === k} onClick=${() => { setFiltro(k); setPag(0); }} />`)}</div>
      <div class="ce-lin-ct ce-cab" aria-hidden="true"><span>Contato</span><span>Número</span><span>Grupo</span><span>Robô responde?</span><span>Hoje</span><span>Ações</span></div>
      ${!lista ? html`<p class="sub">Carregando…</p>` : lista.itens.map(ct => {
        const ef = efeitoContato({ zapPessoal: c }, { resposta: ct.resposta, parar: ct.parar || ct.parar_global }, c.grupos.find(g => g.id === ct.efetivo_id));
        const ocupado = salvando === ct.chave;
        return html`<div class="ce-lin-ct" key=${ct.chave}>
          <b>${ct.nome || "Sem nome"}</b><span>${fmtTel(String(ct.telefone).replace(/^55/, ""))}</span><span class="ce-st c">${ct.efetivo_nome || grupoNome(ct.grupo_id) || "Sem grupo"}</span>
          <span class="ce-opc">${[["padrao", "Padrão"], ["sempre", "Sempre"], ["nunca", "Nunca"]].map(([v, n]) => html`<${Ficha} key=${v} nome=${n} on=${ct.resposta === v} off=${ocupado} onClick=${() => salvar(ct, { resposta: v })} />`)}</span>
          <span class=${"ce-st " + estiloEfeito(ef)}>${ef.texto.replace("PARAR — não responde", "PARAR").replace("Nunca responde", "Nunca")}</span>
          <span class="ce-opc"><button type="button" class="ce-chip" disabled=${ocupado || !c.grupos.length} onClick=${() => proximoGrupo(ct)}>Grupo</button>
            <button type="button" class="ce-chip" disabled=${ocupado || !temCentral} onClick=${() => parar(ct)}>${ct.parar ? "Tirar o PARAR" : "Marcar PARAR"}</button>
            <button type="button" class="ce-chip" disabled=${ocupado} onClick=${() => tirar(ct)}>Tirar</button></span></div>`; })}
      ${lista && !lista.itens.length ? html`<p class="sub">Nenhum contato com esse filtro.</p>` : null}
      <div class="ce-pag"><button type="button" class="btn" disabled=${pag <= 0} onClick=${() => setPag(pag - 1)}>‹ Anteriores</button>
        <span>${total} contato(s) · página ${pag + 1} de ${paginas}</span>
        <button type="button" class="btn" disabled=${pag + 1 >= paginas} onClick=${() => setPag(pag + 1)}>Próximos ›</button></div>
    </div>
    <div class="card"><h2>Adicionar contato</h2>
      <div class="ce-campos"><label>Nome<input class="inp" value=${novoNome} onInput=${e => setNovoNome(e.target.value)} /></label>
        <label>Número com DDD<input class="inp" inputmode="tel" value=${novoFone} onInput=${e => setNovoFone(e.target.value)} /></label></div>
      <div><button type="button" class="btn btn-pri" disabled=${salvando === "novo"} onClick=${adicionar}>Adicionar</button></div>
    </div>`;
}

// ---------------------------------------------------------------------------------------------------------------
export function AbaLidas({ ctx }) {
  const { c, temCentral, setErro } = ctx;
  const [lista, setLista] = useState(null), [filtro, setFiltro] = useState("todas");
  useEffect(() => {
    if (!temCentral) { setLista(null); return; }
    let vivo = true; const ler = () => api.zapPessoal.lidas().then(r => vivo && setLista(r || [])).catch(e => vivo && setErro(e.message));
    ler(); const t = setInterval(() => { if (!document.hidden) ler(); }, 15000); return () => { vivo = false; clearInterval(t); }; }, [temCentral]);
  if (!temCentral) return html`<${AvisoSemV78} />`;
  const STATUS = { sem: m => ["Sem resposta há " + (m.horas >= 1 ? m.horas + " h" : "menos de 1 h"), "r"], robo: m => [m.tipo_in === "ligacao" || m.tipo_in === "ligacao_recusada" ? "Ligação perdida · robô respondeu" : "Robô respondeu", "b"], voce: () => ["Você respondeu", "c"] };
  const itens = (lista || []).filter(m => filtro === "todas" || m.k === filtro);
  return html`<div class="card"><h2>Conversas lidas (últimos ${c.guardar_dias} dias)</h2>
    <div class="ce-fichas">${[["todas", "Todas"], ["sem", "Sem resposta"], ["robo", "Robô respondeu"]].map(([k, n]) => html`<${Ficha} key=${k} nome=${n} on=${filtro === k} onClick=${() => setFiltro(k)} />`)}</div>
    ${!lista ? html`<p class="sub">Carregando…</p>` : null}
    ${itens.map(m => { const [txt, cor] = STATUS[m.k](m);
      return html`<div class="ce-msg" key=${m.chave_tel}><p><b>${m.nome || fmtTel(String(m.telefone).replace(/^55/, ""))}</b>${m.grupo ? " · " + m.grupo : ""}<span>“${m.tipo_in === "ligacao" ? "Ligação perdida" : m.tipo_in === "ligacao_recusada" ? "Ligação recusada" : (m.trecho || "").slice(0, 120)}” — ${dataHoraCurta(m.quando)}</span></p>
        <span class=${"ce-st " + cor}>${txt}</span>
        </div>`; })}
    ${lista && !itens.length ? html`<p class="sub">Nada com esse filtro.</p>` : null}
  </div>`;
}

// ---------------------------------------------------------------------------------------------------------------
export function AbaConexao({ ctx }) {
  const { st, avisar, confirmar, fazendo, acao, temCentral, setErro, lerSt } = ctx;
  const trava = useRef(false);
  const [chave, setChave] = useState(""), [pin, setPin] = useState(null), [modal, setModal] = useState(""), [p1, setP1] = useState(""), [p2, setP2] = useState(""), [pErr, setPErr] = useState(""), [confDesc, setConfDesc] = useState(false), [ocupado, setOcupado] = useState(false);
  const roboVivo = !!(st && st.motor_visto && seg(st.motor_visto) < 180);
  const sit = (st && st.situacao) || "desligado", conectado = sit === "conectado", pareando = sit === "pareando";
  const info = (st && st.motor_info) || null;
  useEffect(() => { if (temCentral) api.zapPessoal.pinEstado().then(setPin).catch(() => {}); }, [temCentral]);
  const copiar = async (t, m) => { try { await navigator.clipboard.writeText(t); avisar(m); } catch (e) { setErro("Não deu para copiar. Selecione o texto e copie à mão."); } };
  const abrirModal = m => { setModal(m); setP1(""); setP2(""); setPErr(""); };
  const fechar = () => { setModal(""); setP1(""); setP2(""); setPErr(""); };
  const gerarSemPin = async () => { const k = await acao(() => api.zapPessoal.novaChave(), "", "chave"); if (k) setChave(k); };
  const pedirChave = () => { if (!temCentral) return gerarSemPin(); abrirModal(pin && pin.tem ? "pedir" : "criar"); };
  const confirmarPin = async () => {
    if (trava.current) return; trava.current = true;   // Enter + clique não mandam duas tentativas
    const bom = v => /^\d{4,6}$/.test(v); setOcupado(true); setPErr("");
    try {
      if (modal === "criar") { if (!bom(p1)) { setPErr("Use de 4 a 6 números."); return; }
        const r = await api.zapPessoal.pinCriar(p1); if (!r.ok) { setPErr(r.erro || "Não deu para criar o PIN."); return; }
        setPin(await api.zapPessoal.pinEstado()); fechar(); avisar("PIN criado. Toque de novo em Gerar nova chave."); return; }
      if (modal === "alterar") { if (!bom(p2)) { setPErr("O PIN novo precisa ter de 4 a 6 números."); return; }
        const r = await api.zapPessoal.pinAlterar(p1, p2); if (!r.ok) { setPErr(r.erro || "PIN errado."); if (r.bloqueado) setPin(await api.zapPessoal.pinEstado()); return; }
        fechar(); avisar("PIN alterado."); return; }
      const r = await api.zapPessoal.novaChavePin(p1);
      if (!r.ok) { setPErr(r.erro || "PIN errado."); if (r.bloqueado) setPin(await api.zapPessoal.pinEstado()); return; }
      fechar(); setChave(r.chave); await lerSt(); avisar("Chave nova gerada. Cole no tablet.");
    } catch (e) { setPErr(e.message); } finally { trava.current = false; setOcupado(false); }
  };
  const mTit = { criar: "Criar o PIN", pedir: "Digite o PIN", alterar: "Alterar o PIN" }[modal] || "";
  return html`<div class="card"><h2>Conexão do número</h2>
      <p><b class=${conectado ? "ok" : "bad"}>${conectado ? "Conectado" : pareando ? "Pareando…" : "Desconectado"}</b> · ${st && st.numero ? fmtTel(String(st.numero).replace(/^55/, "")) : "—"}
        · robô no tablet <span class=${"pill p-" + (roboVivo ? "ok" : "bad")}>${roboVivo ? "funcionando" : "sem sinal"}</span></p>
      ${conectado ? html`<div class="ce-fichas">
        ${!confDesc ? html`<button type="button" class="btn btn-perigo" onClick=${() => setConfDesc(true)}>Desconectar</button>` : html`
          <button type="button" class="btn btn-perigo" disabled=${!!fazendo} onClick=${async () => { setConfDesc(false); await acao(() => api.zapPessoal.pedir("desconectar"), "Pedido enviado ao tablet.", "desconectar"); }}>Confirmar: desconectar o número</button>
          <button type="button" class="btn" onClick=${() => setConfDesc(false)}>Cancelar</button>`}</div>`
      : pareando ? html`<p>No <b>seu</b> celular, abra <b>WhatsApp › Aparelhos conectados › Conectar aparelho</b> e aponte a câmera para o QR Code abaixo. O QR renova sozinho por 10 minutos.</p>
        ${st.qr_svg ? html`<img class="qr-pareamento qr-pessoal" alt="QR Code para vincular o seu número" src=${"data:image/svg+xml;charset=utf-8," + encodeURIComponent(st.qr_svg)} />`
          : html`<p class="sub">${roboVivo ? "Gerando o QR Code…" : "Esperando o robô do tablet responder. Confira se o tablet está ligado e com internet."}</p>`}
        <div><button type="button" class="btn" disabled=${!!fazendo || !roboVivo} onClick=${() => acao(() => api.zapPessoal.pedir("parear"), "QR novo pedido.", "parear")}>Gerar outro QR Code</button></div>`
      : html`<div><button type="button" class="btn btn-pri" disabled=${!!fazendo || !roboVivo} onClick=${() => acao(() => api.zapPessoal.pedir("parear"), "Pedido enviado: o QR Code aparece aqui em alguns segundos.", "parear")}>Vincular o meu número</button></div>
        ${!roboVivo ? html`<p class="sub">O robô do tablet está sem sinal. Instale ou ligue o robô (quadro abaixo) antes de vincular.</p>` : null}`}
    </div>
    <div class="card"><h2>Robô no tablet</h2>
      <p class="sub">Chave do robô (começa com dtp_). Quem tem a chave faz o robô falar com o seu banco. Ela só aparece uma vez, na hora em que é gerada.</p>
      ${chave ? html`<div class="ce-mono" aria-label="Chave nova do robô">${chave}</div>
        <div class="ce-fichas"><button type="button" class="btn btn-pri" onClick=${() => copiar(chave, "Chave copiada.")}>Copiar chave</button><button type="button" class="btn" onClick=${() => setChave("")}>Pronto, já colei</button></div>`
        : html`<div class="ce-mono">${st && st.motor_chave_em ? "dtp_•••••••• (gerada em " + fmtDataHora(st.motor_chave_em) + ")" : "Sem chave: o robô do tablet fica parado até você gerar uma."}</div>`}
      ${info ? html`<p class="sub">Aparelho: <b>${info.aparelho || "—"}</b> · versão ${info.versao || "?"} · último sinal ${haQuanto(st.motor_visto)}${info.audios_feitos !== undefined ? " · áudios guardados " + info.audios_feitos : ""}</p>` : null}
      ${info && info.ligado_em ? html`<p class="sub">Desde que ligou (${fmtDataHora(info.ligado_em)}): <b>${info.recebidas || 0}</b> recebidas${info.recebidas_offline ? " (" + info.recebidas_offline + " chegaram com o robô fora do ar)" : ""} · ${info.guardadas || 0} guardadas · ${info.fora_do_filtro || 0} fora dos grupos${info.sem_conteudo ? " · " + info.sem_conteudo + " sem conteúdo" : ""}${info.conexoes !== undefined ? " · conectou " + info.conexoes + "×" : ""}${info.ultima_recebida ? " · última recebida " + haQuanto(info.ultima_recebida) : ""}${info.ultimo_fechamento && info.ultimo_fechamento.em ? " · última queda " + haQuanto(info.ultimo_fechamento.em) + " (" + info.ultimo_fechamento.motivo + ")" : ""}</p>` : null}
      ${info && (info.sem_conteudo || 0) >= 3 && (info.sem_conteudo || 0) * 2 >= (info.recebidas || 0) ? html`<p class="bad"><b>O robô está recebendo mensagens que não consegue ler</b> (chegam cifradas e a sessão deste aparelho não abre). Toque em <b>Desconectar</b> e depois em <b>Vincular o meu número</b> para refazer a conexão.</p>` : null}
      ${info && Array.isArray(info.log) && info.log.length ? html`<details class="motor-instalar"><summary>Registro do robô (últimas linhas do tablet)</summary>
        <div class="ce-mono ce-log">${info.log.join("\n")}</div></details>` : null}
      <div class="ce-fichas"><button type="button" class="btn btn-pri" disabled=${!!fazendo} onClick=${pedirChave}>${temCentral ? "Gerar nova chave (pede PIN)" : "Gerar nova chave"}</button>
        ${temCentral ? html`<button type="button" class="btn" onClick=${() => abrirModal(pin && pin.tem ? "alterar" : "criar")}>Alterar PIN</button>` : null}
        ${st && st.motor_chave_em ? html`<button type="button" class="btn btn-perigo" disabled=${!!fazendo} onClick=${async () => { if (await confirmar({ titulo: "Revogar a chave do robô?", botao: "Revogar",
          texto: "O robô do tablet para na hora. Para voltar, gere outra chave e rode a instalação de novo." })) { await acao(() => api.zapPessoal.revogar(), "Chave revogada.", "revogar"); setChave(""); } }}>Revogar a chave</button>` : null}</div>
      <p class="sub">${!temCentral ? "Sem o v78 a chave sai sem PIN (como antes)." : pin && pin.bloqueado ? "Bloqueado: tente de novo em " + (pin.minutos || 5) + " min (errou 3 vezes)." : pin && pin.tem ? "PIN criado. Errar 3 vezes bloqueia por 5 minutos; cada nova rodada de erros dobra o tempo." : "Ainda sem PIN: o primeiro toque em “Gerar nova chave” pede para criar um."}</p>
      <details class="motor-instalar"><summary>Como instalar no tablet (uns 5 minutos)</summary>
        <ol><li>Gere a chave e toque em <b>Copiar chave</b>.</li><li>No tablet, abra o <b>Termux</b>, cole o comando abaixo e toque Enter.</li>
          <li>Quando pedir, cole a chave. O robô liga sozinho quando o tablet reinicia.</li><li>Volte aqui e toque em <b>Vincular o meu número</b>.</li></ol>
        <input class="inp" readonly value=${CMD_INSTALAR} onFocus=${e => e.target.select()} aria-label="Comando de instalação" />
        <div class="ce-fichas"><button type="button" class="btn" onClick=${() => copiar(CMD_INSTALAR, "Comando copiado. Cole no Termux.")}>Copiar comando</button></div></details>
    </div>
    ${modal ? html`<div class="ce-modal"><div class="card" role="dialog" aria-modal="true" aria-label=${mTit}>
      <h2>${mTit}</h2><p class="sub">${modal === "criar" ? "Escolha 4 a 6 números. Sem o PIN ninguém gera nova chave (a chave antiga para de funcionar)." : modal === "pedir" ? "Gerar nova chave derruba o robô do tablet até você colar a chave nova." : "Digite o PIN de agora e o novo."}</p>
      <label class="ce-lbl">${modal === "criar" ? "PIN novo (4 a 6 números)" : "PIN atual"}<input class="inp" type="password" inputmode="numeric" maxlength="6" autofocus value=${p1}
        onInput=${e => setP1(e.target.value.replace(/\D/g, ""))} onKeyDown=${e => e.key === "Enter" && modal !== "alterar" && confirmarPin()} /></label>
      ${modal === "alterar" ? html`<label class="ce-lbl">PIN novo (4 a 6 números)<input class="inp" type="password" inputmode="numeric" maxlength="6" value=${p2} onInput=${e => setP2(e.target.value.replace(/\D/g, ""))} onKeyDown=${e => e.key === "Enter" && confirmarPin()} /></label>` : null}
      <p class="ce-pin-erro bad" role="alert">${pErr}</p>
      <div class="ce-fichas"><button type="button" class="btn btn-pri" disabled=${ocupado} onClick=${confirmarPin}>Confirmar</button><button type="button" class="btn" onClick=${fechar}>Cancelar</button></div>
    </div></div>` : null}`;
}
