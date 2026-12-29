# A mesma O.S. na internet (Chrome) e no computador (pedido do Danilo, 23/12/2026): o que foi digitado numa janela não se perde ao trocar para a outra,
# e a janela que volta mostra o que foi feito lá. Uso: python3 teste/teste_duas_janelas.py
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8822", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(3); ok = []; falhas = []; erros = []; U = "http://localhost:8822/"
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra)[:300])
PREP = """(() => { const db = window.__DB, base = db.ordens.find(o => o.id === 'o3');
  db.ordens.push({ ...base, id: 'ojan', numero: 1952, status: 'diagnostico', reclamacao: 'ANTES', diagnostico: '', desconto: 0, total: 100, recebido: 0, atualizado_em: '2026-12-23T10:00:00Z' });
  db.os_itens.push({ id: 'jn1', ordem_id: 'ojan', tipo: 'servico', descricao: 'ALINHAMENTO', qtd: 1, valor_unit: 100, custo_unit: 0, desconto: 0, aprovado: null, posicao: 0 }); })();"""
def abre(b, extra=""):
  pg = b.new_context(viewport={"width": 1366, "height": 768}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
  pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(PREP + extra); pg.goto(U + "#/painel"); pg.wait_for_timeout(1200)
  pg.goto(U + "#/os/ojan"); pg.wait_for_timeout(1300); return pg
def os_(pg): return pg.evaluate("window.__DB.ordens.find(o => o.id === 'ojan')")
def fecha(pg):  # fechar a aba: a página pede a pergunta do navegador?
  return pg.evaluate("(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })()")
  viu = []; pg.on("dialog", lambda d: (viu.append(d.type), d.accept())); pg.close(run_before_unload=True); time.sleep(1); return viu
try:
  with sync_playwright() as p:
    b = p.chromium.launch(); pg = abre(b)
    pg.fill("#os-recl", "BARULHO NA RODA"); pg.wait_for_timeout(200)
    chk("antes de sair da janela ainda não gravou", os_(pg)["reclamacao"] == "ANTES")
    pg.evaluate("window.dispatchEvent(new Event('blur'))"); pg.wait_for_timeout(900)
    chk("trocou de janela: o digitado foi salvo sozinho", os_(pg)["reclamacao"] == "BARULHO NA RODA", os_(pg)["reclamacao"])
    chk("e a tela não fica com alteração pendente", pg.query_selector("button:has-text('Descartar alterações')") is None)
    # voltou: mostra o que mudou em outro lugar
    pg.evaluate("Object.assign(window.__DB.ordens.find(o => o.id === 'ojan'), { reclamacao: 'FEITO NA INTERNET', atualizado_em: '2026-12-23T23:59:00Z' })")
    pg.wait_for_timeout(3000); pg.evaluate("window.dispatchEvent(new Event('focus'))"); pg.wait_for_timeout(900)
    chk("voltou para a janela: aparece o que foi feito em outro lugar", pg.input_value("#os-recl") == "FEITO NA INTERNET", pg.input_value("#os-recl"))
    # com alteração por salvar, voltar não apaga o digitado
    pg.fill("#os-recl", "ESTOU DIGITANDO"); pg.wait_for_timeout(3000); pg.evaluate("window.dispatchEvent(new Event('focus'))"); pg.wait_for_timeout(700)
    chk("voltar não apaga o que está sendo digitado", pg.input_value("#os-recl") == "ESTOU DIGITANDO")
    chk("fechar a aba com alteração por salvar: o navegador pergunta", fecha(pg) is True)
    # desconto mexe no valor: não salva sozinho
    pg = abre(b); pg.fill("#os-recl", "COM DESCONTO"); pg.click("button:has-text('Produtos e serviços')"); pg.wait_for_timeout(300)
    d = pg.query_selector("#desc"); chk("achou o desconto", d is not None)
    if d: d.fill("10,00"); d.press("Tab"); pg.wait_for_timeout(200)
    pg.evaluate("window.dispatchEvent(new Event('blur'))"); pg.wait_for_timeout(700)
    chk("desconto digitado não é gravado sem clicar em Salvar", os_(pg)["desconto"] == 0 and os_(pg)["reclamacao"] == "ANTES", os_(pg)["desconto"])
    chk("continua na tela, por salvar", pg.query_selector("button:has-text('Descartar alterações')") is not None); pg.close()
    # com rede lenta (apontamentos da revisão de 23/12)
    LENTO = """;(() => { window.__MS = 0; const A = window.__API_MOCK; for (const k of ['ordem', 'atualizarOrdem', 'salvarItens']) { const f = A[k]; A[k] = async (...a) => { const r = structuredClone(await f(...a)); await new Promise(x => setTimeout(x, window.__MS)); return r; }; } })();"""
    foco, blur = "window.dispatchEvent(new Event('focus'))", "window.dispatchEvent(new Event('blur'))"; rec = "window.__DB.ordens.find(o => o.id === 'ojan')"
    for espera in (150, 550):
      pg = abre(b, LENTO); pg.evaluate("window.__MS = 400"); pg.evaluate("Object.assign(" + rec + ", { box: '9', atualizado_em: '2026-12-23T23:59:00Z' })"); pg.evaluate(foco); pg.wait_for_timeout(espera); pg.fill("#os-recl", "DIGITEI AO VOLTAR"); pg.wait_for_timeout(3500)
      chk("digitou %d ms depois de voltar: não apaga" % espera, pg.input_value("#os-recl") == "DIGITEI AO VOLTAR" and pg.evaluate("window.dtcarSaida.pendente()"), pg.input_value("#os-recl")); pg.close()
    pg = abre(b, LENTO); pg.evaluate(foco); pg.wait_for_timeout(700); pg.evaluate("Object.assign(" + rec + ", { reclamacao: 'DO CHROME', atualizado_em: '2026-12-23T23:59:00Z' })"); pg.wait_for_timeout(2500)
    chk("a outra janela terminou de salvar depois da volta: aparece mesmo assim", pg.input_value("#os-recl") == "DO CHROME", pg.input_value("#os-recl")); pg.close()
    pg = abre(b, LENTO); pg.fill("#os-recl", "JOGAR FORA"); pg.evaluate("window.__MS = 400"); pg.click("button:has-text('Descartar alterações')"); pg.wait_for_timeout(100); pg.evaluate(blur); pg.wait_for_timeout(2000)
    chk("descartar não grava o descartado", pg.evaluate(rec + ".reclamacao") == "ANTES" and pg.input_value("#os-recl") == "ANTES", pg.evaluate(rec + ".reclamacao")); pg.close()
    pg = abre(b, LENTO); pg.fill("#os-recl", ""); pg.click("#os-recl"); pg.keyboard.type("ABC "); pg.evaluate("window.__MS = 100"); pg.evaluate(blur); pg.evaluate(blur); pg.wait_for_timeout(1500); pg.evaluate(foco); pg.keyboard.type("XYZ"); pg.wait_for_timeout(200)
    chk("o cursor volta para o campo depois de salvar", pg.input_value("#os-recl") == "ABC XYZ", pg.input_value("#os-recl")); pg.close()
    pg = abre(b, ";Object.assign(window.__DB.ordens.find(o => o.id === 'ojan'), { status: 'execucao' }); Object.assign(window.__DB.os_itens.find(i => i.id === 'jn1'), { aprovado: true, executado: false });")
    pg.click("button:has-text('Produtos e serviços')"); pg.wait_for_timeout(300); pg.locator(".chk-exec").first.click(); pg.wait_for_timeout(500)
    pg.click("button:has-text('Observações')"); pg.wait_for_timeout(200); pg.fill("#obs-exec", "TROCADO"); pg.evaluate(blur); pg.wait_for_timeout(1000)
    chk("marcou serviço feito e digitou: salva os dois", pg.evaluate(rec + ".obs_execucao") == "TROCADO" and pg.evaluate("window.__DB.os_itens.find(i => i.id === 'jn1').executado") is True); pg.close()
    pg = abre(b); chk("sem alteração, fechar não pergunta nada", fecha(pg) is False); b.close()
finally: srv.terminate()
print(f"{len(ok)} OK, {len(falhas)} falhas"); [print("FALHOU:", f) for f in falhas]; [print("ERRO:", e) for e in erros[:5]]; sys.exit(1 if falhas or erros else 0)
