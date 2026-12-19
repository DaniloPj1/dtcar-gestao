# Arquivo de orçamentos (v88) com dados simulados (teste/mock.js): seleção em lote, ficha, arquivo com busca, desarquivar e SQL ainda não rodado.
# PC (1366 px) e celular (393 px) separados. Uso: python3 teste/teste_arquivo_orcamentos.py   (precisa de: pip install playwright && playwright install chromium)
import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.environ.get("SAIDA_TELAS", os.path.join(RAIZ, "teste", "telas")); os.makedirs(SAIDA, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8771", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra))
U = "http://localhost:8771/"
SEMEIA = """(() => { const it = (id, v) => [{ id: 'it' + id, tipo: 'servico', descricao: 'REVISAO', qtd: 1, valor_unit: v, desconto: 0, custo_unit: 0, aprovado: null, posicao: 1 }];
  const o = (id, n, sit, nome, placa, extra) => Object.assign({ id: 'orc' + id, numero: n, situacao: sit, cliente: { nome, telefone: '27999990000' }, veiculo: { placa, marca: 'Fiat', modelo: 'Uno' }, reclamacao: 'pedido ' + nome,
    obs: '', obs_internas: '', desconto: 0, total: 100 * n, custo: 0, validade: '2099-12-31', consultor_nome: 'Danilo', criado_em: '2026-12-01T10:00:00-03:00', atualizado_em: '2026-12-01T10:00:00-03:00', itens: it(id, 100 * n) }, extra || {});
  window.__DB.orcamentos = [o(1, 1, 'elaboracao', 'Ana Elaboracao', 'AAA1A11'), o(2, 2, 'enviado', 'Bruno Enviado', 'BBB2B22'), o(3, 3, 'enviado', 'Carla Vencida', 'CCC3C33', { validade: '2026-01-01' }),
    o(4, 4, 'aprovado', 'Dario Aprovado', 'DDD4D44', { os_numero: 1898, ordem_id: 'o2' }), o(5, 5, 'recusado', 'Eva Recusada', 'EEE5E55', { motivo: 'caro', respondido_em: '2026-12-02T10:00:00-03:00' }),
    o(6, 6, 'arquivado', 'Fabio Arquivado', 'FFF6F66', { situacao_antes: 'enviado', arquivado_em: '2026-12-10T10:00:00-03:00', reclamacao: 'troca de embreagem' })]; window.__ORC_SEQ = 6; })()"""
def vai(pg, rota):
    pg.goto(U + rota); pg.wait_for_timeout(1200)
    pg.evaluate(SEMEIA); pg.goto(U + rota + "?"); pg.wait_for_timeout(300); pg.goto(U + rota); pg.wait_for_timeout(100)
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, vp in (("pc", {"width": 1366, "height": 768}), ("celular", {"width": 393, "height": 852})):
      ctx = b.new_context(viewport=vp); pg = ctx.new_page(); pg.on("pageerror", lambda e: erros.append(str(e)))
      pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
      pg.add_init_script("window.addEventListener('DOMContentLoaded', () => {});")
      pg.goto(U + "#/orcamentos"); pg.wait_for_timeout(1500)
      pg.evaluate(SEMEIA)
      pg.click(".chip-f:has-text('Todos')"); pg.wait_for_timeout(200)
      # recarrega a lista com os dados semeados (sair e voltar da tela)
      pg.goto(U + "#/painel"); pg.wait_for_timeout(500); pg.goto(U + "#/orcamentos"); pg.wait_for_timeout(900)
      t = pg.inner_text("main")
      chk(nome + ": 'Todos' mostra os 5 que não estão arquivados e esconde o arquivado", "ORC-00005" in t and "ORC-00001" in t and "ORC-00006" not in t)
      chk(nome + ": filtro 'Arquivo de orçamentos' escrito por extenso, com a contagem", pg.locator(".chip-f:has-text('Arquivo de orçamentos (1)')").count() == 1)
      chk(nome + ": indicadores do topo não contam o arquivado", "Arquivado" not in pg.inner_text(".orc-kpis"))
      chk(nome + ": caixa de seleção só em quem pode ser arquivado (elaboração, enviado, vencido)", pg.locator(".orc-sel input").count() == 3 and pg.locator(".orc-item:has-text('ORC-00004') .orc-sel input").count() == 0)
      chk(nome + ": 'Arquivar selecionados' começa desligado", pg.is_disabled("#orc-arquivar-sel"))
      pg.screenshot(path=os.path.join(SAIDA, "arquivo-orc-%s-lista.png" % nome))
      pg.check(".orc-item:has-text('ORC-00001') .orc-sel input"); pg.check(".orc-item:has-text('ORC-00003') .orc-sel input"); pg.wait_for_timeout(200)
      chk(nome + ": conta os selecionados", "2 selecionados" in pg.inner_text("#orc-lote-n") and not pg.is_disabled("#orc-arquivar-sel"))
      if nome == "celular":
        chk("celular: sem rolagem para os lados na lista", pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))
        chk("celular: alvo de toque da caixa de seleção tem pelo menos 40 px", pg.evaluate("document.querySelector('.orc-sel').getBoundingClientRect().height") >= 40)
        chk("celular: botão 'Arquivar selecionados' inteiro na tela", pg.evaluate("(() => { const r = document.querySelector('#orc-arquivar-sel').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })()"))
      pg.screenshot(path=os.path.join(SAIDA, "arquivo-orc-%s-selecao.png" % nome))
      pg.click("#orc-arquivar-sel"); pg.wait_for_timeout(300)
      chk(nome + ": pede confirmação antes de arquivar", pg.locator("[role=dialog]:has-text('Arquivar orçamentos')").count() == 1)
      pg.click("[role=dialog] button:has-text('Arquivar')"); pg.wait_for_timeout(900)
      ch = pg.evaluate("window.__ARQ")
      chk(nome + ": arquivou os 2 de uma vez pela função do banco", ch and ch[-1]["acao"] == "arquivar" and sorted(ch[-1]["ids"]) == ["orc1", "orc3"], ch)
      chk(nome + ": saíram da lista e o filtro do arquivo passou a ter 3", "ORC-00001" not in pg.inner_text("main") and pg.locator(".chip-f:has-text('Arquivo de orçamentos (3)')").count() == 1)
      pg.click(".chip-f:has-text('Arquivo de orçamentos')"); pg.wait_for_timeout(300)
      t = pg.inner_text("main")
      chk(nome + ": arquivo lista os 3 com 'Arquivado' escrito e de onde vieram", t.count("Arquivado") >= 3 and "estava: Enviado ao cliente" in t and "estava: Em elaboração" in t)
      chk(nome + ": arquivo não tem caixas de seleção, mas tem Desarquivar", pg.locator(".orc-sel input").count() == 0 and pg.locator("button:has-text('Desarquivar')").count() == 3)
      pg.fill("#busca-orc", "embreagem"); pg.wait_for_timeout(200); chk(nome + ": busca por texto no arquivo", pg.locator(".linha-orc").count() == 1 and "ORC-00006" in pg.inner_text("main"))
      pg.fill("#busca-orc", "CCC3"); pg.wait_for_timeout(200); chk(nome + ": busca por placa no arquivo", pg.locator(".linha-orc").count() == 1 and "ORC-00003" in pg.inner_text("main"))
      pg.fill("#busca-orc", "Ana"); pg.wait_for_timeout(200); chk(nome + ": busca por cliente no arquivo", pg.locator(".linha-orc").count() == 1 and "ORC-00001" in pg.inner_text("main"))
      pg.fill("#busca-orc", "2"); pg.wait_for_timeout(200); chk(nome + ": busca por número no arquivo", pg.locator(".linha-orc").count() == 0)
      pg.fill("#busca-orc", "6"); pg.wait_for_timeout(200); chk(nome + ": busca por número 6 acha o ORC-00006", pg.locator(".linha-orc").count() == 1)
      pg.fill("#busca-orc", ""); pg.wait_for_timeout(200)
      pg.screenshot(path=os.path.join(SAIDA, "arquivo-orc-%s-arquivo.png" % nome))
      # desarquivar pela lista
      pg.click(".orc-item:has-text('ORC-00001') button:has-text('Desarquivar')"); pg.wait_for_timeout(300)
      val = pg.input_value("#orc-desarq-validade")
      chk(nome + ": desarquivar pede a nova validade (padrão dos Ajustes, 10 dias a partir de hoje)", val == pg.evaluate("(() => { const d = new Date(); d.setDate(d.getDate() + 10); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })()"), val)
      pg.screenshot(path=os.path.join(SAIDA, "arquivo-orc-%s-desarquivar.png" % nome))
      pg.click("[role=dialog] button:has-text('Desarquivar')"); pg.wait_for_timeout(900)
      o1 = pg.evaluate("window.__DB.orcamentos.find(o => o.id === 'orc1')")
      chk(nome + ": desarquivado volta para em elaboração com a validade nova", o1["situacao"] == "elaboracao" and o1["validade"] == val)
      # ficha do arquivado: só leitura, com Desarquivar
      pg.goto(U + "#/orcamento/orc6"); pg.wait_for_timeout(1000)
      t = pg.inner_text("main")
      chk(nome + ": ficha do arquivado avisa que está arquivado e de onde veio", "Orçamento arquivado em" in t and "estava: Enviado ao cliente" in t)
      chk(nome + ": ficha do arquivado é só leitura (sem salvar, enviar, recusar, aprovar nem arquivar)", pg.locator("button:has-text('Salvar orçamento')").count() == 0 and pg.locator("button:has-text('Cliente aprovou')").count() == 0
          and pg.locator("#orc-arquivar").count() == 0 and pg.locator("#orc-pedido[disabled]").count() == 1 and pg.locator("#orc-desarquivar").count() == 1)
      chk(nome + ": arquivado continua imprimível (PDF)", pg.locator("button:has-text('PDF / imprimir')").count() == 1)
      pg.screenshot(path=os.path.join(SAIDA, "arquivo-orc-%s-ficha-arquivado.png" % nome))
      # arquivar pela ficha
      pg.goto(U + "#/orcamento/orc2"); pg.wait_for_timeout(1000)
      chk(nome + ": ficha de enviado tem 'Arquivar orçamento'", pg.locator("#orc-arquivar").count() == 1)
      pg.click("#orc-arquivar"); pg.wait_for_timeout(300); pg.click("[role=dialog] button:has-text('Arquivar')"); pg.wait_for_timeout(1000)
      chk(nome + ": arquivar pela ficha deixa o orçamento arquivado e só leitura", pg.evaluate("window.__DB.orcamentos.find(o => o.id === 'orc2').situacao") == "arquivado" and "Orçamento arquivado" in pg.inner_text("main") and pg.locator("#orc-desarquivar").count() == 1)
      # aprovado e recusado não têm Arquivar
      pg.goto(U + "#/orcamento/orc5"); pg.wait_for_timeout(900); chk(nome + ": recusado não tem 'Arquivar orçamento'", pg.locator("#orc-arquivar").count() == 0)
      pg.goto(U + "#/orcamento/orc4"); pg.wait_for_timeout(900); chk(nome + ": aprovado não tem 'Arquivar orçamento'", pg.locator("#orc-arquivar").count() == 0)
      # SQL ainda não rodado: o arquivo fica escondido e o resto da tela segue igual
      pg2 = ctx.new_page(); pg2.on("pageerror", lambda e: erros.append(str(e)))
      pg2.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg2.add_init_script("window.__SEM_V88 = true;")
      pg2.goto(U + "#/orcamentos"); pg2.wait_for_timeout(1200); pg2.evaluate(SEMEIA.replace("'arquivado', 'Fabio", "'elaboracao', 'Fabio"))
      pg2.goto(U + "#/painel"); pg2.wait_for_timeout(400); pg2.goto(U + "#/orcamentos"); pg2.wait_for_timeout(900)
      chk(nome + ": sem o v88 não aparece filtro de arquivo, seleção nem botão", pg2.locator(".chip-f:has-text('Arquivo')").count() == 0 and pg2.locator(".orc-sel").count() == 0 and pg2.locator("#orc-arquivar-sel").count() == 0 and pg2.locator(".linha-orc").count() >= 5)
      pg2.goto(U + "#/orcamento/orc2"); pg2.wait_for_timeout(900); chk(nome + ": sem o v88 a ficha não mostra 'Arquivar orçamento'", pg2.locator("#orc-arquivar").count() == 0 and pg2.locator("button:has-text('Salvar orçamento')").count() == 1)
      pg2.close(); ctx.close()
    b.close()
finally:
  srv.terminate()
print("OK:", len(ok)); [print("  ok  ", n) for n in ok if "-v" in sys.argv]
for n in falhas: print("FALHOU:", n)
for e in erros: print("ERRO DE PÁGINA:", e)
sys.exit(1 if falhas or erros else 0)
