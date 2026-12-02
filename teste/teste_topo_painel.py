# Quadro do tempo com Oficina hoje e atalhos dentro (02/12/2026): o tempo continua igual, entram duas faixas; atalhos editáveis pelo "+".
# Supabase de mentira. Uso: python3 teste/teste_topo_painel.py
import subprocess, sys, os, time, json, datetime
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8798", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra)[:400])
U = "http://localhost:8798/"
h = datetime.date.today(); cods = [3, 95, 80, 3, 3, 3, 51]
d = {"agora": 35, "cod": 0, "dias": [{"t": (h + datetime.timedelta(days=i)).isoformat(), "cod": cods[i], "max": 30 + i, "min": 22, "chuva": 10 * i} for i in range(7)], "nasce": "", "poe": ""}
LS = json.dumps(json.dumps({"em": int(time.time() * 1000) + 10 ** 9, "d": d}))
def prep(painel, extra=""): return "localStorage.setItem('dtcar-clima'," + LS + ");localStorage.setItem('dtcar-avisos-inmet',JSON.stringify({em:Date.now()+1e9,d:[]}));(()=>{const t=setInterval(()=>{if(window.__DB){clearInterval(t);window.__DB.config.painel=" + painel + ";Object.assign(window.__DB.config,{painelV5:true,painelV6:true,painelV7:true,painelV8:true,painelV9:true,painelV10:true,painelV11:true" + extra + "});}},5);})();"
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, w in [("pc", 1366), ("cel", 390)]:
        T = lambda t: "[" + nome + "] " + t
        pg = b.new_context(viewport={"width": w, "height": 900}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(prep("[{k:'clima',tam:12}]", ",painelV12:true"))
        pg.goto(U + "#/painel"); pg.wait_for_timeout(2800)
        J = ".clima"
        chk(T("quadro do tempo intacto: foto, relógio, 7 dias, ícone"), pg.locator(J + " .clima-foto").count() == 1 and pg.locator(J + " .clima-relogio b").count() == 1 and pg.locator(J + " .clima-dia").count() == 7 and pg.locator(J + " .clima-icone svg").count() == 1)
        t = pg.inner_text(J + " .clima-mais")
        chk(T("Oficina hoje com 7 cartões e os nomes escritos"), pg.locator(J + " .cmx-tl").count() == 7 and all(x in t for x in ["Entradas hoje", "Entregas hoje", "No pátio", "Precisa de atenção", "Orçamento", "Aprovado", "Aguardando pagamento"]), t[:300])
        chk(T("14 atalhos, Nova O.S. primeiro"), pg.locator(J + " .cmx-atl > .cmx-at").count() == 14 and pg.locator(J + " .cmx-primeiro").inner_text().strip().endswith("Nova O.S."))
        chk(T("sem rolagem para o lado"), pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        chk(T("janelas hoje/atalhos soltas não aparecem"), pg.locator(".j-hoje, .j-atalhos").count() == 0)
        pg.click(J + " .cmx-et:has-text('Orçamento')"); pg.wait_for_timeout(200)
        chk(T("clicar numa etapa liga o filtro (aria-pressed)"), pg.locator(J + " .cmx-et[aria-pressed=true]").count() == 1)
        pg.click(J + " .cmx-et:has-text('Orçamento')")
        pg.locator(J).screenshot(path="/tmp/tp_" + nome + ".png")
        pg.click(J + " .cmx-at:has-text('Agenda')"); pg.wait_for_timeout(500)
        chk(T("atalho navega"), "#/agenda" in pg.url, pg.url)
        pg.goto(U + "#/painel"); pg.wait_for_timeout(1800)
        # editor
        pg.click(J + " .cmx-mais"); pg.wait_for_timeout(200)
        chk(T("editor abre pelo +"), pg.locator(J + " .cmx-ee").count() == 14 and pg.locator(J + " .cmx-ed:has-text('Salvar')").count() == 1)
        pg.click(J + " .cmx-ee >> nth=3 >> .cmx-x"); pg.wait_for_timeout(100)
        pg.click(J + " .cmx-tracejado"); pg.click(J + " .cmx-pop button >> nth=1"); pg.wait_for_timeout(100)
        chk(T("tirar e adicionar mudam a lista"), pg.locator(J + " .cmx-ee").count() == 14)
        pg.locator(J + " .cmx-ee >> nth=2").focus(); pg.keyboard.press("ArrowRight"); pg.wait_for_timeout(150)
        nomes = pg.locator(J + " .cmx-ee .cmx-nm").all_inner_texts()
        chk(T("seta do teclado reordena"), nomes[3] == "Novo cliente" and nomes[2] != "Novo cliente", nomes[:5])
        pg.locator(J).screenshot(path="/tmp/tp_ed_" + nome + ".png")
        pg.click(J + " .cmx-ed:has-text('Salvar')"); pg.wait_for_timeout(900)
        salvo = pg.evaluate("window.__DB.config.atalhos")
        chk(T("Salvar grava a lista nos Ajustes (cfg.atalhos)"), isinstance(salvo, list) and len(salvo) == 14 and "vei-novo" not in salvo and "ordens" in salvo, salvo)
        chk(T("depois de salvar volta aos botões"), pg.locator(J + " .cmx-ee").count() == 0 and pg.locator(J + " .cmx-atl > .cmx-at").count() == 14)
        pg.context.close()
    # migração: layout antigo com hoje + atalhos + clima 6
    pg = b.new_context(viewport={"width": 1366, "height": 900}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
    pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(prep("[{k:'clima',tam:6},{k:'moedas',tam:6},{k:'atalhos',tam:12},{k:'hoje',tam:12},{k:'busca',tam:12}]"))
    pg.goto(U + "#/painel"); pg.wait_for_timeout(2800)
    chk("migração: layout antigo vira um quadro só (sem janelas soltas)", pg.locator(".j-hoje, .j-atalhos").count() == 0 and pg.locator(".j-clima .clima-mais").count() == 1)
    larg = pg.evaluate("document.querySelector('.j-clima').getBoundingClientRect().width / document.querySelector('.grade-painel').getBoundingClientRect().width")
    chk("migração: o quadro ocupa a linha inteira", larg > 0.97, larg)
    pg.context.close(); b.close()
srv.terminate()
print(len(ok), "ok,", len(falhas), "falhas,", len(erros), "erros JS")
for f in falhas: print("  X", f)
for e in erros[:5]: print("  JS", e)
sys.exit(1 if falhas or erros else 0)
