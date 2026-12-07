# Tela Sistema › WhatsApp › Meu número (linha pessoal do WhatsApp, v72), com Supabase de mentira (teste/mock.js).
# Confere o que mais importa para o Danilo: os grupos de contatos que ele cria e marca, as chaves de ligar/responder,
# o horário, o pareamento por QR Code, a chave do robô — e que as mensagens dele NÃO são buscadas do servidor
# enquanto o quadro estiver fechado (a conversa do número pessoal não fica à vista de quem passa na recepção).
# Uso: python3 teste/teste_zap_pessoal.py   (precisa de: pip install playwright && playwright install chromium)
import subprocess, time, sys, os, json
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, "teste", "telas"); os.makedirs(SAIDA, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8797", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=''): (ok if c else falhas).append(n if c or not extra else n + ' :: ' + str(extra))
U = "http://localhost:8797/"

RESUMO = {"guardadas": 3, "hoje": 2, "no_expediente": False, "no_silencio": False,
  "conversas": [
    {"chave_tel": "2793334444", "telefone": "5527933334444", "nome": "Cliente Novo", "grupo": "Clientes",
     "ultima": "2026-12-02T23:40:00Z", "texto": "meu carro está falhando", "de_mim": False, "quantas": 2, "respondida_em": None},
    {"chave_tel": "2795556666", "telefone": "5527955556666", "nome": "Rolemar", "grupo": "Fornecedores",
     "ultima": "2026-12-02T20:10:00Z", "texto": "segue o pedido", "de_mim": True, "quantas": 1, "respondida_em": "2026-12-02T20:10:00Z"}],
  "fila": [{"id": 1, "telefone": "5527933334444", "situacao": "enviada", "texto": "Assistente do Danilo…", "erro": None, "em": "2026-12-02T23:41:00Z"}],
  "sem_resposta": [{"chave_tel": "2793334444", "telefone": "5527933334444", "nome": "Cliente Novo", "ultima": "2026-12-02T23:40:00Z"}]}
MSGS = {"5527933334444": [
  {"id": 1, "texto": "meu carro está falhando", "tipo": "texto", "de_mim": False, "em": "2026-12-02T23:40:00Z", "nome": "Cliente Novo", "grupo_nome": "Clientes", "resposta_fila_id": 1},
  {"id": 2, "texto": "Assistente do Danilo: ele responde no próximo expediente.", "tipo": "texto", "de_mim": True, "em": "2026-12-02T23:41:00Z", "nome": "", "grupo_nome": "Clientes", "resposta_fila_id": None}]}

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    for nome, vp in (("pc", {"width": 1400, "height": 950}), ("celular", {"width": 390, "height": 800})):
      ctx = b.new_context(viewport=vp); pg = ctx.new_page()
      pg.on("pageerror", lambda e: erros.append("PAGEERR " + str(e)))
      pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
      pg.add_init_script("window.__ZP = { situacao: 'desligado', numero: '', detalhe: '', qr_svg: null, pedido: null,"
                         " motor_chave_em: null, motor_visto: new Date().toISOString(), respostas_dia: 0, respostas_data: null,"
                         " motor_info: { versao: '1.0', aparelho: 'Tablet da oficina', recebidas: 12, guardadas: 3, fora_do_filtro: 9, enviadas: 1 },"
                         " alertas: {}, atualizado_em: new Date().toISOString() };"
                         "window.__ZP_RESUMO = " + json.dumps(RESUMO) + "; window.__ZP_MSGS = " + json.dumps(MSGS) + ";")
      T = lambda n: "[" + nome + "] " + n
      pg.goto(U + "#/meu-numero"); pg.wait_for_timeout(2500)
      texto = lambda: pg.inner_text(".tela")

      chk(T("a tela abre pela aba Meu número"), "Meu número no robô" in texto(), texto()[:120])
      chk(T("avisa do risco de bloqueio do número dele"), "pode bloquear um número" in texto())
      chk(T("promete que contato fora dos grupos não é guardado"), "não é guardado" in texto())
      chk(T("começa com o robô desligado"), "Robô desligado" in texto())
      chk(T("sem grupo criado, avisa que ninguém é lido"), "o robô não lê ninguém" in texto())
      # o quadro das mensagens começa FECHADO e nada é buscado do servidor
      chk(T("mensagens não são buscadas com o quadro fechado"), pg.evaluate("window.__ZP_LEU || 0") == 0,
          pg.evaluate("window.__ZP_LEU || 0"))
      pg.screenshot(path=SAIDA + "/zap-pessoal-1-inicio-" + nome + ".png", full_page=True)

      # 1. ligar o robô
      pg.click(".zp-chave:has-text('Ligar o robô do meu número') input"); pg.wait_for_timeout(600)
      chk(T("ligou o robô e gravou na configuração"),
          pg.evaluate("JSON.parse(JSON.stringify(window.__DB ? window.__DB.config : {})).zapPessoal.ligado") is True)
      chk(T("ligado sem grupo: avisa que nada é guardado"), "nenhum grupo marcado para ler" in texto(), texto()[:400])

      # 2. criar o grupo de contatos
      pg.fill(".zp-novo .inp", "Clientes"); pg.click("button:has-text('+ Criar grupo')"); pg.wait_for_timeout(700)
      chk(T("grupo criado aparece na tela"), pg.input_value(".zp-nome") == "Clientes", pg.input_value(".zp-nome"))
      g = pg.evaluate("window.__DB.config.zapPessoal.grupos[0]")
      chk(T("grupo novo nasce lendo e sem responder"), g["ler"] is True and g["responder"] is False, g)
      pg.click(".zp-grupo .zp-chave:has-text('todos os clientes do sistema') input"); pg.wait_for_timeout(600)
      chk(T("marcou os clientes do cadastro"), pg.evaluate("window.__DB.config.zapPessoal.grupos[0].clientes") is True)
      pg.fill(".zp-grupo textarea >> nth=0", "27 93333-4444, 27955556666"); pg.locator(".zp-grupo textarea >> nth=0").blur(); pg.wait_for_timeout(600)
      chk(T("números do grupo gravados com 55 na frente, escritos de qualquer jeito"),
          pg.evaluate("window.__DB.config.zapPessoal.grupos[0].numeros") == ["5527933334444", "5527955556666"],
          pg.evaluate("window.__DB.config.zapPessoal.grupos[0].numeros"))
      chk(T("o campo mostra os números formatados"), "(27) 93333-4444" in pg.input_value(".zp-grupo textarea >> nth=0"),
          pg.input_value(".zp-grupo textarea >> nth=0"))
      pg.fill(".zp-grupo textarea >> nth=0", "27 3333"); pg.locator(".zp-grupo textarea >> nth=0").blur(); pg.wait_for_timeout(500)
      chk(T("número inválido é recusado com aviso"), "Número inválido" in texto(), texto()[:300])

      # 3. deixar responder (a resposta gravada só abre com o grupo marcado para responder)
      chk(T("resposta gravada fica travada enquanto o grupo não responde"),
          pg.locator(".zp-grupo textarea >> nth=1").is_disabled())
      pg.click(".zp-chave:has-text('Deixar o robô responder') input"); pg.wait_for_timeout(500)
      pg.click(".zp-grupo .zp-chave:has-text('O robô responde') input"); pg.wait_for_timeout(600)
      chk(T("resposta gravada liberada"), not pg.locator(".zp-grupo textarea >> nth=1").is_disabled())
      pg.fill(".zp-grupo textarea >> nth=1", "Sou o assistente do Danilo."); pg.locator(".zp-grupo textarea >> nth=1").blur(); pg.wait_for_timeout(600)
      chk(T("resposta gravada do grupo salva"),
          pg.evaluate("window.__DB.config.zapPessoal.grupos[0].resposta") == "Sou o assistente do Danilo.")
      chk(T("resumo diz que responde fora do expediente"), "fora do expediente" in texto())
      pg.screenshot(path=SAIDA + "/zap-pessoal-2-grupos-" + nome + ".png", full_page=True)

      # 4. horário: tirar o sábado
      pg.click(".zp-dias label:has-text('sáb') input"); pg.wait_for_timeout(600)
      chk(T("tirou o sábado do expediente"), 6 not in pg.evaluate("window.__DB.config.zapPessoal.horario.dias"),
          pg.evaluate("window.__DB.config.zapPessoal.horario.dias"))

      # 4b. pausa do almoço (v73): a oficina fecha 11h-13h, então nesse horário o robô responde
      chk(T("a tela tem os dois campos da pausa do almoço"), pg.locator(".zp-pausa .inp-hora").count() == 2)
      chk(T("explica que na pausa ele responde"), "fora do expediente" in pg.inner_text(".card:has(.zp-pausa)"))
      pg.locator(".zp-pausa .inp-hora >> nth=0").fill("11:00"); pg.wait_for_timeout(500)
      pg.locator(".zp-pausa .inp-hora >> nth=1").fill("13:00"); pg.wait_for_timeout(600)
      pausa = pg.evaluate("window.__DB.config.zapPessoal.horario.pausa")
      chk(T("a pausa do almoço fica gravada"), pausa and pausa.get("de") == "11:00" and pausa.get("ate") == "13:00", pausa)
      chk(T("aparece o botão de tirar a pausa"), pg.locator("button:has-text('Tirar a pausa')").count() == 1)
      pg.click("button:has-text('Tirar a pausa')"); pg.wait_for_timeout(600)
      chk(T("tirar a pausa volta ao expediente de uma faixa só"),
          pg.evaluate("window.__DB.config.zapPessoal.horario.pausa") is None)
      # pausa invertida fica gravada mas não vale: a tela tem de dizer isso por escrito
      pg.locator(".zp-pausa .inp-hora >> nth=0").fill("13:00"); pg.wait_for_timeout(500)
      pg.locator(".zp-pausa .inp-hora >> nth=1").fill("11:00"); pg.wait_for_timeout(600)
      chk(T("pausa invertida ganha aviso escrito"), "não vale" in pg.inner_text(".card:has(.zp-pausa)"))
      pg.locator(".zp-pausa .inp-hora >> nth=0").fill("11:00"); pg.wait_for_timeout(500)
      pg.locator(".zp-pausa .inp-hora >> nth=1").fill("13:00"); pg.wait_for_timeout(600)
      chk(T("pausa corrigida tira o aviso"), "não vale" not in pg.inner_text(".card:has(.zp-pausa)"))

      # 4c. ligações não atendidas (v74): tudo configurável no quadro 3
      chk(T("o quadro de ligações existe"), pg.locator(".zp-ligacoes h3").inner_text().startswith("3. Ligações"))
      chk(T("a chave de ligação começa ligada"), pg.locator(".zp-ligacoes .zp-chave input >> nth=0").is_checked())
      pg.select_option(".zp-ligacoes select", "fora"); pg.wait_for_timeout(600)
      chk(T("'só fora do expediente' da ligação grava"),
          pg.evaluate("window.__DB.config.zapPessoal.ligacao.so_fora_horario") is True)
      pg.select_option(".zp-ligacoes select", "sempre"); pg.wait_for_timeout(600)
      pg.fill(".zp-ligacoes .inp-num", "5"); pg.locator(".zp-ligacoes .inp-num").blur(); pg.wait_for_timeout(600)
      chk(T("os minutos da recusada gravam"),
          pg.evaluate("window.__DB.config.zapPessoal.ligacao.recusada_min") == 5)
      chk(T("o texto padrão aparece acinzentado"),
          "não conseguiu atender" in (pg.locator(".zp-ligtexto textarea").get_attribute("placeholder") or ""))
      pg.fill(".zp-ligtexto textarea", "Oi! Vi sua ligação, me diga o assunto.")
      pg.locator(".zp-ligtexto textarea").blur(); pg.wait_for_timeout(600)
      chk(T("o texto da ligação grava"),
          pg.evaluate("window.__DB.config.zapPessoal.ligacao.texto") == "Oi! Vi sua ligação, me diga o assunto.")
      pg.click(".zp-ligacoes .zp-chave input >> nth=0"); pg.wait_for_timeout(600)
      chk(T("desligar a ligação grava e trava os campos"),
          pg.evaluate("window.__DB.config.zapPessoal.ligacao.responder") is False
          and pg.locator(".zp-ligacoes select").is_disabled())
      pg.click(".zp-ligacoes .zp-chave input >> nth=0"); pg.wait_for_timeout(600)

      # 4b. contatos (v76): agenda, clientes e quem escreveu, uma linha por pessoa, com grupo e "responde ou não"
      pg.evaluate("window.__ZP_CONTATOS = [ {chave:'2791111222', telefone:'5527911112222', nome:'Maria Souza', origem:'agenda', grupo_id:null, resposta:'padrao'},"
                  " {chave:'2792222333', telefone:'5527922223333', nome:'Pedro Peças', origem:'agenda', grupo_id:null, resposta:'padrao'},"
                  " {chave:'2793333444', telefone:'5527933334444', nome:'Cliente Novo', origem:'cliente', grupo_id:null, resposta:'padrao'} ]")
      pg.select_option("select[aria-label='Mostrar só um grupo']", "-"); pg.wait_for_timeout(300)   # troca o filtro para reler
      pg.select_option("select[aria-label='Mostrar só um grupo']", ""); pg.wait_for_timeout(700)
      chk(T("contatos: lista aparece com os 3"), pg.locator(".zp-ct-lin:not(.zp-ct-cab)").count() == 3, pg.locator(".zp-ct-lin:not(.zp-ct-cab)").count())
      chk(T("contatos: origem escrita por extenso"), "Agenda" in texto() and "Cliente" in texto())
      chk(T("contatos: avisa que a agenda inteira fica guardada"), "toda a sua agenda" in texto())
      chk(T("contatos: a agenda começa desligada"), not pg.is_checked(".zp-contatos .zp-chave input"))
      pg.click(".zp-contatos .zp-chave input"); pg.wait_for_timeout(600)
      chk(T("contatos: ligar a agenda grava na configuração"), pg.evaluate("window.__DB.config.zapPessoal.sincronizar_contatos") is True)
      chk(T("contatos: gravar a agenda não perde os grupos"), len(pg.evaluate("window.__DB.config.zapPessoal.grupos")) == 1)
      # "resposta" travada enquanto a pessoa não está em grupo
      chk(T("contatos: sem grupo, a resposta do robô fica travada"), pg.locator(".zp-ct-lin >> nth=1 >> select >> nth=1").is_disabled())
      pg.select_option(".zp-ct-lin >> nth=1 >> select >> nth=0", index=1); pg.wait_for_timeout(600)
      gid = pg.evaluate("window.__DB.config.zapPessoal.grupos[0].id")
      chk(T("contatos: pôr a Maria no grupo grava grupo e número"),
          pg.evaluate("window.__ZP_SALVOS[0]") == ["5527911112222", "Maria Souza", gid, "padrao"], pg.evaluate("window.__ZP_SALVOS"))
      pg.select_option(".zp-ct-lin >> nth=1 >> select >> nth=1", "nunca"); pg.wait_for_timeout(600)
      chk(T("contatos: marcar 'nunca responde'"), pg.evaluate("window.__ZP_SALVOS[1]") == ["5527911112222", "Maria Souza", gid, "nunca"], pg.evaluate("window.__ZP_SALVOS"))
      pg.select_option("select[aria-label='Mostrar só um grupo']", "-"); pg.wait_for_timeout(600)
      chk(T("contatos: filtro 'Sem grupo' esconde a Maria"), pg.locator(".zp-ct-lin:not(.zp-ct-cab)").count() == 2 and "Maria Souza" not in pg.inner_text(".zp-ct-lista"))
      pg.select_option("select[aria-label='Mostrar só um grupo']", ""); pg.wait_for_timeout(400)
      pg.fill("input[aria-label='Buscar contato']", "pedro"); pg.wait_for_timeout(900)
      chk(T("contatos: busca por nome"), pg.locator(".zp-ct-lin:not(.zp-ct-cab)").count() == 1 and "Pedro" in pg.inner_text(".zp-ct-lista"))
      pg.fill("input[aria-label='Buscar contato']", ""); pg.wait_for_timeout(700)
      pg.fill("input[aria-label='Nome do contato novo']", "Joao"); pg.fill("input[aria-label='Número do contato novo']", "27 99999")
      pg.click("button:has-text('+ Adicionar contato')"); pg.wait_for_timeout(500)
      chk(T("contatos: número curto é recusado"), "Número inválido" in texto())
      pg.fill("input[aria-label='Número do contato novo']", "27 95555-0000"); pg.click("button:has-text('+ Adicionar contato')"); pg.wait_for_timeout(800)
      chk(T("contatos: adicionar entra no primeiro grupo"), "Joao" in pg.inner_text(".zp-ct-lista"))
      pg.screenshot(path=SAIDA + "/zap-pessoal-6-contatos-" + nome + ".png", full_page=True)
      cab = pg.evaluate("document.querySelector('.zp-ct-lin:not(.zp-ct-cab)').getBoundingClientRect().height")
      if nome == "pc": chk(T("contatos: uma linha por pessoa no PC (altura baixa)"), cab < 70, cab)
      pg.once("dialog", lambda d: d.accept())
      pg.click("button:has-text('Apagar a agenda importada')"); pg.wait_for_timeout(500)
      if pg.locator("button:has-text('Apagar agenda')").count(): pg.click("button:has-text('Apagar agenda')"); pg.wait_for_timeout(700)
      chk(T("contatos: apagar a agenda tira só quem não foi classificado"),
          "Pedro Peças" not in pg.inner_text(".zp-ct-lista") and "Maria Souza" in pg.inner_text(".zp-ct-lista"), pg.inner_text(".zp-ct-lista")[:200])
      pg.add_init_script("window.__ZP_V76 = false"); pg.reload(); pg.wait_for_timeout(2000)
      chk(T("contatos: sem o v76 avisa para rodar o SQL"), "supabase/v76.sql" in texto())

      # 5. chave do robô e comando de instalação
      pg.click("button:has-text('Gerar chave do robô')"); pg.wait_for_timeout(700)
      chk(T("a chave do robô aparece uma vez, para copiar"), "aparece só agora" in texto())
      chk(T("a chave é a da linha pessoal (dtp_)"), "dtp_" in pg.input_value(".chave-motor .inp"))
      pg.click("button:has-text('Pronto, já colei')"); pg.wait_for_timeout(300)
      pg.click(".motor-instalar summary"); pg.wait_for_timeout(300)
      chk(T("o comando de instalação é o da linha pessoal"), "instalar_pessoal.sh" in pg.input_value(".motor-instalar .inp"),
          pg.input_value(".motor-instalar .inp"))
      chk(T("explica como ver e parar só este robô"), "parar_pessoal.sh" in pg.inner_text(".motor-instalar"))

      # 6. vincular o número: pedido ao robô e QR Code na tela
      pg.click("button:has-text('Vincular o meu número')"); pg.wait_for_timeout(900)
      chk(T("pediu o pareamento ao robô do tablet"), pg.evaluate("window.__ZP_PEDIDOS") == ["parear"],
          pg.evaluate("window.__ZP_PEDIDOS"))
      chk(T("o QR Code aparece na tela"), pg.locator("img.qr-pareamento").count() == 1, texto()[:400])
      chk(T("manda ler no celular dele, em Aparelhos conectados"), "Aparelhos conectados" in texto())
      pg.screenshot(path=SAIDA + "/zap-pessoal-3-qr-" + nome + ".png", full_page=True)

      # 7. mensagens: só são buscadas depois de abrir
      pg.evaluate("window.__ZP.situacao = 'conectado'; window.__ZP.numero = '5527997696545'")
      pg.click("button:has-text('Mostrar as mensagens')"); pg.wait_for_timeout(900)
      chk(T("ao abrir, busca as conversas"), pg.evaluate("window.__ZP_LEU || 0") >= 1)
      chk(T("mostra a conversa com o grupo em que o contato caiu"),
          "Cliente Novo" in pg.inner_text(".zp-conversas") and "Clientes" in pg.inner_text(".zp-conversas"))
      chk(T("aponta a conversa sem resposta há mais de 2 h"), "Sem resposta há mais de 2 h" in texto())
      pg.click(".zp-conversas button:has-text('Cliente Novo')"); pg.wait_for_timeout(700)
      chk(T("abre a conversa inteira"), "meu carro está falhando" in pg.inner_text(".zp-conversa"))
      chk(T("marca o que o assistente respondeu"), "o assistente respondeu" in pg.inner_text(".zp-conversa"))
      pg.screenshot(path=SAIDA + "/zap-pessoal-4-mensagens-" + nome + ".png", full_page=True)
      pg.click(".zp-conversa button:has-text('Fechar')"); pg.wait_for_timeout(400)
      pg.click("button:has-text('Esconder as mensagens')"); pg.wait_for_timeout(500)
      antes = pg.evaluate("window.__ZP_LEU")
      pg.wait_for_timeout(1200)
      chk(T("fechado de novo, para de buscar do servidor"), pg.evaluate("window.__ZP_LEU") == antes)

      # 8. desconectar pede ao robô (com a confirmação do sistema)
      pg.click("button:has-text('Desconectar o meu número')"); pg.wait_for_timeout(500)
      pg.click(".modal button:has-text('Desconectar') >> nth=0"); pg.wait_for_timeout(800)
      chk(T("pediu a desconexão ao robô"), "desconectar" in (pg.evaluate("window.__ZP_PEDIDOS") or []),
          pg.evaluate("window.__ZP_PEDIDOS"))

      # 9. tema escuro: a tela continua legível (o Danilo usa os dois)
      pg.evaluate("document.documentElement.setAttribute('data-tema','escuro')"); pg.wait_for_timeout(400)
      pg.screenshot(path=SAIDA + "/zap-pessoal-5-escuro-" + nome + ".png", full_page=True)
      chk(T("tema escuro não quebra a tela"), "Meu número no robô" in texto())
      ctx.close()
    b.close()
finally:
  srv.terminate()
chk("sem erro de JavaScript na página", not erros, erros)
print("\n".join("OK " + x for x in ok))
print("FALHAS", json.dumps(falhas, ensure_ascii=False))
sys.exit(1 if falhas else 0)
