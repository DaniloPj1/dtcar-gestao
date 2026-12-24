// Backup: cópia completa dos dados em um arquivo e restauração do que estiver faltando
import { html, useState, useEffect } from "../lib.js";
import { api, estaSemRede } from "../api.js";
import { useApp, Vazio, Campo, Texto } from "../ui.js";
import { fmtDataHora } from "../util.js";
import { TABELAS, OPCIONAIS } from "../backuptabelas.js";


/** origem do arquivo inteiro (nunca mistura): "pc" = programa sem internet com o banco do PC carregado; senão, servidor */
export const origemBackup = () => (api.bancoDoPC && api.bancoPronto && api.backup && api.backup.doPC && estaSemRede() ? "pc" : "servidor");

/** Lê todas as tabelas no formato de backup (o mesmo que a tela Backup restaura), todas da mesma origem.
 *  tolerante: pula tabela que o usuário não pode ler (em vez de parar), anotando em out.puladas.
 *  origem "servidor": se a conexão cair no meio, para (não completa com a cópia do PC). */
export async function montarBackup({ perfil, aoProgredir = () => {}, tolerante = false, origem = origemBackup() }) {
  const doPC = origem === "pc";
  const out = { sistema: "dtcar-gestao", versao: 5, gerado_em: new Date().toISOString(), gerado_por: perfil.nome, tabelas: {}, puladas: [] };
  if (doPC) { out.origem = "banco do PC (sem internet)"; out.copia_do_pc_em = await api.backup.copiaDoPCEm(); }
  // tudo da mesma origem, inclusive ajustes e equipe (a conexão pode voltar no meio de um backup feito do PC)
  if (doPC) { out.config = await api.backup.configDoPC(); out.perfis = await api.backup.doPC("perfis"); }
  else { out.config = await api.config(); out.perfis = await api.perfis(); }
  const feito = [];
  for (const [t, nome] of TABELAS) {
    aoProgredir({ feito, atual: nome });
    try { out.tabelas[t] = doPC ? await api.backup.doPC(t) : await api.backup.tabela(t); }
    catch (e) { if (OPCIONAIS(t) && /does not exist|schema cache|could not find|relation .* not|404/i.test(e.message)) { out.tabelas[t] = []; continue; } // tabela que ainda não existe no banco; falha de rede não
      if (tolerante && !/Sem conexão/.test(e.message)) { out.tabelas[t] = []; out.puladas.push(nome); continue; } throw new Error(nome + ": " + e.message); }
    feito.push([nome, out.tabelas[t].length]);
  }
  // a conexão caiu durante o backup do servidor (alguma leitura passou para a cópia do PC): não entrega arquivo misturado
  if (!doPC && estaSemRede() && api.bancoDoPC) throw new Error("a conexão caiu durante o backup. Tente de novo");
  out.feito = feito;
  return out;
}

/** Gera o arquivo de backup completo e baixa no computador. Usado pela tela Backup e antes do espelho do sistema antigo. */
export async function gerarBackup({ cfg, perfil, aoProgredir = () => {}, prefixo = "dtcar-backup", origem }) {
  const out = await montarBackup({ perfil, aoProgredir, ...(origem ? { origem } : {}) }), feito = out.feito; delete out.feito; delete out.puladas;
  const total = Object.values(out.tabelas).reduce((s, l) => s + l.length, 0);
  const { blob, ext } = await compactar(JSON.stringify(out));
  const d = new Date(), nomeArq = `${prefixo}${out.origem ? "-copia-do-pc" : ""}-${d.toISOString().slice(0, 10)}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}.${ext}`;
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nomeArq; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  await api.salvarConfig({ ...cfg, ultimoBackup: { em: out.gerado_em, por: perfil.nome, registros: total, tamanho: blob.size, arquivo: nomeArq } }).catch(() => {});
  return { nomeArq, total, tamanho: blob.size, feito };
}
const NOME = Object.fromEntries(TABELAS);
const chaveDe = t => t === "estoque_reserva" ? "item_id" : "id";
/* ---------------- cópia de leitura por e-mail (v35 + função "email", backup.ts) ---------------- */
const EMAIL_OK = /^[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+$/;
const SIT_EXEC = { ok: ["Enviado", "c-ok"], erro: ["Falhou", "c-bad"], rodando: ["Gerando", "c-warn"] };
const PASSO_EXEC = { inicio: "começando", planilha: "planilha pronta", paginas: "zip pronto", enviar: "enviado" };
function CopiaLeitura() {
  const { cfg, avisar, recarregar } = useApp();
  const [st, setSt] = useState(null), [erro, setErro] = useState(""), [fazendo, setFazendo] = useState("");
  const bl = cfg.backupLeitura || {};
  const [emails, setEmails] = useState((bl.emails || ["centroautomotivodtcar@hotmail.com"]).join(", "));
  const semRede = estaSemRede();
  const ler = async () => { try { setSt(await api.email.chamar({ acao: "backup_situacao" })); setErro(""); } catch (e) { setErro(/desconhecida/i.test(e.message) ? "Falta publicar a função \"email\" nova no Supabase." : e.message); } };
  useEffect(() => { if (!semRede) ler(); }, []);
  // "rodando" há mais de 10 minutos é execução travada: o botão volta a funcionar (o servidor também a marca como falha)
  const rodando = st && st.execucoes.some(x => x.situacao === "rodando" && Date.now() - new Date(x.iniciado_em).getTime() < 600000);
  useEffect(() => { if (!rodando) return; const t = setInterval(ler, 5000); return () => clearInterval(t); }, [rodando]);
  const salvar = async ativo => {
    const lista = emails.split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
    if (!lista.length || lista.length > 3 || lista.some(x => !EMAIL_OK.test(x))) { setErro("Informe de 1 a 3 e-mails válidos, separados por vírgula."); return; }
    setFazendo("salvar"); setErro("");
    try { await api.salvarConfig({ ...cfg, backupLeitura: { ativo, emails: lista } }); await recarregar(["config"]); setEmails(lista.join(", ")); avisar(ativo ? "Cópia de leitura: e-mails salvos." : "Cópia de leitura desligada."); await ler(); }
    catch (e) { setErro(e.message); } finally { setFazendo(""); }
  };
  const agora = async () => {
    setFazendo("agora"); setErro("");
    try { const r = await api.email.chamar({ acao: "backup_leitura" }); avisar(r.aviso || "Backup começou."); await ler(); } catch (e) { setErro(e.message); } finally { setFazendo(""); }
  };
  const ult = st && st.execucoes[0], ultOk = st && st.execucoes.find(x => x.situacao === "ok");
  const tamanho = x => ((x.detalhe && x.detalhe.zips) || []).reduce((s, z) => s + (z.bytes || 0), 0);
  const alerta = !semRede && st && (!st.senha_cadastrada || (ult && ult.situacao === "erro"));
  return html`<section class=${"card" + (alerta ? " card-alerta" : "")}>
    <h3>Cópia de leitura por e-mail (todo dia às 18h)</h3>
    <p>Um arquivo .zip <b>com senha</b> que abre em qualquer computador, <b>sem o sistema no ar</b>: páginas com busca por O.S., placa ou cliente (O.S. abertas por situação, fechadas por mês) e uma planilha Excel com todos os dados. Abre com o 7-Zip e a senha do backup.</p>
    ${semRede ? html`<div class="aviso">Precisa de internet para ver e mudar a cópia de leitura.</div>` : html`
      ${erro ? html`<div class="erros">${erro}</div>` : null}
      ${st && !st.senha_cadastrada ? html`<div class="aviso">Falta cadastrar a senha do backup: segredo <b>BACKUP_SENHA</b> da função "email" no Supabase (Edge Functions › Secrets). Sem ela nada é enviado.</div>` : null}
      ${st ? html`<p class="dica">${ultOk ? "Último envio: " + fmtDataHora(ultOk.terminado_em) + " para " + (ultOk.para || []).join(", ") + " (" + kb(tamanho(ultOk)) + ")." : "Nenhum envio ainda."}</p>` : null}
      <${Campo} id="bl-emails" rotulo="Mandar para (até 3 e-mails)" dica="Separados por vírgula. Sai do Hotmail da oficina."><${Texto} id="bl-emails" valor=${emails} onMuda=${setEmails} inputmode="email" autocomplete="off" /></${Campo}>
      <label class="linha-check"><input type="checkbox" checked=${bl.ativo !== false} disabled=${!!fazendo} onChange=${e => salvar(e.target.checked)} /><span>Enviar todo dia às 18h</span></label>
      <div class="acoes"><button type="button" class="btn" disabled=${!!fazendo} onClick=${() => salvar(bl.ativo !== false)}>Salvar e-mails</button>
        <button type="button" class="btn btn-pri" disabled=${!!fazendo || rodando || (st && !st.senha_cadastrada)} onClick=${agora}>${rodando ? "Gerando…" : fazendo === "agora" ? "Começando…" : "Gerar e enviar agora"}</button></div>
      ${st && st.execucoes.length ? html`<ul class="ranking">${st.execucoes.slice(0, 7).map(x => { const [t, c] = SIT_EXEC[x.situacao] || [x.situacao, ""]; return html`<li key=${x.id}>
        <span>${fmtDataHora(x.iniciado_em)} · ${x.origem === "tela" ? "pelo botão" : "agendado"}${x.situacao === "erro" && x.erro ? html`<br /><small class="c-bad">${x.erro}</small>` : null}${x.situacao === "rodando" ? html`<br /><small>${PASSO_EXEC[x.passo] || x.passo}…</small>` : null}</span>
        <b class=${c}>${t}${x.situacao === "ok" ? " · " + kb(tamanho(x)) : ""}</b></li>`; })}</ul>` : null}`}
    <span class="dica">A cópia de leitura não volta para o sistema: para restaurar dados, use o backup acima. Tem dados de clientes (LGPD): não compartilhe a senha.</span>
  </section>`;
}
const kb = n => n > 1048576 ? (n / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";

async function compactar(texto) {
  if (!("CompressionStream" in window)) return { blob: new Blob([texto], { type: "application/json" }), ext: "json" };
  const s = new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"));
  return { blob: await new Response(s).blob(), ext: "json.gz" };
}
async function lerArquivo(arq) {
  const buf = new Uint8Array(await arq.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    if (!("DecompressionStream" in window)) throw new Error("Este navegador não abre arquivos .gz. Use o Chrome ou o Edge atualizados.");
    return JSON.parse(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  }
  return JSON.parse(new TextDecoder().decode(buf));
}

/* ---------------- backup automático que restaura (v106): todo dia às 18h30, guardado no servidor ---------------- */
function Automaticos({ onRestaurar }) {
  const { avisar } = useApp();
  const [lista, setLista] = useState(null), [erro, setErro] = useState(""), [fazendo, setFazendo] = useState("");
  const semRede = estaSemRede();
  useEffect(() => { if (!semRede && api.backup && api.backup.automaticos) api.backup.automaticos().then(setLista).catch(e => setErro(e.message)); }, []);
  const pegar = (a, fim) => async () => { setFazendo(a.nome); setErro(""); try { await fim(await api.backup.baixarAutomatico(a.nome), a); } catch (e) { setErro("Não foi possível abrir o backup: " + e.message); } finally { setFazendo(""); } };
  const baixar = (blob, a) => { const l = document.createElement("a"); l.href = URL.createObjectURL(blob); l.download = a.nome; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 60000); avisar("Backup baixado: " + a.nome); };
  const velho = lista && (!lista.length || Date.now() - new Date(lista[0].em) > 2 * 86400000);
  return html`<section class=${"card" + (velho || erro ? " card-alerta" : "")}>
    <h3>Backup automático (todo dia às 18h30)</h3>
    <p>O arquivo completo, que <b>volta para o sistema</b>. Ficam guardados os 7 últimos dias e o primeiro de cada mês. Se um dia falhar, chega um aviso no WhatsApp.</p>
    ${semRede ? html`<div class="aviso">Precisa de internet para ver os backups guardados.</div>` : erro ? html`<div class="erros">${erro}</div>` : !lista ? html`<div class="carregando">Carregando…</div>`
      : lista.length ? html`<ul class="ranking bk-auto">${lista.map(a => html`<li key=${a.nome}><span>${fmtDataHora(a.em)} · ${kb(a.tamanho)}</span>
        <span class="acoes"><button type="button" class="btn btn-sm" disabled=${!!fazendo} onClick=${pegar(a, baixar)}>${fazendo === a.nome ? "Abrindo…" : "Baixar"}</button><button type="button" class="btn btn-sm" disabled=${!!fazendo} onClick=${pegar(a, async b => onRestaurar(new File([b], a.nome)))}>Restaurar deste</button></span></li>`)}</ul>`
      : html`<${Vazio}>Nenhum backup automático guardado ainda.</${Vazio}>`}
    <span class="dica">“Restaurar deste” primeiro compara e mostra o que está faltando; nada muda antes de você confirmar.</span>
  </section>`;
}

export function Backup() {
  const { cfg, perfil, avisar, recarregar, confirmar } = useApp();
  const [prog, setProg] = useState(null), [erro, setErro] = useState("");
  const [rest, setRest] = useState(null); // { arquivo, dados, faltam: {t: [linhas]}, feito }
  const ult = cfg.ultimoBackup;
  const diasUlt = ult ? Math.floor((Date.now() - new Date(ult.em)) / 86400000) : null;

  const baixar = async () => {
    setErro(""); setProg({ feito: [], atual: "" });
    try {
      const f = await gerarBackup({ cfg, perfil, aoProgredir: p => setProg({ feito: [...p.feito], atual: p.atual }) });
      await recarregar(["config"]);
      setProg({ feito: f.feito, atual: "", fim: { nomeArq: f.nomeArq, total: f.total, tamanho: f.tamanho } }); avisar("Backup gerado: " + f.nomeArq);
    } catch (e) { setErro("Não foi possível gerar o backup: " + e.message); setProg(null); }
  };

  const abrir = async arq => {
    setErro(""); setRest(null);
    try {
      const b = await lerArquivo(arq);
      if (!b || b.sistema !== "dtcar-gestao" || !b.tabelas) throw new Error("Este arquivo não é um backup do DTCar Gestão.");
      const faltam = {};
      for (const [t] of TABELAS) {
        const linhas = b.tabelas[t] || []; if (!linhas.length) continue;
        if (t === "estoque_reserva") { faltam[t] = linhas; continue; }
        let ids; try { ids = new Set((await api.idsDe(t)).map(String)); } catch (e) { ids = new Set(); }
        const f = linhas.filter(l => !ids.has(String(l[chaveDe(t)])));
        if (f.length) faltam[t] = f;
      }
      setRest({ arquivo: arq.name, b, faltam });
    } catch (e) { setErro(e.message); }
  };
  const restaurar = async () => {
    const n = Object.entries(rest.faltam).filter(([t]) => t !== "estoque_reserva").reduce((s, [, l]) => s + l.length, 0);
    if (!await confirmar({ titulo: "Restaurar backup", texto: `Serão incluídos ${n} registro(s) que não existem mais no sistema. Nada do que existe hoje será alterado.`, botao: "Restaurar" })) return;
    const res = {}; setRest(r => ({ ...r, rodando: true, res }));
    try {
      for (const [t] of TABELAS) {
        const l = rest.faltam[t]; if (!l) continue; res[t] = { incluidos: 0, erros: 0 };
        for (let i = 0; i < l.length; i += 300) { const r = await api.backup.restaurar(t, l.slice(i, i + 300)); res[t].incluidos += r.incluidos; res[t].erros += r.erros; setRest(x => ({ ...x, res: { ...res } })); }
      }
      await recarregar(null, { completo: true }); avisar("Restauração concluída.");
      setRest(x => ({ ...x, rodando: false, feito: true, res: { ...res } }));
    } catch (e) { setErro("A restauração parou: " + e.message); setRest(x => ({ ...x, rodando: false })); }
  };
  const nFaltam = rest ? Object.entries(rest.faltam).filter(([t]) => t !== "estoque_reserva").reduce((s, [, l]) => s + l.length, 0) : 0;

  return html`<div class="pagina larga-media backup">
    <div class="painel-topo"><div><h1>Backup</h1><span class="sub">${ult ? `Último backup em ${fmtDataHora(ult.em)} por ${ult.por}${diasUlt ? ", há " + diasUlt + " dia(s)" : ", hoje"}` : "Nenhum backup feito por aqui ainda"}</span></div></div>
    ${erro ? html`<div class="erros">${erro}</div>` : null}
    <section class=${"card" + (diasUlt === null || diasUlt > 7 ? " card-alerta" : "")}>
      <h3>Fazer backup agora</h3>
      <p>Baixa um arquivo com todos os cadastros, O.S., itens, recibos, vendas, estoque e contas a pagar. Guarde em mais de um lugar (pen drive, Google Drive, e-mail). Recomendado: uma vez por semana.</p>
      ${origemBackup() === "pc" ? html`<div class="aviso">Sem internet: o backup sai da cópia do banco do PC (a última atualização com o servidor), com "copia-do-pc" no nome do arquivo.</div>` : null}
      <div class="acoes"><button type="button" class="btn btn-pri" disabled=${prog && !prog.fim} onClick=${baixar}>${prog && !prog.fim ? "Gerando…" : "Baixar backup"}</button></div>
      ${prog ? html`<ul class="ranking progresso">${prog.feito.map(([n, q]) => html`<li key=${n}><span>${n}</span><b>${q.toLocaleString("pt-BR")}</b></li>`)}${prog.atual ? html`<li><span>${prog.atual}</span><b>…</b></li>` : null}</ul>
        ${prog.fim ? html`<div class="aviso ok">Arquivo <b>${prog.fim.nomeArq}</b> salvo na pasta de downloads: ${prog.fim.total.toLocaleString("pt-BR")} registros, ${kb(prog.fim.tamanho)}.</div>` : null}` : null}
      <span class="dica">As fotos e assinaturas continuam guardadas no Supabase; o arquivo leva só a referência delas. O arquivo tem dados de clientes: guarde em local protegido (LGPD).</span>
    </section>
    <${Automaticos} onRestaurar=${async a => { await abrir(a); setTimeout(() => { const e = document.getElementById("bk-restaurar"); if (e) e.scrollIntoView({ behavior: "smooth", block: "start" }); }, 50); }} />
    <${CopiaLeitura} />
    <section class="card" id="bk-restaurar">
      <h3>Restaurar de um backup</h3>
      <p>Use se algum registro foi apagado por engano. O sistema compara o arquivo com o que existe hoje e inclui só o que estiver faltando. Nada que já existe é alterado ou apagado.</p>
      <div class="acoes"><label class="btn" for="bk-arq">Escolher arquivo de backup</label><input id="bk-arq" class="vh" type="file" accept=".gz,.json,application/json,application/gzip" onChange=${e => { const a = e.target.files[0]; e.target.value = ""; if (a) abrir(a); }} /></div>
      ${rest ? html`<div class="info">Arquivo ${rest.arquivo}: gerado em ${fmtDataHora(rest.b.gerado_em)}${rest.b.gerado_por ? " por " + rest.b.gerado_por : ""}.</div>
        ${nFaltam ? html`<ul class="ranking">${Object.entries(rest.faltam).filter(([t]) => t !== "estoque_reserva").map(([t, l]) => html`<li key=${t}><span>${NOME[t]}</span><b>${l.length.toLocaleString("pt-BR")} faltando</b>${rest.res && rest.res[t] ? html`<small class=${rest.res[t].erros ? "c-bad" : "c-ok"}>${rest.res[t].incluidos} incluído(s)${rest.res[t].erros ? ", " + rest.res[t].erros + " com erro" : ""}</small>` : null}</li>`)}</ul>
          ${rest.feito ? html`<div class="aviso ok">Restauração concluída.</div>` : html`<div class="acoes"><button type="button" class="btn btn-pri" disabled=${rest.rodando} onClick=${restaurar}>${rest.rodando ? "Restaurando…" : "Restaurar " + nFaltam.toLocaleString("pt-BR") + " registro(s)"}</button></div>`}`
          : html`<${Vazio}>Nada a restaurar: tudo o que está no arquivo já existe no sistema.</${Vazio}>`}` : null}
    </section>
  </div>`;
}
