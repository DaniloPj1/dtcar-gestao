# Consertos da revisão de 23/12/2026: O.S. que mudou por fora, sinal abatido no Painel, cores da etapa, janela com botões à vista em 1366x768,
# Equipe e busca de produtos no celular. Uso: python3 teste/teste_consertos_2312.py [pasta das fotos]
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); FOTOS = sys.argv[1] if len(sys.argv) > 1 else None
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8798", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []; U = "http://localhost:8798/"
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra)[:400])
PREP = """(() => { const db = window.__DB, base = db.ordens.find(o => o.id === 'o3'), it = (id, d, v) => ({ id, ordem_id: 'ojx', tipo: 'servico', descricao: d, qtd: 1, valor_unit: v, custo_unit: 0, desconto: 0, aprovado: null, posicao: 0 });
  db.ordens.push({ ...base, id: 'ojx', numero: 1951, status: 'diagnostico', reclamacao: 'TESTE', desconto: 0, total: 150, recebido: 0 });
  db.os_itens.push(it('jx1', 'ALINHAMENTO', 100), it('jx2', 'BALANCEAMENTO', 50)); })();"""
def pagina(b, w, h):
  pg = b.new_context(viewport={"width": w, "height": h}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
  pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(PREP); pg.goto(U + "#/painel"); pg.wait_for_timeout(1300); return pg
def foto(pg, n):
  if FOTOS: pg.screenshot(path=os.path.join(FOTOS, n + ".png"))
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    pg = pagina(b, 1366, 768)
    # 1. a tela aberta, um item entra por fora, a pessoa mexe na reclamação e salva
    pg.goto(U + "#/os/ojx"); pg.wait_for_timeout(1500)
    chk("etapa Orçamento em âmbar", pg.evaluate("[...document.querySelectorAll('.pill')].some(e => /Orçamento/.test(e.textContent) && e.classList.contains('p-warn'))"))
    pg.evaluate("""() => { const db = window.__DB; db.os_itens.push({ ...db.os_itens.find(i => i.id === 'jx1'), id: 'jx9', descricao: 'ENTROU POR FORA', valor_unit: 300 }); Object.assign(db.ordens.find(o => o.id === 'ojx'), { total: 450, box: 'BOX DE LA' }); }""")
    pg.click("button:has-text('Produtos e serviços')"); pg.wait_for_timeout(300)
    pg.click(".grupo-itens:has-text('Serviços') button:has-text('+ Incluir') >> nth=0"); pg.wait_for_timeout(300)
    pg.click("[role=dialog] button:has-text('Cadastrar só')"); pg.fill("#it-desc", "geometria"); pg.fill("#it-valor", "20") if pg.query_selector("#it-valor") else None
    foto(pg, "item-1366"); pg.click("[role=dialog] .acoes .btn-pri"); pg.wait_for_timeout(1000)
    d = pg.evaluate("window.__DB.os_itens.filter(i => i.ordem_id === 'ojx').map(i => i.descricao)"); o = pg.evaluate("window.__DB.ordens.find(o => o.id === 'ojx')")
    soma = pg.evaluate("window.__DB.os_itens.filter(i => i.ordem_id === 'ojx').reduce((s, i) => s + i.qtd * i.valor_unit, 0)")
    chk("os itens dos dois lados ficaram", "ENTROU POR FORA" in d and "GEOMETRIA" in d and len(d) == 4, d)
    chk("o total soma o item de fora", o["total"] == soma and soma >= 450, (o["total"], soma)); chk("campo mudado por fora não foi apagado", o.get("box") == "BOX DE LA", o.get("box"))
    chk("a tela avisa", "mudou em outro lugar" in pg.inner_text("body"))
    # 2. mudou de etapa por fora: não grava por cima
    pg.evaluate("Object.assign(window.__DB.ordens.find(o => o.id === 'ojx'), { status: 'execucao' })")
    pg.click(".grupo-itens:has-text('Serviços') button:has-text('+ Incluir') >> nth=0"); pg.wait_for_timeout(300)
    pg.click("[role=dialog] button:has-text('Cadastrar só')"); pg.fill("#it-desc", "não pode entrar"); pg.click("[role=dialog] .acoes .btn-pri"); pg.wait_for_timeout(1000)
    chk("etapa mudou por fora: recusa e avisa", "mudou de etapa" in pg.inner_text("body") and pg.evaluate("window.__DB.os_itens.every(i => i.descricao !== 'NÃO PODE ENTRAR')"))
    chk("o que foi digitado continua na tela, por salvar", "NÃO PODE ENTRAR" in pg.inner_text("body") and pg.query_selector("button:has-text('Descartar alterações')") is not None)
    pg.click("button:has-text('Descartar alterações')"); pg.wait_for_timeout(500)
    pg.goto(U + "#/painel"); pg.wait_for_timeout(500)
    pg.evaluate("window.__DB.os_itens.filter(i => i.ordem_id === 'ojx').forEach(i => { i.aprovado = null; if (!(i.valor_unit > 0)) i.valor_unit = 10; }); Object.assign(window.__DB.ordens.find(o => o.id === 'ojx'), { status: 'diagnostico' })")
    pg.goto(U + "#/os/ojx"); pg.wait_for_timeout(1300); pg.click("button:text-matches('^(Cliente aprovou|Aprovar|Registrar aprovação)', 'i') >> visible=true >> nth=0"); pg.wait_for_timeout(500)
    pg.evaluate("() => { const db = window.__DB; db.os_itens.push({ ...db.os_itens.find(i => i.id === 'jx1'), id: 'jx8', descricao: 'ENTROU NA HORA', valor_unit: 200 }); }")
    foto(pg, "aprovar-1366")
    if pg.query_selector("#ap-por"): pg.fill("#ap-por", "Cliente")
    pg.click("[role=dialog] .acoes .btn-pri"); pg.wait_for_timeout(900)
    chk("aprovar com item novo por fora: para e mostra a versão nova", pg.evaluate("window.__DB.ordens.find(o => o.id === 'ojx').status") == "diagnostico" and "mudou em outro lugar" in pg.inner_text("body"), pg.inner_text("[role=dialog]") if pg.query_selector("[role=dialog]") else "")
    # 3. janelas: o botão fica dentro da tela em 1366x768
    pg.goto(U + "#/agenda"); pg.wait_for_timeout(900); b1 = pg.query_selector("main button:has-text('gendar') >> visible=true") or pg.query_selector("button:has-text('+ ') >> visible=true")
    if b1:
      b1.click(); pg.wait_for_timeout(500); foto(pg, "agendar-1366")
      r = pg.evaluate("() => { const a = [...document.querySelectorAll('.modal .acoes')].pop(); if (!a) return null; const q = a.getBoundingClientRect(); return [q.bottom, innerHeight, getComputedStyle(a).position]; }")
      chk("Agendar: botões à vista", bool(r) and r[0] <= r[1] + 1 and r[2] == "sticky", r)
      # 4. Esc com algo digitado não joga fora
      chk("janela recebe o foco", pg.evaluate("!!document.activeElement.closest('.modal')"))
      pg.fill(".modal textarea >> nth=0", "revisão"); pg.keyboard.press("Escape"); pg.wait_for_timeout(200); foto(pg, "perde-1366")
      chk("Esc: segura e avisa", pg.query_selector(".modal .modal-perde") is not None and pg.input_value(".modal textarea >> nth=0") == "revisão")
      pg.keyboard.press("Escape"); pg.wait_for_timeout(200); chk("segundo Esc fecha", pg.query_selector(".modal") is None)
      pg.click("main button:has-text('gendar') >> visible=true"); pg.wait_for_timeout(300); pg.keyboard.press("Escape"); pg.wait_for_timeout(200); chk("sem digitar, Esc fecha direto", pg.query_selector(".modal") is None)
    else: chk("achou o botão Agendar", False)
    pg.close()
    c = pagina(b, 390, 844); c.goto(U + "#/cadastros?aba=produtos"); c.wait_for_timeout(1000); foto(c, "produtos-390")
    chk("busca de Produtos na largura toda", c.evaluate("document.querySelector('#busca-prod').getBoundingClientRect().width") > 330)
    c.goto(U + "#/cadastros?aba=fornecedores"); c.wait_for_timeout(700); chk("busca de Fornecedores na largura toda", c.evaluate("document.querySelector('#busca-forn').getBoundingClientRect().width") > 330)
    for rota in ("#/equipe", "#/ajustes?aba=equipe", "#/ajustes"):
      c.goto(U + rota); c.wait_for_timeout(700)
      if c.query_selector(".linha-equipe"): break
    foto(c, "equipe-390"); chk("Equipe: o nome aparece inteiro", (c.evaluate("(document.querySelector('.linha-equipe .meio')||{getBoundingClientRect:()=>({width:0})}).getBoundingClientRect().width")) > 280)
    chk("sem rolagem lateral no celular", c.evaluate("document.documentElement.scrollWidth <= innerWidth")); b.close()
finally: srv.terminate()
print(f"{len(ok)} OK, {len(falhas)} falhas"); [print("FALHOU:", f) for f in falhas]; [print("ERRO:", e) for e in erros[:5]]; sys.exit(1 if falhas or erros else 0)
