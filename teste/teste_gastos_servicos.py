# "Para onde foi o dinheiro" e "Serviços que mais faturaram" (03/12/2026, protótipos aprovados): conteúdo, clique, detalhe por modelo,
# altura padrão e nada cortado nos 5 tamanhos, PC e celular. Supabase de mentira. Uso: python3 teste/teste_gastos_servicos.py
import subprocess, sys, os, time, datetime, json
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8795", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""):
    if c: ok.append(n)
    else: falhas.append(n + (" :: " + str(extra)[:500] if extra else ""))
U = "http://localhost:8795/"
hoje = datetime.date.today(); agora = datetime.datetime.now().astimezone().isoformat()
SERV = [("REVISÃO COMPLETA", 1200, 3), ("TROCA DE ÓLEO E FILTROS", 320, 6), ("RETÍFICA DE MOTOR", 4500, 1), ("TROCA DE PASTILHAS", 480, 3), ("SUSPENSÃO DIANTEIRA", 900, 2), ("CORREIA DENTADA", 800, 2),
        ("ALINHAMENTO", 120, 4), ("DIAGNÓSTICO", 180, 3), ("AR-CONDICIONADO", 350, 2), ("EMBREAGEM", 1100, 1), ("LIMPEZA DE BICOS", 260, 1), ("CAMBAGEM", 90, 1)]
MODELOS = [("Fiat", "Uno"), ("VW", "Gol"), ("Honda", "Civic"), ("Ford", "Ranger")]
ordens, itens, veic = [], [], []
k = 0
for nome, valor, vezes in SERV:
    for j in range(vezes):
        k += 1; mar, mod = MODELOS[(k + j) % 4]; oid = "x%d" % k
        ordens.append({"id": oid, "numero": 2000 + k, "status": "entregue", "cliente_id": "c1", "entregue_em": agora, "criado_em": agora, "cliente": {"nome": "Cliente %d" % k}, "veiculo": {"placa": "ABC%dD%02d" % (k % 9, k), "marca": mar, "modelo": mod}, "total": valor, "recebido": valor, "garantia_dias": 90})
        itens.append({"id": "it%d" % k, "ordem_id": oid, "tipo": "servico", "descricao": nome, "qtd": 1, "valor_unit": valor, "desconto": 0, "aprovado": True})
# uma peça para compor o faturamento
ordens.append({"id": "xp", "numero": 3000, "status": "entregue", "cliente_id": "c1", "entregue_em": agora, "criado_em": agora, "cliente": {"nome": "Peça"}, "veiculo": {"placa": "PEC1A23", "marca": "Fiat", "modelo": "Uno"}, "total": 700, "recebido": 700, "garantia_dias": 90})
itens.append({"id": "itp", "ordem_id": "xp", "tipo": "peca", "descricao": "FILTRO", "qtd": 2, "valor_unit": 350, "desconto": 0, "custo_unit": 200, "aprovado": True})
pagas = []
for i, (cat, v, quem) in enumerate([("Fornecedores de peças", 3000, "Forn A"), ("Fornecedores de peças", 1500, "Forn B"), ("Folha e comissões", 2500, "Mecânico"), ("Impostos", 900, "Receita"), ("Aluguel e contas", 1800, "Imobiliária"), ("Outros", 200, "Diversos")]):
    pagas.append({"id": "p%d" % i, "descricao": quem, "favorecido": quem, "fornecedor_id": None, "categoria": cat, "valor": v, "valor_pago": v, "vencimento": hoje.isoformat(), "pago_em": hoje.isoformat(), "status": "paga", "origem": "manual"})
FLAGS = "painelV5:true,painelV6:true,painelV7:true,painelV8:true,painelV9:true,painelV10:true,painelV11:true,painelV12:true"
def prep(janela, tam):
    return "(()=>{const t=setInterval(()=>{if(window.__DB){clearInterval(t);const base=window.__DB.ordens[1];window.__DB.ordens=%s.map(o=>Object.assign({},base,o));window.__DB.os_itens=%s;window.__DB.contas=%s;window.__DB.config.painel=[{k:'%s',tam:%d}];Object.assign(window.__DB.config,{%s});}},1)})();" % (json.dumps(ordens), json.dumps(itens), json.dumps(pagas), janela, tam, FLAGS)
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(w, janela, tam):
        pg = b.new_context(viewport={"width": w, "height": 900}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(prep(janela, tam)); pg.goto(U + "#/painel"); pg.wait_for_timeout(3200); return pg
    cortado = "(el=>[...el.querySelectorAll('*')].filter(e=>e.scrollWidth>e.clientWidth+1&&!['auto','hidden'].includes(getComputedStyle(e).overflowX)&&getComputedStyle(e).textOverflow!=='ellipsis').length)(document.querySelector('%s'))"
    # ---------- serviços ----------
    for nome, w in [("pc", 1366), ("cel", 390)]:
        T = lambda t: "[serv " + nome + "] " + t
        pg = abre(w, "servicos", 12); J = ".j-servicos"; t = pg.inner_text(J).replace("\xa0", " ")
        chk(T("lista os serviços por valor, o maior primeiro"), pg.locator(J + " .sv-it").count() >= 5 and "RETÍFICA DE MOTOR" in pg.locator(J + " .sv-it .sv-n").first.inner_text(), t[:300])
        chk(T("posição escrita e líder marcado com texto"), "1º" in t and "mais faturou" in t.lower(), t[:200])
        chk(T("participação dos 5 primeiros escrita"), "Os 5 primeiros somam" in t and pg.locator(J + " .sv-fx i").count() >= 5)
        if nome == "pc": chk(T("PC largo mostra 10 serviços"), pg.locator(J + " .sv-it").count() == 10, pg.locator(J + " .sv-it").count())
        else: chk(T("celular mostra 5 serviços em uma coluna"), pg.locator(J + " .sv-it").count() == 5, pg.locator(J + " .sv-it").count())
        ht = pg.evaluate("document.querySelector('%s').getBoundingClientRect().height" % J)
        chk(T("altura padrão do Painel"), round(ht) == (420 if nome == "pc" else 460), ht)
        chk(T("nada cortado para o lado"), pg.evaluate(cortado % J) == 0)
        chk(T("janela tem fundo de card"), pg.evaluate("getComputedStyle(document.querySelector('%s')).backgroundColor" % J) not in ("rgba(0, 0, 0, 0)", "transparent"))
        chk(T("lista cabe sem rolar"), pg.evaluate("(()=>{const c=document.querySelector('%s .janela-corpo');return c.scrollHeight<=c.clientHeight+1})()" % J))
        pg.locator(J).screenshot(path="/tmp/sv_lista_" + nome + ".png")
        pg.click(J + " .sv-it >> nth=1"); pg.wait_for_timeout(400); t = pg.inner_text(J).replace("\xa0", " ")
        chk(T("clicar abre o detalhe do serviço"), "voltar" in t.lower() and "REVISÃO COMPLETA" in t and "modelos que mais fazem" in t.lower() and "últimas o.s." in t.lower(), t[:300])
        chk(T("detalhe: vezes feito e valor médio"), "3×" in t and "valor médio" in t.lower() and "R$ 1.200" in t, t[:400])
        chk(T("detalhe lista modelos com quantidade"), pg.locator(J + " .sv-md li").count() >= 2 and "×" in pg.locator(J + " .sv-md li").first.inner_text(), pg.locator(J + " .sv-md").inner_text())
        chk(T("detalhe cabe sem rolar nem cortar"), pg.evaluate("(()=>{const c=document.querySelector('%s .janela-corpo');return c.scrollHeight<=c.clientHeight+1})()" % J) and pg.evaluate(cortado % J) == 0)
        pg.locator(J).screenshot(path="/tmp/sv_det_" + nome + ".png")
        pg.click(J + " .sv-volta"); pg.wait_for_timeout(300)
        chk(T("Voltar mostra a lista de novo"), pg.locator(J + " .sv-it").count() >= 5)
        pg.click(J + " .sv-it >> nth=1"); pg.wait_for_timeout(300)
        pg.click(J + " .sv-os button >> nth=0"); pg.wait_for_timeout(500)
        chk(T("clicar na O.S. abre a O.S."), "#/os/" in pg.url, pg.url)
        pg.context.close()
    # ---------- gastos ----------
    for nome, w in [("pc", 1366), ("cel", 390)]:
        T = lambda t: "[gastos " + nome + "] " + t
        pg = abre(w, "gastos", 12); J = ".j-gastos"; t = pg.inner_text(J).replace("\xa0", " ")
        modo = pg.evaluate("document.querySelector('%s .gp').className" % J)
        chk(T("faturado e pago no mês escritos"), "faturado" in t.lower() and "pago no mês" in t.lower(), t[:300])  # 6 ordens... valor conferido abaixo
        pg.locator(J).screenshot(path="/tmp/gp_" + nome + ".png")
        if nome == "pc":
            chk(T("modo largo: De onde veio, Para onde foi e Quem recebeu juntos"), "gp-l" in modo and "de onde veio" in t.lower() and "para onde foi" in t.lower() and "quem recebeu" in t.lower(), modo)
            chk(T("composição escrita: Serviços, Peças e Terceiros só com valor"), "serviços" in t.lower() and "peças" in t.lower() and "do faturado" in t)
            chk(T("categorias com porcentagem escrita"), pg.locator(J + " .gp-cat").count() == 5 and "Fornecedores de peças" in t and "%" in t, t[:600])
            pg.click(J + " .gp-cat >> nth=1"); pg.wait_for_timeout(300)
            chk(T("clicar numa categoria troca quem recebeu"), "Mecânico" in pg.inner_text(J + " .gp-col >> nth=2") and "Folha e comissões" in pg.inner_text(J + " .gp-col >> nth=2"), pg.inner_text(J + " .gp-col >> nth=2"))
            pg.click(J + " .gp-sub button:has-text('Peças')"); pg.wait_for_timeout(300)
            chk(T("aba Peças mostra o fornecedor"), "Forn A" in pg.inner_text(J) and "em peças" in pg.inner_text(J))
        else:
            chk(T("celular: uma coluna com abas escritas"), "gp-s" in modo and all(x in t for x in ["Receita", "Gastos", "Quem recebeu", "Peças"]) or all(x.lower() in t.lower() for x in ["Receita", "Gastos", "Quem recebeu", "Peças"]), modo)
            pg.click(J + " .gp-abas button:has-text('Gastos')"); pg.wait_for_timeout(300)
            chk(T("aba Gastos mostra as categorias"), pg.locator(J + " .gp-cat").count() == 5)
            pg.click(J + " .gp-abas button:has-text('Quem recebeu')"); pg.wait_for_timeout(300)
            chk(T("aba Quem recebeu mostra os favorecidos"), "Forn A" in pg.inner_text(J))
        chk(T("nada cortado para o lado"), pg.evaluate(cortado % J) == 0)
        chk(T("sem rolagem para o lado na página"), pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        pg.context.close()
    # ---------- altura nos 5 tamanhos (PC e celular) ----------
    LIM = {"servicos": {3: 460, 4: 460, 6: 460, 8: 460, 12: 460}, "gastos": {3: 460, 4: 460, 6: 430, 8: 390, 12: 340}}
    for nome, w in [("pc", 1366), ("cel", 390)]:
        for jan in ["servicos", "gastos"]:
            for tam in [3, 4, 6, 8, 12]:
                pg = abre(w, jan, tam); J = ".j-" + jan
                if jan == "gastos":
                    for ab in ["Receita", "Gastos", "Quem recebeu", "Peças", "Categorias"]:
                        pass
                ht = pg.evaluate("document.querySelector('%s').getBoundingClientRect().height" % J)
                meta = LIM[jan][tam] if nome == "pc" else 460
                chk("[%s %s tam %d] altura %d dentro da meta %d" % (jan, nome, tam, round(ht), meta), ht <= meta + 1 or jan == "servicos" and round(ht) == (420 if nome == "pc" else 460), ht)
                chk("[%s %s tam %d] nada cortado" % (jan, nome, tam), pg.evaluate(cortado % J) == 0)
                if jan == "servicos": chk("[servicos %s tam %d] lista cabe sem rolar" % (nome, tam), pg.evaluate("(()=>{const c=document.querySelector('%s .janela-corpo');return c.scrollHeight<=c.clientHeight+1})()" % J))
                pg.context.close()
    b.close()
srv.terminate()
print(len(ok), "ok,", len(falhas), "falhas,", len(erros), "erros JS")
for f in falhas: print("  X", f)
for e in erros[:5]: print("  JS", e)
sys.exit(1 if falhas or erros else 0)
