# Produtos e serviços só em CAIXA ALTA (23/12/2026): o que for digitado em minúsculas na O.S. (peça, serviço e terceiro), no orçamento e no
# balcão aparece e é gravado em maiúsculas; a reclamação continua como foi digitada. PC e celular.
# Uso: python3 teste/teste_caixa_alta.py
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8797", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra)[:400])
U = "http://localhost:8797/"
PREP = """(() => { const db = window.__DB, base = db.ordens.find(o => o.id === 'o3');
  db.ordens.push({ ...base, id: 'ocx', numero: 1950, status: 'diagnostico', reclamacao: 'Barulho na frente', total: 0 }); })();"""
def maiusculo(pg, sel): return pg.evaluate("s => getComputedStyle(document.querySelector(s)).textTransform", sel) == "uppercase"
def rodar(b, nome, w, h):
  T = lambda t: "[" + nome + "] " + t
  pg = b.new_context(viewport={"width": w, "height": h}).new_page()
  pg.on("pageerror", lambda e: erros.append(nome + ": " + str(e)))
  pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(PREP)
  pg.goto(U + "#/painel"); pg.wait_for_timeout(1200); pg.goto(U + "#/os/ocx"); pg.wait_for_timeout(1500)
  pg.click("button:has-text('Produtos e serviços')"); pg.wait_for_timeout(300)
  for grupo, digitado, certo in (("Peças", "bucha da  bandeja", "BUCHA DA BANDEJA"), ("Serviços", "troca de óleo e revisão", "TROCA DE ÓLEO E REVISÃO")):
    pg.click(".grupo-itens:has-text('" + grupo + "') button:has-text('+ Incluir') >> nth=0"); pg.wait_for_timeout(300)
    pg.click("[role=dialog] button:has-text('Cadastrar só')"); pg.wait_for_timeout(200)
    pg.fill("#it-desc", digitado)
    chk(T("O.S., " + grupo + ": o campo já mostra em maiúsculas"), maiusculo(pg, "#it-desc"))
    pg.click("[role=dialog] .acoes .btn-pri"); pg.wait_for_timeout(700)
    d = pg.evaluate("window.__DB.os_itens.filter(i => i.ordem_id === 'ocx').map(i => i.descricao)")
    chk(T("O.S., " + grupo + ": gravou " + certo), certo in d, d)
  chk(T("a reclamação da O.S. não muda"), pg.evaluate("window.__DB.ordens.find(o => o.id === 'ocx').reclamacao") == "Barulho na frente")
  pg.goto(U + "#/balcao"); pg.wait_for_timeout(900)
  pg.click("button:has-text('+ Item avulso')"); pg.fill("#av-desc", "limpeza de bico"); pg.fill("#av-val", "50")
  chk(T("Balcão: o campo já mostra em maiúsculas"), maiusculo(pg, "#av-desc"))
  pg.click("[role=dialog] button:has-text('Incluir')"); pg.wait_for_timeout(300)
  chk(T("Balcão: o item entra em maiúsculas"), "LIMPEZA DE BICO" in pg.evaluate("localStorage.getItem('dtcar-balcao-v1') || ''") or "LIMPEZA DE BICO" in pg.evaluate("document.querySelector('main, #app, body').textContent"))
  # a porta de gravação (vale para qualquer tela): orçamento, venda, nota e item de O.S.
  r = pg.evaluate("""async () => { const m = await import('/js/maiusculas.js');
    return [m.itemMaiusc({ descricao: ' pastilha  de freio ', qtd: 2, codigo: 'abC' }), m.itemMaiusc({ id: 1, executado: true })]; }""")
  chk(T("só a descrição muda; item sem descrição passa igual"), r == [{"descricao": "PASTILHA DE FREIO", "qtd": 2, "codigo": "abC"}, {"id": 1, "executado": True}], r)
  pg.close()
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); rodar(b, "PC", 1366, 768); rodar(b, "celular", 390, 844); b.close()
finally: srv.terminate()
print("OK", len(ok)); print("FALHAS", falhas); print("ERROS", erros)
sys.exit(1 if falhas or erros else 0)
