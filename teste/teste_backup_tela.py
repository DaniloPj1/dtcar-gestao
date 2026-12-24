# Tela Backup: backups automáticos (v106), restaurar a partir de um deles. python3 teste/teste_backup_tela.py [pasta das fotos]
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); FOTOS = sys.argv[1] if len(sys.argv) > 1 else None
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8821", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(3); ok = []; falhas = []; erros = []
def chk(n, c, x=""): (ok if c else falhas).append(n if c else n + " :: " + str(x)[:300])
PREP = """(() => { const B = window.__API_MOCK.backup = window.__API_MOCK.backup || {}; const h = new Date();
 B.automaticos = async () => [{ nome: 'dtcar-backup-2026-12-23.json.gz', em: h.toISOString(), tamanho: 3100000 }, { nome: 'dtcar-backup-2026-12-22.json.gz', em: new Date(h - 864e5).toISOString(), tamanho: 3090000 }];
 B.baixarAutomatico = async () => new Blob([JSON.stringify({ sistema: 'dtcar-gestao', gerado_em: h.toISOString(), gerado_por: 'Backup automático', tabelas: { clientes: [{ id: 'sumiu', nome: 'CLIENTE APAGADO' }] } })]);
 B.restaurar = async (t, l) => { window.__REST = [t, l.length]; return { incluidos: l.length, erros: 0 }; }; })()"""
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, w, h in (("pc", 1366, 768), ("cel", 390, 844)):
      pg = b.new_context(viewport={"width": w, "height": h}).new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
      pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(PREP); pg.goto("http://localhost:8821/#/backup"); pg.wait_for_timeout(1500)
      chk(nome + ": lista os guardados", pg.locator(".bk-auto li").count() == 2, pg.inner_text("body")[:300]); chk(nome + ": sem rolagem lateral", pg.evaluate("document.documentElement.scrollWidth <= innerWidth"))
      if FOTOS: pg.locator(".bk-auto").scroll_into_view_if_needed(); pg.screenshot(path=os.path.join(FOTOS, "backup-" + nome + ".png"))
      pg.click(".bk-auto li >> nth=0 >> button:has-text('Restaurar deste')"); pg.wait_for_timeout(700)
      chk(nome + ": compara antes e mostra o que falta", "1 faltando" in pg.inner_text("#bk-restaurar") and pg.evaluate("window.__REST") is None, pg.inner_text("#bk-restaurar"))
      pg.click("#bk-restaurar .btn-pri"); pg.wait_for_timeout(300); pg.click("[role=dialog] .btn-pri"); pg.wait_for_timeout(500); chk(nome + ": restaura depois de confirmar", pg.evaluate("window.__REST") == ["clientes", 1])
    b.close()
finally: srv.terminate()
print(f"{len(ok)} OK, {len(falhas)} falhas"); [print("FALHOU:", f) for f in falhas]; [print("ERRO:", e) for e in erros[:4]]; sys.exit(1 if falhas or erros else 0)
