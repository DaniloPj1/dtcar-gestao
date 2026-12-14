# Janela "Composição da receita" do Painel (03/12/2026, protótipo aprovado): rosca, sobrou por fatia, comparação com o período anterior,
# itens que mais pesam (clique abre as últimas O.S.), meses, abas por largura, fundo de card, altura nos 5 tamanhos (PC e celular). Supabase de mentira.
# Uso: python3 teste/teste_composicao_receita.py
import subprocess, sys, os, time, json, datetime
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8796", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""):
    if c: ok.append(n)
    else: falhas.append(n + (" :: " + str(extra)[:400] if extra else ""))
U = "http://localhost:8796/"
agora = datetime.datetime.now().astimezone().isoformat()
FLAGS = "painelV5:true,painelV6:true,painelV7:true,painelV8:true,painelV9:true,painelV10:true,painelV11:true,painelV12:true"
def os_(i, veic, itens):
    return {"id": "x%d" % i, "numero": 2000 + i, "status": "entregue", "cliente_id": "c1", "entregue_em": agora, "criado_em": agora, "cliente": {"nome": "Cliente %d" % i}, "veiculo": veic, "total": sum(q * v for _, _, q, v, _ in itens)}
ordens = [os_(1, {"placa": "ABC1D23", "marca": "Fiat", "modelo": "Uno"}, [("servico", "REVISÃO COMPLETA", 1, 5000, 1500), ("peca", "KIT DE EMBREAGEM", 1, 2900, 1700), ("terceiro", "RETÍFICA DE CABEÇOTE", 1, 1000, 800)]),
          os_(2, {"placa": "QWE4R56", "marca": "VW", "modelo": "Gol"}, [("peca", "FILTRO DE ÓLEO", 5, 370, 0), ("peca", "KIT DE EMBREAGEM", 1, 0, 0)])]
itens = []
for o, lst in zip(ordens, [[("servico", "REVISÃO COMPLETA", 1, 5000, 1500), ("peca", "KIT DE EMBREAGEM", 1, 2900, 1700), ("terceiro", "RETÍFICA DE CABEÇOTE", 1, 1000, 800)], [("peca", "FILTRO DE ÓLEO", 5, 370, 0)]]):
    for k, (t, d, q, v, c) in enumerate(lst):
        itens.append({"id": o["id"] + "i%d" % k, "ordem_id": o["id"], "tipo": t, "descricao": d, "qtd": q, "valor_unit": v, "desconto": 0, "custo_unit": c, "aprovado": True})
def prep(comp, ant, tam):
    return ("(()=>{const t=setInterval(()=>{if(window.__DB&&window.__API_MOCK){clearInterval(t);const base=window.__DB.ordens[1];window.__DB.ordens=%s.map(o=>Object.assign({},base,o,{garantia_dias:90}));window.__DB.os_itens=%s;"
            "window.__DB.config.painel=[{k:'composicao',tam:%d}];Object.assign(window.__DB.config,{%s});let c=0;"
            "window.__API_MOCK.painel=async()=>{c++;return {faturamento:11000,faturamento_os:10000,custo:4000,recebido:9000,saidas:3,balcao:0,balcao_n:0,aprovados:5,decididos:6,prazo_medio:3,entradas:6,composicao:(c%%2===1?%s:%s),serie:[],top_servicos:[],top_pecas:[],formas:[]};};}},1)})();") % (json.dumps(ordens), json.dumps(itens), tam, FLAGS, json.dumps(comp), json.dumps(ant))
COMP = {"servico": 5000, "peca": 4750, "terceiro": 1000}
ANT = {"servico": 4000, "peca": 5000, "terceiro": 1000}
cortado = "(el=>[...el.querySelectorAll('*')].filter(e=>e.scrollWidth>e.clientWidth+1&&!['auto','hidden'].includes(getComputedStyle(e).overflowX)&&getComputedStyle(e).textOverflow!=='ellipsis').length)(document.querySelector('.j-composicao'))"
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(w, comp, tam, ant=ANT):
        pg = b.new_context(viewport={"width": w, "height": 900}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(prep(comp, ant, tam)); pg.goto(U + "#/painel"); pg.wait_for_timeout(3400); return pg
    for nome, w in [("pc", 1366), ("cel", 390)]:
        for tam in (3, 4, 6, 8, 12):
            T = lambda t: "[%s tam %d] %s" % (nome, tam, t)
            pg = abre(w, COMP, tam); J = ".j-composicao"
            if not pg.locator(J).count(): chk(T("janela existe"), False); continue
            def abas(*nomes):
                for n_ in nomes:
                    l = pg.locator(J + " .cr-abas button", has_text=n_)
                    if l.count(): l.first.click(); pg.wait_for_timeout(120)
            modo = pg.evaluate("document.querySelector('.j-composicao .cr').className")
            abas("Resumo")
            t = pg.inner_text(J).replace("\xa0", " ")
            chk(T("rosca desenhada com 3 fatias"), pg.locator(J + " svg circle").count() == 3)
            chk(T("legenda escrita: nomes, valores e sobrou"), all(s in t for s in ("Mão de obra", "Peças", "Outros", "R$ 5.000,00", "sobrou R$ 3.500,00 (70%)", "sobrou R$ 1.200,00 (41%*)", "sobrou R$ 200,00 (20%)")), t[:400])
            chk(T("aviso de margem incompleta (peças com custo só em 61% do valor)"), "Margem incompleta" in t and "61% das peças" in t, t[:500])
            if "cr-l" in modo: chk(T("compara com o período anterior"), "▲ 25%" in t and "▼ 5%" in t, t[:400])
            abas("O que pesa")
            t = pg.inner_text(J).replace("\xa0", " ")
            chk(T("itens que mais pesam (fatia de maior valor: Mão de obra)"), "REVISÃO COMPLETA" in t.upper(), t[:300])
            abas("Resumo"); pg.locator(J + " .cr-fat button", has_text="Peças").first.click(); abas("O que pesa")
            t = pg.inner_text(J).replace("\xa0", " ")
            chk(T("clicar em Peças lista as peças"), "KIT DE EMBREAGEM" in t.upper() and "R$ 2.900,00" in t, t[:300])
            pg.locator(J + " .cr-it").first.click(); pg.wait_for_timeout(150)
            chk(T("clicar no item mostra as últimas O.S. e Voltar"), "Voltar" in pg.inner_text(J) and pg.locator(J + " .cr-os").count() >= 1, pg.inner_text(J)[:300])
            pg.locator(J + " .cr-vt").click(); pg.wait_for_timeout(100)
            abas("Meses")
            chk(T("meses desenhados"), pg.locator(J + " .cr-evo .col").count() >= 1, pg.inner_text(J)[:200])
            abas("Resumo", "O que pesa")
            chk(T("tem fundo de card"), pg.evaluate("getComputedStyle(document.querySelector('%s')).backgroundColor" % J) not in ("rgba(0, 0, 0, 0)", "transparent"))
            chk(T("nada cortado para o lado"), pg.evaluate(cortado) == 0)
            if tam == 12 and nome == "pc": chk(T("inteira segue o conteúdo e não passa de 340 px"), pg.evaluate("document.querySelector('.j-composicao').getBoundingClientRect().height") <= 340, pg.evaluate("document.querySelector('.j-composicao').getBoundingClientRect().height"))
            else: chk(T("altura padrão do Painel"), round(pg.evaluate("document.querySelector('.j-composicao').getBoundingClientRect().height")) == (420 if nome == "pc" else 460), pg.evaluate("document.querySelector('.j-composicao').getBoundingClientRect().height"))
            chk(T("conteúdo cabe sem rolar"), pg.evaluate("(()=>{const c=document.querySelector('.j-composicao .janela-corpo');return c.scrollHeight<=c.clientHeight+1})()"))
            pg.context.close()
    pg = abre(1366, {"servico": 0, "peca": 0, "terceiro": 0}, 4)
    chk("vazio não quebra", "Sem itens no período" in pg.inner_text(".j-composicao"))
    pg = abre(1366, {"servico": 800, "peca": 0, "terceiro": 0}, 4, {})
    chk("uma fatia só: uma volta e sem comparação quebrando", pg.locator(".j-composicao svg circle").count() == 1)
    b.close()
srv.terminate()
print(len(ok), "ok,", len(falhas), "falhas,", len(erros), "erros JS")
for f in falhas: print("  X", f)
for e in erros[:5]: print("  JS", e)
sys.exit(1 if falhas or erros else 0)
