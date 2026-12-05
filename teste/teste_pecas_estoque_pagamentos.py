# Janela "Peças, estoque e pagamentos" do Painel (03/12/2026, protótipo aprovado): as três antigas numa só.
# Lista de peças com posição e detalhe (vendeu, sobrou, últimas O.S.), estoque com "faltam" e lista de compra,
# formas com aviso de "Não informado", abas por largura, fundo de card e altura nos 5 tamanhos (PC e celular).
# Supabase de mentira. Uso: python3 teste/teste_pecas_estoque_pagamentos.py
import subprocess, sys, os, time, json, datetime
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8803", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""):
    if c: ok.append(n)
    else: falhas.append(n + (" :: " + str(extra)[:400] if extra else ""))
U = "http://localhost:8803/"
agora = datetime.datetime.now().astimezone().isoformat()
FLAGS = "painelV5:true,painelV6:true,painelV7:true,painelV8:true,painelV9:true,painelV10:true,painelV11:true,painelV12:true"
PECAS = [("CAIXA DE DIREÇÃO GM S10", 13879, 9800), ("BICO INJETOR REVISADO", 9945, 6500), ("VOLANTE BIMASSA", 9279, 0), ("CABEÇOTE GM 200C", 8000, 5600), ("BOMBA DE ALTA GM 200C", 5900, 3900), ("TURBINA RANGER", 5400, 3700)]
ordens, itens = [], []
for i, (nome, v, c) in enumerate(PECAS):
    oid = "x%d" % i
    ordens.append({"id": oid, "numero": 2000 + i, "status": "entregue", "cliente_id": "c1", "entregue_em": agora, "criado_em": agora, "cliente": {"nome": "Cliente %d" % i}, "veiculo": {"placa": "ABC%dD23" % i, "marca": "Fiat", "modelo": "Uno"}, "total": v})
    itens.append({"id": "it%d" % i, "ordem_id": oid, "tipo": "peca", "descricao": nome, "qtd": 1, "valor_unit": v, "desconto": 0, "custo_unit": c, "aprovado": True})
PROD = [{"id": "e%d" % i, "codigo": 200 + i, "tipo": "produto", "descricao": d, "unidade": u, "preco_vista": 100, "controla_estoque": True, "avisar_estoque_baixo": True, "estoque_atual": a, "estoque_min": m, "ativo": True}
        for i, (d, a, m, u) in enumerate([("ADITIVO ARREFECIMENTO RADIADOR", 14, 20, "LTR"), ("BOMBA D'AGUA GM", 0, 1, "UNI"), ("BOMBA D'AGUA FIAT COMPASS", -2, 1, "UNI"), ("CAVALETE D'AGUA VW GOL", 1, 1, "UNI")])]
FORMAS = [{"forma": "À vista", "v": 7000}, {"forma": "Não informado", "v": 2000}, {"forma": "PIX", "v": 1000}]
def prep(tam):
    return ("(()=>{const t=setInterval(()=>{if(window.__DB&&window.__API_MOCK){clearInterval(t);const base=window.__DB.ordens[1];window.__DB.ordens=%s.map(o=>Object.assign({},base,o,{garantia_dias:90}));window.__DB.os_itens=%s;window.__DB.produtos=%s;"
            "window.__DB.config.painel=[{k:'pecas',tam:%d}];Object.assign(window.__DB.config,{%s});"
            "window.__API_MOCK.painel=async()=>({faturamento:10000,faturamento_os:10000,custo:4000,recebido:9000,saidas:3,balcao:0,balcao_n:0,aprovados:5,decididos:6,prazo_medio:3,entradas:6,composicao:{servico:0,peca:10000,terceiro:0},serie:[],top_servicos:[],top_pecas:[],formas:%s});}},1)})();") % (json.dumps(ordens), json.dumps(itens), json.dumps(PROD), tam, FLAGS, json.dumps(FORMAS))
cortado = "(el=>[...el.querySelectorAll('*')].filter(e=>e.scrollWidth>e.clientWidth+1&&!['auto','hidden'].includes(getComputedStyle(e).overflowX)&&getComputedStyle(e).textOverflow!=='ellipsis').length)(document.querySelector('.j-pecas'))"
with sync_playwright() as p:
    b = p.chromium.launch()
    def abre(w, tam):
        pg = b.new_context(viewport={"width": w, "height": 900}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(prep(tam)); pg.goto(U + "#/painel"); pg.wait_for_timeout(3400); return pg
    for nome, w in [("pc", 1366), ("cel", 390)]:
        for tam in (3, 4, 6, 8, 12):
            T = lambda t: "[%s tam %d] %s" % (nome, tam, t)
            pg = abre(w, tam); J = ".j-pecas"
            if not pg.locator(J).count(): chk(T("janela existe"), False); continue
            def abas(*nomes):
                for n_ in nomes:
                    l = pg.locator(J + " .pep-abas button", has_text=n_)
                    if l.count(): l.first.click(); pg.wait_for_timeout(120)
            # peças
            abas("Peças")
            t = pg.inner_text(J).replace("\xa0", " ")
            chk(T("peças por valor com posição escrita"), "1º" in t and "CAIXA DE DIREÇÃO GM S10" in t and "R$ 13.879,00" in t, t[:300])
            pg.locator(J + " .pep-it").first.click(); pg.wait_for_timeout(200)
            t = pg.inner_text(J).replace("\xa0", " ")
            chk(T("detalhe da peça: vendeu, sobrou e últimas O.S."), "VENDEU" in t.upper() and "R$ 4.079,00 (29%)" in t and "OS 02000" in t and "Voltar" in t, t[:400])
            pg.locator(J + " .pep-vt").click(); pg.wait_for_timeout(100)
            # estoque
            abas("Estoque baixo")
            t = pg.inner_text(J).replace("\xa0", " ")
            chk(T("estoque: quantidade, faltam e resumo"), "ADITIVO ARREFECIMENTO" in t and "faltam 6" in t and "no mínimo" in t and "4 produtos" in t, t[:400])
            pg.locator(J + " .pep-acao", has_text="Montar lista").click(); pg.wait_for_timeout(150)
            t = pg.inner_text(J).replace("\xa0", " ")
            chk(T("lista de compra pronta com as quantidades que faltam"), "Preciso de cotação" in t and "• ADITIVO ARREFECIMENTO RADIADOR — 6 LTR" in t and "CAVALETE" not in t and "Copiar lista" in t, t[:500])
            pg.locator(J + " .pep-vt").click(); pg.wait_for_timeout(100)
            # formas
            abas("Pagamentos")
            t = pg.inner_text(J).replace("\xa0", " ")
            chk(T("formas com valor e % do faturado"), "À vista" in t and "R$ 7.000,00" in t and "70%" in t, t[:300])
            chk(T("aviso do não informado escrito"), "R$ 2.000,00 sem forma informada" in t, t[:400])
            # moldura
            chk(T("tem fundo de card"), pg.evaluate("getComputedStyle(document.querySelector('%s')).backgroundColor" % J) not in ("rgba(0, 0, 0, 0)", "transparent"))
            chk(T("nada cortado para o lado"), pg.evaluate(cortado) == 0)
            chk(T("altura padrão do Painel"), round(pg.evaluate("document.querySelector('.j-pecas').getBoundingClientRect().height")) == (420 if nome == "pc" else 460), pg.evaluate("document.querySelector('.j-pecas').getBoundingClientRect().height"))
            chk(T("conteúdo cabe sem rolar"), pg.evaluate("(()=>{const c=document.querySelector('.j-pecas .janela-corpo');return c.scrollHeight<=c.clientHeight+1})()"))
            if tam == 12 and nome == "pc":
                chk(T("cabeçalho de relance: peças vendidas, estoque e sem forma"), all(s in t.upper() for s in ("PEÇAS VENDIDAS", "NO MÍNIMO OU ABAIXO", "SEM FORMA INFORMADA", "20%")), t[:400])
            pg.context.close()
    b.close()
srv.terminate()
print(len(ok), "ok,", len(falhas), "falhas,", len(erros), "erros JS")
for f in falhas: print("  X", f)
for e in erros[:5]: print("  JS", e)
sys.exit(1 if falhas or erros else 0)
