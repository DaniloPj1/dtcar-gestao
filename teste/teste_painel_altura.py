# Padrão de tamanho do Painel (Danilo, 02/12/2026): toda janela, em cada tamanho (¼ ⅓ ½ ⅔ inteira), tem a mesma
# largura e a mesma altura das outras daquele tamanho. Supabase de mentira. Uso: python3 teste/teste_painel_altura.py
import subprocess, sys, os, time
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8798", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra)[:600])
U = "http://localhost:8798/"
FORA = open(os.path.join(RAIZ, "teste", "teste_painel_casa.py"), encoding="utf-8").read().split('FORA = r"""')[1].split('"""')[0]
CHAVES = open(os.path.join(RAIZ, "js", "telas", "painel.js"), encoding="utf-8").read()
import re
JAN = [m for m in re.findall(r'^  (\w+): \{', CHAVES.split("export const JANELAS")[1].split("\n};")[0], re.M)] if "export const JANELAS" in CHAVES else []
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, w in [("pc", 1366), ("pc largo", 1920), ("cel", 390)]:
        for tam in (3, 4, 6, 8, 12):
            if nome == "cel" and tam != 12: continue
            pg = b.new_context(viewport={"width": w, "height": 900}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
            pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(FORA)
            pg.add_init_script("(()=>{const t=setInterval(()=>{if(window.__DB){clearInterval(t);const ks=%s;window.__DB.config.painel=ks.map(k=>({k,tam:%d}));Object.assign(window.__DB.config,{painelV5:true,painelV6:true,painelV7:true,painelV8:true,painelV9:true,painelV10:true,painelV11:true});}},1)})();" % (str(JAN), tam))
            pg.goto(U + "#/painel"); pg.wait_for_timeout(3000)
            r = pg.evaluate("() => [...document.querySelectorAll('.grade-painel>.janela:not(.j-busca):not(.j-acoes):not(.j-atalhos):not(.j-hoje):not(.j-resultado):not(.j-caixames):not(.j-gastos):not(.j-agenda):not(.j-contas):not(.j-alertas):not(.j-clima)')].map(e => { const b = e.getBoundingClientRect(); return [e.className.split(' ').find(c => c.startsWith('j-')), Math.round(b.width), Math.round(b.height)] })")
            alts = {x[2] for x in r}; larg = {x[1] for x in r}
            chk("[%s, tam %d] %d janelas, todas com a mesma altura" % (nome, tam, len(r)), len(r) >= 10 and len(alts) == 1, sorted(alts) if len(alts) > 1 else len(r))
            if w >= 1200: chk("[%s, tam %d] todas com a mesma largura" % (nome, tam), len(larg) == 1, [x for x in r if x[1] != r[0][1]][:6])
            pg.context.close()
    b.close()
srv.terminate()
print("OK", len(ok), "FALHAS", len(falhas), "ERROS JS", len(erros))
for f in falhas: print("  X", f)
for e in erros[:5]: print("  JS", e)
sys.exit(1 if falhas or erros else 0)
