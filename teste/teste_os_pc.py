# Aba O.S. no computador (js/telas/ordenspc.js, pedido do Danilo em 05/12/2026): cartões do mesmo tamanho e alinhados, orçamento fora do
# total em aberto, abas, filtros do ORC, janela de prévia (fechar, mecânico salvo na O.S.) e o celular continua com o desenho de sempre.
# Uso: python3 teste/teste_os_pc.py
import subprocess, sys, time, os
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SAIDA = os.path.join(RAIZ, "teste", "telas"); os.makedirs(SAIDA, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8768", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c else n + " :: " + str(extra))
U = "http://localhost:8768/#/ordens"
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h in [(1920, 1000), (1366, 768), (1024, 768)]:
      ctx = b.new_context(viewport={"width": w, "height": h}); pg = ctx.new_page()
      pg.on("pageerror", lambda e: erros.append(str(e))); pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
      pg.add_init_script("""window.__ORC_EXTRA = 1;""")
      pg.goto(U); pg.wait_for_timeout(2500); t = "%dpx " % w
      chk(t + "tela nova no computador", pg.query_selector(".oc") is not None)
      pg.screenshot(path=SAIDA + "/os-pc-%d.png" % w)
      alt = pg.evaluate("[...document.querySelectorAll('.oc-c')].map(c => Math.round(c.getBoundingClientRect().height))")
      chk(t + "todos os cartões com a mesma altura " + str(alt), len(alt) >= 3 and len(set(alt)) == 1, alt)
      topo = pg.evaluate("[...document.querySelectorAll('.oc-col')].map(c => Math.round(c.querySelector('.oc-c').getBoundingClientRect().top))")
      chk(t + "primeiros cartões das colunas alinhados " + str(topo), len(set(topo)) == 1, topo)
      ncol = pg.evaluate("document.querySelectorAll('.oc-cols > .oc-col').length")
      chk(t + "colunas: 4 em tela cheia (1800+), 3 abaixo (%d)" % ncol, ncol == (4 if w >= 1800 else 3), ncol)
      if w == 1920:
        for tam in ["compacto", "medio"]:
          pg.evaluate("t => document.documentElement.dataset.tela = t", tam); pg.wait_for_timeout(400)
          nc = pg.evaluate("document.querySelectorAll('.oc-cols > .oc-col').length")
          chk(t + "proporção %s: 3 colunas (%d)" % (tam, nc), nc == 3, nc)
        pg.evaluate("delete document.documentElement.dataset.tela"); pg.wait_for_timeout(400)
        nc = pg.evaluate("document.querySelectorAll('.oc-cols > .oc-col').length")
        chk(t + "proporção padrão volta a 4 colunas (%d)" % nc, nc == 4, nc)
      chk(t + "nada cortado na página", pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
      chk(t + "nome de cada etapa escrito", all(x in pg.inner_text(".oc-cols") for x in ["O.S. EM ORÇAMENTO", "APROVADO · EM EXECUÇÃO", "AGUARDANDO PAGAMENTO"]) or all(x in pg.inner_text(".oc-cols").upper() for x in ["O.S. EM ORÇAMENTO", "EM EXECUÇÃO", "AGUARDANDO PAGAMENTO"]))
      if w != 1366: ctx.close(); continue
      tot = pg.inner_text(".oc-tot"); chk("total em aberto escrito 'só O.S.'", "só O.S." in tot and "4.950" in tot, tot)
      chk("abas de etapa com contagem", all(x in pg.inner_text(".oc-kpis") for x in ["Em aberto", "O.S. em orçamento", "Em execução", "Aguardando pagamento", "Fechadas no mês", "Orçamentos (ORC)"]))
      # Lista e Tabela
      pg.click(".oc-visao button[title=Tabela]"); pg.wait_for_timeout(400)
      chk("tabela: colunas da O.S.", "MECÂNICO" in pg.inner_text(".oc-tab").upper() and pg.query_selector(".oc-tab tfoot") is not None)
      pg.screenshot(path=SAIDA + "/os-pc-tabela.png")
      pg.click(".oc-visao button[title=Lista]"); pg.wait_for_timeout(400); chk("lista: linhas", len(pg.query_selector_all(".oc-lin")) == 4)
      pg.click(".oc-visao button[title=Cards]"); pg.wait_for_timeout(400)
      # etapa
      pg.click(".oc-kpi:has-text('Em execução')"); pg.wait_for_timeout(500)
      chk("aba Em execução filtra", len(pg.query_selector_all(".oc-c")) == 1 and "01898" in pg.inner_text(".oc-cols"))
      pg.click(".oc-kpi:has-text('Em aberto')"); pg.wait_for_timeout(400)
      # janela flutuante
      pg.click(".oc-c:has-text('01898')"); pg.wait_for_timeout(700)
      chk("janela abre com a prévia", pg.query_selector(".oc-jan") is not None and "01898" in pg.inner_text(".oc-jcab"))
      chk("janela mostra itens e total", "Total" in pg.inner_text(".oc-jcorpo"))
      pg.keyboard.press("Escape"); pg.wait_for_timeout(300); chk("Esc fecha a janela", pg.query_selector(".oc-jan") is None)
      pg.click(".oc-c:has-text('01898')"); pg.wait_for_timeout(500); pg.click(".oc-x"); pg.wait_for_timeout(300); chk("✕ fecha a janela", pg.query_selector(".oc-jan") is None)
      pg.click(".oc-c:has-text('01898')"); pg.wait_for_timeout(500); pg.mouse.click(5, 400); pg.wait_for_timeout(300); chk("clique fora fecha a janela", pg.query_selector(".oc-jan") is None)
      # mecânico no rodapé da janela grava na O.S.
      pg.click(".oc-c:has-text('01896')"); pg.wait_for_timeout(700)
      pg.select_option(".oc-jmec select", label="Carlos Mecânico"); pg.wait_for_timeout(900)
      mec = pg.evaluate("window.__DB.ordens.find(o => o.numero === 1896).mecanico_nome")
      chk("mecânico escolhido na janela grava na O.S.", mec == "Carlos Mecânico", mec)
      chk("aviso 'Salvo na O.S.'", "Salvo na O.S." in pg.inner_text(".oc-okmec"))
      pg.screenshot(path=SAIDA + "/os-pc-janela.png"); pg.keyboard.press("Escape")
      # filtro de atraso / especial volta
      pg.select_option("select[aria-label=Filtrar]", "todas"); pg.wait_for_timeout(400); chk("filtro 'Todas as O.S.'", len(pg.query_selector_all(".oc-c")) >= 4)
      # ORC: aba própria, fora do total
      pg.select_option("select[aria-label=Filtrar]", ""); pg.wait_for_timeout(300)
      pg.click(".oc-kpi:has-text('Orçamentos (ORC)')"); pg.wait_for_timeout(800)
      chk("aba ORC tem filtros próprios", pg.query_selector("select[aria-label='Situação do orçamento']") is not None and pg.query_selector("select[aria-label='Quem elaborou']") is not None)
      chk("ORC não altera o total em aberto", "4.950" in pg.inner_text(".oc-tot"))
      pg.screenshot(path=SAIDA + "/os-pc-orc.png")
    # celular: nada da tela nova
    ctx = b.new_context(viewport={"width": 390, "height": 844}); pg = ctx.new_page(); pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
    pg.goto(U); pg.wait_for_timeout(2500)
    chk("celular: desenho de sempre (sem a tela nova)", pg.query_selector(".oc") is None and pg.query_selector(".os-resumo") is not None)
    b.close()
except Exception as e:
    import traceback; falhas.append("EXCECAO " + str(e).split("\n")[0] + str([f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename.endswith("teste_os_pc.py")]))
finally: srv.terminate()
print("OK", len(ok)); print("FALHAS", falhas); print("erros de página:", erros or "nenhum")
sys.exit(1 if falhas or erros else 0)
