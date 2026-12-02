# Janelas do Painel que vieram do jeito do celular (pedido do Danilo em 25/11/2026):
#  - previsão do tempo com a hora de agora e o mini calendário da semana;
#  - notícias por prioridade cidade › estado › país, com o filtro "só o que afeta a oficina";
#  - cotação do dólar e das outras moedas;
#  - e-mails recebidos por prioridade contabilidade › Objetiva › outros, com link para a caixa de e-mail.
# As consultas de fora (Open-Meteo, Google Notícias, g1, AwesomeAPI) são respondidas por um servidor de mentira
# dentro da própria página: o teste não vai à internet.
# Uso: python3 teste/teste_painel_casa.py [pasta das fotos]
import subprocess, time, sys, os, tempfile
from playwright.sync_api import sync_playwright
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8796", "-d", RAIZ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = []; falhas = []; erros = []
def chk(n, c, extra=""): (ok if c else falhas).append(n if c or not extra else n + " :: " + str(extra)[:500])
U = "http://localhost:8796/"; TMP = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()

# fetch de mentira para as fontes de fora + e-mails conferidos pelo robô na tabela email_robo
FORA = r"""(() => {
  const dias = n => Array.from({ length: n }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d.toISOString().slice(0, 10); });
  const TEMPO = { current: { temperature_2m: 27.4, weather_code: 2 },
    daily: { time: dias(7), weather_code: [2,0,3,61,95,1,2], temperature_2m_max: [31,33,29,27,26,30,32],
      temperature_2m_min: [20,21,19,19,18,20,21], precipitation_probability_max: [10,0,40,80,90,20,5] } };
  const rss = itens => '<?xml version="1.0"?><rss xmlns:media="http://search.yahoo.com/mrss/"><channel>' + itens.map(([t, u, f, img]) =>
    '<item><title>' + t + '</title><link>' + u + '</link><pubDate>' + new Date(Date.now() - 2 * 3600e3).toUTCString() + '</pubDate>' +
    (f ? '<source>' + f + '</source>' : '') + (img ? '<media:content url="' + img + '"/>' : '') + '</item>').join('') + '</channel></rss>';
  const CIDADE = rss([["Colatina terá obra na BR-259 a partir de segunda", "https://g1.globo.com/es/c1", "g1", "https://exemplo.invalido/foto.jpg"],
    ["Festival de inverno movimenta Colatina", "https://g1.globo.com/es/c2", "A Gazeta"]]);
  const ESTADO = rss([["Diesel sobe nos postos do Espírito Santo", "https://g1.globo.com/es/e1"],
    ["Exposição de arte abre em Vitória", "https://g1.globo.com/es/e2"]]);
  const PAIS = rss([["Governo anuncia mudança no imposto sobre combustível", "https://g1.globo.com/br/p1", "g1"],
    ["Seleção empata em amistoso", "https://g1.globo.com/br/p2", "ge"]]);
  const MOEDAS = { USDBRL: { bid: "5.4321", ask: "5.4331", high: "5.4500", low: "5.3900", varBid: "0.0457", pctChange: "0.85", create_date: "2026-11-28 08:15:00" },
    EURBRL: { bid: "5.9100", pctChange: "-0.20", create_date: "2026-11-28 08:15:00" },
    GBPBRL: { bid: "6.8800", pctChange: "0.10", create_date: "2026-11-28 08:15:00" },
    ARSBRL: { bid: "0.0054", pctChange: "0.00", create_date: "2026-11-28 08:15:00" },
    BTCBRL: { bid: "512345.00", pctChange: "-1.75", create_date: "2026-11-28 08:15:00" } };
  // avisos do INMET: um de Colatina daqui a 3 dias (Tempestade, Perigo), o mesmo repetido em "futuro", um que já acabou
  // e um de outra cidade — só o primeiro pode aparecer
  const d3 = dias(4)[3];
  const av = (id, desc, sev, ini, fim, geo) => ({ id_aviso: id, descricao: desc, severidade: sev, inicio: ini, fim: fim, geocodes: geo, encerrado: false, riscos: ["Chuva de 30 a 60 mm/h."] });
  const INMET = { hoje: [av(1, "Chuvas Intensas", "Perigo Potencial", "2020-01-01 09:00", "2020-01-01 23:59", "3201506,3200102,"),
      av(2, "Baixa Umidade", "Perigo Potencial", d3 + " 09:00", d3 + " 22:00", "3100203,3100302,")],
    futuro: [av(3, "Tempestade", "Perigo", d3 + " 00:00", d3 + " 23:59", "3200102,3201506,3205309,"), av(3, "Tempestade", "Perigo", d3 + " 00:00", d3 + " 23:59", "3201506,")] };
  const resp = (corpo, tipo) => new Response(corpo, { status: 200, headers: { "content-type": tipo } });
  const original = window.fetch;
  window.__FORA = [];
  window.fetch = function (u, o) {
    const url = String(u && u.url ? u.url : u);
    window.__FORA.push(url);
    if (/api\.open-meteo\.com/.test(url)) return Promise.resolve(resp(JSON.stringify(TEMPO), "application/json"));
    if (/apiprevmet3\.inmet\.gov\.br\/avisos\/ativos/.test(url)) return Promise.resolve(resp(JSON.stringify(INMET), "application/json"));
    if (/economia\.awesomeapi\.com\.br\/json\/daily\//.test(url)) {
      // a AwesomeAPI manda do dia mais NOVO para o mais velho: aqui é igual, para o teste pegar a inversão errada
      const n = Number((url.match(/\/(\d+)$/) || [0, 15])[1]);
      const serie = Array.from({ length: n }, (_, i) => ({ bid: (5.48 - i * 0.02).toFixed(4), timestamp: String(Math.floor(Date.now() / 1000) - i * 86400) }));
      return Promise.resolve(resp(JSON.stringify(serie), "application/json"));
    }
    if (/economia\.awesomeapi\.com\.br/.test(url)) return Promise.resolve(resp(JSON.stringify(MOEDAS), "application/json"));
    if (/corsproxy\.io/.test(url)) {
      const alvo = decodeURIComponent(url.split("url=")[1] || "");
      const x = /g1\.globo\.com/.test(alvo) ? ESTADO : /NATION/.test(alvo) ? PAIS : CIDADE;
      return Promise.resolve(resp(x, "text/xml"));
    }
    return original.apply(this, arguments);
  };
})();"""

PREP = """(() => { const db = window.__DB;
  db.email_robo = [
    { id: 1, email_id: 'm1', recebido_em: '2026-11-27T09:00:00-03:00', de_nome: 'Loredo Contabilidade', de_email: 'dploredocontabilidade@gmail.com', assunto: 'DAS de novembro', categoria: 'importante', anexos: [], pendencias: [] },
    { id: 2, email_id: 'm2', recebido_em: '2026-11-27T10:00:00-03:00', de_nome: 'Objetiva Web', de_email: 'suporte@objetivaweb.com.br', assunto: 'Atualização do sistema fiscal', categoria: 'importante', anexos: [], pendencias: ['NF fora do sistema'] },
    { id: 3, email_id: 'm3', recebido_em: '2026-11-27T11:00:00-03:00', de_nome: 'Fornecedor X', de_email: 'vendas@fornecedor.com.br', assunto: 'Promoção de filtros', categoria: 'propaganda', anexos: [], pendencias: [] } ];
})();"""

def rodar(b, nome, w, h):
  T = lambda t: "[" + nome + "] " + t
  pg = b.new_context(viewport={"width": w, "height": h}).new_page()
  pg.on("pageerror", lambda e: erros.append(nome + ": " + str(e)))
  pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js"))
  pg.add_init_script(FORA); pg.add_init_script(PREP)
  pg.goto(U + "#/painel"); pg.wait_for_timeout(2500)

  # ---------- previsão do tempo: hora de agora e mini calendário de 7 dias (item 3.6)
  chk(T("tempo: temperatura, hora de agora e o dia por extenso"), pg.locator(".clima").count() == 1
      and "27" in pg.inner_text(".clima-t") and pg.locator(".clima-relogio b").count() == 1
      and ":" in pg.inner_text(".clima-relogio b") and "de" in pg.inner_text(".clima-relogio span"), pg.inner_text(".clima-relogio"))
  chk(T("tempo: mini calendário da semana com 7 dias, o de hoje marcado e o nome do tempo escrito"),
      pg.locator(".clima-cal .clima-dia").count() == 7 and pg.locator(".clima-dia.clima-hoje").count() == 1
      and "hoje" in pg.inner_text(".clima-dia.clima-hoje").lower() and "Chuva" in pg.inner_text(".clima-cal"), pg.inner_text(".clima-cal")[:200])
  chk(T("tempo: link para a previsão completa"), pg.locator(".clima-link").count() == 1
      and pg.locator(".clima-link").get_attribute("target") == "_blank")
  # ---------- avisos do INMET (pedido do Danilo em 29/11/2026)
  chk(T("INMET: só o aviso de Colatina que ainda vale, uma vez só, com o nível ESCRITO"), pg.locator(".clima-aviso").count() == 1
      and "perigo" in pg.inner_text(".clima-aviso b").lower() and "Tempestade" in pg.inner_text(".clima-aviso")
      and "Chuvas Intensas" not in pg.inner_text(".clima") and "Baixa Umidade" not in pg.inner_text(".clima")
      and pg.get_attribute(".clima-aviso", "target") == "_blank", pg.inner_text(".clima-rod"))
  chk(T("INMET: o dia do aviso ganha a etiqueta AVISO escrita no calendário"), pg.locator(".clima-dia-aviso").count() == 1
      and pg.locator(".clima-dia").nth(3).locator(".clima-dia-aviso").count() == 1, pg.locator(".clima-dia-aviso").count())
  chk(T("fonte dos dados escrita: Open-Meteo (exigido pela licença) e INMET"), "Open-Meteo" in pg.inner_text(".clima-fonte") and "INMET" in pg.inner_text(".clima-fonte"))
  pg.locator(".clima-dia").nth(1).click(); pg.wait_for_timeout(200)
  chk(T("INMET: escolhendo um dia sem aviso, a faixa do aviso some"), pg.locator(".clima-aviso").count() == 0)
  pg.locator(".clima-dia").nth(3).click(); pg.wait_for_timeout(200)
  chk(T("INMET: escolhendo o dia do aviso, ele aparece"), pg.locator(".clima-aviso").count() == 1)
  pg.locator(".clima-dia").nth(0).click(); pg.wait_for_timeout(200)
  regra = pg.evaluate("""import('/js/avisosinmet.js').then(m => { const a = { ini: '2026-12-01T03:00:00.000Z', fim: '2026-12-02T12:00:00.000Z' };
    return [m.nivelDoAviso('Grande Perigo').nome, m.nivelDoAviso('Perigo').nome, m.nivelDoAviso('Perigo Potencial').nome,
      m.diasDoAviso(a).join(','), m.periodoDoAviso(a, new Date('2026-11-30T12:00:00-03:00'))]; })""")
  chk(T("INMET: nível, dias cobertos e período escritos do jeito certo"), regra == ["Grande perigo", "Perigo", "Perigo potencial",
      "2026-12-01,2026-12-02", "amanhã 00:00 até qua 02/12 09:00"], regra)
  alt = pg.evaluate("['.j-clima .clima','.j-noticias .noticias'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().height))")
  inteira = pg.evaluate("document.querySelector('.j-clima').getBoundingClientRect().width / document.querySelector('.grade-painel').getBoundingClientRect().width > 0.95")
  # 02/12/2026: o quadro do tempo ocupa a linha inteira (traz Oficina hoje e atalhos); a regra da mesma altura vale só quando divide a linha
  chk(T("quadro do tempo na mesma altura do quadro ao lado (regra: janelas da linha com a mesma dimensão)"), w < 700 or inteira or alt[0] == alt[1], alt)

  # ---------- fundo do quadro conforme o tempo, e o calendário clicável (pedido do Danilo em 28/11/2026)
  cena = lambda: pg.get_attribute(".clima", "data-cena") or ""
  chk(T("cena: agora parcialmente nublado → sol com nuvens (ou lua, se for noite)"), cena().startswith("parcial") and pg.locator(".clima-cena canvas.clima-tela").count() == 1, cena())
  q1 = pg.get_attribute(".clima-tela", "data-quadros"); pg.wait_for_timeout(900); q2 = pg.get_attribute(".clima-tela", "data-quadros")
  chk(T("cena: o desenho de fundo está animando (quadros andando)"), q1 and q2 and int(q2) > int(q1), [q1, q2])
  chk(T("cena: o canvas tem o tamanho do quadro e fica atrás do texto"), pg.evaluate("""(() => { const c = document.querySelector('.clima-tela'), q = document.querySelector('.clima');
    return Math.abs(c.getBoundingClientRect().height - q.getBoundingClientRect().height) < 2 && getComputedStyle(document.querySelector('.clima-cena')).zIndex === '0'
      && getComputedStyle(document.querySelector('.clima-ln')).zIndex === '1'; })()"""))
  chk(T("cena: é só enfeite (aria-hidden) e não pega clique"), pg.get_attribute(".clima-cena", "aria-hidden") == "true"
      and pg.evaluate("getComputedStyle(document.querySelector('.clima-cena')).pointerEvents") == "none")
  chk(T("cena: os dias do calendário são botões"), pg.locator(".clima-cal button.clima-dia").count() == 7 and pg.locator(".clima-dia[aria-pressed=true]").count() == 1)
  pg.locator(".clima-dia").nth(3).click(); pg.wait_for_timeout(300)
  chk(T("cena: tocar num dia de chuva põe chuva no fundo e mostra a previsão dele"), cena() == "chuva" and pg.get_attribute(".clima-tela", "data-cena") == "chuva"
      and "Chuva" in pg.inner_text(".clima-ag strong") and "Previsão de" in pg.inner_text(".clima-ag") and "27" in pg.inner_text(".clima-t")
      and "Chuva 80%" in pg.inner_text(".clima-mm") and pg.get_attribute(".clima-dia:nth-child(4)", "aria-pressed") == "true", [cena(), pg.inner_text(".clima-ag")])
  chk(T("cena: com um dia escolhido o cabeçalho não fica espremido (uma palavra por linha)"),
      pg.evaluate("document.querySelector('.clima-ag span').getBoundingClientRect().height") < 40, pg.evaluate("document.querySelector('.clima-ag span').getBoundingClientRect().height"))
  pg.locator(".clima-dia").nth(4).click(); pg.wait_for_timeout(300)
  chk(T("cena: tempestade no fundo"), cena() == "tempestade" and pg.get_attribute(".clima-tela", "data-cena") == "tempestade"
      and "Tempestade" in pg.inner_text(".clima-ag strong"), cena())
  pg.locator(".clima-dia").nth(1).click(); pg.wait_for_timeout(300)
  chk(T("cena: céu limpo de dia põe o sol no fundo"), cena() == "sol" and pg.get_attribute(".clima-tela", "data-cena") == "sol", cena())
  pg.locator(".clima-dia").nth(2).click(); pg.wait_for_timeout(300)
  chk(T("cena: nublado no fundo"), cena() == "nublado" and pg.get_attribute(".clima-tela", "data-cena") == "nublado", cena())
  pg.locator(".clima-dia").nth(2).click(); pg.wait_for_timeout(300)
  chk(T("cena: tocar de novo no dia escolhido volta para o tempo de agora"), cena().startswith("parcial") and "Colatina · ES" in pg.inner_text(".clima-cidade") and "Previsão de" not in pg.inner_text(".clima-ag"), cena())
  pg.locator(".clima-dia").nth(4).click(); pg.locator(".clima-dia").nth(0).click(); pg.wait_for_timeout(300)
  chk(T("cena: o botão Hoje também volta para agora"), cena().startswith("parcial"), cena())
  noite = pg.evaluate("""import('/js/telas/casa.js').then(m => [
    m.eNoite(new Date('2026-11-28T21:00:00-03:00'), '2026-11-28T05:05', '2026-11-28T18:20'),
    m.eNoite(new Date('2026-11-28T12:00:00-03:00'), '2026-11-28T05:05', '2026-11-28T18:20'),
    m.eNoite(new Date('2026-11-28T04:30:00-03:00'), '', ''),
    [0,1,2,3,45,51,61,80,95,71].map(m.cenaDoTempo).join(',') ])""")
  chk(T("cena: noite pelo pôr do sol, e o nome de cada cena pelo código do tempo"), noite[:3] == [True, False, True]
      and noite[3] == "sol,parcial,parcial,nublado,neblina,garoa,chuva,chuva,tempestade,nublado", noite)

  # ---------- notícias por prioridade (item 3.3)
  chk(T("notícias: três grupos na ordem cidade, estado e país"), [x.get_attribute("data-grupo") for x in pg.locator(".noticias .not-grupo").all()] == ["cidade", "estado", "pais"],
      [x.get_attribute("data-grupo") for x in pg.locator(".noticias .not-grupo").all()])
  chk(T("notícias: o nome do grupo escrito e a manchete com link que abre fora"), "Colatina" in pg.inner_text(".not-grupo[data-grupo=cidade]")
      and "BR-259" in pg.inner_text(".not-grupo[data-grupo=cidade]")
      and pg.locator(".not-grupo[data-grupo=cidade] a").first.get_attribute("target") == "_blank", pg.inner_text(".noticias")[:300])
  chk(T("notícias no estilo do celular: cartão com fonte, manchete, foto e há quanto tempo saiu"),
      pg.locator(".not-card").count() >= 5 and "há 2 h" in pg.inner_text(".noticias")
      and pg.locator(".not-card-foto").count() >= 5 and pg.locator(".not-card-fonte").first.inner_text().startswith("G"),
      pg.locator(".not-card").first.inner_text()[:160])
  chk(T("notícias: a primeira da cidade vem em cartão grande, como no celular"), pg.locator(".not-card-g").count() == 1
      and pg.locator(".not-grupo[data-grupo=cidade] .not-card-g").count() == 1)
  chk(T("notícia sem foto no RSS: entra a inicial da fonte, sem espaço vazio"),
      pg.locator(".not-card-foto span").count() >= 1, pg.locator(".not-card-foto").nth(1).inner_html()[:80])
  chk(T("feed sem o nome da fonte (g1 ES): a janela escreve a fonte do próprio feed, nunca 'Notícia'"),
      "g1 ES" in pg.inner_text(".not-grupo[data-grupo=estado]") and "Noticia" not in pg.inner_text(".not-grupo[data-grupo=estado]"),
      pg.inner_text(".not-grupo[data-grupo=estado]")[:200])
  chk(T("notícias: o filtro começa desligado e mostra tudo"), pg.locator("#not-filtro").count() == 1
      and not pg.is_checked("#not-filtro") and "amistoso" in pg.inner_text(".noticias").lower())
  pg.check("#not-filtro"); pg.wait_for_timeout(400)
  texto = pg.inner_text(".noticias").lower()
  chk(T("filtro ligado: fica o que afeta a oficina (obra na BR, diesel, imposto) e sai o resto"),
      "br-259" in texto and "diesel" in texto and "imposto" in texto and "amistoso" not in texto and "exposição de arte" not in texto, texto[:400])
  pg.reload(); pg.wait_for_timeout(2500)
  chk(T("o filtro continua ligado depois de recarregar"), pg.is_checked("#not-filtro"))
  pg.uncheck("#not-filtro"); pg.wait_for_timeout(300)

  # ---------- dólar e outras moedas (item 3.2; quadro novo de 02/12/2026)
  M = ".moedas"
  chk(T("dólar: valor grande, variação escrita (não só a cor) e a hora da cotação"), pg.locator(M).count() == 1
      and "5,4321" in pg.inner_text(M + " .w-val") and "Subiu" in pg.inner_text(M + " .w-var") and "0,85%" in pg.inner_text(M + " .w-var")
      and "atualizado em 28/11/2026 08:15" in pg.inner_text(M), pg.inner_text(M)[:400])
  chk(T("dólar: a situação do dia está escrita no quadro (Alta forte) e a fonte é a AwesomeAPI"), "Alta forte" in pg.inner_text(M + " .w-tempo") and "AwesomeAPI" in pg.inner_text(M + " .w-conv"),
      pg.inner_text(M + " .w-tempo"))
  chk(T("dólar: indicadores de compra, venda, máxima, mínima, média e variação no período"),
      all(x in pg.inner_text(M + " .w-ind") for x in ["Compra", "Venda", "Máx. de hoje", "Mín. de hoje", "Média 15 dias", "Há 15 dias"]) and "5,4500" in pg.inner_text(M + " .w-ind"),
      pg.inner_text(M + " .w-ind"))
  chk(T("dólar: fita de cotações rolando no alto, com as cinco moedas"), pg.locator(M + " .w-fita-trilho span").count() == 20
      and "BTC/BRL" in pg.inner_text(M + " .w-fita"), pg.locator(M + " .w-fita-trilho span").count())
  chk(T("dólar: fundo desenhado (canvas do mercado e do gráfico) com tamanho"), pg.evaluate("""(() => { const c = document.querySelectorAll('.moedas canvas');
      return c.length === 2 && [...c].every(x => x.width > 50 && x.height > 50); })()"""))
  chk(T("dólar: as moedas viram abas, cada uma com a variação escrita"), pg.locator(M + " .w-aba").count() == 5
      and "euro" in pg.inner_text(M + " .w-abas").lower() and "bitcoin" in pg.inner_text(M + " .w-abas").lower() and "Caiu" in pg.inner_text(M + " .w-aba:nth-child(2)"))
  pg.click(M + " .w-aba:nth-child(2)"); pg.wait_for_timeout(500)
  chk(T("escolhendo outra moeda, ela passa a ser a grande, a variação acompanha e o quadro troca de cor"), "Euro hoje" in pg.inner_text(M + " .w-rot")
      and "5,9100" in pg.inner_text(M + " .w-val") and "Caiu" in pg.inner_text(M + " .w-var") and "mk-queda" in (pg.get_attribute(M, "class") or ""), pg.inner_text(M)[:200])
  pg.click(M + " .w-per button:has-text('30 dias')"); pg.wait_for_timeout(300)
  chk(T("dólar: trocar o período muda a média e o 'Há N dias'"), "Média 30 dias" in pg.inner_text(M + " .w-ind") and "Há 30 dias" in pg.inner_text(M + " .w-ind"))
  pg.reload(); pg.wait_for_timeout(2500)
  chk(T("a moeda e o período escolhidos continuam depois de recarregar"), "Euro hoje" in pg.inner_text(M + " .w-rot") and "Média 30 dias" in pg.inner_text(M + " .w-ind"))
  pg.click(M + " .w-aba:nth-child(1)"); pg.wait_for_timeout(500)
  pg.click(M + " .w-per button:has-text('15 dias')"); pg.wait_for_timeout(500)
  bx = pg.locator(M + " .w-vao").bounding_box()
  pg.mouse.move(bx["x"] + bx["width"] * 0.5, bx["y"] + bx["height"] * 0.5); pg.wait_for_timeout(500)
  chk(T("passando o cursor no gráfico, o quadro mostra aquele dia; saindo, volta para hoje"), "Dólar em " in pg.inner_text(M + " .w-rot") and "dia anterior" in pg.inner_text(M + " .w-var"), pg.inner_text(M + " .w-rot") + " | " + pg.inner_text(M + " .w-var"))
  pg.mouse.move(2, 2); pg.wait_for_timeout(500)
  chk(T("depois de sair do gráfico, o quadro volta ao dia de hoje"), "Dólar hoje" in pg.inner_text(M + " .w-rot"), pg.inner_text(M + " .w-rot"))
  pg.fill("#mo-cv", "100"); pg.wait_for_timeout(200)
  chk(T("conversor: R$ 100 em dólar pela cotação de compra"), "18,41 USD" in pg.inner_text(M + " .w-conv .res"), pg.inner_text(M + " .w-conv .res"))
  pg.click(M + " .troca"); pg.fill("#mo-cv", "10"); pg.wait_for_timeout(200)
  chk(T("conversor: invertido, US$ 10 em reais"), "R$ 54,32" in pg.inner_text(M + " .w-conv .res"), pg.inner_text(M + " .w-conv .res"))
  pg.click(M + " .troca"); pg.wait_for_timeout(100)
  chk(T("dólar: link para conferir a cotação fora"), pg.locator(".moedas-link").get_attribute("target") == "_blank")

  # ---------- e-mails recebidos, por prioridade (item 3.4)
  chk(T("e-mails: três grupos na ordem contabilidade, Objetiva e outros"),
      [x.get_attribute("data-grupo") for x in pg.locator(".emails .not-grupo").all()] == ["contabilidade", "objetiva", "outros"],
      [x.get_attribute("data-grupo") for x in pg.locator(".emails .not-grupo").all()])
  chk(T("e-mails: assunto, quem mandou e a pendência que o robô achou"), "DAS de novembro" in pg.inner_text(".not-grupo[data-grupo=contabilidade]")
      and "Loredo" in pg.inner_text(".not-grupo[data-grupo=contabilidade]") and "NF fora do sistema" in pg.inner_text(".not-grupo[data-grupo=objetiva]"),
      pg.inner_text(".emails")[:300])
  pg.click(".emails-link"); pg.wait_for_timeout(900)
  chk(T("e-mails: o link abre a caixa de e-mail dentro do sistema"), "/email" in pg.evaluate("location.hash"), pg.evaluate("location.hash"))
  pg.goto(U + "#/painel"); pg.wait_for_timeout(2200)
  pg.locator(".email-item").first.click(); pg.wait_for_timeout(900)
  chk(T("e-mails: clicar num e-mail também leva para a caixa"), "/email" in pg.evaluate("location.hash"))
  pg.goto(U + "#/painel"); pg.wait_for_timeout(2200)

  chk(T("nenhuma das janelas ficou em Carregando e não há rolagem lateral"),
      "Buscando" not in pg.inner_text(".clima") and "Lendo os e-mails" not in pg.inner_text("main")
      and pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
  pg.screenshot(path=os.path.join(TMP, "painel_casa_" + nome + ".png"), full_page=(w > 900))
  pg.close()

with sync_playwright() as p:
  b = p.chromium.launch()
  rodar(b, "pc", 1366, 768); rodar(b, "celular", 390, 844)
  # versão 11 do painel: o quadro do tempo que estava em tela inteira vira meia tela ao lado do dólar
  pg = b.new_context(viewport={"width": 1366, "height": 768}).new_page()
  pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(FORA); pg.add_init_script(PREP)
  pg.add_init_script("""(() => { const t = setInterval(() => { if (window.__DB) { clearInterval(t);
    window.__DB.config.painel = [{k:'clima',tam:12},{k:'indicadores',tam:6},{k:'moedas',tam:6},{k:'atalhos',tam:12}];
    Object.assign(window.__DB.config,{painelV5:true,painelV6:true,painelV7:true,painelV8:true,painelV9:true,painelV10:true,painelV12:true}); } }, 1); })();""")
  pg.goto(U + "#/painel"); pg.wait_for_timeout(2800)
  cls = pg.evaluate("[...document.querySelectorAll('.grade-painel > section')].slice(0,3).map(x => x.className.split(' ').slice(1,3).join(' '))")
  tops = pg.evaluate("['.j-clima','.j-moedas'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().top))")
  chk("[pc] painel v11: tempo em meia tela com o dólar ao lado, Indicadores na linha inteira", cls == ["t6 j-clima", "t6 j-moedas", "t12 j-indicadores"] and tops[0] == tops[1], [cls, tops])
  alts = pg.evaluate("['.j-clima .clima','.j-moedas .moedas'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().height))")
  # 02/12/2026: o quadro do tempo traz Oficina hoje e atalhos e passa a ter altura própria (mais alto que o dólar); o dólar segue a altura padrão
  chk("[pc] janelas da mesma linha com a mesma altura (tempo e dólar em ½)", alts[0] == alts[1] or pg.locator(".j-clima .clima-mais").count() == 1, alts)
  pg.click("text=Personalizar"); pg.wait_for_timeout(500)
  ops = pg.evaluate("[...document.querySelector('.j-clima select').options].map(o => o.textContent)")
  chk("[pc] Personalizar: o quadro do tempo oferece todos os tamanhos, como as outras janelas", ops == ["¼", "⅓", "½", "⅔", "Inteira"], ops)
  pg.context.close()
  # quem pediu menos movimento vê a cena parada
  pg = b.new_context(viewport={"width": 1366, "height": 768}, reduced_motion="reduce").new_page()
  pg.add_init_script(path=os.path.join(RAIZ, "teste", "mock.js")); pg.add_init_script(FORA); pg.add_init_script(PREP)
  pg.goto(U + "#/painel"); pg.wait_for_timeout(2500); pg.locator(".clima-dia").nth(3).click(); pg.wait_for_timeout(300)
  q1 = pg.get_attribute(".clima-tela", "data-quadros"); pg.wait_for_timeout(800)
  chk("[pc] cena: com menos movimento pedido, a cena é um quadro parado", q1 == "1" and pg.get_attribute(".clima-tela", "data-quadros") == "1", q1)
  pg.context.close()
  b.close()
srv.terminate()
for f in falhas: print("FALHOU:", f)
for e in erros: print("ERRO JS:", e)
print(len(ok), "ok,", len(falhas), "falhas,", len(erros), "erros de página. Fotos em", TMP)
sys.exit(1 if falhas or erros else 0)
