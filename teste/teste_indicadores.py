# Card único "Indicadores do período" do Painel (pedido do Danilo em 02/12/2026): um card só, com a situação escrita,
# barras do período contra o período anterior, filtro de período dentro do card e os números em mini-cards
# (Faturamento repetido em cor própria + os outros), cada um abrindo a sua tela. Supabase de mentira.
# Uso: python3 teste/teste_indicadores.py [pasta das fotos]
import subprocess, sys, os, time, tempfile
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8797", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra)[:400])
U = "http://localhost:8797/"; TMP = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
# painel_resumo de mentira: o período atual vende mais que o anterior (a faixa pede "Em alta")
PREP = r"""(() => { const t = setInterval(() => { if (window.__API_MOCK) { clearInterval(t);
  window.__chamadas = 0;
  window.__API_MOCK.painel = async (ini, fim, grupo) => { window.__chamadas++;
    const a = new Date(ini), f = new Date(fim), dias = Math.max(1, Math.round((f - a) / 864e5)), ant = (window.__chamadas % 2 === 0), k = d => d.toISOString().slice(0, 10);
    const serie = []; for (let i = 0; i < Math.min(dias, 31); i++) { const d = new Date(a.getTime() + i * 864e5); serie.push({ k: k(d), v: (ant ? 400 : 520) + (i % 5) * 90 }); }
    const base = ant ? 10000 : 11200;
    return { faturamento: base, faturamento_os: base - 900, custo: base * 0.37, recebido: base * 0.8, saidas: ant ? 6 : 8, balcao: 900, balcao_n: 3,
      aprovados: ant ? 5 : 7, decididos: 9, prazo_medio: ant ? 4.2 : 3.4, entradas: ant ? 10 : 12, composicao: { servico: 5000, peca: 5000, peca_com_custo: 5000, custo_peca: 3000, terceiro: 1000 },
      serie, top_servicos: [], top_pecas: [], formas: [] }; }; } }, 1); })();"""
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, w, h in [("pc", 1366, 768), ("cel", 390, 844)]:
        T = lambda t: "[" + nome + "] " + t
        pg = b.new_context(viewport={"width": w, "height": h}).new_page()
        pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(PREP)
        pg.goto(U + "#/painel"); pg.wait_for_timeout(2800)
        I = ".j-indicadores .ind"
        pg.click(I + " .i-per button:has-text('7 dias')"); pg.wait_for_timeout(1200)   # em 02/12 "este mês" só tem 2 dias: 7 dias dá barras de sobra
        chk(T("um card só, no lugar da fileira de números"), pg.locator(I).count() == 1 and pg.locator(".j-indicadores .kpis").count() == 0)
        chk(T("situação escrita (Em alta) e variação com a palavra, não só a seta"), "Em alta" in pg.inner_text(I + " .i-sit") and "subiu" in pg.inner_text(I + " .i-var"), pg.inner_text(I + " .i-hero"))
        chk(T("faixa do card segue a situação"), "e-alta" in (pg.get_attribute(I, "class") or "") or "e-altaforte" in (pg.get_attribute(I, "class") or ""), pg.get_attribute(I, "class"))
        chk(T("barras do período e as tracejadas do período anterior"), pg.locator(I + " .i-b i").count() >= 5 and pg.locator(I + " .i-b u").count() >= 5, pg.locator(I + " .i-b i").count())
        chk(T("os números são mini-cards dentro do card (8 com o balcão)"), pg.locator(I + " .i-grade .i-cel").count() == 8, pg.locator(I + " .i-cel").count())
        chk(T("Faturamento repetido embaixo, em cor própria, e o rótulo escrito"), pg.locator(I + " .i-cel.forte").count() == 1 and "Faturamento" in pg.inner_text(I + " .i-cel.forte")
            and pg.evaluate("(s) => getComputedStyle(document.querySelector(s)).backgroundColor", I + " .i-cel.forte") != pg.evaluate("(s) => getComputedStyle(document.querySelector(s)).backgroundColor", I + " .i-cel:not(.forte)"))
        chk(T("prazo médio que caiu é bom: escrito 'caiu' e em verde"), "caiu" in pg.inner_text(I + " .i-cel:has-text('Prazo médio') small.v") and "down" not in (pg.get_attribute(I + " .i-cel:has-text('Prazo médio') small.v", "class") or ""),
            pg.inner_text(I + " .i-cel:has-text('Prazo médio')"))
        chk(T("aprovação em pontos percentuais"), "pts" in pg.inner_text(I + " .i-cel:has-text('Aprovação')"), pg.inner_text(I + " .i-cel:has-text('Aprovação')"))
        # cursor sobre uma barra troca o número grande pelo daquele dia
        antes = pg.inner_text(I + " .i-val"); bx = pg.locator(I + " .i-b").nth(2).bounding_box()
        pg.mouse.move(bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] - 3); pg.wait_for_timeout(300)
        chk(T("passando o cursor na barra mostra o faturamento do dia"), pg.inner_text(I + " .i-val") != antes and "Faturamento em" in pg.inner_text(I + " .i-rot"), pg.inner_text(I + " .i-hero"))
        pg.mouse.move(2, 2); pg.wait_for_timeout(300)
        chk(T("tirando o cursor volta ao total do período"), pg.inner_text(I + " .i-val") == antes)
        chk(T("sem a faixa colorida na lateral"), pg.evaluate("(s) => getComputedStyle(document.querySelector(s)).borderLeftWidth", I) == "1px")
        pg.screenshot(path=os.path.join(TMP, "ind_" + nome + "_claro.png"), full_page=True)
        # filtro de período dentro do card
        pg.click(I + " .i-per button:has-text('Este mês')"); pg.wait_for_timeout(900); pg.click(I + " .i-per button:has-text('7 dias')"); pg.wait_for_timeout(900)
        chk(T("filtro de período dentro do card troca o período (e o topo da página acompanha)"), "7 dias" in pg.inner_text(I + " .i-rot") and pg.locator(".painel-topo .periodo button[aria-pressed=true]").inner_text() == "7 dias", pg.inner_text(I + " .i-rot"))
        pg.click(I + " .i-per button:has-text('Hoje')"); pg.wait_for_timeout(900)
        chk(T("Hoje: sem barras, com aviso, mas os mini-cards continuam"), pg.locator(I + " .i-b").count() == 0 and pg.locator(I + " .i-cel").count() == 8)
        pg.click(I + " .i-per button:has-text('Este mês')"); pg.wait_for_timeout(900)
        chk(T("poucos dias: as barras não viram blocos largos (≤ 30 px cada)"), pg.locator(I + " .i-b").count() >= 1 and all(pg.locator(I + " .i-b").nth(i).bounding_box()["width"] <= 31 for i in range(pg.locator(I + " .i-b").count())), [pg.locator(I + " .i-b").nth(i).bounding_box()["width"] for i in range(pg.locator(I + " .i-b").count())])
        # clicar num mini-card abre a tela dele
        pg.click(I + " .i-cel:has-text('Balcão')"); pg.wait_for_timeout(700)
        chk(T("mini-card de balcão abre a venda de balcão"), "#/balcao" in pg.url, pg.url)
        pg.goto(U + "#/painel"); pg.wait_for_timeout(2000); pg.click(I + " .i-per button:has-text('7 dias')"); pg.wait_for_timeout(900)
        pg.evaluate("document.documentElement.dataset.tema='escuro'"); pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(TMP, "ind_" + nome + "_escuro.png"), full_page=True)
        alt = pg.evaluate("document.querySelector('.j-indicadores').getBoundingClientRect().height")
        chk(T("padrão de tamanho: o card não passa da altura dos outros (celular e ⅓ ≤ 460 px; inteira no PC = 420 px)"), alt <= (420 if nome == "pc" else 460), alt)
        print(nome, "altura do card", round(alt), "largura", pg.evaluate("document.querySelector('.j-indicadores').getBoundingClientRect().width"))
        pg.context.close()
    b.close()

# ---- regra do Danilo: cards da mesma linha têm a MESMA altura (dólar com dados ao lado dos indicadores) ----
FORA = open(os.path.join(RAIZ, "teste", "teste_painel_casa.py"), encoding="utf-8").read().split('FORA = r"""')[1].split('"""')[0]
with sync_playwright() as p2:
    b2 = p2.chromium.launch()
    for w, tams in [(1259, (6, 6)), (1366, (6, 6)), (1366, (4, 8)), (1920, (4, 8))]:
        pg = b2.new_context(viewport={"width": w, "height": 800}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(PREP); pg.add_init_script(FORA)
        pg.add_init_script("(()=>{const t=setInterval(()=>{if(window.__DB){clearInterval(t);window.__DB.config.painel=[{k:'indicadores',tam:%d},{k:'moedas',tam:%d},{k:'atalhos',tam:12}];Object.assign(window.__DB.config,{painelV5:true,painelV6:true,painelV7:true,painelV8:true,painelV9:true,painelV10:true,painelV11:true});}},1)})();" % tams)
        pg.goto(U + "#/painel"); pg.wait_for_timeout(3200)
        h = pg.evaluate("() => ['.j-indicadores', '.j-moedas'].map(s => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().height) : null })")
        chk("[%d, %s] indicadores e dólar (com dados) têm a mesma altura" % (w, tams), h[0] and h[0] == h[1], h)
        pg.context.close()
    b2.close()
srv.terminate()
print(len(ok), "ok,", len(falhas), "falhas,", len(erros), "erros de página. Fotos em", TMP)
for f in falhas: print("FALHOU:", f)
for e in erros[:5]: print("ERRO:", e)
sys.exit(1 if falhas or erros else 0)
