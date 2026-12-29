// Teste da função "jarvis-consulta" (a porta restrita do Jarvis) sem rede e sem banco: tudo falso.
// Rodar: deno run -A teste/teste_jarvis_consulta.ts
// (a parte das gravações — gravacoes.ts — também roda no Node 22+: node --experimental-strip-types teste/teste_jarvis_consulta.ts)
// deno-lint-ignore-file no-explicit-any
const ok: string[] = [], falhas: string[] = [];
const confere = (n: string, c: boolean, x = "") => (c ? ok : falhas).push(n + (x ? " (" + x + ")" : ""));
const G: any = await import("../supabase/functions/jarvis-consulta/gravacoes.ts");
const { classificar, Proibido, PedidoRuim, osAbrir, osLancar, osTecnico, cadastro, agendar, orcamentoSalvar, orcamentoBuscar, minhasGravacoes, bancoRestrito, lerRespostaMcp } = G;
const AGORA = new Date("2026-12-08T15:00:00Z");

const lanca = (f: () => unknown) => { try { f(); return null; } catch (e) { return e; } };
// ---------- só as ações permitidas
for (const a of ["aprovar", "recusar", "excluir", "whatsapp_enviar_direto", "orcamento_aprovar", "alterar_os", "desconto_os", "emitir_boleto", "boleto",
  "movimentar_estoque", "produto", "whatsapp_enviar", "email_enviar", "saldo", "completa", "consultar", "transferir", ""]) {
  confere("403 para a ação " + (a || "(vazia)"), lanca(() => classificar({ acao: a })) instanceof Proibido);
}
confere("vigia_camera_pulso: só sinal de vida, campos e tipos conferidos", classificar({ acao: "vigia_camera_pulso", manual: true, vigiando: "manual", camera_ok: true, camera_sem_s: 0 }) === "vigia_camera_pulso"
  && classificar({ acao: "vigia_camera_pulso" }) === "vigia_camera_pulso"
  && lanca(() => classificar({ acao: "vigia_camera_pulso", manual: "sim" })) instanceof PedidoRuim
  && lanca(() => classificar({ acao: "vigia_camera_pulso", vigiando: "sempre" })) instanceof PedidoRuim
  && lanca(() => classificar({ acao: "vigia_camera_pulso", camera_sem_s: -1 })) instanceof PedidoRuim
  && lanca(() => classificar({ acao: "vigia_camera_pulso", texto: "oi" })) instanceof PedidoRuim);
confere("vigia_camera_aviso: só texto e PDF pequeno, sem escolher número", classificar({ acao: "vigia_camera_aviso", texto: "Pessoa na oficina" }) === "vigia_camera_aviso"
  && classificar({ acao: "vigia_camera_aviso", texto: "ok ok", pdf_b64: "JVBERi0=", nome: "fotos.pdf" }) === "vigia_camera_aviso"
  && lanca(() => classificar({ acao: "vigia_camera_aviso", texto: "oi oi", telefone: "5527999990000" })) instanceof PedidoRuim
  && lanca(() => classificar({ acao: "vigia_camera_aviso", texto: "x" })) instanceof PedidoRuim
  && lanca(() => classificar({ acao: "vigia_camera_aviso", texto: "ok ok", pdf_b64: "<script>" })) instanceof PedidoRuim
  && lanca(() => classificar({ acao: "vigia_camera_aviso", texto: "ok ok", nome: "../x.pdf" })) instanceof PedidoRuim);
confere("email_buscar: só leitura, campos e limites conferidos", classificar({ acao: "email_buscar", dias: 2 }) === "email_buscar"
  && classificar({ acao: "email_buscar" }) === "email_buscar"
  && lanca(() => classificar({ acao: "email_buscar", dias: 99 })) instanceof PedidoRuim
  && lanca(() => classificar({ acao: "email_buscar", incluir: "tudo" })) instanceof PedidoRuim
  && lanca(() => classificar({ acao: "email_buscar", pasta: "enviados" })) instanceof PedidoRuim
  && classificar({ acao: "email_buscar", conta: 2 }) === "email_buscar" && lanca(() => classificar({ acao: "email_buscar", conta: 3 })) instanceof PedidoRuim
  && classificar({ acao: "email_conectar", conta: 2 }) === "email_conectar" && lanca(() => classificar({ acao: "email_conectar", conta: 1 })) instanceof Proibido
  && lanca(() => classificar({ acao: "email_conectar" })) instanceof Proibido
  && lanca(() => classificar({ acao: "email_ler" })) instanceof Proibido
  && lanca(() => classificar({ acao: "email_responder" })) instanceof Proibido);
confere("placa só aceita acao e placa (forcar/completa recusados)", classificar({ acao: "placa", placa: "ABC1D23" }) === "placa"
  && lanca(() => classificar({ acao: "placa", placa: "ABC1D23", forcar: true })) instanceof PedidoRuim
  && lanca(() => classificar({ acao: "placa", placa: "ABC1D23", tipo: "completa" })) instanceof PedidoRuim);
confere("cpf só aceita acao e cpf", classificar({ acao: "cpf", cpf: "1" }) === "cpf" && lanca(() => classificar({ acao: "cpf", cpf: "1", chave: "x" })) instanceof PedidoRuim);
confere("pedido que não é objeto: 400", lanca(() => classificar(null)) instanceof PedidoRuim && lanca(() => classificar([])) instanceof PedidoRuim);
for (const k of ["itens_fora", "motivo", "aprovado_por", "forma_aprovacao"]) confere("orcamento_salvar com " + k + ": 403", lanca(() => classificar({ acao: "orcamento_salvar", [k]: "x" })) instanceof Proibido);
confere("orcamento_salvar com campo estranho: 400", lanca(() => classificar({ acao: "orcamento_salvar", situacao: "aprovado" })) instanceof PedidoRuim);
confere("ações permitidas passam", classificar({ acao: "orcamento_salvar", numero: 1, itens_incluir: [] }) === "orcamento_salvar" && classificar({ acao: "agendar", data: "2026-12-10" }) === "agendar"
  && classificar({ acao: "orcamento_buscar" }) === "orcamento_buscar" && classificar({ acao: "minhas_gravacoes" }) === "minhas_gravacoes");
confere("linha pessoal do WhatsApp: ler/resumo/enviar passam; campo estranho e sem telefone recusados", classificar({ acao: "zap_pessoal_resumo" }) === "zap_pessoal"
  && classificar({ acao: "zap_pessoal_ler", telefone: "27999990000" }) === "zap_pessoal" && classificar({ acao: "zap_pessoal_enviar", telefone: "27999990000", texto: "oi", confirmar: false }) === "zap_pessoal"
  && lanca(() => classificar({ acao: "zap_pessoal_ler" })) instanceof PedidoRuim && lanca(() => classificar({ acao: "zap_pessoal_enviar", telefone: "1", texto: "x", grupo: "y" })) instanceof PedidoRuim);
{
  const Z: any = await import("../supabase/functions/jarvis-consulta/zappessoal.ts");
  const chamadas: any[] = [];
  const admin = async () => ({ rpc: async (fn: string, a: any) => { chamadas.push([fn, a]); return { data: { id: 7, repetida: false }, error: null }; } });
  const p = await Z.zapPessoal({ acao: "zap_pessoal_enviar", telefone: "(27) 99769-6545", texto: " oi " }, { adm: {}, admin, enviosLigados: true });
  confere("zap pessoal: sem confirmar só dá a prévia e não envia", p.ok && p.enviada === false && p.previa.telefone === "5527997696545" && chamadas.length === 0);
  const e = await Z.zapPessoal({ acao: "zap_pessoal_enviar", telefone: "27997696545", texto: "oi", confirmar: true }, { adm: {}, admin, enviosLigados: true });
  confere("zap pessoal: confirmar=true enfileira pela função do sistema", e.enviada === true && chamadas[0][0] === "whatsapp_pessoal_enviar" && chamadas[0][1].p_texto === "oi");
  confere("zap pessoal: envios desligados = 403", (await Z.zapPessoal({ acao: "zap_pessoal_enviar", telefone: "27997696545", texto: "oi", confirmar: true }, { adm: {}, admin, enviosLigados: false }).catch((x: any) => x)) instanceof Proibido);
  // grupo só do Danilo (v96)
  const gr = [{ jid: "1@g.us", nome: "Link", liberado: true, participantes: 1 }, { jid: "2@g.us", nome: "Novo", liberado: false, participantes: 1 }];
  const adminG = async () => ({ rpc: async (fn: string, a: any) => { chamadas.push([fn, a]); return fn === "whatsapp_pessoal_grupos_listar" ? { data: gr, error: null } : { data: { id: 9, repetida: false }, error: null }; } });
  const n0 = chamadas.length;
  const pg = await Z.zapPessoal({ acao: "zap_pessoal_enviar_grupo", grupo: " link ", texto: "Teste do Jarvis, pode ignorar" }, { adm: {}, admin: adminG, enviosLigados: true });
  confere("grupo: sem confirmar só dá a prévia (nome sem acento/caixa) e não enfileira", pg.ok && pg.enviada === false && pg.previa.grupo === "Link" && !chamadas.slice(n0).some((x: any) => x[0] === "whatsapp_pessoal_enviar_grupo"));
  const pe = await Z.zapPessoal({ acao: "zap_pessoal_enviar_grupo", grupo: "Link", texto: "Teste", confirmar: true }, { adm: {}, admin: adminG, enviosLigados: true });
  confere("grupo: confirmar=true enfileira pela função do sistema com o jid certo", pe.enviada === true && chamadas.some((x: any) => x[0] === "whatsapp_pessoal_enviar_grupo" && x[1].p_jid === "1@g.us"));
  const nl = await Z.zapPessoal({ acao: "zap_pessoal_enviar_grupo", grupo: "Novo", texto: "x", confirmar: true }, { adm: {}, admin: adminG, enviosLigados: true });
  confere("grupo: não liberado e inexistente são recusados sem enfileirar", nl.ok === false && /liberado/.test(nl.erro)
    && (await Z.zapPessoal({ acao: "zap_pessoal_enviar_grupo", grupo: "Familia", texto: "x", confirmar: true }, { adm: {}, admin: adminG, enviosLigados: true })).ok === false);
  confere("grupo: envios desligados = 403", (await Z.zapPessoal({ acao: "zap_pessoal_enviar_grupo", grupo: "Link", texto: "x", confirmar: true }, { adm: {}, admin: adminG, enviosLigados: false }).catch((x: any) => x)) instanceof Proibido);
  confere("grupo: ações passam pela classificação e exigem o campo grupo", classificar({ acao: "zap_pessoal_grupos" }) === "zap_pessoal" && classificar({ acao: "zap_pessoal_enviar_grupo", grupo: "Link", texto: "x" }) === "zap_pessoal"
    && lanca(() => classificar({ acao: "zap_pessoal_enviar_grupo", texto: "x" })) instanceof PedidoRuim && lanca(() => classificar({ acao: "zap_pessoal_enviar_grupo", grupo: "L", texto: "x", jid: "1@g.us" })) instanceof PedidoRuim);
  confere("zap pessoal: texto vazio e grande recusados", (await Z.zapPessoal({ acao: "zap_pessoal_enviar", telefone: "27997696545", texto: " " }, { adm: {}, admin, enviosLigados: true }).catch((x: any) => x)) instanceof PedidoRuim
    && (await Z.zapPessoal({ acao: "zap_pessoal_enviar", telefone: "27997696545", texto: "a".repeat(1201) }, { adm: {}, admin, enviosLigados: true }).catch((x: any) => x)) instanceof PedidoRuim);
  // modo ausente (v97)
  const cA: any[] = []; let semEx = true;
  const adminA = async () => ({ rpc: async (fn: string, a: any) => { cA.push([fn, a]);
    if (fn === "whatsapp_pessoal_contato_buscar") return { data: a.p_nome === "mãe" ? [{ nome: "Mãe", telefone: "5527911110000" }] : a.p_nome === "ana" ? [{ nome: "Ana", telefone: "5527900000001" }, { nome: "Ana Paula", telefone: "5527900000002" }] : [], error: null };
    if (fn === "whatsapp_pessoal_ausente_excecoes") return { data: semEx ? [] : [{ nome: "Mãe", final: "0000" }], error: null };
    if (fn === "whatsapp_pessoal_ausente_resumos_novos") return { data: [{ id: 5, texto: "r" }], error: null };
    if (fn === "whatsapp_pessoal_ausente_desligar") return { data: { ativo: false, resumo: { texto: "resumo" } }, error: null };
    return { data: { ativo: true }, error: null }; } });
  const DA = { adm: {}, admin: adminA, enviosLigados: true };
  const pv = await Z.zapPessoal({ acao: "zap_pessoal_ausente_ligar", horas: 3, recado: "Ele volta amanhã às 8h." }, DA);
  confere("ausente: sem exceções cadastradas a primeira vez pergunta antes", pv.ok === false && pv.precisa_excecoes === true && !cA.some((x) => x[0] === "whatsapp_pessoal_ausente_ligar"));
  const pn = await Z.zapPessoal({ acao: "zap_pessoal_ausente_ligar", horas: 3, recado: "Volto já.", sem_excecoes: true }, DA);
  confere("ausente: 'não há exceções' libera a prévia", pn.ok && pn.ligado === false);
  semEx = false;
  const pa = await Z.zapPessoal({ acao: "zap_pessoal_ausente_ligar", horas: 3, recado: "Ele volta amanhã às 8h." }, DA);
  confere("ausente: sem confirmar só dá a prévia; o texto abre com 'assistente automático' e não tem nome", pa.ok && pa.ligado === false && /^Olá! Sou um assistente automático\. Ele volta/.test(pa.previa.texto)
    && !/jarvis|cl[aá]udia/i.test(pa.previa.texto) && !cA.some((x) => x[0] === "whatsapp_pessoal_ausente_ligar"));
  const pl = await Z.zapPessoal({ acao: "zap_pessoal_ausente_ligar", horas: 3, recado: "Ele volta amanhã às 8h.", confirmar: true }, DA);
  confere("ausente: confirmar liga pela função do banco com o texto completo", pl.ligado === true && cA.some((x) => x[0] === "whatsapp_pessoal_ausente_ligar" && /^Olá! Sou um assistente automático\./.test(x[1].p_texto)));
  confere("ausente: envios desligados = 403", (await Z.zapPessoal({ acao: "zap_pessoal_ausente_ligar", horas: 3, recado: "Volto já.", confirmar: true }, { ...DA, enviosLigados: false }).catch((x: any) => x)) instanceof Proibido);
  confere("ausente: sem recado, sem horário, muito curto e muito longo recusados",
    (await Z.zapPessoal({ acao: "zap_pessoal_ausente_ligar", horas: 3, recado: " " }, DA).catch((x: any) => x)) instanceof PedidoRuim
    && (await Z.zapPessoal({ acao: "zap_pessoal_ausente_ligar", recado: "Volto já." }, DA).catch((x: any) => x)) instanceof PedidoRuim
    && (await Z.zapPessoal({ acao: "zap_pessoal_ausente_ligar", horas: 0.02, recado: "Volto já." }, DA).catch((x: any) => x)) instanceof PedidoRuim
    && (await Z.zapPessoal({ acao: "zap_pessoal_ausente_ligar", horas: 60, recado: "Volto já." }, DA).catch((x: any) => x)) instanceof PedidoRuim);
  const ex1 = await Z.zapPessoal({ acao: "zap_pessoal_ausente_excecao", nome: "mãe" }, DA);
  confere("ausente: exceção por nome mostra quem é (sem telefone inteiro) e só marca com confirmar", ex1.ok && ex1.feito === false && ex1.previa.final === "0000" && !JSON.stringify(ex1).includes("5527911110000"));
  const ex2 = await Z.zapPessoal({ acao: "zap_pessoal_ausente_excecao", nome: "mãe", confirmar: true }, DA);
  confere("ausente: exceção confirmada chama a função do banco", ex2.feito === true && cA.some((x) => x[0] === "whatsapp_pessoal_ausente_excecao" && x[1].p_telefone === "5527911110000" && x[1].p_remover === false));
  const ex3 = await Z.zapPessoal({ acao: "zap_pessoal_ausente_excecao", nome: "ana" }, DA);
  confere("ausente: nome repetido pergunta qual (só o final do número)", ex3.ok === false && ex3.opcoes.length === 2 && !JSON.stringify(ex3).includes("5527900000001"));
  confere("ausente: nome que não existe pede o número", (await Z.zapPessoal({ acao: "zap_pessoal_ausente_excecao", nome: "zé" }, DA)).ok === false);
  const rn = await Z.zapPessoal({ acao: "zap_pessoal_ausente_resumo", novos: true }, DA);
  const rv = await Z.zapPessoal({ acao: "zap_pessoal_ausente_resumo", visto: 5 }, DA);
  confere("ausente: resumos novos e marcar visto", rn.resumos.length === 1 && rv.ok && cA.some((x) => x[0] === "whatsapp_pessoal_ausente_resumo_visto" && x[1].p_id === 5));
  const ds = await Z.zapPessoal({ acao: "zap_pessoal_ausente_desligar" }, DA);
  confere("ausente: desligar devolve o resumo", ds.ok && ds.resumo.texto === "resumo");
  confere("ausente: ações passam pela classificação e campo estranho é recusado", classificar({ acao: "zap_pessoal_ausente" }) === "zap_pessoal" && classificar({ acao: "zap_pessoal_ausente_resumo" }) === "zap_pessoal"
    && lanca(() => classificar({ acao: "zap_pessoal_ausente_ligar", recado: "x", jid: "1" })) instanceof PedidoRuim);
}

// ---------- banco falso
type Linha = Record<string, any>;
function bancoFalso(tabelas: Record<string, Linha[]>) {
  const gravados: { tabela: string; linha: Linha }[] = [];
  const from = (t: string) => {
    let linhas = [...(tabelas[t] || [])], inserir: Linha | null = null;
    const q: any = {
      select: () => q, eq: (k: string, v: any) => { linhas = linhas.filter((l) => l[k] === v); return q; }, in: (k: string, v: any[]) => { linhas = linhas.filter((l) => v.includes(l[k])); return q; },
      like: (k: string, p: string) => { const re = new RegExp("^" + p.replace(/%/g, ".*") + "$"); linhas = linhas.filter((l) => re.test(l[k])); return q; },
      gte: (k: string, v: any) => { linhas = linhas.filter((l) => l[k] >= v); return q; },
      order: () => q, limit: (n: number) => { linhas = linhas.slice(0, n); return q; },
      maybeSingle: () => Promise.resolve({ data: linhas[0] || null, error: null }),
      single: () => { if (inserir) { const l = { id: "novo-" + (gravados.length), ...inserir }; gravados.push({ tabela: t, linha: l }); (tabelas[t] ||= []).push(l); return Promise.resolve({ data: l, error: null }); } return Promise.resolve({ data: linhas[0], error: null }); },
      insert: (l: Linha) => { inserir = l; const p: any = Promise.resolve({ error: null }); p.select = () => q; if (t !== "agendamentos") { gravados.push({ tabela: t, linha: l }); (tabelas[t] ||= []).push(l); } return p; },
      then: (r: any) => r({ data: linhas, error: null }),
    };
    return q;
  };
  return { from, gravados, rpc: (fn: string, a: any) => Promise.resolve({ data: { fn, a }, error: null }) };
}
const base = () => ({
  clientes: [{ id: "c1", nome: "FULANO", telefone: "27999990000" }],
  veiculos: [{ id: "v1", placa: "ABC1D23", marca: "Fiat", modelo: "Uno", ano: 2012, cor: "Prata", motor: "1.0" }],
  agendamentos: [],
  orcamentos: [{ id: "o1", numero: 1, situacao: "elaboracao" }, { id: "o2", numero: 2, situacao: "aprovado", os_numero: 900 }, { id: "o3", numero: 3, situacao: "recusado" }, { id: "o4", numero: 4, situacao: "enviado" }],
  agente_acoes: [{ id: "a1", em: "2026-12-08", ferramenta: "jarvis:agendar", pedido: "x", tabela: "agendamentos", registro: "r" }, { id: "a2", em: "2026-12-07", ferramenta: "orcamento", pedido: "do Danilo", tabela: "orcamentos", registro: "z" }],
});

// ---------- O.S. (v80)
{
  confere("abrir_os e lancar_itens_os (nomes do conector) também passam", classificar({ acao: "abrir_os", placa: "A" }) === "os_abrir" && classificar({ acao: "lancar_itens_os", numero: 1, itens: [] }) === "os_lancar");
  confere("os_abrir e os_lancar passam", classificar({ acao: "os_abrir", placa: "ABC1D23" }) === "os_abrir" && classificar({ acao: "os_lancar", numero: 1, itens: [] }) === "os_lancar");
  confere("os_lancar com campo estranho: 400", lanca(() => classificar({ acao: "os_lancar", numero: 1, status: "entregue" })) instanceof PedidoRuim);
  const ch: any[] = [];
  const c2 = async (f: string, a: any) => { ch.push({ f, a }); return { ok: true, dados: { gravado: a.confirmar === true } }; };
  const dd: any = { adm: bancoFalso(base()), chamar: c2 };
  let x: any = await osAbrir({ acao: "os_abrir", placa: "ABC1D23", reclamacao: "ruído  na frente", pedido: "abra OS" }, dd);
  confere("os_abrir sem KM usa 0, prévia por padrão", ch[0].f === "abrir_os" && ch[0].a.km === "0" && ch[0].a.confirmar === false && ch[0].a.pedido.startsWith("[Jarvis]") && x.avisos_jarvis.length === 1, JSON.stringify(ch[0]));
  x = await osLancar({ acao: "os_lancar", numero: 1927, confirmar: true, itens: [{ tipo: "peca", descricao: "pastilha de freio", qtd: 1.5, valor_unit: 100 }, { tipo: "servico", descricao: "troca", qtd: 1, valor_unit: 50 }] }, dd);
  const it = ch[1].a.itens;
  confere("os_lancar: caixa alta, peça inteira, confirma só se pedido", ch[1].f === "lancar_itens_os" && it[0].descricao === "PASTILHA DE FREIO" && it[0].qtd === 2 && it[1].descricao === "TROCA" && ch[1].a.confirmar === true && x.avisos_jarvis.length === 1, JSON.stringify(ch[1]));
  confere("os_lancar sem número: 400", await osLancar({ acao: "os_lancar", itens: [{}] }, dd).then(() => false, (e: any) => e instanceof PedidoRuim));
  confere("os_lancar item com campo estranho: 400", await osLancar({ acao: "os_lancar", numero: 1, itens: [{ tipo: "peca", descricao: "x", valor_unit: 1, status: "a" }] }, dd).then(() => false, (e: any) => e instanceof PedidoRuim));
  x = await osTecnico({ acao: "os_tecnico", numero: 1978, tecnico: " João ", confirmar: false }, dd);
  const t = ch[ch.length - 1];
  confere("os_tecnico manda só dados.tecnico", t.f === "alterar_os" && JSON.stringify(Object.keys(t.a).sort()) === JSON.stringify(["confirmar", "dados", "numero", "pedido"]) && t.a.dados.tecnico === "João" && t.a.confirmar === false, JSON.stringify(t));
  confere("os_tecnico: campo estranho e sem técnico: 400", lanca(() => classificar({ acao: "os_tecnico", numero: 1, tecnico: "a", dados: {} })) instanceof PedidoRuim && await osTecnico({ numero: 1, tecnico: "" }, dd).then(() => false, (e: any) => e instanceof PedidoRuim));
  const rr: any[] = []; const br = bancoRestrito({ rpc: (f: string) => { rr.push(f); return Promise.resolve({}); }, from: () => ({}) });
  await br.rpc("agente_abrir_os", {}); await br.rpc("agente_lancar_itens_os", {}); const nega: any = await br.rpc("agente_a_receber", {});
  confere("banco restrito liga só as duas funções novas", rr.join() === "jarvis_abrir_os,jarvis_lancar_itens_os" && !!nega.error);
}

// ---------- baixa de O.S. e desfazer (v98)
{
  confere("receber_os e cancelar_recibo (nomes do conector) passam", classificar({ acao: "receber_os", numero: 1, forma: "PIX" }) === "os_receber" && classificar({ acao: "cancelar_recibo", numero: 5 }) === "recibo_cancelar");
  confere("os_cancelar e os_tirar_itens passam", classificar({ acao: "os_cancelar", numero: 1 }) === "os_cancelar" && classificar({ acao: "os_tirar_itens", numero: 1, desde: "2026-12-23T10:00:00Z" }) === "os_tirar_itens");
  for (const [a, extra] of [["receber_os", { cliente_id: "x" }], ["cancelar_recibo", { forma: "PIX" }], ["os_cancelar", { dados: {} }], ["os_tirar_itens", { itens_remover: ["a"] }]] as any[]) {
    confere("campo estranho em " + a + ": 400", lanca(() => classificar({ acao: a, numero: 1, ...extra })) instanceof PedidoRuim);
  }
  const ch: any[] = [];
  const dd: any = { adm: bancoFalso(base()), chamar: async (f: string, a: any) => { ch.push({ f, a }); return { ok: true, dados: { gravado: a.confirmar === true, recibo: 77 } }; } };
  let x: any = await G.osReceber({ acao: "receber_os", numero: 1957, forma: " pix ", valor: 200, pedido: "o Fulano pagou" }, dd);
  confere("os_receber: prévia por padrão, forma obrigatória, pedido marcado", ch[0].f === "receber_os" && ch[0].a.confirmar === false && ch[0].a.forma === "pix" && ch[0].a.valor === 200 && ch[0].a.pedido.startsWith("[Jarvis]") && x.ok === true, JSON.stringify(ch[0]));
  x = await G.osReceber({ numero: 1957, forma: "PIX", confirmar: true }, dd);
  confere("os_receber: confirma só com confirmar=true", ch[1].a.confirmar === true && x.gravado === true);
  confere("os_receber sem forma ou valor inválido: 400", await G.osReceber({ numero: 1, forma: "" }, dd).then(() => false, (e: any) => e instanceof PedidoRuim)
    && await G.osReceber({ numero: 1, forma: "PIX", valor: -5 }, dd).then(() => false, (e: any) => e instanceof PedidoRuim)
    && await G.osReceber({ forma: "PIX" }, dd).then(() => false, (e: any) => e instanceof PedidoRuim));
  await G.reciboCancelar({ numero: 9, motivo: "engano" }, dd);
  confere("recibo_cancelar: prévia por padrão e motivo", ch[2].f === "cancelar_recibo" && ch[2].a.confirmar === false && ch[2].a.numero === 9 && ch[2].a.motivo === "engano", JSON.stringify(ch[2]));
  await G.osCancelar({ numero: 1990 }, dd);
  confere("os_cancelar: alterar_os acao=cancelar com motivo padrão, prévia", ch[3].f === "alterar_os" && ch[3].a.acao === "cancelar" && ch[3].a.confirmar === false && ch[3].a.motivo.length > 5, JSON.stringify(ch[3]));
  // itens: só os do histórico do Jarvis
  const bd = base() as any;
  bd.ordens = [{ id: "os1", numero: 1991, total: 400, status: "diagnostico" }];
  bd.agente_acoes = [{ id: "ac1", em: "2026-12-23T10:00:00Z", ferramenta: "lancar_itens_os", registro: "os1", depois: { itens: [{ id: "i1" }, { id: "i2" }] }, desfeita_em: null },
    { id: "ac2", em: "2026-12-23T11:00:00Z", ferramenta: "lancar_itens_os", registro: "os1", depois: { itens: [{ id: "i3" }] }, desfeita_em: "2026-12-23T12:00:00Z" }];
  bd.os_itens = [{ id: "i1", descricao: "A", qtd: 1, valor_unit: 10 }, { id: "i2", descricao: "B", qtd: 1, valor_unit: 20 }, { id: "i9", descricao: "DA TELA", qtd: 1, valor_unit: 5 }];
  const d3: any = { adm: bancoFalso(bd), chamar: dd.chamar };
  x = await G.osTirarItens({ numero: 1991, desde: "2026-12-23T09:59:00Z" }, d3);
  const t = ch[ch.length - 1];
  confere("os_tirar_itens: só os ids do histórico, ainda vivos, que não foram desfeitos", t.f === "alterar_os" && JSON.stringify(t.a.itens_remover) === '["i1","i2"]' && t.a.confirmar === false, JSON.stringify(t));
  confere("os_tirar_itens sem desde: 400", await G.osTirarItens({ numero: 1991 }, d3).then(() => false, (e: any) => e instanceof PedidoRuim));
  const rr: any[] = []; const br = bancoRestrito({ rpc: (f: string) => { rr.push(f); return Promise.resolve({}); }, from: () => ({}) });
  await br.rpc("agente_receber_os", {}); await br.rpc("agente_fazer", { p_acao: "cancelar_recibo", p: {} });
  await br.rpc("agente_fazer", { p_acao: "alterar_os", p: { acao: "cancelar" } }); await br.rpc("agente_fazer", { p_acao: "alterar_os", p: { itens_remover: ["a"] } });
  await br.rpc("agente_fazer", { p_acao: "alterar_os", p: { dados: { tecnico: "a" } } });
  confere("banco restrito: baixa e desfazer em funções próprias; técnico segue na dele", rr.join() === "jarvis_receber_os,jarvis_fazer_desfazer,jarvis_fazer_desfazer,jarvis_fazer_desfazer,jarvis_fazer_os_tecnico", rr.join());
}

// ---------- vigia do WhatsApp (v99): só situação, só leitura
{
  confere("whatsapp_situacao passa; qualquer campo a mais: 400", classificar({ acao: "whatsapp_situacao" }) === "whatsapp_situacao"
    && lanca(() => classificar({ acao: "whatsapp_situacao", telefone: "1" })) instanceof PedidoRuim);
  for (const a of ["whatsapp_conversas", "whatsapp_ler", "whatsapp_enviar", "whatsapp_cancelar"]) confere("403 para " + a, lanca(() => classificar({ acao: a })) instanceof Proibido);
  const rp: string[] = [];
  const dw: any = { adm: { rpc: (f: string) => { rp.push(f); return Promise.resolve({ data: { situacao: "conectado", nao_lidas: 2 }, error: null }); } } };
  const x: any = await G.whatsappSituacao({ acao: "whatsapp_situacao" }, dw);
  confere("whatsapp_situacao chama só a função de leitura sem dado pessoal", rp.join() === "jarvis_whatsapp_situacao" && x.ok === true && x.situacao === "conectado");
  const ruim: any = await G.whatsappSituacao({}, { adm: { rpc: () => Promise.resolve({ data: null, error: { message: "segredo interno" } }) } });
  confere("erro do banco não vaza a mensagem", ruim.ok === false && !/segredo/.test(JSON.stringify(ruim)));
}

// ---------- cadastro (v89): só criar
{
  confere("salvar_cadastro passa", classificar({ acao: "salvar_cadastro", tipo: "cliente", campos: { nome: "A" } }) === "cadastro");
  for (const k of ["id", "codigo", "placa"]) confere("403 para cadastro com " + k, lanca(() => classificar({ acao: "salvar_cadastro", tipo: "veiculo", campos: {}, [k]: "x" })) instanceof Proibido);
  const ch: any[] = [];
  const dd: any = { adm: bancoFalso(base()), chamar: async (f: string, a: any) => { ch.push({ f, a }); return { ok: true, dados: { gravado: a.confirmar === true } }; } };
  await cadastro({ acao: "salvar_cadastro", tipo: "veiculo", campos: { placa: "QZX9K87" } }, dd);
  confere("cadastro: sempre criar, prévia por padrão", ch[0].f === "salvar_cadastro" && ch[0].a.acao === "criar" && ch[0].a.confirmar === false && ch[0].a.pedido === "[Jarvis]", JSON.stringify(ch[0]));
  confere("cadastro: tipo errado: 400", await cadastro({ tipo: "ordem", campos: {} }, dd).then(() => false, (e: any) => e instanceof PedidoRuim));
  const rr: string[] = []; const br = bancoRestrito({ rpc: (f: string) => { rr.push(f); return Promise.resolve({}); }, from: () => ({}) });
  await br.rpc("agente_fazer", { p_acao: "salvar_cadastro" }); await br.rpc("agente_fazer", { p_acao: "alterar_os" });
  confere("banco restrito: cadastro e técnico em funções separadas", rr.join() === "jarvis_fazer_cadastro,jarvis_fazer_os_tecnico", rr.join());
}

// ---------- custo da peça (v94): só id e custo_unit
{
  const ch: any[] = [];
  const dd: any = { adm: bancoFalso(base()), chamar: async (f: string, a: any) => { ch.push({ f, a }); return { ok: true, dados: { gravado: a.confirmar === true } }; } };
  confere("os_custo passa", classificar({ acao: "os_custo", numero: 1, itens: [] }) === "os_custo");
  confere("os_custo com campo estranho: 400", lanca(() => classificar({ acao: "os_custo", numero: 1, itens: [], dados: {} })) instanceof PedidoRuim);
  confere("alterar_os segue proibida ao Jarvis", lanca(() => classificar({ acao: "alterar_os", numero: 1 })) instanceof Proibido);
  await G.osCusto({ numero: 1992, itens: [{ id: "i1", custo_unit: 12.345 }] }, dd);
  confere("os_custo: prévia por padrão, só itens_alterar com custo", ch[0].f === "alterar_os" && JSON.stringify(Object.keys(ch[0].a).sort()) === JSON.stringify(["confirmar", "itens_alterar", "numero", "pedido"]) && ch[0].a.confirmar === false && JSON.stringify(ch[0].a.itens_alterar) === '[{"id":"i1","custo_unit":12.35}]', JSON.stringify(ch[0]));
  for (const ruim of [[{ id: "i1", custo_unit: 0 }], [{ id: "i1", custo_unit: "5" }], [{ id: "i1", custo_unit: 5, valor_unit: 9 }], [{ custo_unit: 5 }], []]) {
    confere("os_custo item ruim: 400 " + JSON.stringify(ruim), await G.osCusto({ numero: 1, itens: ruim }, dd).then(() => false, (e: any) => e instanceof PedidoRuim));
  }
  const rr: string[] = []; const br = bancoRestrito({ rpc: (f: string) => { rr.push(f); return Promise.resolve({}); }, from: () => ({}) });
  await br.rpc("agente_fazer", { p_acao: "alterar_os", p: { numero: 1, itens_alterar: [{}] } }); await br.rpc("agente_fazer", { p_acao: "alterar_os", p: { numero: 1, dados: { tecnico: "a" } } });
  confere("banco restrito: custo vai para a função do custo", rr.join() === "jarvis_fazer_os_custo,jarvis_fazer_os_tecnico", rr.join());
}

// ---------- agendar
let adm = bancoFalso(base()), chamadas: any[] = [];
const chamar = async (f: string, a: any) => { chamadas.push({ f, a }); return { ok: true, dados: { gravado: a.confirmar === true, eco: a } }; };
let d: any = { adm, chamar, agora: () => AGORA };
let r: any = await agendar({ data: "2026-12-10", hora: "09:30", cliente_id: "c1", placa: "abc-1d23", servico: "Revisão", pedido: "marcar o Fulano" }, d);
confere("agendar sem confirmar: prévia, nada gravado", r.ok === true && r.gravado === false && r.agendamento.veiculo.placa === "ABC1D23" && r.agendamento.cliente.nome === "FULANO" && r.agendamento.situacao === "agendado"
  && r.agendamento.criado_por_nome === "Jarvis" && adm.gravados.length === 0, JSON.stringify(r));
r = await agendar({ data: "2026-12-10", cliente_id: "c1", servico: "Revisão", confirmar: true, pedido: "p" }, d);
confere("agendar confirmado: grava o agendamento e o histórico com a marca do Jarvis", r.ok === true && r.gravado === true && adm.gravados.some((g) => g.tabela === "agendamentos")
  && adm.gravados.some((g) => g.tabela === "agente_acoes" && g.linha.ferramenta === "jarvis:agendar" && /Jarvis/.test(g.linha.confirmado_por)), JSON.stringify(adm.gravados));
confere("agendar não grava em outra tabela", adm.gravados.every((g) => ["agendamentos", "agente_acoes"].includes(g.tabela)));
r = await agendar({ data: "2026-12-10", cliente: { nome: "beltrano", telefone: "27988887777" }, servico: "Freio", confirmar: true }, { ...d, adm: bancoFalso(base()) });
confere("cliente digitado vai em maiúsculas, sem cliente_id", r.gravado === true && r.agendamento.cliente.nome === "BELTRANO" && r.agendamento.cliente_id === null);
r = await agendar({ data: "2026-12-10", servico: "", confirmar: true }, { ...d, adm: bancoFalso(base()) });
confere("faltando cliente e serviço: erros e não grava", r.ok === false && r.gravado === false && r.erros.length === 2);
r = await agendar({ data: "2026-02-30", cliente_id: "c1", servico: "x", confirmar: true }, { ...d, adm: bancoFalso(base()) });
confere("dia impossível: erro", r.ok === false && /dia/i.test(r.erros[0]));
r = await agendar({ data: "2026-12-01", cliente_id: "c1", servico: "x" }, { ...d, adm: bancoFalso(base()) });
confere("dia que já passou: só avisa", r.ok === true && r.avisos.some((a: string) => /passou/.test(a)));
r = await agendar({ data: "2026-12-10", hora: "25:00", cliente_id: "c1", servico: "x" }, { ...d, adm: bancoFalso(base()) });
confere("hora inválida: erro", r.ok === false && /Horário/.test(r.erros[0]));
r = await agendar({ data: "2026-12-10", cliente_id: "nao-existe", servico: "x", confirmar: true }, { ...d, adm: bancoFalso(base()) });
confere("cliente fora do cadastro: erro, não grava", r.ok === false && r.gravado === false);

// ---------- orçamento: só enquanto é orçamento
chamadas = []; adm = bancoFalso(base()); d = { adm, chamar, agora: () => AGORA };
r = await orcamentoSalvar({ acao: "orcamento_salvar", cliente: { nome: "X", telefone: "27999990000" }, placa: "ABC1D23", itens_incluir: [{ tipo: "servico", descricao: "Troca de óleo", valor_unit: 100 }] }, d);
confere("orçamento novo: usa a ferramenta orcamento com acao salvar, confirmar=false e marca o Jarvis", chamadas.length === 1 && chamadas[0].f === "orcamento" && chamadas[0].a.acao === "salvar" && chamadas[0].a.confirmar === false
  && /criado pelo Jarvis/.test(chamadas[0].a.obs_internas) && r.ok === true);
r = await orcamentoSalvar({ acao: "orcamento_salvar", numero: 1, confirmar: true, itens_remover: ["x"] }, d);
confere("orçamento em elaboração: edita com confirmar=true", r.ok === true && chamadas[1].a.confirmar === true && chamadas[1].a.numero === 1 && chamadas[1].a.obs_internas === undefined);
r = await orcamentoSalvar({ acao: "orcamento_salvar", numero: 4, confirmar: false }, d);
confere("orçamento enviado ainda é orçamento: edita", r.ok === true);
const n0 = chamadas.length;
for (const n of [2, 3]) {
  const e = await orcamentoSalvar({ acao: "orcamento_salvar", numero: n, confirmar: true }, d).then(() => null, (x: unknown) => x);
  confere("orçamento " + n + " (aprovado/recusado): 403, só leitura", e instanceof Proibido && chamadas.length === n0, String(e));
}
confere("orçamento inexistente: 400", await orcamentoSalvar({ acao: "orcamento_salvar", numero: 99 }, d).then(() => null, (x: unknown) => x) instanceof PedidoRuim);
confere("o aviso do aprovado diz que virou O.S.", /O\.S\. 900/.test(String(await orcamentoSalvar({ numero: 2 }, d).then(() => "", (x: Error) => x.message))));
chamadas = [];
r = await orcamentoBuscar({ acao: "orcamento_buscar", numero: 2 }, d);
confere("buscar usa buscar_orcamento (leitura, qualquer situação)", chamadas.length === 1 && chamadas[0].f === "buscar_orcamento" && r.ok === true && chamadas[0].a.acao === undefined);

// ---------- minhas gravações
r = await minhasGravacoes({ acao: "minhas_gravacoes" }, d);
confere("minhas_gravacoes: só as linhas jarvis:…, sem antes/depois", r.quantidade === 1 && r.gravacoes[0].ferramenta === "jarvis:agendar" && !("antes" in r.gravacoes[0]) && !("depois" in r.gravacoes[0]));

// ---------- banco restrito entregue à ferramenta do conector
const brutos: any = bancoFalso(base()), rest = bancoRestrito(brutos);
confere("restrito: rpc agente_exige_admin passa; orcamento_salvar vira jarvis_orcamento_salvar", (await rest.rpc("agente_exige_admin")).error === null
  && (await rest.rpc("orcamento_salvar", { p: 1 })).data.fn === "jarvis_orcamento_salvar");
  confere("restrito: agente_fazer vira jarvis_fazer_os_tecnico (a função do banco só aceita alterar_os com tecnico)", (await rest.rpc("agente_fazer", { p_acao: "alterar_os" })).data.fn === "jarvis_fazer_os_tecnico");
for (const fn of ["orcamento_aprovar", "receber_os", "sincronizar_alteracao_os", "abrir_os", "lancar_itens_os"]) {
  confere("restrito: rpc " + fn + " bloqueada", (await rest.rpc(fn, {})).error !== null);
}
confere("restrito: leitura de orcamentos/clientes/veiculos liberada", ["orcamentos", "orcamento_itens", "clientes", "veiculos", "config"].every((t) => !lanca(() => rest.from(t).select("*"))));
for (const t of ["ordens", "os_itens", "contas", "recibos", "boletos", "produtos", "estoque_mov", "segredos", "perfis", "funcionarios"]) confere("restrito: tabela " + t + " bloqueada", lanca(() => rest.from(t)) instanceof Proibido);
for (const m of ["delete", "update", "insert", "upsert"]) confere("restrito: " + m + " em orcamentos bloqueado", lanca(() => rest.from("orcamentos")[m]({})) instanceof Proibido);
await rest.from("agente_acoes").insert({ ferramenta: "orcamento", pedido: "p", tabela: "orcamentos", registro: "1", confirmado_por: "Danilo (conector)" });
const hist = brutos.gravados.find((g: any) => g.tabela === "agente_acoes");
confere("restrito: o histórico do conector sai como jarvis:… e com a marca do Jarvis", hist && hist.linha.ferramenta === "jarvis:orcamento" && /Jarvis/.test(hist.linha.confirmado_por) && !/conector/.test(hist.linha.confirmado_por));

// ---------- resposta do servidor MCP (JSON ou fluxo)
const corpoMcp = { jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: JSON.stringify({ gravado: false, total: 10 }) }] } };
confere("MCP em JSON", lerRespostaMcp(JSON.stringify(corpoMcp)).dados.total === 10);
confere("MCP em fluxo (data:)", lerRespostaMcp("event: message\ndata: " + JSON.stringify(corpoMcp) + "\n\n").dados.total === 10);
confere("MCP com erro da ferramenta", lerRespostaMcp(JSON.stringify({ result: { isError: true, content: [{ type: "text", text: "não pode" }] } })).ok === false);


// ---------- envios (WhatsApp e e-mail) com a trava de aprovação
const E: any = await import("../supabase/functions/jarvis-consulta/envios.ts");
function tabelaFalsa() {
  const linhas: Linha[] = []; let n = 0;
  const from = (t: string) => {
    if (t !== "jarvis_envios") { return { insert: (l: Linha) => { linhas.push({ __t: t, ...l }); return Promise.resolve({ error: null }); } }; }
    let modo = "select", valores: Linha = {}, filtros: ((l: Linha) => boolean)[] = [], contar = false;
    const alvo = () => linhas.filter((l) => !l.__t && filtros.every((f) => f(l)));
    const q: any = {
      select: (_c?: string, o?: any) => { if (o && o.count) contar = true; return q; },
      insert: (v: Linha) => { modo = "insert"; valores = v; return q; }, update: (v: Linha) => { modo = "update"; valores = v; return q; },
      eq: (k: string, v: any) => { filtros.push((l) => l[k] === v); return q; }, in: (k: string, v: any[]) => { filtros.push((l) => v.includes(l[k])); return q; },
      gte: (k: string, v: any) => { filtros.push((l) => l[k] !== undefined && l[k] !== null && l[k] >= v); return q; },
      single: () => { const l = { id: "00000000-0000-4000-8000-" + String(++n).padStart(12, "0"), status: "previa", tentativas: 0, ...valores }; linhas.push(l); return Promise.resolve({ data: l, error: null }); },
      maybeSingle: () => Promise.resolve({ data: alvo()[0] || null, error: null }),
      then: (r: any, j?: any) => { let data: any = alvo(); if (modo === "update") { data.forEach((l: Linha) => Object.assign(l, valores)); data = data.map((l: Linha) => ({ id: l.id })); } return Promise.resolve({ data, count: data.length, error: null }).then(r, j); },
    };
    return q;
  };
  return { from, linhas };
}
const PREV = { gravado: false, avisos: ["Fora do horário comercial: sai amanhã às 8h."], telefone: "27999990000", cliente: { id: "c1", nome: "Fulano" }, ordem_numero: 123, texto: "Olá, seu orçamento", pendentes_na_fila: 4 };
let envChamadas: any[] = [], prev: any = PREV, enviadoOk = true;
const chamarEnv = async (f: string, a: any) => { envChamadas.push({ f, a }); return a.confirmar ? (enviadoOk ? { ok: true, dados: { gravado: true, id: 77 } } : { ok: false, erro: "fila fora" }) : { ok: true, dados: { ...prev, pendentes_na_fila: Math.floor(Math.random() * 99) } }; };
let T = tabelaFalsa(), de: any = { adm: T, chamar: chamarEnv, limiteDia: 2, agora: () => AGORA, gerarCodigo: () => "123456" };
const sorte = (f: () => Promise<any>) => f().then(() => null, (x: unknown) => x);

// o que pode e o que não pode
for (const [rot, c] of [["grupo", { canal: "whatsapp", texto: "x", grupo: "financeiro" }], ["fora do horário", { canal: "whatsapp", texto: "x", telefone: "1", fora_do_horario: true }],
  ["anexo de RH", { canal: "whatsapp", numero_os: 1, anexo: { fonte: "rh" } }], ["anexo de e-mail recebido", { canal: "email", para: ["a@b.com"], assunto: "a", texto: "b", anexos: [{ fonte: "email" }] }],
  ["resumo de O.S.", { canal: "whatsapp", numero_os: 1, anexo: { fonte: "resumo", de: "cliente" } }], ["cc", { canal: "email", para: ["a@b.com"], cc: ["c@d.com"], assunto: "a", texto: "b" }]] as any[]) {
  confere("envio bloqueado: " + rot, E.conferirEnvio.bind(null, c) && (await sorte(async () => E.conferirEnvio(c))) instanceof Proibido);
}
confere("envio: campo estranho e 4 destinatários = 400", (await sorte(async () => E.conferirEnvio({ canal: "whatsapp", texto: "x", telefone: "1", valor: 3 }))) instanceof PedidoRuim
  && (await sorte(async () => E.conferirEnvio({ canal: "email", para: ["a@b.co", "b@b.co", "c@b.co", "d@b.co"], assunto: "a", texto: "b" }))) instanceof PedidoRuim);
const okWhats = E.conferirEnvio({ canal: "whatsapp", modelo: "orcamento", numero_os: 123, anexo: { fonte: "os", documento: "orcamento" }, pedido: "mandar" });
confere("whatsapp do cadastro: destino cadastro, fora_do_horario sempre falso, pedido marcado", okWhats.destino === "cadastro" && okWhats.args.fora_do_horario === false && /^\[Jarvis\]/.test(okWhats.args.pedido) && okWhats.ferramenta === "whatsapp_enviar");
confere("número ditado: destino digitado", E.conferirEnvio({ canal: "whatsapp", texto: "oi", telefone: "27999990000" }).destino === "digitado");

// preparar
let p: any = await E.prepararEnvio({ acao: "preparar_envio", canal: "whatsapp", numero_os: 123, modelo: "orcamento" }, de);
confere("preparar: devolve prévia, id, validade, hash e código; avisos da fila preservados", p.ok === true && p.preview_id && p.codigo_aprovacao === "123456" && p.hash.length === 64 && p.previa.texto === "Olá, seu orçamento"
  && p.avisos.length === 1 && Date.parse(p.expira_em) - AGORA.getTime() === 600000 && envChamadas[0].a.confirmar === false, JSON.stringify(p));
const linha = T.linhas[0];
confere("o código nunca fica guardado, só o sha256", !JSON.stringify(T.linhas).includes("123456") && linha.codigo_hash.length === 64 && linha.status === "previa" && envChamadas.length === 1);
confere("preparar não envia (só confirmar=false)", envChamadas.every((x) => x.a.confirmar === false));
// enviar sem aprovação
confere("enviar sem aprovação: 403", (await sorte(() => E.enviar({ preview_id: p.preview_id }, de))) instanceof Proibido && envChamadas.length === 1);
// código errado
let a: any = await E.aprovarEnvio({ preview_id: p.preview_id, codigo: "000000" }, de);
confere("código errado: recusado e não aprova", a.ok === false && linha.status === "previa" && linha.tentativas === 1);
confere("enviar continua barrado", (await sorte(() => E.enviar({ preview_id: p.preview_id }, de))) instanceof Proibido);
a = await E.aprovarEnvio({ preview_id: p.preview_id, codigo: "123456" }, { ...de, agora: () => new Date(AGORA.getTime() + 11 * 60000) });
confere("aprovar depois dos 10 minutos: expirado", a.ok === false && /venceu/.test(a.erro) && linha.status === "expirado");
// fluxo feliz
T = tabelaFalsa(); de = { ...de, adm: T }; envChamadas = [];
p = await E.prepararEnvio({ acao: "preparar_envio", canal: "whatsapp", numero_os: 123, modelo: "orcamento", pedido: "orçamento do Fulano" }, de);
a = await E.aprovarEnvio({ preview_id: p.preview_id, codigo: "123456" }, de);
confere("código certo aprova", a.ok === true && T.linhas[0].status === "aprovado" && !!T.linhas[0].aprovado_em);
let s: any = await E.enviar({ preview_id: p.preview_id }, de);
confere("enviar: refaz a prévia (mesmo hash mesmo com a fila mudando) e só então manda com confirmar=true", s.ok === true && s.enviado === true && envChamadas.map((x) => x.a.confirmar).join() === "false,false,true" && T.linhas[0].status === "enviado", JSON.stringify(s));
confere("auditoria: linha com pedido, hash, aprovação, envio e resultado + histórico jarvis:enviar", T.linhas[0].pedido.includes("orçamento do Fulano") && T.linhas[0].hash && T.linhas[0].enviado_em && T.linhas[0].resultado.id === 77
  && T.linhas.some((l: Linha) => l.__t === "agente_acoes" && l.ferramenta === "jarvis:enviar"));
confere("uso único: o mesmo envio não sai duas vezes", (await sorte(() => E.enviar({ preview_id: p.preview_id }, de))) instanceof Proibido && envChamadas.filter((x) => x.a.confirmar).length === 1);
// conteúdo mudou
T = tabelaFalsa(); de = { ...de, adm: T }; envChamadas = []; prev = PREV;
p = await E.prepararEnvio({ acao: "preparar_envio", canal: "whatsapp", numero_os: 123, modelo: "orcamento" }, de);
await E.aprovarEnvio({ preview_id: p.preview_id, codigo: "123456" }, de);
prev = { ...PREV, texto: "Olá, valor mudou" };
confere("conteúdo mudou depois da aprovação: nada sai", (await sorte(() => E.enviar({ preview_id: p.preview_id }, de))) instanceof Proibido && envChamadas.every((x) => x.a.confirmar === false) && T.linhas[0].status === "recusado");
prev = PREV;
// prévia com erro não vira aprovável
const antesN = T.linhas.length; prev = { ...PREV, erros: ["O.S. não está pronta"] };
p = await E.prepararEnvio({ acao: "preparar_envio", canal: "whatsapp", numero_os: 123, modelo: "pronto" }, de);
confere("prévia com erros: nada é guardado", p.ok === false && p.erros.length === 1 && T.linhas.length === antesN);
prev = PREV;
// tentativas
p = await E.prepararEnvio({ acao: "preparar_envio", canal: "whatsapp", telefone: "27999990000", texto: "oi" }, de);
confere("número ditado aparece marcado na prévia", p.destino_origem === "digitado" && p.avisos.some((x: string) => /ditado/.test(x)));
for (let i = 0; i < 3; i++) a = await E.aprovarEnvio({ preview_id: p.preview_id, codigo: "999999" }, de);
confere("3 códigos errados cancelam a prévia", /cancelada/.test(a.erro) && (await E.aprovarEnvio({ preview_id: p.preview_id, codigo: "123456" }, de)).ok === false);
// limite diário
T = tabelaFalsa(); de = { ...de, adm: T, limiteDia: 1 }; envChamadas = [];
const mand = async () => { const q: any = await E.prepararEnvio({ acao: "preparar_envio", canal: "whatsapp", numero_os: 123, modelo: "orcamento" }, de); await E.aprovarEnvio({ preview_id: q.preview_id, codigo: "123456" }, de); return E.enviar({ preview_id: q.preview_id }, de); };
const m1: any = await mand(), m2: any = await mand();
confere("limite diário de envios (JARVIS_ENVIOS_DIA)", m1.ok === true && m2.ok === false && /Limite de 1/.test(m2.erro) && envChamadas.filter((x) => x.a.confirmar).length === 1);
// e-mail
T = tabelaFalsa(); de = { ...de, adm: T, limiteDia: 5 }; envChamadas = []; prev = { gravado: false, para: ["fulano@x.com"], assunto: "Orçamento", texto: "segue", anexos: ["orcamento.pdf"], avisos: [] };
p = await E.prepararEnvio({ acao: "preparar_envio", canal: "email", para: ["fulano@x.com"], assunto: "Orçamento", texto: "segue", anexos: [{ fonte: "os", numero: 123, documento: "orcamento" }] }, de);
confere("e-mail: prévia com destinatário, assunto e anexos; ferramenta email_enviar", p.ok === true && p.previa.assunto === "Orçamento" && envChamadas[0].f === "email_enviar" && p.destino_origem === "digitado");
// banco do envio
const adminFalso: any = { rpc: (fn: string) => Promise.resolve({ data: fn, error: null }), functions: { invoke: (n: string, o: any) => Promise.resolve({ data: n + "/" + o.body.acao, error: null }) } };
const be = E.bancoEnvio(adminFalso);
confere("banco do envio: só whatsapp_enfileirar, email(whatsapp|enviar) e zap(processar)", (await be.rpc("whatsapp_enfileirar")).data === "whatsapp_enfileirar" && (await be.rpc("receber_os")).error !== null && (await be.rpc("orcamento_aprovar")).error !== null
  && (await be.functions.invoke("email", { body: { acao: "enviar" } })).data === "email/enviar" && (await be.functions.invoke("email", { body: { acao: "backup_leitura" } })).error !== null
  && (await be.functions.invoke("email", { body: { acao: "buscar" } })).data === "email/buscar" && (await be.functions.invoke("email", { body: { acao: "conectar", conta: 2 } })).data === "email/conectar" && (await be.functions.invoke("email", { body: { acao: "conectar", conta: 1 } })).error !== null && (await be.functions.invoke("email", { body: { acao: "ler" } })).error !== null && (await be.functions.invoke("email", { body: { acao: "responder" } })).error !== null
  && (await be.functions.invoke("sicredi", { body: { acao: "emitir" } })).error !== null && (await be.functions.invoke("zap", { body: { acao: "processar" } })).error === null
  && (await be.functions.invoke("zap", { body: { acao: "enviar" } })).error !== null && lanca(() => be.from("ordens")) instanceof Proibido);
confere("classificar: ações de envio permitidas, campos conferidos", classificar({ acao: "preparar_envio", canal: "whatsapp" }) === "preparar_envio" && classificar({ acao: "aprovar_envio", preview_id: "x", codigo: "1" }) === "aprovar_envio"
  && classificar({ acao: "enviar", preview_id: "x" }) === "enviar" && lanca(() => classificar({ acao: "enviar", preview_id: "x", forcar: 1 })) instanceof PedidoRuim);

// ---------- a função inteira (só no Deno: depende do pacote do Supabase)
if (typeof (globalThis as any).Deno !== "undefined") {
  const Deno = (globalThis as any).Deno;
  Deno.env.set("SUPABASE_URL", "https://vbbklawlbxznsemkgtvg.supabase.co");
  Deno.env.set("SUPABASE_PUBLISHABLE_KEYS", JSON.stringify({ default: "sb_publishable_teste" }));
  Deno.env.set("SUPABASE_JWKS", JSON.stringify({ keys: [] }));
  const J: any = await import("../supabase/functions/jarvis-consulta/index.ts");
  const CHAVE = "chave-de-teste-do-jarvis-0123456789";
  const pedido = (corpo: unknown, chave?: string, metodo = "POST") => new Request("http://x/jarvis-consulta", { method: metodo, headers: { "content-type": "application/json", ...(chave === undefined ? {} : { "x-jarvis-chave": chave }) }, body: metodo === "POST" ? JSON.stringify(corpo) : undefined });
  Deno.env.delete("JARVIS_CONSULTA_CHAVE");
  confere("sem o segredo na função: 401 mesmo com chave", (await J.atender(pedido({ acao: "placa", placa: "ABC1D23" }, CHAVE))).status === 401);
  Deno.env.set("JARVIS_CONSULTA_CHAVE", CHAVE);
  confere("sem cabeçalho: 401", (await J.atender(pedido({ acao: "placa", placa: "ABC1D23" }))).status === 401);
  confere("chave errada: 401", (await J.atender(pedido({ acao: "placa", placa: "ABC1D23" }, CHAVE + "x"))).status === 401);
  confere("chave vazia: 401", (await J.atender(pedido({ acao: "placa", placa: "ABC1D23" }, ""))).status === 401);
  Deno.env.set("JARVIS_CONSULTA_CHAVE", "curta");
  confere("segredo curto demais: função desligada (401)", (await J.atender(pedido({ acao: "placa", placa: "ABC1D23" }, "curta"))).status === 401);
  Deno.env.set("JARVIS_CONSULTA_CHAVE", CHAVE);
  confere("GET: não passa", (await J.atender(pedido(null, CHAVE, "GET"))).status === 405);
  confere("chave certa e ação proibida: 403", (await J.atender(pedido({ acao: "aprovar", numero: 1 }, CHAVE))).status === 403);
  confere("chave certa e campo proibido: 403", (await J.atender(pedido({ acao: "orcamento_salvar", motivo: "x" }, CHAVE))).status === 403);
  confere("chave certa e forcar na placa: 400", (await J.atender(pedido({ acao: "placa", placa: "ABC1D23", forcar: true }, CHAVE))).status === 400);
  const fechado = bancoFalso(base());
  const resp = await J.atender(pedido({ acao: "minhas_gravacoes" }, CHAVE), { adm: fechado });
  const corpoResp = await resp.json();
  confere("minhas_gravacoes pela função", resp.status === 200 && corpoResp.quantidade === 1);
  const resp2 = await J.atender(pedido({ acao: "orcamento_salvar", numero: 2, confirmar: true }, CHAVE), { adm: fechado, chamar });
  confere("orçamento aprovado pela função: 403", resp2.status === 403);

  // ---------- consulta paga: trava do Jarvis (contador falso) e regra "cadastro primeiro"
  let pagas = 0, reservas = 0, apiChamadas = 0;
  const consulta = (cadastroPlaca: any, cadastroCpf: any = null) => ({
    contar: () => Promise.resolve(pagas), reservar: () => { pagas++; reservas++; return Promise.resolve(); },
    placaBanco: { cadastro: () => Promise.resolve(cadastroPlaca), copia: () => Promise.resolve(null), guardar: () => Promise.resolve() },
    cpfBanco: { chave: () => Promise.resolve({ valor: "chave-cpf-falsa-0123456789", em: null }), cadastro: () => Promise.resolve(cadastroCpf) },
  });
  const apiFalsa = ((url: any) => { apiChamadas++; const u = String(url);
    if (u.includes("apicpf")) return Promise.resolve(new Response(JSON.stringify({ code: 200, data: { cpf: "52998224725", nome: "Joao", data_nascimento: "1985-07-15" } }), { status: 200 }));
    return Promise.resolve(new Response(JSON.stringify({ basico: { dados: { marca: "FIAT", modelo: "UNO", ano: 2012, cor: "PRATA", combustivel: "Flex" } } }), { status: 200 })); }) as typeof fetch;
  Deno.env.set("API_PLACAS_TOKEN", "token-falso"); Deno.env.set("JARVIS_LIMITE_DIA", "2");
  const cad = { id: "v1", placa: "ABC1D23", marca: "Fiat", modelo: "Uno", ano_fab: 2012, ano_mod: 2012, cor: "Prata", combustivel: "Flex", motor: "1.0", chassi: "", renavam: "" };
  let e = await J.executarJarvis({ acao: "placa", placa: "ABC1D23" }, { fetch: apiFalsa, tokenPlaca: "t", tokenCpf: undefined, limiteDia: 2, ...consulta(cad) });
  confere("placa já no cadastro: origem cadastro, R$ 0, nenhuma chamada paga nem reserva", e.origem === "cadastro" && e.valor_centavos === 0 && apiChamadas === 0 && reservas === 0, JSON.stringify(e));
  e = await J.executarJarvis({ acao: "placa", placa: "XYZ1A23" }, { fetch: apiFalsa, tokenPlaca: "t", tokenCpf: undefined, limiteDia: 2, ...consulta(null) });
  confere("placa fora do sistema: vai à API (consulta básica) e reserva a vaga", e.origem === "api" && apiChamadas >= 1 && reservas === 1, JSON.stringify(e));
  const antes = apiChamadas;
  e = await J.executarJarvis({ acao: "cpf", cpf: "529.982.247-25" }, { fetch: apiFalsa, tokenPlaca: "t", tokenCpf: undefined, limiteDia: 2, ...consulta(null) });
  confere("CPF fora do cadastro: API, segunda vaga", e.origem === "api" && apiChamadas === antes + 1 && reservas === 2, JSON.stringify(e));
  const antes2 = apiChamadas;
  e = await J.executarJarvis({ acao: "cpf", cpf: "529.982.247-25" }, { fetch: apiFalsa, tokenPlaca: "t", tokenCpf: undefined, limiteDia: 2, ...consulta(null) });
  confere("trava do dia: o 3º pago é recusado SEM chamar a API", e.ok === false && /Limite de 2/.test(e.erro) && apiChamadas === antes2, JSON.stringify(e));
  e = await J.executarJarvis({ acao: "placa", placa: "XYZ1A24" }, { fetch: apiFalsa, tokenPlaca: "t", tokenCpf: undefined, limiteDia: 2, ...consulta(null) });
  confere("trava do dia na placa também", e.ok === false && /Limite de 2/.test(e.erro) && apiChamadas === antes2);
  e = await J.executarJarvis({ acao: "cpf", cpf: "529.982.247-25" }, { fetch: apiFalsa, tokenPlaca: "t", tokenCpf: undefined, limiteDia: 2, ...consulta(null, { id: "c1", codigo: 5, nome: "Cliente", nascimento: "1990-01-01" }) });
  confere("CPF no cadastro com a trava cheia: ainda responde (não paga)", e.origem === "cadastro" && e.ok === true);
}
console.log(ok.length + " ok, " + falhas.length + " falhas");
if (falhas.length) { console.log("FALHAS:\n - " + falhas.join("\n - ")); (globalThis as any).process?.exit?.(1); (globalThis as any).Deno?.exit?.(1); }
