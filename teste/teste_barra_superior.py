# Barra superior nova (PC): busca geral (telefone), relógio, faixa de ícones, Equipe e app em abas, celular intacto.
# Uso: python3 teste/teste_barra_superior.py
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8793", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=''): (ok if c else falhas).append(n if c or not extra else n + ' :: ' + str(extra))
U = "http://localhost:8793/"
def abrir(b, w, h, rota="#/painel"):
  pg = b.new_context(viewport={"width": w, "height": h}).new_page()
  pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
  pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.goto(U + rota); pg.wait_for_timeout(1800); return pg
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h in [(1366, 768), (1920, 1000)]:
      pg = abrir(b, w, h)
      chk("%d: sem rolagem horizontal" % w, pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
      chk("%d: faixa tem os 4 grupos + Sistema" % w, all(pg.locator(".fita-nm", has_text=g).count() >= 1 for g in ["Operação", "Cadastros", "Dinheiro", "Equipe", "Sistema"]))
      chk("%d: sem botões Nova O.S./Novo orçamento na barra" % w, pg.locator(".lateral button:has-text('Nova O.S.')").count() == 0 and pg.locator(".lateral button:has-text('Novo orçamento')").count() == 0)
      chk("%d: relógio digital na barra" % w, pg.locator(".lateral .rel .hh").count() == 1 and ":" in pg.inner_text(".lateral .rel .hh"))
      pg.close()
    pg = abrir(b, 1366, 768)
    a = pg.inner_text(".rel .ss"); pg.wait_for_timeout(2200); c = pg.inner_text(".rel .ss")
    chk("relógio anda (segundos mudam)", a != c, (a, c))
    chk("busca ocupa boa parte da barra", pg.evaluate("document.querySelector('.lateral .busca-rapida-topo').getBoundingClientRect().width") >= 340)
    # busca geral por telefone cadastrado
    pg.fill("#busca-rapida", "9999-0000"); pg.wait_for_timeout(500)
    r = pg.inner_text(".br-lista")
    chk("busca por telefone: acha o cliente cadastrado", "Cliente Teste" in r.title() or "CLIENTE TESTE" in r.upper(), r[:200])
    pg.fill("#busca-rapida", "27 99999"); pg.wait_for_timeout(400)
    chk("busca por telefone com DDD e espaço também acha", "CLIENTE TESTE" in pg.inner_text(".br-lista").upper())
    pg.fill("#busca-rapida", "oleo"); pg.wait_for_timeout(300)
    chk("atalho: Óleo e filtros pela busca", pg.locator(".br-lista button:has-text('Óleo e filtros')").count() >= 1)
    pg.fill("#busca-rapida", ""); pg.keyboard.press("Escape")
    # Equipe e app: duas abas, um ícone só
    pg.goto(U + "#/equipe"); pg.wait_for_timeout(900)
    chk("Equipe e app: um ícone só na faixa", pg.locator(".fita-ib:has-text('Equipe e app')").count() == 1 and pg.locator(".fita-ib:has-text('App do sistema')").count() == 0)
    chk("Equipe e app: abas Pessoas e App do sistema", pg.locator(".eq-abas [role=tab]").count() == 2)
    pg.click(".eq-abas [role=tab]:has-text('App do sistema')"); pg.wait_for_timeout(800)
    chk("aba App do sistema abre a tela do app", "#/app-mecanico" in pg.url and pg.locator(".fita-ib.on:has-text('Equipe e app')").count() == 1)
    pg.close()
    # celular continua sem a faixa
    pg = abrir(b, 390, 800)
    chk("celular: sem faixa nem barra preta nova", pg.locator(".fita").count() == 0 or not pg.locator(".fita").first.is_visible())
    chk("celular: sem rolagem horizontal", pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
    b.close()
finally:
  srv.terminate()
print("OK", len(ok)); print("FALHAS", falhas); print("erros de página:", erros or "nenhum")
