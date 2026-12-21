# Central do meu número (v78) — aba Conversas: o "celular" com as conversas REAIS, o áudio, a ficha do contato e a
# privacidade (fechada por padrão, nada buscado). Supabase de mentira (teste/mock.js), PC e celular, COM e SEM o v78.
# Confere: a ficha grava as MESMAS marcações da aba Contatos (resposta, grupo, PARAR só da linha pessoal); contato que
# só escreveu (ainda sem registro) ganha o registro pelos botões; o efeito de hoje é escrito (PARAR — não responde /
# Nunca responde / Responde / Geral desligado / Só lê); o áudio toca pelo link do servidor e o apagado diz por quê;
# a resposta pelo número vai para a fila uma vez só (duplo clique); #/meu-numero cai em #/central.
# Uso: python3 teste/teste_central.py
import subprocess, time, sys, os, json
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, "teste", "telas"); os.makedirs(SAIDA, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8798", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=''): (ok if c else falhas).append(n if c or not extra else n + ' :: ' + str(extra))
U = "http://localhost:8798/"
CFG = {"ligado": True, "responder": True, "so_fora_horario": False, "grupos": [
  {"id": "g1", "nome": "Clientes", "ler": True, "responder": True, "clientes": False, "resposta": "", "numeros": ["5527933334444", "5527944445555"]},
  {"id": "g2", "nome": "Fornecedores", "ler": True, "responder": False, "clientes": False, "resposta": "", "numeros": ["5527955556666"]}]}
RESUMO = {"guardadas": 4, "hoje": 2, "fila": [], "sem_resposta": [], "conversas": [
  {"chave_tel": "2793334444", "telefone": "5527933334444", "nome": "Marcos A.", "grupo": "Clientes", "ultima": "2026-12-08T15:10:00Z", "texto": "[áudio 0:09]", "tipo": "audio", "de_mim": False, "quantas": 3},
  {"chave_tel": "2795556666", "telefone": "5527955556666", "nome": "Pedro (peças)", "grupo": "Fornecedores", "ultima": "2026-12-08T12:42:00Z", "texto": "Chegou o pedido de filtros", "tipo": "texto", "de_mim": False, "quantas": 1},
  {"chave_tel": "2794445555", "telefone": "5527944445555", "nome": "Luan", "grupo": "Clientes", "ultima": "2026-12-08T11:55:00Z", "texto": "[ligação perdida]", "tipo": "ligacao", "de_mim": False, "quantas": 1}]}
MSGS = {
 "5527933334444": [
  {"id": 1, "texto": "Meu carro está fazendo barulho na roda", "tipo": "texto", "de_mim": False, "em": "2026-12-08T15:10:00Z", "nome": "Marcos A.", "robo": False},
  {"id": 2, "texto": "[áudio 0:09]", "tipo": "audio", "de_mim": False, "em": "2026-12-08T15:10:30Z", "nome": "Marcos A.", "audio_path": "2026/12/AU1.ogg", "audio_seg": 9, "audio_apagado": False},
  {"id": 3, "texto": "[áudio 0:05]", "tipo": "audio", "de_mim": False, "em": "2026-12-08T15:11:00Z", "nome": "Marcos A.", "audio_path": None, "audio_seg": 5, "audio_apagado": True}],
 "5527955556666": [
  {"id": 4, "texto": "Chegou o pedido de filtros", "tipo": "texto", "de_mim": False, "em": "2026-12-08T12:42:00Z", "nome": "Pedro (peças)", "robo": False}],
 "5527944445555": [
  {"id": 5, "texto": "[ligação perdida]", "tipo": "ligacao", "de_mim": False, "em": "2026-12-08T11:55:00Z", "nome": "Luan", "robo": False}]}
FILA_ROBO = [{"id": 11, "texto": "Boa tarde, Marcos! Sou o assistente do Danilo, da DTCar Centro Automotivo.", "situacao": "enviada", "erro": None, "em": "2026-12-08T15:11:30Z", "enviada_em": "2026-12-08T15:11:40Z", "origem": "auto", "liberar_em": None, "esperou_min": 3}]
CONTATOS = [{"chave": "2793334444", "telefone": "5527933334444", "nome": "Marcos A.", "origem": "mensagem", "grupo_id": None, "resposta": "padrao", "parar": False}]
INI = ("window.__ZP = { situacao: 'conectado', numero: '5527997696545', detalhe: '', qr_svg: null, pedido: null, motor_chave_em: new Date().toISOString(), motor_visto: new Date().toISOString(),"
       " respostas_dia: 1, respostas_data: null, motor_info: { versao: '1.4', aparelho: 'Tablet' }, alertas: {}, atualizado_em: new Date().toISOString() };"
       "window.__DB.config.zapPessoal = " + json.dumps(CFG) + ";"
       "window.__ZP_RESUMO = " + json.dumps(RESUMO) + "; window.__ZP_MSGS = " + json.dumps(MSGS) + "; window.__ZP_FILA_DE = " + json.dumps(FILA_ROBO) + ";"
       "window.__ZP_CONTATOS = " + json.dumps(CONTATOS) + ";")
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, vp in (("pc", {"width": 1400, "height": 950}), ("celular", {"width": 390, "height": 800})):
      for tema in ("claro", "escuro"):
        if tema == "escuro" and nome == "celular": continue
        ctx = b.new_context(viewport=vp, color_scheme="dark" if tema == "escuro" else "light"); pg = ctx.new_page()
        pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(INI)
        T = lambda n: "[" + nome + "/" + tema + "] " + n
        texto = lambda: pg.inner_text(".tela")
        pg.goto(U + "#/meu-numero"); pg.wait_for_timeout(2500)
        chk(T("#/meu-numero cai na Central"), pg.url.endswith("#/central"), pg.url)
        tabs = pg.eval_on_selector_all(".ce-tab", "e => e.map(x => x.innerText)")
        chk(T("as 10 abas, na ordem"), tabs == ["Conversas", "Resumo", "Regras", "Robô", "Horários", "Ligações", "Grupos", "Contatos", "Lidas", "Conexão"], tabs)
        chk(T("a aba Conversas abre já mostrando (sem trava)"), "Mostrar as conversas" not in texto() and pg.locator(".ce-ph-list").count() == 1)
        chk(T("sem 'Nova conversa por número' nem 'Esconder'"), pg.locator(".ce-ph-novo").count() == 0 and pg.locator("button:has-text('Esconder')").count() == 0)
        lista = pg.inner_text(".ce-ph-list")
        chk(T("lista as conversas reais no 'celular'"), "Marcos A." in lista and "Pedro (peças)" in lista and "Luan" in lista, lista[:200])
        chk(T("o número vinculado aparece no cabeçalho"), "5527997696545".replace("55", "") in pg.inner_text(".ce-ph-head").replace(" ", "").replace("-", "") or "27" in pg.inner_text(".ce-ph-head"))
        pg.click(".ce-ph-row:has-text('Marcos A.')"); pg.wait_for_timeout(900)
        msgs = pg.inner_text(".ce-ph-msgs")
        chk(T("abre a conversa com texto, áudio e resposta do robô"), "barulho na roda" in msgs and "Sou o assistente do Danilo" in msgs and "enviada pelo robô" in msgs, msgs[:300])
        chk(T("marcação do robô traz '· esperou 3 min'"), "enviada pelo robô · esperou 3 min" in msgs, msgs[:300])
        chk(T("áudio com duração e botão de tocar"), pg.locator(".ce-apl").count() == 1 and "0:09" in msgs)
        chk(T("áudio apagado diz por quê"), "Áudio apagado (prazo de guarda)" in msgs)
        # tocar o áudio: pede o link temporário ao servidor
        pg.click(".ce-apl"); pg.wait_for_timeout(700)
        chk(T("tocar pede o link do servidor (uma vez, com o caminho certo)"), pg.evaluate("window.__ZP_AUDIOS || []") == ["2026/12/AU1.ogg"], pg.evaluate("window.__ZP_AUDIOS || []"))
        chk(T("o <audio> recebe o link"), pg.locator("audio").count() == 1 and (pg.get_attribute("audio", "src") or "").startswith("data:audio"))
        # ficha
        f = pg.inner_text(".ce-ctl")
        chk(T("ficha: nome, número, grupo, última mensagem e o efeito de hoje"), "Marcos A." in f and "Número" in f and "Grupo" in f and "Trocar grupo" in f and "Última mensagem" in f and "Hoje o robô" in f, f[:300])
        chk(T("ficha: Padrão no grupo que responde = Responde"), "Responde" in pg.inner_text(".ce-ficha") and "Clientes" in pg.inner_text(".ce-ficha"), pg.inner_text(".ce-ficha"))
        chk(T("ficha: o texto explicativo e os chips Padrão/Sempre/Nunca"), "Como o robô responde este contato" in f and "“Padrão” segue as regras e o grupo. “Sempre” responde mesmo que o grupo só leia. “Nunca” e “PARAR” valem sobre qualquer regra." in f
            and all(pg.locator(".ce-ctl .ce-chip:has-text('%s')" % x).count() == 1 for x in ("Padrão", "Sempre", "Nunca")))
        if nome == "celular":
          bx = pg.eval_on_selector(".ce-phone", "e => e.getBoundingClientRect().bottom"); by = pg.eval_on_selector(".ce-ctl", "e => e.getBoundingClientRect().top")
          chk(T("celular: a ficha fica EMBAIXO do 'celular'"), by >= bx - 1, (bx, by))
        else:
          lx = pg.eval_on_selector(".ce-phone", "e => e.getBoundingClientRect().right"); cx = pg.eval_on_selector(".ce-ctl", "e => e.getBoundingClientRect().left")
          chk(T("PC: a ficha fica AO LADO do 'celular'"), cx >= lx - 1, (lx, cx))
        pg.screenshot(path=SAIDA + "/central-conversas-" + nome + "-" + tema + ".png", full_page=True)
        if tema == "claro":
          # contato que só escreveu (não está na tabela como ficha completa): os botões gravam as marcações
          pg.click(".ce-ctl .ce-chip:has-text('Nunca')"); pg.wait_for_timeout(700)
          sv = pg.evaluate("window.__ZP_SALVOS || []")
          chk(T("'Nunca' grava resposta=nunca para o número certo"), sv and sv[-1][0] == "5527933334444" and sv[-1][3] == "nunca", sv)
          chk(T("efeito escrito: Nunca responde"), "Nunca responde" in pg.inner_text(".ce-ficha"), pg.inner_text(".ce-ficha"))
          pg.click(".ce-ctl .ce-chip:has-text('Sempre')"); pg.wait_for_timeout(700)
          chk(T("efeito escrito: Sempre com o geral ligado = Responde"), "Responde" in pg.inner_text(".ce-ficha") and "Nunca" not in pg.inner_text(".ce-ficha"))
          pg.click(".ce-ctl button:has-text('Marcar PARAR')"); pg.wait_for_timeout(700)
          pr = pg.evaluate("window.__ZP_PARAR || []")
          chk(T("Marcar PARAR grava só na linha pessoal"), pr and pr[-1] == ["5527933334444", "Marcos A.", True], pr)
          chk(T("efeito escrito: PARAR — não responde"), "PARAR — não responde" in pg.inner_text(".ce-ficha") and pg.locator(".ce-ctl button:has-text('Tirar o PARAR')").count() == 1)
          # as MESMAS marcações aparecem na aba Contatos
          pg.click(".ce-tab:has-text('Contatos')"); pg.wait_for_timeout(900)
          ct = pg.inner_text(".ce-lin-ct:has-text('Marcos A.')")
          chk(T("a aba Contatos mostra o mesmo PARAR"), "Tirar o PARAR" in ct and "PARAR" in ct, ct)
          pg.click(".ce-tab:has-text('Conversas')"); pg.wait_for_timeout(500)
          pg.click(".ce-ph-row:has-text('Marcos A.')"); pg.wait_for_timeout(800)
          pg.click(".ce-ctl button:has-text('Tirar o PARAR')"); pg.wait_for_timeout(700)
          chk(T("Tirar o PARAR volta o efeito"), "PARAR — não responde" not in pg.inner_text(".ce-ficha"))
          pg.click(".ce-ctl .ce-chip:has-text('Padrão')"); pg.wait_for_timeout(600)
          # trocar de grupo: passa para o próximo e Fornecedores só lê
          pg.click(".ce-ctl button:has-text('Trocar grupo')"); pg.wait_for_timeout(700)
          sv = pg.evaluate("window.__ZP_SALVOS || []")
          chk(T("Trocar grupo grava o próximo grupo"), sv[-1][2] == "g2", sv[-1])
          chk(T("efeito escrito: grupo que só lê = Só lê"), "Só lê" in pg.inner_text(".ce-ficha") and "Fornecedores" in pg.inner_text(".ce-ficha"), pg.inner_text(".ce-ficha"))
          # outro contato, que NÃO está na tabela (Pedro): o botão cria o registro
          pg.click(".ce-ph-back"); pg.click(".ce-ph-row:has-text('Pedro (peças)')"); pg.wait_for_timeout(800)
          chk(T("contato sem registro: ficha mostra grupo automático"), "Fornecedores" in pg.inner_text(".ce-ficha"))
          pg.click(".ce-ctl button:has-text('Marcar PARAR')"); pg.wait_for_timeout(700)
          chk(T("contato sem registro: Marcar PARAR cria o registro dele"), any(c["telefone"] == "5527955556666" and c["parar"] for c in pg.evaluate("window.__ZP_CONTATOS")))
          # ligação aparece escrita
          pg.click(".ce-ph-back"); pg.click(".ce-ph-row:has-text('Luan')"); pg.wait_for_timeout(700)
          chk(T("ligação perdida aparece escrita"), "Chamada de voz perdida" in pg.inner_text(".ce-ph-msgs"))
          # responder por ele: uma vez só, mesmo com duplo clique
          pg.click(".ce-ph-back"); pg.click(".ce-ph-row:has-text('Marcos A.')"); pg.wait_for_timeout(700)
          pg.fill(".ce-ph-in", "Pode trazer amanhã às 8h"); pg.dblclick(".ce-ph-env"); pg.wait_for_timeout(1000)
          env = pg.evaluate("window.__ZP_ENVIADAS || []")
          chk(T("a resposta foi para a fila do robô UMA vez"), len(env) == 1 and env[0] == ["5527933334444", "Pode trazer amanhã às 8h"], env)
          chk(T("a mensagem aparece com a situação escrita"), "Na fila" in pg.inner_text(".ce-ph-msgs"), pg.inner_text(".ce-ph-msgs")[-120:])
          pg.evaluate("window.__ZP_LIDAS = [{chave_tel:'2793334444',telefone:'5527933334444',nome:'Marcos A.',grupo:'Clientes',trecho:'oi',tipo:'texto',tipo_in:'texto',quando:'2026-12-08T15:10:00Z',k:'sem',horas:2}]")
          pg.click(".ce-tab:has-text('Lidas')"); pg.wait_for_timeout(900)
          chk(T("Lidas abre já mostrando, sem trava e sem botão Abrir"), "Marcos A." in texto() and "Mostrar as conversas" not in texto() and pg.locator(".tela button:has-text('Abrir')").count() == 0 and pg.locator(".tela button:has-text('Esconder')").count() == 0, texto()[:200])
        ctx.close()
    # Conexão: diagnóstico do motor 1.5 (contadores, registro do tablet e o aviso de sessão estragada) — página nova, porque a
    # situação só é relida a cada 20 s
    DOENTE = "{ versao: '1.5', aparelho: 'Tablet', ligado_em: new Date(Date.now() - 3600e3).toISOString(), recebidas: 6, recebidas_offline: 4, guardadas: 0, fora_do_filtro: 1, sem_conteudo: 5, conexoes: 3, ultima_recebida: new Date(Date.now() - 120e3).toISOString(), ultimo_fechamento: { em: new Date(Date.now() - 900e3).toISOString(), motivo: '428 Connection Terminated' }, log: ['21/12/2026 08:00:01 conectado ao WhatsApp 5527997696545', '21/12/2026 08:05:10 mensagem sem conteúdo (não decifrada) de 5527933334444 stub 2'] }"
    SADIO = "{ versao: '1.5', aparelho: 'Tablet', ligado_em: new Date().toISOString(), recebidas: 6, recebidas_offline: 0, guardadas: 6, fora_do_filtro: 0, sem_conteudo: 0, conexoes: 1, log: [] }"
    for nome, info in (("doente", DOENTE), ("sadio", SADIO)):
      for vp in ({"width": 1400, "height": 950}, {"width": 390, "height": 800}):
        ctx = b.new_context(viewport=vp); pg = ctx.new_page()
        pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script("window.__ZP_V78 = true;" + INI + "window.__ZP.motor_info = " + info + ";")
        pg.goto(U + "#/central"); pg.wait_for_timeout(2200)
        pg.click(".ce-tab:has-text('Conex')"); pg.wait_for_timeout(900)
        t = pg.inner_text(".tela"); T2 = lambda n: "[%s %s] %s" % (nome, vp["width"], n)
        if nome == "doente":
          chk(T2("Conexão mostra os contadores do robô"), "6 recebidas" in t and "4 chegaram com o robô fora do ar" in t and "5 sem conteúdo" in t and "conectou 3×" in t and "última queda" in t and "428" in t, t[t.find("Aparelho"):][:500])
          chk(T2("Conexão avisa quando as mensagens chegam sem conteúdo"), "não consegue ler" in t and "Vincular o meu número" in t)
          chk(T2("Conexão tem o registro do tablet, fechado"), pg.locator("details:has-text('Registro do robô')").count() == 1 and "não decifrada" not in t)
          pg.click("summary:has-text('Registro do robô')"); pg.wait_for_timeout(300)
          chk(T2("…e aberto mostra as linhas"), "não decifrada" in pg.inner_text(".ce-log"))
          pg.screenshot(path=SAIDA + "/central-conexao-diagnostico-%d.png" % vp["width"], full_page=True)
        else:
          chk(T2("robô sadio: sem aviso vermelho e sem registro vazio"), "não consegue ler" not in t and pg.locator("details:has-text('Registro do robô')").count() == 0 and "6 recebidas" in t and "sem conteúdo" not in t, t[t.find("Aparelho"):][:400])
        ctx.close()
    # SEM o v78: avisa, ficha desligada, mas as conversas continuam (v72/v77)
    ctx = b.new_context(viewport={"width": 1400, "height": 950}); pg = ctx.new_page()
    pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
    pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script("window.__ZP_V78 = false;" + INI)
    pg.goto(U + "#/central"); pg.wait_for_timeout(2200)
    pg.wait_for_timeout(900)
    chk("sem v78: as conversas continuam aparecendo", "Marcos A." in pg.inner_text(".ce-ph-list"))
    pg.click(".ce-ph-row:has-text('Marcos A.')"); pg.wait_for_timeout(800)
    chk("sem v78: avisa que falta rodar o v78", "supabase/v78.sql" in pg.inner_text(".tela"))
    chk("sem v78: a ficha não aparece", pg.locator(".ce-ficha").count() == 0)
    chk("sem v78: ainda dá para responder (v77)", not pg.is_disabled(".ce-ph-in"))
    pg.click(".ce-tab:has-text('Regras')"); pg.wait_for_timeout(500)
    chk("sem v78: Regras avisa e fica travada", "supabase/v78.sql" in pg.inner_text(".tela") and pg.is_disabled(".ce-campos-todos button.btn") if pg.locator(".ce-campos-todos button.btn").count() else True)
    pg.screenshot(path=SAIDA + "/central-sem-v78.png", full_page=True)
    ctx.close()
    # sem o v77: não dá para responder
    ctx = b.new_context(viewport={"width": 1400, "height": 950}); pg = ctx.new_page()
    pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
    pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script("window.__ZP_V77 = false;" + INI)
    pg.goto(U + "#/central"); pg.wait_for_timeout(2000)
    pg.wait_for_timeout(600)
    pg.click(".ce-ph-row:has-text('Marcos A.')"); pg.wait_for_timeout(600)
    chk("sem v77: o envio fica travado", pg.is_disabled(".ce-ph-in"))
    b.close()
finally:
  srv.terminate()
print("OK:", len(ok), "FALHAS:", len(falhas))
for f in falhas: print(" ✗", f)
for e in erros: print(" !", e)
sys.exit(1 if falhas or erros else 0)
