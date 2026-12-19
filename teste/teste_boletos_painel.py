# Boletos Sicredi › Painel (pedido do Danilo em 05/12/2026): cards por situação com só nome, valor e O.S.;
# o resto abre num quadro ao clicar; sempre em ordem de vencimento. PC (1366x768), celular e tema escuro.
# Uso: python3 teste/teste_boletos_painel.py   (precisa de: pip install playwright && playwright install chromium)
import subprocess, time, sys, os, json
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, "teste", "telas"); os.makedirs(SAIDA, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8768", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); erros = []; ok = []; falhas = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra)[:300])
HOJE = datetime.now(ZoneInfo("America/Sao_Paulo")).date()
D = lambda n: (HOJE + timedelta(days=n)).isoformat()
dd = lambda n: (HOJE + timedelta(days=n)).strftime("%d/%m/%Y")
# vencimentos embaralhados de propósito: a tela é que deve pôr em ordem
LINHAS = [
  ("b1", "MARBRASA NORTE MINERADORA", 1897, "NF 141 · parcela 1/2", 3620.40, D(13), "registrado"),
  ("b2", "ARITUR TRANSPORTE E TURISMO", 1893, "NF 140 · parcela 1/3", 1480.00, D(3), "registrado"),
  ("b3", "GRANICAP GRANITOS", 1901, "NF 143 · parcela 1/2", 2150.00, D(8), "gerado"),
  ("b4", "RODRIGUES FRETES", 1889, "NF 137 · parcela 2/2", 860.00, D(0), "registrado"),
  ("b5", "MINERACAO PEDRA AZUL", 1880, "NF 133 · parcela 2/2", 2617.75, D(-5), "registrado"),
  ("b6", "TRANSP SANTA CLARA", 1884, "NF 135 · parcela 1/2", 1052.70, D(-2), "registrado"),
  ("b7", "AUTO ELETRICA COLATINA", 1904, "NF 145", 395.50, D(-9), "pago"),
]
PREP = """(() => { const d = window.__DB;
  d.config = { nome: "DTCAR CENTRO AUTOMOTIVO LTDA", cnpj: "49016409000195", cidade: "Colatina", espelhoLegado: true, cobranca: { jurosMes: 2, multa: 2, modo: "api", ambiente: "producao" } }; // chave antiga do espelho ligada: desde 19/12/2026 não trava mais a emissão
  const L = %s, HOJE = "%s";
  d.boletos = L.map((x, i) => ({ id: x[0], pagador_nome: x[1], os_numero: x[2], ordem_id: x[2] === 1897 ? "o3" : null, cliente_id: "c1", descricao: "O.S. " + x[2] + " · " + x[3], valor: x[4], vencimento: x[5], situacao: x[6],
    nosso_numero: String(260000100 + i), linha_digitavel: "74891123456789012345678901234567890123456789", codigo_barras: "74891234500000148000000100000000000000000000", qr_url: x[6] === "registrado" ? "pix-qrcode.sicredi.com.br/cobv/abc123" : "", ocorrencia: "",
    criado_em: HOJE + "T09:00:00-03:00", ...(x[6] === "pago" ? { data_pagamento: HOJE, forma_pagamento: "Pix", valor_pago: x[4] } : {}) }));
})()""" % (json.dumps(LINHAS), D(0))
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 1366, "height": 768}, timezone_id="America/Sao_Paulo", accept_downloads=True); pg = ctx.new_page()
    pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
    pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(PREP)
    U = "http://localhost:8768/"
    pg.goto(U + "#/boletos"); pg.wait_for_timeout(2200)
    chk("abre no Painel", pg.query_selector(".abas button.ativa:has-text('Painel'), .abas button[aria-selected=true]:has-text('Painel')") is not None or pg.query_selector(".bp") is not None)
    # PC: lista corrida por vencimento (em aberto primeiro, pagos no fim), sem colunas e sem barra de rolagem interna
    lin = pg.locator(".bp-lin")
    chk("PC: lista corrida com 7 linhas e colunas escondidas", lin.count() == 7 and not pg.locator(".bp-colunas").is_visible(), lin.count())
    sits = [x.split("\n")[0] for x in lin.all_inner_texts()]
    chk("PC: ordem por vencimento, situação escrita, pago no fim", sits == ["Vencido", "Vencido", "Vence hoje", "A vencer", "A vencer", "A vencer", "Pago"], sits)
    t0 = lin.nth(0).inner_text()
    chk("PC: linha com nome, O.S., vencimento e valor", "MINERACAO" in t0 and "O.S. 1880" in t0 and "5 dias em atraso" in t0 and "2.617,75" in t0, t0)
    chk("PC: sem barra de rolagem interna", pg.evaluate("[...document.querySelectorAll('.bp *')].filter(e => e.offsetParent !== null).every(e => getComputedStyle(e).overflowY !== 'auto' && getComputedStyle(e).overflowY !== 'scroll')"))
    nomes = [t.strip() for t in pg.locator(".bp-col h3").all_text_contents()]
    chk("quatro colunas escritas: A vencer, Vence hoje, Vencido, Pago", nomes == ["A vencer", "Vence hoje", "Vencido", "Pago"], nomes)
    # régua do topo
    kp = pg.inner_text(".bp-kpis")
    chk("régua: A receber, Vencidos, Próximos 7 dias e Pagos no mês", all(t.lower() in kp.lower() for t in ["A receber em", "Vencidos", "Próximos 7 dias", "Pagos no mês"]), kp)
    chk("régua: vencidos somam as duas parcelas (R$ 3.670,45)", "3.670,45" in kp, kp)
    chk("régua: próximos 7 dias = hoje + 3 dias (R$ 2.340,00)", "2.340,00" in kp, kp)
    chk("régua: pagos no mês (R$ 395,50)", "395,50" in kp, kp)
    # card só com nome, valor e O.S.
    cartoes = pg.locator(".bp-col").nth(0).locator(".bp-card")  # colunas ficam no DOM (celular)
    chk("A vencer tem 3 cards", cartoes.count() == 3, cartoes.count())
    txt = cartoes.nth(0).text_content()
    chk("card: nome, valor e número da O.S.", "ARITUR" in txt and "1.480,00" in txt and "O.S. 1893" in txt, txt)
    chk("card: nada de NF, parcela, placa, vencimento ou nosso nº", not any(t in txt for t in ["NF", "parcela", "Parcela", "Nosso", "Venc", "ABC"]), txt)
    # ordem por vencimento
    ordem = [cartoes.nth(i).locator(".bp-nome").text_content() for i in range(3)]
    chk("A vencer em ordem de vencimento", ordem == ["ARITUR TRANSPORTE E TURISMO", "GRANICAP GRANITOS", "MARBRASA NORTE MINERADORA"], ordem)
    ven = pg.locator(".bp-col").nth(2).locator(".bp-nome").all_text_contents()
    chk("Vencido: o mais antigo primeiro", ven == ["MINERACAO PEDRA AZUL", "TRANSP SANTA CLARA"], ven)
    chk("Vence hoje tem 1 card", pg.locator(".bp-col").nth(1).locator(".bp-card").count() == 1)
    chk("Pago tem 1 card", pg.locator(".bp-col").nth(3).locator(".bp-card").count() == 1)
    # cabe em 1366x768 e sem rolagem lateral
    chk("PC: sem rolagem lateral", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    chk("PC: a primeira linha da lista aparece na tela de 768 px", lin.first.bounding_box()["y"] + 40 < 768)
    pg.screenshot(path=SAIDA + "/bp1-painel-pc.png")
    # clicar abre o quadro com o resto das informações
    pg.locator(".bp-lin").nth(3).click(); pg.wait_for_timeout(400)
    dlg = pg.inner_text("[role=dialog]")
    chk("quadro abre com o nome da empresa", "ARITUR TRANSPORTE E TURISMO" in dlg)
    chk("quadro: etapa e situação escritas", "A vencer" in dlg and "Vence em 3 dias" in dlg, dlg)
    chk("quadro: valor, O.S., NF, parcela, vencimento e nosso número", all(t in dlg for t in ["1.480,00", "1893", "140", "1/3", dd(3), "000010"]) , dlg)
    chk("quadro: Copiar Pix, Baixar PDF e Pedir baixa", all(t in dlg for t in ["Copiar Pix", "Baixar PDF", "Pedir baixa"]), dlg)
    pg.screenshot(path=SAIDA + "/bp2-quadro-pc.png")
    pg.on("console", lambda m: print("CONSOLE", m.text[:200]) if m.type == "error" else None)
    try:
      with pg.expect_download(timeout=8000) as dl: pg.click("[role=dialog] button:has-text('Baixar PDF')")
      chk("PDF do boleto sai pelo quadro", dl.value.suggested_filename.endswith(".pdf"), dl.value.suggested_filename)
    except Exception as e:
      chk("PDF do boleto sai pelo quadro", False, "sem download; erros: " + " | ".join(erros) + " :: " + str(e)[:80])
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    chk("Esc fecha o quadro", pg.query_selector("[role=dialog]") is None)
    # card com O.S. no sistema: abre a O.S. (b1 está ligado ao o3) e mostra a placa
    pg.locator(".bp-lin").nth(5).click(); pg.wait_for_timeout(300)
    chk("quadro mostra a placa da O.S.", "ABC-1D23" in pg.inner_text("[role=dialog]") or "ABC1D23" in pg.inner_text("[role=dialog]"), pg.inner_text("[role=dialog]"))
    chk("quadro com O.S. ligada tem o botão Abrir a O.S.", "Abrir a O.S." in pg.inner_text("[role=dialog]"))
    pg.click("[role=dialog] button:has-text('Abrir a O.S.')"); pg.wait_for_timeout(900)
    chk("Abrir a O.S. leva para a O.S.", "#/os/o3" in pg.url, pg.url)
    pg.goto(U + "#/boletos"); pg.wait_for_timeout(1500)
    # vencido: atraso escrito e Pago: recibos
    pg.locator(".bp-lin").nth(0).click(); pg.wait_for_timeout(300)
    chk("vencido: atraso escrito por extenso", "5 dias em atraso" in pg.inner_text("[role=dialog]") and "Vencido" in pg.inner_text("[role=dialog]"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    pg.locator(".bp-lin").nth(6).click(); pg.wait_for_timeout(300)
    chk("pago: situação escrita com forma", "Pago em" in pg.inner_text("[role=dialog]") and "Pix" in pg.inner_text("[role=dialog]"))
    chk("pago: sem Pedir baixa nem Copiar Pix", "Pedir baixa" not in pg.inner_text("[role=dialog]") and "Copiar Pix" not in pg.inner_text("[role=dialog]"))
    pg.click("[role=dialog] [aria-label=Fechar]"); pg.wait_for_timeout(300)
    # busca esvazia as colunas mas não a régua
    pg.fill(".bp ~ *, input[placeholder^='Cliente, O.S.']", "") if False else None
    pg.fill("input[placeholder^='Cliente, O.S.']", "ARITUR"); pg.wait_for_timeout(400)
    chk("busca: só o cliente procurado na lista", pg.locator(".bp-lin").count() == 1, pg.locator(".bp-lin").count())
    chk("busca: a régua do topo não muda", "3.670,45" in pg.inner_text(".bp-kpis"))
    pg.fill("input[placeholder^='Cliente, O.S.']", ""); pg.wait_for_timeout(300)
    # tema escuro
    pg.evaluate("document.documentElement.dataset.tema = 'escuro'"); pg.wait_for_timeout(300)
    chk("escuro: linha legível (fundo diferente do claro)", pg.evaluate("getComputedStyle(document.querySelector('.bp-lin')).backgroundColor") != "rgb(255, 255, 255)")
    pg.screenshot(path=SAIDA + "/bp3-painel-escuro.png")
    pg.evaluate("document.documentElement.dataset.tema = 'claro'")
    # outras abas continuam (a régua antiga volta)
    pg.click(".abas button:has-text('Em aberto')"); pg.wait_for_timeout(500)
    chk("aba Em aberto continua com a lista e a régua antiga", pg.query_selector(".lista .linha") is not None and "Para emitir" in pg.inner_text("body"))
    # fim do espelho (19/12/2026): sem aviso do período de transição e o "Registrar no Sicredi" não fica travado pela chave antiga
    pg.evaluate("window.__DB.receber.push({ id: 'rb1', ordem_id: 'o3', cliente_id: 'c1', cliente_nome: 'Cliente Teste', descricao: 'OS 01897', forma: 'Boleto', parcela: 1, parcelas: 1, valor: 100, vencimento: '%s', status: 'aberta', criado_em: '%sT09:00:00-03:00' })" % (D(5), D(0)))
    pg.evaluate("location.hash = '#/receber'"); pg.wait_for_timeout(800); pg.evaluate("location.hash = '#/boletos'"); pg.wait_for_timeout(1500)
    pg.click(".abas button:has-text('Emitir')"); pg.wait_for_timeout(500)
    chk("emitir: sem aviso do período de transição", "Período de transição" not in pg.inner_text("body"))
    chk("emitir: Registrar no Sicredi liberado com a chave antiga ligada", pg.locator("button:has-text('Registrar no Sicredi')").count() == 1 and not pg.is_disabled("button:has-text('Registrar no Sicredi')"))
    # celular
    pg.click(".abas button:has-text('Painel')"); pg.wait_for_timeout(300)
    pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(500)
    chk("celular: sem rolagem lateral", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    chk("celular: colunas uma embaixo da outra", pg.evaluate("(() => { const c = [...document.querySelectorAll('.bp-col')].map(e => e.getBoundingClientRect()); return c.length === 4 && c[1].top >= c[0].bottom - 1; })()"))
    pg.locator(".bp-card").first.click(); pg.wait_for_timeout(300)
    chk("celular: quadro cabe na tela", pg.evaluate("(() => { const r = document.querySelector('[role=dialog]').getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1; })()"))
    pg.screenshot(path=SAIDA + "/bp4-painel-celular.png")
    b.close()
finally:
  srv.terminate()
print("OK", len(ok)); print("FALHAS", falhas); print("\n".join(erros) or "sem erros de página")
sys.exit(1 if falhas or erros else 0)
