# Barra superior do computador em bancada (pedido do Danilo, 31/12/2026): 18 comandos em cards com arte, régua embaixo.
# Confere os 18 sem rótulo cortado nem rolagem, altura, rotas, atalhos, listas, busca, sino, menu do usuário,
# perfil mecânico, os 6 estados da situação e que celular e tela média continuam com o cabeçalho de antes.
# Uso: python3 teste/teste_barra_pc.py
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORTA = 8794
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORTA), "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=''): (ok if c else falhas).append(n if c or extra == '' else n + ' :: ' + str(extra))
U = "http://localhost:%d/" % PORTA
# gancho de teste: deixa o teste dizer qual é a situação da pasta do PC
GANCHO = "\nwindow.__PASTA = s => { estado = { ...estado, ...s }; avisa(); };\n"

def abrir(b, w, h, rota="#/painel", tema="claro", antes=None):
  ctx = b.new_context(viewport={"width": w, "height": h}, service_workers="block"); pg = ctx.new_page()
  pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
  ctx.route("**/js/pasta.js", lambda r: r.fulfill(body=open(os.path.join(RAIZ, "js", "pasta.js"), encoding="utf-8").read() + GANCHO, content_type="text/javascript; charset=utf-8"))
  pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
  pg.add_init_script("try{localStorage.setItem('dtcar-tema',JSON.stringify('%s'))}catch(e){}" % tema)
  if antes: pg.add_init_script(antes)
  pg.goto(U + rota); pg.wait_for_selector(".barra-topo, .tb-bancada", state="attached"); pg.wait_for_timeout(1800); return pg
fechar = lambda pg: pg.context.close()
caminho = lambda pg: pg.evaluate("location.hash.slice(1)")

MEDIR = """() => {
  const visivel = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1; };
  const bs = [...document.querySelectorAll('.tb-bancada nav.fita .fita-ib')];
  return { n: bs.filter(visivel).length,
    cortados: bs.filter(b => { const s = b.querySelector(':scope > span:not(.tb-chevron)'); const r = s.getBoundingClientRect(), c = b.getBoundingClientRect();
      return s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 2 || r.bottom > c.bottom + 1; }).map(b => b.textContent),
    artes: bs.filter(b => b.classList.contains('tb-arte-ok')).length,
    altura: document.querySelector('.tb-bancada').getBoundingClientRect().height,
    rolagem: document.documentElement.scrollWidth - innerWidth };
}"""

ROTAS = [("painel", "/painel"), ("os", "/ordens"), ("agenda", "/agenda"), ("balcao", "/balcao"), ("compras", "/compras"),
  ("clientes", "/cadastros"), ("veiculos", "/cadastros?aba=veiculos"), ("estoque", "/cadastros?aba=produtos"), ("fornecedores", "/cadastros?aba=fornecedores"),
  ("receber", "/receber"), ("pagar", "/financeiro"), ("recibos", "/recibos"), ("folha", "/funcionarios"), ("comissao", "/comissao"), ("docs-rh", "/rh"), ("equipe", "/equipe")]
LISTAS = {"analises": ["/painel-financeiro", "/caixa", "/fluxo-diario", "/dre", "/inteligencia", "/relatorios"],
  "config": ["/ajustes", "/whatsapp", "/central", "/dados-locais"]}

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h in [(1366, 768), (1920, 1080), (1000, 768)]:
      for tema in ["claro", "escuro"]:
        n = "%d %s" % (w, tema)
        pg = abrir(b, w, h, tema=tema); m = pg.evaluate(MEDIR)
        chk(n + ": 18 comandos visíveis", m["n"] == 18, m["n"])
        chk(n + ": nenhum rótulo cortado", not m["cortados"], m["cortados"])
        chk(n + ": as 18 artes carregaram", m["artes"] == 18, m["artes"])
        chk(n + ": sem rolagem horizontal", m["rolagem"] <= 0, m["rolagem"])
        # de 900 a 1279 px são duas fileiras de comandos
        chk(n + ": altura da barra", m["altura"] <= (176 if w >= 1280 else 230), m["altura"])
        for lista, itens in LISTAS.items():
          pg.click(".tb-bancada .tb-%s > button.fita-ib" % lista); pg.wait_for_timeout(250)
          r = pg.evaluate("""() => { const p = document.querySelector('.fita-pop'), r = p.getBoundingClientRect();
            return { n: p.querySelectorAll('.fita-it').length, dentro: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
              cobertos: [...p.querySelectorAll('.fita-it')].filter(b => { const q = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)); }).length }; }""")
          chk("%s: lista %s com todos os itens" % (n, lista), r["n"] == len(itens), r)
          chk("%s: lista %s dentro da tela e sem nada por cima" % (n, lista), r["dentro"] and not r["cobertos"], r)
          pg.keyboard.press("Escape"); pg.wait_for_timeout(150)
        fechar(pg)

    pg = abrir(b, 1366, 768)
    for nome, rota in ROTAS:
      pg.click(".tb-bancada button.fita-ib.tb-%s" % nome); pg.wait_for_timeout(350)
      chk("clique em %s vai para %s" % (nome, rota), caminho(pg) == rota, caminho(pg))
    for lista, itens in LISTAS.items():
      for i, rota in enumerate(itens):
        pg.click(".tb-bancada .tb-%s > button.fita-ib" % lista); pg.locator(".fita-pop .fita-it").nth(i).click(); pg.wait_for_timeout(350)
        chk("lista %s, item %d vai para %s" % (lista, i + 1, rota), caminho(pg) == rota, caminho(pg))
    for tecla, rota in [("F2", "/entrada"), ("F4", "/ordens?filtro=abertas"), ("F6", "/cadastros?aba=produtos")]:
      pg.goto(U + "#/painel"); pg.wait_for_timeout(500); pg.keyboard.press(tecla); pg.wait_for_timeout(500)
      chk("%s abre %s" % (tecla, rota), caminho(pg) == rota, caminho(pg))
    for tecla in ["F3", "Control+k"]:
      pg.goto(U + "#/painel"); pg.wait_for_timeout(500); pg.evaluate("document.activeElement.blur()"); pg.keyboard.press(tecla); pg.wait_for_timeout(200)
      chk("%s põe o cursor na busca" % tecla, pg.evaluate("document.activeElement.id") == "busca-rapida")
    pg.keyboard.type("oleo"); pg.wait_for_timeout(400)
    chk("busca mostra resultado dentro da tela", pg.evaluate("(() => { const r = document.querySelector('.br-lista').getBoundingClientRect(); return document.querySelectorAll('.br-lista button').length > 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()"))
    pg.fill("#busca-rapida", ""); pg.keyboard.press("Escape"); pg.mouse.click(5, 760)
    chk("busca com o texto completo no aria-label", "telefone" in (pg.get_attribute("#busca-rapida", "aria-label") or ""))
    chk("janela (modal) cobre a barra", pg.evaluate("""(() => { const f = document.createElement('div'); f.className = 'fundo-modal'; document.body.appendChild(f);
      const cobre = [[60, 40], [683, 40], [1300, 40], [683, 124]].every(([x, y]) => document.elementFromPoint(x, y) === f); f.remove(); return cobre; })()"""))
    pg.click(".tb-bancada .sino-btn"); pg.wait_for_timeout(300)
    chk("sino abre dentro da tela", pg.evaluate("(() => { const p = document.querySelector('.sino-btn[aria-expanded=true]'), l = document.querySelector('.sino-lista'); if (!p || !l) return false; const r = l.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()"))
    pg.keyboard.press("Escape"); pg.mouse.click(5, 760); pg.wait_for_timeout(200)
    pg.click(".tb-bancada .usr-btn"); pg.wait_for_timeout(250)
    opcoes = [t.strip() for t in pg.locator(".usr-pop .tema-seg button").all_inner_texts()]
    chk("menu do usuário: Claro, Escuro e Pelo horário", opcoes == ["Claro", "Escuro", "Pelo horário"], opcoes)
    texto = pg.inner_text(".usr-pop")
    chk("menu do usuário: Instalar e Sair", "Instalar" in texto and pg.locator(".usr-pop .tb-sair").count() == 1, texto)
    chk("sem o sol/lua solto na barra do PC", pg.locator(".tema-barra:visible").count() == 0)
    fechar(pg)

    pg = abrir(b, 1366, 768, antes="window.__PAPEL='mecanico'")
    nomes = pg.locator(".tb-bancada nav.fita .fita-ib > span:not(.tb-chevron)").all_inner_texts()
    esperado = ["Painel", "O.S.", "Agenda", "Clientes", "Veículos", "Estoque", "Fornecedores", "Configurações"]
    chk("mecânico vê só os comandos permitidos", nomes == esperado, nomes)
    chk("mecânico: poucos comandos não esticam os cards", pg.locator(".tb-bancada.tb-poucos").count() == 1 and pg.evaluate("Math.max(...[...document.querySelectorAll('.tb-bancada nav.fita .fita-ib')].map(e => e.getBoundingClientRect().width))") <= 140)
    fechar(pg)

    # os 6 estados da situação
    def estado(pg): return pg.get_attribute(".tb-bancada .situacao", "data-tb-estado"), pg.inner_text(".tb-bancada .situacao")
    pg = abrir(b, 1366, 768)
    chk("situação: conectado", estado(pg) == ("conectado", "Conectado"), estado(pg))
    pg.evaluate("window.__PASTA({ configurada: true, permissao: 'prompt' })"); pg.wait_for_timeout(300)
    chk("situação: reconectar pasta", estado(pg) == ("pasta", "Reconectar pasta"), estado(pg))
    pg.evaluate("window.__PASTA({ configurada: false, permissao: '' })"); pg.wait_for_timeout(200)
    pg.context.set_offline(True); pg.wait_for_timeout(600)
    chk("situação: sem internet", estado(pg) == ("offline", "Sem internet"), estado(pg))
    pg.context.set_offline(False); fechar(pg)
    pg = abrir(b, 1366, 768)
    pg.evaluate("(async () => { const { fila } = await import('./js/fila.js'); await fila.adicionar({ id: 't1', tipo: 'alteracao', ordem_id: 'x', conflito: true, erro: 'teste', criado_em: new Date().toISOString() }); })()"); pg.wait_for_timeout(600)
    chk("situação: aguardando envio", estado(pg) == ("envio", "1 aguardando envio"), estado(pg))
    fechar(pg)
    for nome, corpo, esperado_estado, trecho in [("guardando", "() => new Promise(() => {})", "guardando", "Guardando O.S."),
                                                  ("não guardadas", "async () => { throw new Error('disco cheio'); }", "nao-guardadas", "não guardadas")]:
      pg = abrir(b, 1366, 768, antes="(() => { const t = setInterval(() => { if (window.__API_MOCK) { window.__API_MOCK.guardarOrdem = %s; clearInterval(t); } }, 1); })()" % corpo)
      try: pg.wait_for_selector(".tb-bancada .situacao[data-tb-estado='%s']" % esperado_estado, timeout=8000)
      except Exception: pass
      chk("situação: " + nome, estado(pg)[0] == esperado_estado and trecho in estado(pg)[1], estado(pg))
      fechar(pg)

    # celular e tela média: nada da barra nova
    for w, h in [(390, 844), (800, 900), (899, 900)]:
      for tema in ["claro", "escuro"]:
        pg = abrir(b, w, h, tema=tema); n = "%d %s" % (w, tema)
        chk(n + ": sem a bancada", pg.locator(".tb-bancada").count() == 0)
        chk(n + ": cabeçalho de sempre", pg.locator("header.topo:visible").count() == 1 and pg.locator("header.barra-topo:visible").count() == 0 and pg.locator(".tb-arte").count() == 0)
        chk(n + ": sem rolagem horizontal", pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        fechar(pg)
    b.close()
finally:
  srv.terminate()
for n in ok: print("OK   ", n)
for n in falhas: print("FALHA", n)
for e in erros: print("ERRO ", e)
print(f"{len(ok)} ok, {len(falhas)} falhas, {len(erros)} erros na página")
sys.exit(1 if falhas or erros else 0)
