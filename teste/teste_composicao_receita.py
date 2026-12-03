# Janela "Composição da receita" do Painel (03/12/2026): rosca + legenda escrita, fundo de card, cabe nos 5 tamanhos (PC e celular). Supabase de mentira.
# Uso: python3 teste/teste_composicao_receita.py
import subprocess, sys, os, time, json
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8796", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""):
    if c: ok.append(n)
    else: falhas.append(n + (" :: " + str(extra)[:400] if extra else ""))
U = "http://localhost:8796/"
FLAGS = "painelV5:true,painelV6:true,painelV7:true,painelV8:true,painelV9:true,painelV10:true,painelV11:true,painelV12:true"
def prep(comp, tam):
    return ("(()=>{const t=setInterval(()=>{if(window.__DB&&window.__API_MOCK){clearInterval(t);window.__DB.config.painel=[{k:'composicao',tam:%d}];Object.assign(window.__DB.config,{%s});"
            "window.__API_MOCK.painel=async()=>({faturamento:11000,faturamento_os:10000,custo:4000,recebido:9000,saidas:3,balcao:0,balcao_n:0,aprovados:5,decididos:6,prazo_medio:3,entradas:6,composicao:%s,serie:[],top_servicos:[],top_pecas:[],formas:[]});}},1)})();") % (tam, FLAGS, json.dumps(comp))
COMP = {"servico": 5000, "peca": 5000, "peca_com_custo": 5000, "custo_peca": 3000, "terceiro": 1000}
cortado = "(el=>[...el.querySelectorAll('*')].filter(e=>e.scrollWidth>e.clientWidth+1&&!['auto','hidden'].includes(getComputedStyle(e).overflowX)&&getComputedStyle(e).textOverflow!=='ellipsis').length)(document.querySelector('.j-composicao'))"
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(w, comp, tam):
        pg = b.new_context(viewport={"width": w, "height": 900}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(prep(comp, tam)); pg.goto(U + "#/painel"); pg.wait_for_timeout(3000); return pg
    for nome, w in [("pc", 1366), ("cel", 390)]:
        for tam in (3, 4, 6, 8, 12):
            T = lambda t: "[%s tam %d] %s" % (nome, tam, t)
            pg = abre(w, COMP, tam); J = ".j-composicao"
            if not pg.locator(J).count(): chk(T("janela existe"), False); continue
            t = pg.inner_text(J).replace("\xa0", " ")
            chk(T("rosca desenhada"), pg.locator(J + " svg circle").count() == 3)
            chk(T("legenda escrita com %"), all(s in t for s in ("Mão de obra", "Peças", "Outros", "45% do total", "9% do total")), t[:200])
            chk(T("margem das peças escrita"), "Margem nas peças com custo lançado: 40%" in t, t[:300])
            chk(T("tem fundo de card"), pg.evaluate("getComputedStyle(document.querySelector('%s')).backgroundColor" % J) not in ("rgba(0, 0, 0, 0)", "transparent"))
            chk(T("nada cortado para o lado"), pg.evaluate(cortado) == 0)
            chk(T("conteúdo cabe sem rolar"), pg.evaluate("(()=>{const c=document.querySelector('.j-composicao .janela-corpo');return c.scrollHeight<=c.clientHeight+1})()"))
            pg.context.close()
    pg = abre(1366, {"servico": 0, "peca": 0, "terceiro": 0}, 4)
    chk("vazio não quebra", "Sem itens no período" in pg.inner_text(".j-composicao"))
    pg = abre(1366, {"servico": 800, "peca": 0, "terceiro": 0}, 4)
    chk("uma fatia só: 100% e uma volta", "100% do total" in pg.inner_text(".j-composicao") and pg.locator(".j-composicao svg circle").count() == 1)
    b.close()
srv.terminate()
print(len(ok), "ok,", len(falhas), "falhas,", len(erros), "erros JS")
for f in falhas: print("  X", f)
for e in erros[:5]: print("  JS", e)
sys.exit(1 if falhas or erros else 0)
