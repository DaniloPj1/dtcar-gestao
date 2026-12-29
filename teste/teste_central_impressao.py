# Impressão pela Central de Impressão (js/central.js): botões da tela de impressão, o que é mandado para a Central
# e a prova de que o documento enviado sai no papel igual ao "Imprimir" do navegador.
# A Central é de mentira (page.route em 127.0.0.1:8632). (O teste_central.py é outra coisa: a Central do WhatsApp.)
# Uso: python3 teste/teste_central_impressao.py [pasta_das_imagens]
#      (precisa de: pip install playwright && playwright install chromium; pdfinfo, pdftotext e pdftoppm)
import subprocess, time, sys, os, re, json, tempfile
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8769", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra))
U = "http://localhost:8769/"; TMP = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(); os.makedirs(TMP, exist_ok=True)
# letra de mentira no lugar da do Google (o teste não depende de internet) e uma que não carrega
LETRA = next((f for f in ["/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"] if os.path.exists(f)), None)
CSS_GOOGLE = "".join("@font-face{font-family:'%s';font-style:normal;font-weight:%d;src:url(https://fonts.gstatic.com/teste/ok.ttf) format('truetype')}" % (f, p)
                     for f in ["Barlow", "Barlow Condensed"] for p in [400, 700]) + "@font-face{font-family:'Quebrada';src:url(https://fonts.gstatic.com/teste/nao-existe.ttf)}"
CORS = {"Access-Control-Allow-Origin": "*"}
PREP = """() => { const db = window.__DB;
  db.recibos = [{ id: 'rc1', numero: 12, criado_em: '2026-11-12T16:05:00-03:00', data: '2026-11-12', forma: 'Pix', valor: 850.5, pagador: 'Miqueias', referente: 'serviços da O.S. 01898', emitido_por: 'Danilo' }];
  db.vendas = [{ id: 'vd1', numero: 41, criado_em: '2026-11-12T10:00:00-03:00', cliente: { nome: 'Miqueias' }, status: 'concluida', forma_pagamento: 'Pix', tabela_preco: 'vista', subtotal: 120, desconto: 0, total: 120,
    itens: [{ id: 'i1', tipo: 'peca', descricao: 'FILTRO DE OLEO VW GOL', qtd: 1, valor_unit: 30, desconto: 0 }, { id: 'i2', tipo: 'peca', descricao: 'OLEO MOTOR 5W40 SINTÉTICO 1L', qtd: 2, valor_unit: 45, desconto: 0 }] }];
  const o = db.ordens.find(o => o.id === 'o4'); o.reclamacao = 'REVISAR FREIOS // TROCAR OLEO E FILTROS'; o.box = 'Box 2'; }"""

def abrir(b, rota, central="sem", w=1366, h=900, tema=None):
  """central: sem | sim | nao_recebe | erro | segura (não responde o envio até o teste mandar)"""
  ctx = b.new_context(viewport={"width": w, "height": h}, service_workers="block")
  pg = ctx.new_page(); pg.pings = []; pg.envios = []; pg.presos = []
  pg.on("pageerror", lambda e: erros.append(str(e)))
  pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
  pg.add_init_script("window.__imprimiu = 0; window.print = () => window.__imprimiu++;")
  if tema: pg.add_init_script("localStorage.setItem('dtcar-tema', JSON.stringify('%s'))" % tema)
  pg.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", headers=CORS, body=CSS_GOOGLE))
  pg.route("https://fonts.gstatic.com/**", lambda r: r.fulfill(status=200, content_type="font/ttf", headers=CORS, path=LETRA) if r.request.url.endswith("ok.ttf") and LETRA else r.fulfill(status=404, headers=CORS, body=""))
  def falsa(r):
    if central == "sem": return r.abort("connectionrefused")
    if r.request.url.endswith("/ping"):
      pg.pings.append(1); return r.fulfill(status=200, content_type="application/json", headers=CORS, body=json.dumps({"app": "central-impressao", "versao": "1.5.0", "recebe": central != "nao_recebe"}))
    pg.envios.append((r.request.method, r.request.headers.get("content-type", ""), r.request.post_data))
    if central == "segura": return pg.presos.append(r)
    if central == "erro": return r.fulfill(status=500, content_type="application/json", headers=CORS, body=json.dumps({"erro": "A impressora de PDF não respondeu."}))
    r.fulfill(status=200, content_type="application/json", headers=CORS, body=json.dumps({"ok": True, "doc": "d1", "paginas": 1}))
  pg.route("http://127.0.0.1:8632/**", falsa)
  pg.goto(U + "#/ordens"); pg.wait_for_timeout(1500)
  pg.evaluate(PREP)
  pg.goto(U + rota); pg.wait_for_timeout(1600)
  return pg
botoes = lambda pg: [t.strip() for t in pg.locator(".imp-barra button").all_inner_texts()]
def esperar_envio(pg, n=1):
  for _ in range(100):
    if len(pg.envios) >= n: return
    pg.wait_for_timeout(100)

def pdf(pg, nome, **kw):
  arq = os.path.join(TMP, nome + ".pdf"); pg.pdf(path=arq, prefer_css_page_size=True, **kw); return arq
def medidas(arq):
  info = subprocess.run(["pdfinfo", "-f", "1", "-l", "99", arq], capture_output=True, text=True).stdout
  return re.findall(r"Page\s+\d+ size:\s+([\d.]+ x [\d.]+)", info)
texto = lambda arq: subprocess.run(["pdftotext", "-layout", arq, "-"], capture_output=True, text=True).stdout
def imagem(arq):  # primeira folha em PNG
  saida = arq[:-4]; subprocess.run(["pdftoppm", "-r", "80", "-png", "-f", "1", "-l", "1", "-singlefile", arq, saida]); return saida + ".png"
def pixels_diferentes(a, b):
  try:
    from PIL import Image, ImageChops
  except ImportError: return None
  x, y = Image.open(a).convert("RGB"), Image.open(b).convert("RGB")
  if x.size != y.size: return 100.0
  d = ImageChops.difference(x, y).convert("L").point(lambda v: 255 if v > 24 else 0)
  return round(100 * d.histogram()[255] / (x.size[0] * x.size[1]), 3)

def conferir_html(nome, html, numero):
  corpo = html[html.index("</head>"):]
  chk(nome + ": sem script", "<script" not in html.lower())
  chk(nome + ": sem barra de botões nem aviso de tela", "so-tela" not in corpo and "imp-barra\"" not in corpo and "<button" not in corpo)
  fora = [u[:80] for u in re.findall(r"url\(\s*[\"']?([^\"')]*)", html) if not u.startswith(("data:", "#"))]
  chk(nome + ": url() só com data:", not fora, fora[:3])
  chk(nome + ": imagens em data:", all(s.startswith("data:") for s in re.findall(r"<img[^>]*?\ssrc=\"([^\"]*)\"", corpo)))
  chk(nome + ": sem folha de fora", "<link" not in html and "@import" not in html)
  chk(nome + ": tem o número", numero in corpo)
  chk(nome + ": tem o @page", "@page" in html)
  chk(nome + ": papel no tema claro", 'data-tema="claro"' in html[:300])

PROVAS = [("os_2vias", "#/imprimir/os/o2?vias=2", "OS 01898", "01898"), ("recibo_2vias", "#/imprimir/recibo/rc1?vias=2", "Recibo 00012", "00012"),
          ("ficha_salao", "#/imprimir/salao/o4", "Salão OS 01896", "01896"), ("cupom_80mm", "#/imprimir/venda/vd1?formato=cupom", "Venda 00041", "00041"),
          ("venda_a4", "#/imprimir/venda/vd1", "Venda 00041", "00041")]
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    # (a) sem a Central: tudo como antes
    pg = abrir(b, "#/imprimir/os/o2")
    chk("sem Central: botão de sempre", "Imprimir / salvar PDF" in botoes(pg), botoes(pg))
    chk("sem Central: nenhum botão a mais", not [t for t in botoes(pg) if t in ("Imprimir pela Central", "Pelo navegador")], botoes(pg))
    pg.click("button:has-text('Imprimir / salvar PDF')"); chk("sem Central: imprime pelo navegador", pg.evaluate("window.__imprimiu") == 1)
    chk("sem Central: nenhum aviso", pg.query_selector(".toast") is None); pg.context.close()
    # (d) Central aberta mas sem receber
    pg = abrir(b, "#/imprimir/os/o2", "nao_recebe")
    chk("recebe:false: igual a sem Central", len(pg.pings) == 1 and "Imprimir / salvar PDF" in botoes(pg) and "Imprimir pela Central" not in botoes(pg), botoes(pg)); pg.context.close()
    # (b) com a Central: um envio só, mesmo com duplo clique
    pg = abrir(b, "#/imprimir/os/o2", "segura")
    chk("com Central: os dois botões", "Imprimir pela Central" in botoes(pg) and "Pelo navegador" in botoes(pg) and "Imprimir / salvar PDF" not in botoes(pg), botoes(pg))
    pg.dblclick("button:has-text('Imprimir pela Central')"); esperar_envio(pg); pg.wait_for_timeout(500)
    chk("enviando: botão parado com Enviando…", pg.locator("button:has-text('Enviando…')").is_disabled())
    pg.locator("button:has-text('Enviando…')").click(force=True); pg.wait_for_timeout(500)
    chk("duplo clique: um POST só", len(pg.envios) == 1, len(pg.envios))
    metodo, tipo, corpo = pg.envios[0]; j = json.loads(corpo)
    chk("envio: POST em text/plain", metodo == "POST" and tipo.lower().startswith("text/plain"), (metodo, tipo))
    chk("envio: nome do documento", j["nome"] == "OS 01898", j["nome"])
    conferir_html("envio", j["html"], "01898")
    chk("envio: letra embutida e a que não carrega saiu", (not LETRA or "data:font/ttf" in j["html"]) and "Quebrada" not in j["html"])
    chk("envio: cabe no limite de 16 MB", len(corpo.encode()) < 16 * 1024 * 1024, len(corpo))
    pg.presos.pop().fulfill(status=200, content_type="application/json", headers=CORS, body=json.dumps({"ok": True, "doc": "d1", "paginas": 1})); pg.wait_for_timeout(600)
    chk("aviso de aberto na Central", "Aberto na Central de Impressão." in pg.inner_text(".toast"))
    chk("botão volta", pg.locator("button:has-text('Imprimir pela Central')").is_enabled())
    pg.click("button:has-text('Pelo navegador')"); chk("Pelo navegador: window.print", pg.evaluate("window.__imprimiu") == 1); pg.context.close()
    # (c) Central responde erro
    pg = abrir(b, "#/imprimir/os/o2", "erro")
    pg.click("button:has-text('Imprimir pela Central')"); esperar_envio(pg); pg.wait_for_timeout(600)
    chk("erro: mostra a mensagem da Central", "A impressora de PDF não respondeu." in pg.inner_text(".toast.erro"))
    chk("erro: Pelo navegador continua", "Pelo navegador" in botoes(pg), botoes(pg))
    pg.click("button:has-text('Pelo navegador')"); chk("erro: imprime pelo navegador", pg.evaluate("window.__imprimiu") == 1)
    pg.unroute("http://127.0.0.1:8632/**"); pg.route("http://127.0.0.1:8632/**", lambda r: r.abort("connectionrefused"))
    pg.click("button:has-text('Imprimir pela Central')"); pg.wait_for_timeout(1500)
    chk("Central fechada no envio: aviso", "Não consegui falar com a Central de Impressão." in pg.inner_text(".toast.erro")); pg.context.close()
    # (e) celular nunca pergunta
    for largura in (390, 640):
      pg = abrir(b, "#/imprimir/os/o2", "sim", largura, 844)
      chk("celular %d: não chama a Central" % largura, not pg.pings and not pg.envios, len(pg.pings))
      chk("celular %d: botão de sempre" % largura, "Imprimir / salvar PDF" in botoes(pg) and "Imprimir pela Central" not in botoes(pg), botoes(pg)); pg.context.close()
    # prova no papel: o HTML enviado, sozinho (sem JavaScript e sem rede), contra o Imprimir da própria tela
    for nome, rota, titulo, numero in PROVAS + [("os_tema_escuro", "#/imprimir/os/o2?vias=2", "OS 01898", "01898"),
                                               ("osrecibo", "#/imprimir/osrecibo/o1", "OS Recibo 01890", "01890"), ("resumo", "#/imprimir/resumo/v1?de=veiculo", None, None)]:
      pg = abrir(b, rota, "sim", tema="escuro" if nome == "os_tema_escuro" else None)
      pg.click("button:has-text('Imprimir pela Central')"); esperar_envio(pg)
      if not pg.envios: chk(nome + ": mandou", False, pg.inner_text("body")[:200]); pg.context.close(); continue
      j = json.loads(pg.envios[0][2])
      if titulo: chk(nome + ": nome", j["nome"] == titulo, j["nome"]); conferir_html(nome, j["html"], numero)
      pg.wait_for_timeout(3500)  # o aviso some antes da foto
      sozinho = b.new_context(java_script_enabled=False, viewport={"width": 1366, "height": 900})
      rede = []
      sozinho.route("**/*", lambda r: (rede.append(r.request.url), r.abort()))
      s = sozinho.new_page(); s.set_content(j["html"], wait_until="load"); s.wait_for_timeout(1200)
      for sufixo, kw in [("", {}), ("_fundos", {"print_background": True})]:
        a, c = pdf(pg, nome + sufixo + "_site", **kw), pdf(s, nome + sufixo + "_central", **kw)
        ma, mc = medidas(a), medidas(c)
        chk(nome + sufixo + ": mesmas folhas e tamanho", ma == mc and ma, (ma, mc))
        chk(nome + sufixo + ": mesmo texto", texto(a) == texto(c), "%d x %d letras" % (len(texto(a)), len(texto(c))))
        ia, ic = imagem(a), imagem(c)
        # tema escuro com "imprimir fundos": o navegador pinta a margem de escuro; o enviado tem de sair como no tema claro
        if nome == "os_tema_escuro" and sufixo: ia = os.path.join(TMP, "os_2vias_fundos_site.png")
        dif = pixels_diferentes(ia, ic)
        chk(nome + sufixo + ": primeira folha igual na imagem", dif is None or dif < 0.2, str(dif) + "% dos pontos")
        print("  prova", nome + sufixo, "folhas", len(ma), ma[:1], "pontos diferentes", dif)
      chk(nome + ": documento não pede nada da rede", not rede, rede[:3])
      sozinho.close(); pg.context.close()
    b.close()
finally:
  srv.terminate()
chk("sem erro de JavaScript", not erros, erros[:3])
print("%d ok, %d falhas" % (len(ok), len(falhas)))
for f in falhas: print("FALHA:", f)
sys.exit(1 if falhas else 0)
