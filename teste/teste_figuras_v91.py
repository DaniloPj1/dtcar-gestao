# Fotos dos carros fora da config (supabase/v91.sql, revisão de 19/12/2026 item 2.8): a aba O.S. do PC (js/telas/ordenspc.js)
#  - COM o v91: lê as fotos da tabela veiculo_figuras (api.figuras), a config não precisa trazer a chave figurasVeiculo e a foto nova
#    vai para a tabela (a config não muda);
#  - SEM o v91: continua lendo e gravando em cfg.figurasVeiculo, como antes;
#  - transição: foto que só está na config continua aparecendo com o v91 rodado.
# Uso: python3 teste/teste_figuras_v91.py
import subprocess, sys, time, os, base64
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8771", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c else n + " :: " + str(extra))
U = "http://localhost:8771/#/ordens"
# PNG 1x1 (vermelho) para servir de "foto"
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==")
FOTO_TAB = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=="
FOTO_CFG = FOTO_TAB + "#cfg"
ARQ = "/tmp/dtcar_foto_teste.png"; open(ARQ, "wb").write(PNG)

def abrir(b, init):
  ctx = b.new_context(viewport={"width": 1366, "height": 768}); pg = ctx.new_page()
  pg.on("pageerror", lambda e: erros.append(str(e))); pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
  pg.add_init_script(init); pg.goto(U); pg.wait_for_timeout(2500); return ctx, pg

src_hilux = "(([...document.querySelectorAll('.oc-c')].find(c => c.textContent.includes('01898')) || document).querySelector('.oc-carro img') || {}).src || ''"
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    # 1) SEM o v91: a foto vem da config e a nova grava na config
    ctx, pg = abrir(b, "window.__DB.config.figurasVeiculo = { QXN1E49: '%s' };" % FOTO_CFG)
    chk("sem v91: foto da config aparece no cartão", pg.evaluate(src_hilux) == FOTO_CFG, pg.evaluate(src_hilux)[:60])
    chk("sem v91: tela perguntou à tabela e caiu para a config", pg.evaluate("window.__FIG_LEITURAS || 0") >= 1)
    bt = pg.query_selector(".oc-c:has-text('01896') .oc-addimg")
    chk("sem v91: carro sem figura mostra 'Adicionar foto' ao administrador", bt is not None)
    if bt:
      pg.set_input_files(".oc-c:has-text('01896') .oc-carro.sem input[type=file]", ARQ); pg.wait_for_timeout(1500)
      cfg = pg.evaluate("Object.keys(window.__DB.config.figurasVeiculo || {}).sort().join(',')")
      chk("sem v91: foto nova gravada na config", cfg == "ABC1D23,QXN1E49", cfg)
      chk("sem v91: nada gravado na tabela", pg.evaluate("window.__FIG_GRAVADAS || 0") == 0)
    ctx.close()

    # 2) COM o v91 e a config já sem a chave: tudo vem da tabela
    ctx, pg = abrir(b, "window.__DB.veiculo_figuras = [{ id: 'f1', placa: 'QXN1E49', foto: '%s' }];" % FOTO_TAB)
    chk("com v91: config não traz figurasVeiculo", pg.evaluate("'figurasVeiculo' in window.__DB.config") is False)
    chk("com v91: foto da tabela aparece no cartão", pg.evaluate(src_hilux) == FOTO_TAB, pg.evaluate(src_hilux)[:60])
    antes = pg.evaluate("JSON.stringify(window.__DB.config)")
    bt = pg.query_selector(".oc-c:has-text('01896') .oc-addimg")
    chk("com v91: 'Adicionar foto' continua para o administrador", bt is not None)
    if bt:
      pg.set_input_files(".oc-c:has-text('01896') .oc-carro.sem input[type=file]", ARQ); pg.wait_for_timeout(1500)
      chk("com v91: foto nova gravada na tabela", pg.evaluate("window.__DB.veiculo_figuras.some(x => x.placa === 'ABC1D23')"))
      chk("com v91: config não mudou (nada de foto nela)", pg.evaluate("JSON.stringify(window.__DB.config)") == antes)
      chk("com v91: os dois cartões do carro (01896 e 01897) mostram a foto nova na hora",
          pg.evaluate("[...document.querySelectorAll('.oc-c')].filter(c => c.textContent.includes('01896') || c.textContent.includes('01897')).map(c => !!c.querySelector('.oc-carro img')).join()") == 'true,true')
    # cópia no aparelho: reabrir sem rede para a tabela ainda mostra a foto
    n = pg.evaluate("window.__FIG_LEITURAS || 0")
    pg.click(".oc-kpi:has-text('Em execução')"); pg.wait_for_timeout(500); pg.click(".oc-kpi:has-text('Em aberto')"); pg.wait_for_timeout(500)
    chk("com v91: trocar de aba não baixa as fotos de novo", pg.evaluate("window.__FIG_LEITURAS || 0") == n, pg.evaluate("window.__FIG_LEITURAS"))
    ctx.close()

    # 3) transição: v91 rodado mas a foto ainda só na config (tabela vazia) -> continua aparecendo
    ctx, pg = abrir(b, "window.__DB.veiculo_figuras = []; window.__DB.config.figurasVeiculo = { QXN1E49: '%s' };" % FOTO_CFG)
    chk("transição: tabela vazia cai para a config", pg.evaluate(src_hilux) == FOTO_CFG, pg.evaluate(src_hilux)[:60])
    ctx.close()
    # 4) tabela vence a config para a mesma placa
    ctx, pg = abrir(b, "window.__DB.veiculo_figuras = [{ id: 'f1', placa: 'QXN1E49', foto: '%s' }]; window.__DB.config.figurasVeiculo = { QXN1E49: '%s' };" % (FOTO_TAB, FOTO_CFG))
    chk("transição: a foto da tabela vale por cima da config", pg.evaluate(src_hilux) == FOTO_TAB, pg.evaluate(src_hilux)[:60])
    ctx.close()
    # 5) api.js de verdade (Supabase de mentira): leitura, falta da tabela (sem v91) e o "Salvar" de qualquer ajuste depois do v91
    #    tira as fotos da config e as leva para a tabela sem passar por cima da que já está lá
    FAKE = """
    window.DTCAR_CONFIG = { SUPABASE_URL: "https://falso.supabase.co", SUPABASE_ANON_KEY: "chave-falsa" };
    window.__CHAMADAS = []; window.__SEM_TABELA = false;
    const resp = (t, op, arg, opts) => { window.__CHAMADAS.push({ t, op, arg, opts });
      if (t === 'veiculo_figuras' && op === 'select' && window.__SEM_TABELA) return { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.veiculo_figuras' in the schema cache" } };
      if (t === 'veiculo_figuras' && op === 'select') return { data: [{ placa: 'QXN1E49', foto: 'F1' }], error: null };
      return { data: [], error: null }; };
    const q = (t, op, arg, opts) => { const r = resp(t, op, arg, opts); const o = { eq: () => o, maybeSingle: () => o, order: () => o, then: (a, b) => Promise.resolve(r).then(a, b) }; return o; };
    window.supabase = { createClient: () => ({ from: t => ({ select: a => q(t, 'select', a), upsert: (a, o) => q(t, 'upsert', a, o) }), rpc: () => q('rpc', 'rpc'), storage: { from: () => ({}) },
      auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }) } }) };
    """
    ctx = b.new_context(); pg = ctx.new_page(); pg.on("pageerror", lambda e: erros.append(str(e))); pg.add_init_script(FAKE)
    pg.goto("http://localhost:8771/pagina-em-branco-do-teste"); pg.wait_for_timeout(300)
    r = pg.evaluate("""async () => { const { api } = await import('/js/api.js'); const out = {};
      out.antes = api.temV91();
      // antes de saber do v91, salvar a config não mexe nas fotos
      await api.salvarConfig({ nome: 'X', figurasVeiculo: { AAA0A00: 'velha' } });
      out.cfg0 = JSON.stringify(window.__CHAMADAS.filter(c => c.t === 'config').pop().arg.dados);
      window.__SEM_TABELA = true; out.semTabela = await api.figuras.listar(); out.v91sem = api.temV91();
      window.__SEM_TABELA = false; out.lista = await api.figuras.listar(); out.v91 = api.temV91();
      window.__CHAMADAS = [];
      await api.salvarConfig({ nome: 'X', figurasVeiculo: { AAA0A00: 'velha', QXN1E49: 'F0' } });
      const up = window.__CHAMADAS.find(c => c.t === 'veiculo_figuras' && c.op === 'upsert');
      out.upsert = up && JSON.stringify([up.arg, up.opts]);
      out.cfg = JSON.stringify(window.__CHAMADAS.find(c => c.t === 'config').arg.dados);
      await api.figuras.salvar('BBB1B11', 'F2');
      const sv = window.__CHAMADAS.filter(c => c.t === 'veiculo_figuras' && c.op === 'upsert').pop();
      out.salvar = JSON.stringify([sv.arg.placa, sv.arg.foto, sv.opts]);
      return out; }""")
    chk("api: antes de ler, v91 desconhecido (config salva como veio)", r["antes"] is None and '"figurasVeiculo"' in r["cfg0"], r)
    chk("api: sem a tabela, listar devolve null e temV91 = false", r["semTabela"] is None and r["v91sem"] is False, r)
    chk("api: com a tabela, listar devolve { placa: foto }", r["lista"] == {"QXN1E49": "F1"} and r["v91"] is True, r)
    chk("api: Salvar ajustes com v91 leva as fotos para a tabela sem sobrescrever",
        r["upsert"] == '[[{"placa":"AAA0A00","foto":"velha"},{"placa":"QXN1E49","foto":"F0"}],{"onConflict":"placa","ignoreDuplicates":true}]', r["upsert"])
    chk("api: e a config vai sem figurasVeiculo", r["cfg"] == '{"nome":"X"}', r["cfg"])
    chk("api: salvar foto = upsert pela placa", r["salvar"] == '["BBB1B11","F2",{"onConflict":"placa"}]', r["salvar"])
    ctx.close()
    b.close()
finally:
  srv.terminate()
for e in erros: falhas.append("erro na página: " + e)
print("\n".join("ok  " + x for x in ok)); print("\n".join("FALHOU " + x for x in falhas))
print("%d ok, %d falhas" % (len(ok), len(falhas))); sys.exit(1 if falhas else 0)
