# Contas a pagar no Painel (02/12/2026, sem calendário): três totais que filtram + lista por vencimento com "Vencida"/"Vence hoje"
# escritos; altura padrão do Painel. Supabase de mentira. Uso: python3 teste/teste_contas_painel.py
import subprocess, sys, os, time, datetime
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8794", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra)[:500])
U = "http://localhost:8794/"
h = datetime.date.today(); iso = lambda d: d.isoformat(); d3 = h + datetime.timedelta(days=3); dv = h - datetime.timedelta(days=5)
mk = lambda i, d, v, nome: "{ id: '%s', descricao: '%s', fornecedor_id: null, favorecido: '', categoria: 'Outros', documento: '', valor: %s, vencimento: '%s', status: 'aberta', origem: 'manual' }" % (i, nome, v, iso(d))
DADOS = "window.__DB.contas = [%s];" % ",".join([mk("c1", dv, 850, "Boleto Vencido"), mk("c2", h, 3200, "Aluguel Hoje"), mk("c3", d3, 420, "Energia Em Breve"), mk("c4", h + datetime.timedelta(days=40), 999, "Longe")])
PREP = "(()=>{const t=setInterval(()=>{if(window.__DB){clearInterval(t);" + DADOS + "window.__DB.config.painel=[{k:'contas',tam:12}];Object.assign(window.__DB.config,{painelV5:true,painelV6:true,painelV7:true,painelV8:true,painelV9:true,painelV10:true,painelV11:true});}},1)})();"
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, w in [("pc", 1366), ("cel", 390)]:
        T = lambda t: "[" + nome + "] " + t
        pg = b.new_context(viewport={"width": w, "height": 900}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(PREP)
        pg.goto(U + "#/painel"); pg.wait_for_timeout(2800)
        J = ".j-contas"; t = pg.inner_text(J)
        chk(T("sem calendário"), pg.locator(J + " .agm-grade, " + J + " .cal-grade").count() == 0)
        chk(T("três totais escritos"), all(x in t for x in ["Vencidas", "Hoje", "Próximos 7 dias"]) and pg.locator(J + " .cj-tot").count() == 3, t[:200])
        chk(T("lista com todas as contas em aberto, por vencimento"), pg.locator(J + " .cj-it").count() == 4 and pg.locator(J + " .cj-it .nm").first.inner_text() == "Boleto Vencido", pg.locator(J + " .cj-it .nm").all_inner_texts())
        chk(T("situação escrita: Vencida há 5 dias e Vence hoje"), "Vencida há 5 dias" in t and "Vence hoje" in t, t[:400])
        chk(T("total em aberto escrito"), "Total em aberto" in t)
        pg.click(J + " .cj-tot:has-text('Vencidas')"); pg.wait_for_timeout(300)
        chk(T("clicar em Vencidas filtra a lista"), pg.locator(J + " .cj-it").count() == 1 and "Total do filtro" in pg.inner_text(J))
        pg.click(J + " .cj-tot:has-text('Vencidas')"); pg.wait_for_timeout(300)
        chk(T("clicar de novo tira o filtro"), pg.locator(J + " .cj-it").count() == 4)
        pg.click(J + " .cj-tot:has-text('Próximos 7 dias')"); pg.wait_for_timeout(300)
        chk(T("Próximos 7 dias mostra só a que vence em até 7 dias"), pg.locator(J + " .cj-it").count() == 1 and "Energia Em Breve" in pg.inner_text(J))
        chk(T("texto do vencimento não quebra palavra por palavra"), pg.evaluate("document.querySelector('.j-contas .cj-it .qd').getBoundingClientRect().width") > 80)
        ht = pg.evaluate("document.querySelector('.j-contas').getBoundingClientRect().height")
        chk(T("altura padrão do Painel (420 PC / 460 celular)"), round(ht) == (420 if nome == "pc" else 460), ht)
        chk(T("com fundo e borda de card"), pg.evaluate("(() => { const s = getComputedStyle(document.querySelector('.j-contas')); return s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.borderTopWidth === '1px' })()"))
        chk(T("sem rolagem para o lado"), pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        pg.locator(".j-contas").screenshot(path="/tmp/cj_" + nome + ".png")
        pg.click(J + " .cj-tot:has-text('Próximos 7 dias')"); pg.click(J + " .cj-it >> nth=0"); pg.wait_for_timeout(600)
        chk(T("clicar na conta abre contas a pagar"), "#/financeiro" in pg.url, pg.url)
        pg.goto(U + "#/painel"); pg.wait_for_timeout(2000)
        pg.click(J + " .btn:has-text('Lançar boleto')"); pg.wait_for_timeout(600)
        chk(T("Lançar boleto abre a tela de lançar"), "nova=pdf" in pg.url, pg.url)
        pg.context.close()
    b.close()
srv.terminate()
print(len(ok), "ok,", len(falhas), "falhas,", len(erros), "erros JS")
for f in falhas: print("  X", f)
for e in erros[:5]: print("  JS", e)
sys.exit(1 if falhas or erros else 0)
