# Layout no celular (até 640px) com dados simulados (teste/mock.js). Confere também que o PC continua no layout de sempre.
# Uso: python3 teste/teste_celular.py   (precisa de: pip install playwright && playwright install chromium)
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8766", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c): (ok if c else falhas).append(n)
U = "http://localhost:8766/"
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    # ---- celular
    pg = b.new_context(viewport={"width": 393, "height": 852}).new_page()
    pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
    pg.goto(U + "#/ordens"); pg.wait_for_timeout(2000)
    alt = pg.evaluate("document.querySelector('.faixa-transicao').getBoundingClientRect().height")
    chk("celular: faixa de transição recolhida (uma frase)", alt < 70)
    pg.click(".faixa-trans-mais"); pg.wait_for_timeout(300)
    chk("celular: 'Ver detalhes' abre o texto inteiro", pg.evaluate("document.querySelector('.faixa-transicao').getBoundingClientRect().height") > alt + 60)
    chk("celular: texto completo continua na faixa", "não lance testes" in pg.inner_text(".faixa-transicao"))
    larg = pg.evaluate("Math.min(...[...document.querySelectorAll('.linha-os-acoes .los-corpo .meio')].map(e => e.getBoundingClientRect().width))")
    chk("celular: veículo e cliente em largura total no cartão", larg > 280)
    chk("celular: placa visível na lista", pg.evaluate("getComputedStyle(document.querySelector('.linha-os-acoes .placa')).display") != "none")
    h = pg.evaluate("Math.max(...[...document.querySelectorAll('.linha-os-acoes')].map(e => e.getBoundingClientRect().height))")
    chk("celular: cartão de O.S. compacto (até 260px)", h <= 260)
    pg.goto(U + "#/os/o4"); pg.wait_for_timeout(1800)
    larg_pri = pg.evaluate("document.querySelector('.cab-os .acoes .btn-pri').getBoundingClientRect().width")
    larg_cab = pg.evaluate("document.querySelector('.cab-os .acoes').getBoundingClientRect().width")
    chk("celular: 'Aprovar orçamento' em largura total", abs(larg_pri - larg_cab) < 2)
    cores = pg.evaluate("(() => { const r = getComputedStyle(document.querySelector('.cab-os .btn-recusa')), n = getComputedStyle(document.querySelector('.cab-os .acoes .btn:not(.btn-pri):not(.btn-recusa)')); return [r.color, r.borderTopColor, n.color, r.gridColumnStart]; })()")
    chk("celular: 'Cliente recusou' separado em vermelho", cores[0] == cores[1] and cores[0] != cores[2])
    chk("celular: etapas sem '...'", pg.evaluate("[...document.querySelectorAll('.cab-os .trilha li')].every(l => l.scrollWidth <= l.clientWidth + 1)"))
    # ---- PC: nada do celular aparece
    pc = b.new_context(viewport={"width": 1366, "height": 768}).new_page()
    pc.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
    pc.goto(U + "#/ordens"); pc.wait_for_timeout(2000)
    chk("PC: botão 'Ver detalhes' escondido", pc.evaluate("getComputedStyle(document.querySelector('.faixa-trans-mais')).display") == "none")
    chk("PC: faixa de transição inteira", "não lance testes" in pc.inner_text(".faixa-transicao") and pc.evaluate("getComputedStyle(document.querySelector('.faixa-transicao')).fontSize") == "14px")
    pc.goto(U + "#/os/o4"); pc.wait_for_timeout(1800)
    chk("PC: 'Cliente recusou' sem destaque vermelho", pc.evaluate("getComputedStyle(document.querySelector('.cab-os .acoes')).display") == "flex")
    # ---- O.S. em cards (05/11/2026): terceira opção só no PC; o celular continua na lista
    # 05/12/2026: no PC (900 px ou mais) a lista de O.S. é a tela nova (js/telas/ordenspc.js; teste próprio: teste/teste_os_pc.py); o celular segue com a de sempre
    pc.goto(U + "#/ordens"); pc.wait_for_timeout(1500)
    chk("PC: lista de O.S. é a tela nova, com Lista | Tabela | Cards", pc.query_selector(".oc") is not None and pc.inner_text(".oc-visao .troca-visao").split() == ["Lista", "Tabela", "Cards"])
    chk("PC: card do orçamento e da execução com a etapa escrita", pc.query_selector(".oc-col.e-orc .oc-c:has-text('01896')") is not None and pc.query_selector(".oc-col.e-exe .oc-c:has-text('01898')") is not None)
    pc.screenshot(path=os.path.join(RAIZ, "teste", "telas", "os-cards-pc.png"), full_page=True)
    pc.click(".oc-c:has-text('01896')"); pc.wait_for_timeout(1000)
    chk("PC: clicar no card abre a janela de prévia", pc.query_selector(".oc-jan") is not None and "01896" in pc.inner_text(".oc-jcab") and "#/ordens" in pc.url)
    pc.click(".oc-jrod button:has-text('Abrir O.S. completa')"); pc.wait_for_timeout(1200)
    chk("PC: 'Abrir O.S. completa' abre a O.S.", "#/os/o4" in pc.url)
    cel = b.new_context(viewport={"width": 393, "height": 852}).new_page()
    cel.add_init_script("try { localStorage.setItem('dtcar-visao-os', 'cards') } catch (e) {}")
    cel.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
    cel.goto(U + "#/ordens"); cel.wait_for_timeout(2000)
    chk("celular: continua na lista mesmo com Cards escolhido no aparelho", cel.query_selector(".linha-os-acoes") is not None and not cel.query_selector(".os-card") and not cel.query_selector(".troca-visao"))
    # 23/11/2026: o painel lateral é só do PC — no celular a linha continua abrindo a O.S. inteira
    chk("celular: sem painel de pré-visualização", cel.evaluate("[...document.querySelectorAll('.pv')].every(e => getComputedStyle(e).display === 'none')"))
    cel.click(".linha-os-acoes .los-corpo"); cel.wait_for_timeout(1200)
    chk("celular: clicar na linha abre a O.S.", "#/os/" in cel.url)
    cel.goto(U + "#/cadastros"); cel.wait_for_timeout(1800)
    cel.click(".linha-cli .meio"); cel.wait_for_timeout(1200)
    chk("celular: clicar no cliente abre a ficha inteira", "#/cliente/" in cel.url)
    cel.goto(U + "#/ordens"); cel.wait_for_timeout(1500)
    # faixa do período de transição (12/11/2026): só com o espelho ligado de verdade; desligado ou ainda sem os Ajustes, não aparece
    for nome, cfgjs in [("espelho desligado", "{ espelhoLegado: false }"), ("Ajustes sem a informação", "{}")]:
      sf = b.new_context(viewport={"width": 1366, "height": 768}).new_page()
      sf.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
      sf.add_init_script("window.__DB.config = " + cfgjs)
      sf.goto(U + "#/painel"); sf.wait_for_timeout(300)
      cedo = sf.locator(".faixa-transicao").count()
      sf.wait_for_timeout(1800)
      chk("sem faixa de transição (" + nome + "), nem piscando na abertura", cedo == 0 and sf.locator(".faixa-transicao").count() == 0 and "Período de transição" not in sf.inner_text("body"))
    b.close()
finally:
  srv.terminate()
print("OK", len(ok)); print("FALHAS", falhas); print("erros de página:", erros or "nenhum")
sys.exit(1 if falhas or erros else 0)
