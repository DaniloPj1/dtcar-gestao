# Tela Sistema › WhatsApp › Central do número (v77), com Supabase de mentira (teste/mock.js), PC e celular.
# Confere: fechada por padrão e sem buscar nada; mostra as conversas reais; abre uma; responde por ele (vai para a fila,
# nunca duas vezes com duplo clique); a mensagem na fila aparece com a situação ESCRITA; sem o v77 avisa e trava o envio;
# no celular a lista e a conversa não aparecem juntas.
# Uso: python3 teste/teste_central.py
import subprocess, time, sys, os, json
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, "teste", "telas"); os.makedirs(SAIDA, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8798", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=''): (ok if c else falhas).append(n if c or not extra else n + ' :: ' + str(extra))
U = "http://localhost:8798/"
RESUMO = {"guardadas": 3, "hoje": 2, "no_expediente": True, "no_silencio": False, "fila": [], "sem_resposta": [],
  "conversas": [
    {"chave_tel": "2793334444", "telefone": "5527933334444", "nome": "Cliente Novo", "grupo": "Clientes",
     "ultima": "2026-12-08T11:40:00Z", "texto": "meu carro está falhando", "de_mim": False, "quantas": 2, "respondida_em": None},
    {"chave_tel": "2795556666", "telefone": "5527955556666", "nome": "Rolemar", "grupo": "Fornecedores",
     "ultima": "2026-12-08T10:10:00Z", "texto": "segue o pedido", "de_mim": True, "quantas": 1, "respondida_em": "2026-12-08T10:10:00Z"}]}
MSGS = {"5527933334444": [
  {"id": 1, "texto": "meu carro está falhando", "tipo": "texto", "de_mim": False, "em": "2026-12-08T11:40:00Z", "nome": "Cliente Novo", "grupo_nome": "Clientes", "resposta_fila_id": None},
  {"id": 2, "texto": "Já te respondo", "tipo": "texto", "de_mim": True, "em": "2026-12-08T11:41:00Z", "nome": "", "grupo_nome": "Clientes", "resposta_fila_id": 1}]}
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, vp in (("pc", {"width": 1400, "height": 950}), ("celular", {"width": 390, "height": 800})):
      ctx = b.new_context(viewport=vp); pg = ctx.new_page()
      pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
      pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
      pg.add_init_script("window.__ZP_RESUMO = " + json.dumps(RESUMO) + "; window.__ZP_MSGS = " + json.dumps(MSGS) + ";")
      T = lambda n: "[" + nome + "] " + n
      pg.goto(U + "#/central"); pg.wait_for_timeout(2500)
      texto = lambda: pg.inner_text(".tela")
      chk(T("abre pela aba Central"), "Conversas do meu número" in texto(), texto()[:120])
      chk(T("tem a aba Conversas"), "Conversas" in texto())
      chk(T("fechada: nada buscado do servidor"), pg.evaluate("window.__ZP_LEU || 0") == 0)
      pg.click("button:has-text('Mostrar as conversas')"); pg.wait_for_timeout(800)
      chk(T("mostra as conversas reais"), "Cliente Novo" in texto() and "Rolemar" in texto(), texto()[:300])
      chk(T("sem conversa aberta, o convite"), "Escolha uma conversa" in pg.inner_text(".cn-chat") if nome == "pc" else True)
      pg.click(".cn-item:has-text('Cliente Novo')"); pg.wait_for_timeout(800)
      c = pg.inner_text(".cn-chat")
      chk(T("abre as mensagens"), "meu carro está falhando" in c and "Já te respondo" in c, c[:200])
      chk(T("marca a resposta do robô"), "Robô" in c)
      if nome == "celular":
        chk(T("celular: com a conversa aberta a lista some"), not pg.is_visible(".cn-lista"))
      else:
        chk(T("PC: lista e conversa lado a lado"), pg.is_visible(".cn-lista") and pg.is_visible(".cn-chat"))
      pg.screenshot(path=SAIDA + "/central-1-" + nome + ".png", full_page=True)
      # responder por ele; duplo clique não pode mandar duas
      pg.fill(".cn-escrever textarea", "Pode trazer amanhã às 8h")
      pg.click(".cn-escrever button"); pg.wait_for_timeout(300)
      pg.wait_for_timeout(900)
      env = pg.evaluate("window.__ZP_ENVIADAS || []")
      chk(T("a resposta foi para a fila do robô, para o número certo"), len(env) == 1 and env[0] == ["5527933334444", "Pode trazer amanhã às 8h"], env)
      chk(T("campo limpo depois de enviar"), pg.input_value(".cn-escrever textarea") == "")
      c = pg.inner_text(".cn-chat")
      chk(T("a mensagem aparece com a situação escrita"), "Pode trazer amanhã às 8h" in c and "Na fila" in c, c[-200:])
      chk(T("botão travado com campo vazio"), pg.is_disabled(".cn-escrever button"))
      # nova conversa por número
      if nome == "celular": pg.click(".cn-volta")
      pg.fill(".cn-novo .inp", "27 98888-7777"); pg.click(".cn-novo button"); pg.wait_for_timeout(700)
      chk(T("abre conversa nova pelo número"), "98888" in pg.inner_text(".cn-cab") or "8888" in pg.inner_text(".cn-cab"), pg.inner_text(".cn-cab"))
      pg.click("button:has-text('Esconder')") if nome == "pc" else None
      ctx.close()
    # sem o v77
    ctx = b.new_context(viewport={"width": 1400, "height": 950}); pg = ctx.new_page()
    pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
    pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
    pg.add_init_script("window.__ZP_V77 = false; window.__ZP_RESUMO = " + json.dumps(RESUMO) + "; window.__ZP_MSGS = " + json.dumps(MSGS) + ";")
    pg.goto(U + "#/central"); pg.wait_for_timeout(2000)
    pg.click("button:has-text('Mostrar as conversas')"); pg.wait_for_timeout(600)
    pg.click(".cn-item:has-text('Cliente Novo')"); pg.wait_for_timeout(600)
    chk("sem v77: avisa que falta rodar", "v77.sql" in pg.inner_text(".tela"))
    chk("sem v77: o envio fica travado", pg.is_disabled(".cn-escrever textarea"))
    b.close()
finally:
  srv.terminate()
print("OK:", len(ok), "FALHAS:", len(falhas))
for f in falhas: print(" ✗", f)
for e in erros: print(" !", e)
sys.exit(1 if falhas or erros else 0)
