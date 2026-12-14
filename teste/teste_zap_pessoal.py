# Central do meu número — abas de CONFIGURAÇÃO (Regras, Robô, Horários, Ligações, Grupos, Contatos, Conexão com PIN).
# Supabase de mentira (teste/mock.js), PC e celular, COM e SEM o v78. A aba Conversas tem teste próprio (teste_central.py).
# Uso: python3 teste/teste_zap_pessoal.py
import subprocess, time, sys, os, json
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8797", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=''): (ok if c else falhas).append(n if c or not extra else n + ' :: ' + str(extra))
U = "http://localhost:8797/"
INI = ("window.__ZP = { situacao: 'conectado', numero: '5527997696545', detalhe: '', qr_svg: null, pedido: null, motor_chave_em: new Date().toISOString(),"
       " motor_visto: new Date().toISOString(), respostas_dia: 0, respostas_data: null, motor_info: { versao: '1.4' }, alertas: {}, atualizado_em: new Date().toISOString() };"
       "window.__DB.config.zapPessoal = {};")
def cfg(pg): return pg.evaluate("window.__DB.config.zapPessoal || {}")
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, vp in (("pc", {"width": 1400, "height": 950}), ("celular", {"width": 390, "height": 800})):
      for v78 in (True, False):
        ctx = b.new_context(viewport=vp); pg = ctx.new_page()
        pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
        pg.on("dialog", lambda d: d.accept())
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
        pg.add_init_script(INI + ("" if v78 else "window.__ZP_V78 = false;"))
        T = lambda n: "[" + nome + "/" + ("v78" if v78 else "sem v78") + "] " + n
        aba = lambda n: (pg.click(".ce-tab:has-text('%s')" % n), pg.wait_for_timeout(600))
        pg.goto(U + "#/central"); pg.wait_for_timeout(2500)
        # Robô: chaves
        aba("Robô")
        pg.click(".ce-lin:has-text('Ligar o robô do meu número') .ce-sw"); pg.wait_for_timeout(700)
        chk(T("ligar o robô grava"), cfg(pg).get("ligado") is True, cfg(pg))
        pg.click(".ce-lin:has-text('Deixar o robô responder') .ce-sw"); pg.wait_for_timeout(700)
        chk(T("deixar responder grava"), cfg(pg).get("responder") is True)
        # Grupos
        aba("Grupos")
        pg.fill(".ce-novo", "Clientes"); pg.click("button:has-text('Criar grupo')"); pg.wait_for_timeout(800)
        chk(T("grupo criado"), pg.input_value(".ce-gr-nome") == "Clientes", pg.input_value(".ce-gr-nome") if pg.locator(".ce-gr-nome").count() else "sem campo")
        pg.click(".ce-gr .ce-lin:has-text('todos os clientes') .ce-sw"); pg.wait_for_timeout(600)
        chk(T("clientes do cadastro entram no grupo"), (cfg(pg).get("grupos") or [{}])[0].get("clientes") is True)
        ta = pg.locator(".ce-gr textarea").nth(0)
        ta.fill("27 93333-4444, 27955556666"); ta.blur(); pg.wait_for_timeout(700)
        chk(T("números gravados com 55"), (cfg(pg)["grupos"][0].get("numeros") or []) == ["5527933334444", "5527955556666"], cfg(pg)["grupos"][0].get("numeros"))
        ta.fill("27 3333"); ta.blur(); pg.wait_for_timeout(500)
        chk(T("número curto é recusado com aviso escrito"), "inválido" in pg.inner_text(".tela").lower())
        # Regras
        aba("Regras")
        if not v78:
          chk(T("sem v78 as regras ficam travadas com aviso"), pg.locator("fieldset[disabled]").count() >= 1 and "v78" in pg.inner_text(".tela"), pg.inner_text(".tela")[:200])
        else:
          pg.locator("button:has-text('+ ')").first.click(); pg.wait_for_timeout(800)
          regras = cfg(pg).get("regras") or []
          chk(T("modelo de regra cria uma regra"), len(regras) == 1, regras)
          pg.locator("button:has-text('+ ')").nth(1).click(); pg.wait_for_timeout(800)
          chk(T("segunda regra criada"), len(cfg(pg).get("regras") or []) == 2)
          pg.locator("button:has-text('Descer')").first.click(); pg.wait_for_timeout(700)
          r2 = cfg(pg)["regras"]; chk(T("descer troca a ordem"), r2[0]["id"] == regras[0]["id"] and False or r2[1]["id"] == regras[0]["id"], [x.get("nome") for x in r2])
          pg.locator("button:has-text('Editar')").first.click(); pg.wait_for_timeout(500)
          pg.locator("button:has-text('Duplicar')").first.click(); pg.wait_for_timeout(700)
          chk(T("duplicar cria cópia"), len(cfg(pg)["regras"]) == 3 and "(cópia)" in cfg(pg)["regras"][-1]["nome"] or "(cópia)" in json.dumps(cfg(pg)["regras"]), [x["nome"] for x in cfg(pg)["regras"]])
          pg.locator("button:has-text('Apagar regra')").first.click(); pg.wait_for_timeout(600)
          pg.locator(".modal button:has-text('Apagar regra'), [role=dialog] button:has-text('Apagar regra')").last.click(); pg.wait_for_timeout(800)
          chk(T("apagar tira a regra"), len(cfg(pg)["regras"]) == 2, len(cfg(pg)["regras"]))
        # Horários e a chave de expediente (fica no Robô)
        aba("Horários"); chk(T("aba Horários abre"), "expediente" in pg.inner_text(".tela").lower())
        aba("Robô")
        pg.click(".ce-lin:has-text('Responder só fora do expediente') .ce-sw"); pg.wait_for_timeout(600)
        chk(T("só fora do expediente grava"), "so_fora_horario" in cfg(pg))
        # Ligações
        aba("Ligações")
        pg.click(".ce-lin:has-text('Responder ligação perdida') .ce-sw"); pg.wait_for_timeout(700)
        chk(T("ligação perdida grava"), (cfg(pg).get("ligacao") or {}).get("responder") is not None, cfg(pg).get("ligacao"))
        # Contatos
        aba("Contatos")
        chk(T("aba Contatos abre"), "Contatos" in pg.inner_text(".tela"))
        # Lidas
        aba("Lidas")
        t = pg.inner_text(".tela")
        chk(T("Lidas abre" + ("" if v78 else " e avisa do SQL")), v78 or "v78" in t or "atualização" in t.lower(), t[:200])
        # Conexão e PIN
        aba("Conexão")
        chk(T("conexão mostra o número"), "93" in pg.inner_text(".tela") or "97696545" in pg.inner_text(".tela").replace("-", "").replace(" ", ""))
        if v78:
          pg.click("button:has-text('Gerar nova chave')"); pg.wait_for_timeout(500)
          chk(T("sem PIN pede para criar"), pg.locator("[role=dialog]:has-text('Criar o PIN')").count() == 1)
          pg.fill("[role=dialog] input", "12"); pg.click("[role=dialog] button:has-text('Confirmar')"); pg.wait_for_timeout(400)
          chk(T("PIN curto é recusado"), "4 a 6" in pg.inner_text("[role=dialog]"))
          pg.fill("[role=dialog] input", "1234"); pg.click("[role=dialog] button:has-text('Confirmar')"); pg.wait_for_timeout(700)
          chk(T("PIN criado"), pg.locator("[role=dialog]").count() == 0)
          pg.click("button:has-text('Gerar nova chave')"); pg.wait_for_timeout(500)
          # Enter + clique no mesmo instante mandam UMA tentativa só (regressão da revisão)
          pg.fill("[role=dialog] input", "0000")
          pg.evaluate("""() => { const i = document.querySelector('[role=dialog] input'); i.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}));
            [...document.querySelectorAll('[role=dialog] button')].find(b => b.textContent.trim() === 'Confirmar').click(); }""")
          pg.wait_for_timeout(700)
          chk(T("Enter + Confirmar mandam uma tentativa só"), pg.evaluate("window.__ZP_PIN.erros") == 1, pg.evaluate("window.__ZP_PIN.erros"))
          for _ in range(2):
            pg.fill("[role=dialog] input", "0000"); pg.click("[role=dialog] button:has-text('Confirmar')"); pg.wait_for_timeout(500)
          chk(T("PIN errado mostra erro"), pg.inner_text(".ce-pin-erro").strip() != "")
          pg.click("[role=dialog] button:has-text('Cancelar')"); pg.wait_for_timeout(300)
          pg.click("button:has-text('Alterar PIN')"); pg.wait_for_timeout(400)
          chk(T("alterar PIN abre"), pg.locator("[role=dialog]:has-text('Alterar o PIN')").count() == 1)
        else:
          pg.click("button:has-text('Gerar nova chave')"); pg.wait_for_timeout(900)
          chk(T("sem v78 gera chave sem PIN"), "dtp_" in pg.inner_text(".tela") or pg.locator(".ce-mono").count() == 1)
        ctx.close()
    b.close()
finally:
  srv.terminate()
print("OK:", len(ok), "FALHAS:", len(falhas))
for f in falhas: print(" X", f)
for e in erros[:5]: print(" !", e)
sys.exit(1 if falhas or erros else 0)
