# Agenda no Painel (pedido do Danilo, 02/12/2026): calendário do mês todo, dias com agenda destacados (com o n.º de serviços
# escrito), clicar no dia abre a agenda dele, "Abrir este dia" vai para a tela da agenda naquele dia. Supabase de mentira.
# Uso: python3 teste/teste_agenda_painel.py
import subprocess, sys, os, time, datetime
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8795", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra)[:500])
U = "http://localhost:8795/"
hoje = datetime.date.today(); iso = lambda d: d.isoformat()
d2 = hoje + datetime.timedelta(days=2); d9 = hoje.replace(day=1) + datetime.timedelta(days=27)
mk = lambda i, d, h, sit, nome: "{ id: '%s', data: '%s', hora: '%s', situacao: '%s', cliente: { nome: '%s' }, veiculo: { placa: 'ABC1D23' }, servico: 'Serviço %s', remarcacoes: 0, mensagens: {} }" % (i, d, h, sit, nome, i)
DADOS = "window.__DB.agendamentos = [%s];" % ",".join([mk("a1", iso(hoje), "08:00:00", "chegou", "Gleidson"), mk("a2", iso(hoje), "10:30:00", "confirmado", "Marbrasa"), mk("a3", iso(hoje), "13:30:00", "agendado", "Cliente Teste"),
    mk("a4", iso(d2), "09:00:00", "agendado", "Luan"), mk("a5", iso(d9), "09:00:00", "agendado", "Tiago"), mk("a6", iso(d2), "11:00:00", "cancelado", "Cancelado")])
PREP = "(()=>{const t=setInterval(()=>{if(window.__DB){clearInterval(t);" + DADOS + "window.__DB.config.painel=[{k:'agenda',tam:12}];Object.assign(window.__DB.config,{painelV5:true,painelV6:true,painelV7:true,painelV8:true,painelV9:true,painelV10:true,painelV11:true});}},1)})();"
with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, w in [("pc", 1366), ("cel", 390)]:
        T = lambda t: "[" + nome + "] " + t
        pg = b.new_context(viewport={"width": w, "height": 900}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(PREP)
        pg.goto(U + "#/painel"); pg.wait_for_timeout(2800)
        J = ".j-agenda"
        txt = pg.inner_text(J)
        chk(T("mês inteiro: 7 colunas e as semanas completas"), pg.evaluate("document.querySelector('.agm-grade').children.length") % 7 == 0 and pg.locator(J + " .agm-d:not(.fora)").count() >= 28, pg.locator(J + " .agm-d").count())
        chk(T("dias com agenda destacados (hoje e +2 dias, e o dia 28; o cancelado não conta)"), pg.locator(J + " .agm-d.com").count() >= 2, pg.locator(J + " .agm-d.com").count())
        chk(T("destaque escrito: número de serviços e legenda"), w < 700 or ("Dia com agenda" in txt and "3 serv." in txt), txt[:200])
        chk(T("hoje abre com a agenda do dia: 3 serviços, situação escrita"), "3 serviço(s)" in txt and "Confirmado" in txt and "Agendado" in txt and "Chegou" in txt, txt[:600])
        chk(T("placa aparece na lista (PC)"), w < 700 or pg.locator(J + " .agm-it .placa").count() == 3)
        pg.click(J + " .agm-d.com:not(.hoje):not(.fora)"); pg.wait_for_timeout(300)
        t2 = pg.inner_text(J + " .agm-dia")
        chk(T("clicar noutro dia com agenda mostra o serviço dele"), "1 serviço(s)" in t2 and ("Luan" in t2 or "Tiago" in t2), t2[:300])
        mes0 = pg.inner_text(J + " .agm-topo b"); pg.click(J + " .agm-nav[aria-label='Próximo mês']"); pg.wait_for_timeout(700)
        chk(T("próximo mês troca o calendário"), pg.inner_text(J + " .agm-topo b") != mes0, mes0)
        pg.click(J + " .agm-hj"); pg.wait_for_timeout(500)
        chk(T("Hoje volta ao mês e ao dia de hoje"), "3 serviço(s)" in pg.inner_text(J + " .agm-dia"))
        pg.click(J + " .agm-it:has-text('Marbrasa')"); pg.wait_for_timeout(500)
        chk(T("clicar no serviço abre o agendamento"), pg.locator(".modal").count() >= 1)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
        if pg.locator(".modal").count(): pg.click(".modal .modal-x, .modal button:has-text('Fechar')") if pg.locator(".modal button:has-text('Fechar')").count() else None
        pg.goto(U + "#/painel"); pg.wait_for_timeout(2000)
        pg.click(J + " .agm-dia .btn-link:has-text('Abrir este dia')"); pg.wait_for_timeout(600)
        chk(T("Abrir este dia vai para a agenda naquele dia"), "#/agenda?d=" + iso(hoje) in pg.url, pg.url)
        pg.goto(U + "#/painel"); pg.wait_for_timeout(2000)
        chk(T("agenda com fundo e borda de card (não fica sem fundo)"), pg.evaluate("(() => { const s = getComputedStyle(document.querySelector('.j-agenda')); return s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.borderTopWidth === '1px' })()"))
        h = pg.evaluate("document.querySelector('.j-agenda').getBoundingClientRect().height")
        chk(T("altura padrão do Painel (420 PC / 460 celular)"), round(h) == (420 if nome == "pc" else 460), h)
        chk(T("conteúdo cabe na janela sem estourar"), pg.evaluate("(() => { const j = document.querySelector('.j-agenda'); const b = j.getBoundingClientRect(); return [...j.querySelectorAll('.agm-grade,.agm-leg,.agm-topo')].every(e => e.getBoundingClientRect().bottom <= b.bottom + 1) })()"))
        pg.screenshot(path="/tmp/agm_" + nome + ".png", full_page=False); pg.locator(".j-agenda").screenshot(path="/tmp/agmj_" + nome + ".png")
        pg.context.close()
    b.close()
srv.terminate()
print(len(ok), "ok,", len(falhas), "falhas,", len(erros), "erros JS")
for f in falhas: print("  X", f)
for e in erros[:5]: print("  JS", e)
sys.exit(1 if falhas or erros else 0)
