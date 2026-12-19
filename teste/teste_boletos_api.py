# Boletos pela API do Sicredi (função "sicredi") com dados simulados (teste/mock.js): Dados da carteira › API,
# teste de ligação no Sandbox, registro na hora com QR Code, Atualizar pagamentos (Pix vira recibo + baixa), pedido de baixa.
# Uso: python3 teste/teste_boletos_api.py
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, "teste", "telas"); os.makedirs(SAIDA, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8767", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); erros = []; ok = []; falhas = []
def chk(n, c, x=None): (ok if c else falhas).append(n if c or x is None else n + " (" + str(x) + ")")
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={"width": 1600, "height": 950}, accept_downloads=True); pg = ctx.new_page()
    pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
    pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
    pg.add_init_script("""(() => { const d = window.__DB;
      d.config = { nome: "DTCAR CENTRO AUTOMOTIVO LTDA", cnpj: "49016409000195", cidade: "Colatina", espelhoLegado: false, cobranca: { modo: "api", ambiente: "sandbox", jurosMes: 2, multa: 2 } };
      Object.assign(d.clientes[0], { doc: "52998224725", rua: "Rua das Flores, 100", bairro: "Centro", cep: "29700-000", cidade: "Colatina", uf: "ES" });
      d.receber.push({ id: "r1", ordem_id: "o3", cliente_id: "c1", cliente_nome: "Cliente Teste", descricao: "OS 01897", forma: "Boleto", parcela: 1, parcelas: 2, valor: 450.5, vencimento: "2027-12-10", status: "aberta", criado_em: "2026-11-05T09:00:00-03:00" },
        { id: "r2", ordem_id: "o3", cliente_id: "c1", cliente_nome: "Cliente Teste", descricao: "OS 01897", forma: "Boleto", parcela: 2, parcelas: 2, valor: 450.5, vencimento: "2028-01-10", status: "aberta", criado_em: "2026-11-05T09:00:00-03:00" },
        { id: "r0", ordem_id: "o3", cliente_id: "c1", cliente_nome: "Cliente Teste", descricao: "OS 01823", forma: "Boleto", parcela: 1, parcelas: 1, valor: 1735.95, vencimento: "2026-11-20", status: "aberta", criado_em: "2026-11-02T15:00:00-03:00" });
      d.recibos = []; })()""")
    U = "http://localhost:8767/"
    pg.goto(U + "#/boletos"); pg.wait_for_timeout(2000)
    pg.click(".abas button:has-text('Emitir')"); pg.wait_for_timeout(500)  # a tela abre no Painel (05/12/2026)
    corpo = pg.inner_text("body")
    chk("modo API no subtítulo", "API do Sicredi (ambiente de teste)" in corpo)
    chk("aviso de Sandbox", "ambiente de teste do Sicredi (Sandbox)" in corpo)
    chk("sem chave Pix exigida pela API", "Chave Pix" not in corpo)
    chk("Sandbox: botão Registrar desligado", pg.is_disabled("button:has-text('Registrar no Sicredi')"))
    chk("parcela antiga (boleto já emitido fora) não aparece para emitir", "OS 01823" not in pg.inner_text(".lista") and "Emitir (2)" in corpo)
    chk("aviso das parcelas antigas", "1 parcela(s) de antes de 04/11/2026" in corpo and "PicPay" in corpo)
    chk("sem arquivo de teste no modo API", pg.query_selector("button:has-text('Arquivo de teste')") is None)
    # remessa/retorno por arquivo (CNAB) saíram em 19/12/2026: sem aba, sem botão e sem texto de remessa/retorno
    chk("sem aba de retorno e arquivos", pg.query_selector(".abas button:has-text('Retorno')") is None and "remessa" not in corpo.lower() and "retorno" not in corpo.lower())
    chk("config antiga com modo arquivo vira API", pg.evaluate("import('/js/telas/boletos.js').then(m => m.carteira({ cobranca: { modo: 'arquivo' } }).modo)") == "api")
    # teste de ligação
    pg.click("button:has-text('Dados da carteira')"); pg.wait_for_timeout(400)
    chk("carteira: sem escolha de modo (só API) e sem chave Pix", pg.query_selector("#cb-modo") is None and pg.query_selector("#cb-pix") is None and pg.query_selector("#cb-amb") is not None)
    pg.click("[role=dialog] button:has-text('Testar ligação (Sandbox)')"); pg.wait_for_timeout(600)
    t = pg.inner_text("[role=dialog]")
    chk("teste de ligação mostra os passos", "Token recebido" in t and "com QR Code Pix" in t)
    chk("teste não grava boleto", pg.evaluate("(window.__DB.boletos || []).length") == 0)
    pg.evaluate("window.__SICREDI_SEM_CODIGO = true")
    pg.click("[role=dialog] button:has-text('Conferir acesso de produção')"); pg.wait_for_timeout(500)
    chk("produção sem código de acesso: diz o que falta", "SICREDI_CODIGO_ACESSO" in pg.inner_text("[role=dialog]"))
    pg.evaluate("window.__SICREDI_SEM_CODIGO = false")
    pg.select_option("#cb-amb", "producao"); pg.click("[role=dialog] button:has-text('Salvar')"); pg.wait_for_timeout(800)
    chk("carteira salva em produção", pg.evaluate("window.__DB.config.cobranca.ambiente") == "producao" and pg.evaluate("window.__DB.config.cobranca.modo") == "api")
    # registrar 2 boletos
    pg.click(".abas button:has-text('Emitir')"); pg.wait_for_timeout(400)  # salvar a carteira volta ao Painel
    pg.fill(".lista label:has-text('parcela 1/2') input.nf-boleto", "131")
    chk("digitar a NF não marca nem desmarca a parcela", not pg.is_checked(".lista label:has-text('parcela 1/2') input[type=checkbox]"))
    pg.check(".lista label:has-text('parcela 1/2') input[type=checkbox]"); pg.check(".lista label:has-text('parcela 2/2') input[type=checkbox]")
    pg.click("button:has-text('Registrar no Sicredi')"); pg.wait_for_timeout(400)
    chk("confirmação diz que registra agora", "registrados no banco AGORA" in pg.inner_text("[role=dialog]"))
    pg.click("[role=dialog] button:has-text('Registrar')"); pg.wait_for_timeout(1500)
    bol = pg.evaluate("window.__DB.boletos")
    chamadas = pg.evaluate("window.__SICREDI.chamadas.filter(c => c.acao === 'emitir')")
    chk("2 boletos registrados pela API", len(bol) == 2 and all(x["situacao"] == "registrado" and not x.get("remessa_id") for x in bol))
    chk("boleto com Pix copia e cola da API", bol[0]["qr_url"].startswith("000201") and bol[0]["txid"])
    chk("emitir: juros, multa e pagador vão ao servidor", chamadas[0]["boleto"]["juros_mes"] == 2 and chamadas[0]["boleto"]["multa"] == 2 and chamadas[0]["boleto"]["pagador"]["cep"] == "29700000" and chamadas[0]["ambiente"] == "producao")
    chk("referência com O.S., NF e parcela vai ao banco", chamadas[0]["boleto"]["mensagem"] == "REF. O.S. 1897 - NF 131 - PARCELA 1/2", chamadas[0]["boleto"].get("mensagem"))
    chk("sem NF: referência só com O.S. e parcela", chamadas[1]["boleto"]["mensagem"] == "REF. O.S. 1897 - PARCELA 2/2")
    chk("NF gravada na descrição do boleto", "NF 131" in bol[0]["descricao"] and "NF" not in bol[1]["descricao"])
    chk("emitir: id do título = parcela (rastreio)", chamadas[0]["boleto"]["id_titulo"] == "r1")
    chk("resultado mostra nosso número", "registrado, nosso número" in pg.inner_text("[role=dialog]"))
    pg.screenshot(path=SAIDA + "/ba1-registrado.png")
    pg.click("[role=dialog] button:has-text('Fechar')"); pg.wait_for_timeout(300)
    # PDF com o Pix da API
    pg.click(".abas button:has-text('Em aberto')"); pg.wait_for_timeout(400)
    with pg.expect_download() as d1:
        pg.click(".lista .linha:has-text('parcela 1/2') button:has-text('PDF')")
    chk("PDF gerado", open(d1.value.path(), "rb").read()[:4] == b"%PDF")
    # pagamento por Pix aparece no Atualizar pagamentos
    nn1 = bol[0]["nosso_numero"]
    pg.evaluate("(nn) => { window.__SICREDI.situacao[nn] = 'LIQUIDADO PIX'; window.__SICREDI.valorPago = 455.0; }", nn1)
    pg.click("button:has-text('Atualizar pagamentos')"); pg.wait_for_timeout(1500)
    t = pg.inner_text("[role=dialog]")
    rec = pg.evaluate("window.__DB.recibos"); parc = pg.evaluate("window.__DB.receber.find(p => p.id === 'r1')")
    chk("pago por Pix: recibo na conta Sicredi", len(rec) == 1 and rec[0]["valor"] == 455 and rec[0]["forma"] == "Pix" and rec[0]["conta_destino"] == "Sicredi")
    chk("pago: parcela baixada e data do banco", parc["status"] == "paga" and pg.evaluate("window.__DB.boletos[0].data_pagamento") == "2026-11-06")
    chk("o outro continua em aberto", "pago por Pix" in t and pg.evaluate("window.__DB.boletos[1].situacao") == "registrado")
    pg.click("[role=dialog] button:has-text('Fechar')"); pg.wait_for_timeout(300)
    pg.click("button:has-text('Atualizar pagamentos')"); pg.wait_for_timeout(1200)
    chk("atualizar de novo não duplica recibo", len(pg.evaluate("window.__DB.recibos")) == 1)
    pg.click("[role=dialog] button:has-text('Fechar')"); pg.wait_for_timeout(300)
    # baixa pela API
    pg.click(".abas button:has-text('Em aberto')"); pg.wait_for_timeout(300)
    pg.click(".lista .linha:has-text('parcela 2/2') button:has-text('Pedir baixa')"); pg.wait_for_timeout(300)
    pg.click("[role=dialog] button:has-text('Pedir baixa')"); pg.wait_for_timeout(1000)
    chk("baixa pedida pela API", pg.evaluate("window.__DB.boletos[1].situacao") == "baixa_pedida" and any(c["acao"] == "baixar" for c in pg.evaluate("window.__SICREDI.chamadas")))
    pg.click("button:has-text('Atualizar pagamentos')"); pg.wait_for_timeout(1200)
    chk("depois da consulta: baixado", pg.evaluate("window.__DB.boletos[1].situacao") == "baixado")
    chk("parcela 2 continua em aberto (baixa não recebe)", pg.evaluate("window.__DB.receber.find(p => p.id === 'r2').status") == "aberta")
    pg.screenshot(path=SAIDA + "/ba2-atualizado.png")
    # v41: reserva do Claude sem resposta do banco — sem PDF/linha/WhatsApp, só "Liberar reserva"
    pg.evaluate("""window.__DB.boletos.push({ id: 'res1', receber_id: 'r2', ordem_id: null, os_numero: '1887', pagador_nome: 'Reserva Teste', pagador_doc: '', pagador: {},
      descricao: 'O.S. 1887', valor: 50, vencimento: '2026-12-20', emissao: '2026-11-06', nosso_numero: '000123456', seu_numero: '1887-9', codigo_barras: '', linha_digitavel: '',
      situacao: 'gerado', ocorrencia: 'Reservado pelo agente', qr_url: '', txid: '', criado_por: 'Danilo', criado_em: '2026-11-06T10:00:00Z' })""")
    pg.goto(U + "#/painel"); pg.wait_for_timeout(500); pg.goto(U + "#/boletos"); pg.wait_for_timeout(1500)
    pg.click(".abas button:has-text('Em aberto')"); pg.wait_for_timeout(300)
    lin = pg.locator(".lista .linha:has-text('Reserva Teste')")
    chk("reserva aparece como reservada, sem PDF/Copiar/WhatsApp", lin.count() == 1 and "Reservado pelo Claude" in lin.inner_text()
        and lin.locator("button:has-text('PDF'), button:has-text('Copiar linha'), a:has-text('WhatsApp'), button:has-text('Pedir baixa')").count() == 0)
    lin.locator("button:has-text('Liberar reserva')").click(); pg.wait_for_timeout(300)
    pg.click("[role=dialog] button:has-text('Liberar')"); pg.wait_for_timeout(800)
    chk("liberar a reserva: vira rejeitado (a parcela pode receber boleto)", pg.evaluate("window.__DB.boletos.find(x => x.id === 'res1').situacao") == "rejeitado")
    # Baixar os pagos do dia (liquidados): só os que têm O.S., prévia antes, sem duplicar, excedente só avisa
    base = {"receber_id": None, "pagador_nome": "Pagador Dia", "pagador_doc": "", "pagador": {}, "valor": 500, "vencimento": "2026-12-20", "emissao": "2026-11-06", "codigo_barras": "", "linha_digitavel": "",
      "situacao": "registrado", "ocorrencia": "", "qr_url": "", "txid": "", "criado_por": "Danilo", "criado_em": "2026-11-06T10:00:00Z", "cliente_id": "c1"}
    pg.evaluate("""(base) => { const d = window.__DB; d.boletos.push(
      { ...base, id: 'ld1', ordem_id: 'o4', os_numero: '1896', descricao: 'O.S. 1896', nosso_numero: '261900010', seu_numero: '1896-1' },
      { ...base, id: 'ld2', ordem_id: null, os_numero: '', descricao: 'Sem O.S.', nosso_numero: '261900020', seu_numero: 'P-1' },
      { ...base, id: 'ld3', ordem_id: 'o2', os_numero: '1898', descricao: 'O.S. 1898', nosso_numero: '261900030', seu_numero: '1898-1', valor: 2650 });
      const S = window.__SICREDI; S.situacao['261900010'] = 'LIQUIDADO BOLETO'; S.situacao['261900020'] = 'LIQUIDADO BOLETO'; S.valorPago = 500;
      S.liquidados = [{ nossoNumero: '261900010' }, { nosso_numero: '261900020' }, { numeroNossoNumero: '261900010' }, { semNada: 1 }, { nossoNumero: '999999999' }]; }""", base)
    pg.goto(U + "#/painel"); pg.wait_for_timeout(500); pg.goto(U + "#/boletos"); pg.wait_for_timeout(1500)
    ordens = lambda: pg.evaluate("window.__DB.recibos.length")
    rec0 = ordens()
    pg.click("button:has-text('Baixar os pagos do dia')"); pg.wait_for_timeout(1200)
    prev = pg.inner_text("[role=dialog]").replace("\xa0", " ")
    chk("prévia: diz o que vai lançar e não grava nada", "vai lançar" in prev and "R$ 500,00" in prev and ordens() == rec0 and pg.evaluate("window.__DB.boletos.find(x => x.id === 'ld1').situacao") == "registrado", prev)
    chk("prévia: boleto sem O.S. não entra", "sem O.S." in prev and "não entra" in prev)
    chk("prévia: item sem nosso número e nosso número de fora são avisados", "não reconhecido" in prev and "não é boleto deste sistema" in prev, prev)
    pg.click("[role=dialog] button:has-text('Voltar')"); pg.wait_for_timeout(300)
    chk("voltar na prévia: nada gravado", ordens() == rec0)
    pg.click("button:has-text('Baixar os pagos do dia')"); pg.wait_for_timeout(1200)
    pg.click("[role=dialog] button:has-text('Lançar 1 pagamento')"); pg.wait_for_timeout(1500)
    novos = pg.evaluate("window.__DB.recibos.slice(%d)" % rec0)
    chk("liquidado com O.S.: 1 recibo na conta Sicredi, ligado à O.S.", len(novos) == 1 and novos[0]["valor"] == 500 and novos[0]["ordem_id"] == "o4" and novos[0]["conta_destino"] == "Sicredi", novos)
    chk("liquidado: o boleto fica pago e o recebido da O.S. sobe", pg.evaluate("window.__DB.boletos.find(x => x.id === 'ld1').situacao") == "pago" and pg.evaluate("window.__DB.ordens.find(x => x.id === 'o4').recebido") == 500)
    chk("boleto sem O.S. não gera recibo e continua em aberto", pg.evaluate("window.__DB.boletos.find(x => x.id === 'ld2').situacao") == "registrado" and not any(r.get("valor") == 500 and not r.get("ordem_id") for r in pg.evaluate("window.__DB.recibos")))
    chk("a lista do banco repetida não duplica", sum(1 for r in pg.evaluate("window.__DB.recibos") if r["ordem_id"] == "o4") == 1)
    chk("só consultou os que têm O.S. (sem chute)", [c["nosso_numero"] for c in pg.evaluate("window.__SICREDI.chamadas.filter(c => c.acao === 'consultar')") if c["nosso_numero"] in ("261900010", "261900020")].count("261900020") == 0)
    pg.click("[role=dialog] button:has-text('Fechar')"); pg.wait_for_timeout(300)
    rec1 = ordens()
    pg.click("button:has-text('Baixar os pagos do dia')"); pg.wait_for_timeout(1200)
    t2 = pg.inner_text("[role=dialog]")
    chk("rodar de novo: nada a lançar, não duplica recibo", ordens() == rec1 and "já registrado antes" in t2 and "Lançar" not in t2, t2)
    pg.click("[role=dialog] button:has-text('Fechar')"); pg.wait_for_timeout(300)
    # excedente: paga mais do que faltava na O.S. -> avisa e lança do mesmo jeito
    pg.evaluate("() => { const S = window.__SICREDI; S.situacao['261900030'] = 'LIQUIDADO PIX'; S.valorPago = 3000; S.liquidados = [{ nossoNumero: '261900030' }]; }")
    pg.click("button:has-text('Baixar os pagos do dia')"); pg.wait_for_timeout(1200)
    ex = pg.inner_text("[role=dialog]").replace("\xa0", " ")
    chk("excedente: a prévia avisa O.S., valor pago, o que faltava e o excedente", "O.S. 1898" in ex and "R$ 3.000,00" in ex and "R$ 2.650,00" in ex and "R$ 350,00" in ex and "Confira" in ex, ex)
    pg.click("[role=dialog] button:has-text('Lançar 1 pagamento')"); pg.wait_for_timeout(1500)
    r3 = [r for r in pg.evaluate("window.__DB.recibos") if r["ordem_id"] == "o2"]
    chk("excedente: lançou mesmo assim (não limita)", len(r3) == 1 and r3[0]["valor"] == 3000, r3)
    chk("excedente: aviso no resultado e registrado no boleto", "excedente" in pg.inner_text("[role=dialog]") and "ATENÇÃO" in pg.evaluate("window.__DB.boletos.find(x => x.id === 'ld3').ocorrencia"))
    pg.click("[role=dialog] button:has-text('Fechar')"); pg.wait_for_timeout(300)
    pg.screenshot(path=SAIDA + "/ba3-liquidados.png")
    # celular: a tela de boletos sem rolagem lateral (o teste do arquivo, teste_boletos.py, conferia isso até 19/12/2026)
    pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(500)
    chk("celular: sem rolagem lateral", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    b.close()
finally:
  srv.terminate()
print("OK", len(ok)); print("FALHAS", falhas); print("\n".join(erros) or "sem erros de página")
sys.exit(1 if falhas or erros else 0)
