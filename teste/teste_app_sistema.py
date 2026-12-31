# Teste do app do sistema (pasta app/, o que vira o APK): entrar, só administrador/consultor, digital, tela inicial e as telas do protótipo
# (Óleo, Orçamentos como pedido, Agendar, Peça por catálogo, Histórico, Consultar O.S.) gravando num Supabase de mentira.
# O Supabase e o plugin da digital são de mentira (montados aqui). Confere também que nada é gravado no banco
# e que a pasta app/www (a tela "Sem internet" que vai dentro do APK) está certa.
# Uso: python3 teste/teste_app_sistema.py   (precisa de: pip install playwright pillow && playwright install chromium)
import re, sys, subprocess, time, os, json
from playwright.sync_api import sync_playwright
raiz = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
subprocess.run([sys.executable, os.path.join(raiz, 'app', 'montar_www.py')], check=True, stdout=subprocess.DEVNULL)
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766', '-d', raiz], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); ok = 0
def t(c, m):
    global ok
    assert c, m; ok += 1
import datetime as _dt
# aviso de orçamento só conta nos últimos 30 dias (item 2.6): a resposta de teste é sempre de ontem
RESP_RECENTE = (_dt.datetime.now(_dt.timezone.utc) - _dt.timedelta(days=1)).strftime('%Y-%m-%dT%H:%M:%SZ')
UID = '22222222-2222-2222-2222-222222222222'
import datetime; HOJE = datetime.date.today().isoformat()
# Desde 20/11/2026 o Início separa por grupo: primeiro o que se faz na oficina, depois o que se faz
# no carro (o diagnóstico, que deixou de ser uma tela e virou família de seis).
# 23/11/2026: MEUS SERVIÇOS virou o 2º botão (pedido do Danilo: o mecânico acompanha o serviço dele)
# 30/12/2026: ordem do visual aprovado ("Oficina de Precisão"): os cartões com arte, depois as consultas em lista e, por último, Ler o carro
ROTULOS_OFICINA = ['Entrada no pátio', 'Iniciar serviço', 'Meus serviços', 'Orçamentos', 'Agendar', 'Agenda', 'Óleo e filtros', 'Histórico de serviços', 'Consultar O.S.']
# No Início, do carro aparece só LER O CARRO: as outras telas ficam dentro dele (pedido do Danilo, 21/11/2026)
ROTULOS_CARRO = ['Ler o carro (OBD)']
ROTULOS = ROTULOS_OFICINA + ROTULOS_CARRO
# plugin da digital de mentira: o "cofre" (window.__cofre) sobrevive a recarregar a página; __ok controla se a leitura passa
PLUGIN = """
['__cofre', '__ok'].forEach(function (k) { Object.defineProperty(window, k, { configurable: true,
  get: function () { var v = sessionStorage.getItem(k); return v === null ? (k === '__ok' ? true : null) : JSON.parse(v); },
  set: function (v) { sessionStorage.setItem(k, JSON.stringify(v)); } }); });
window.__chamadas = []; window.__voltar = null; window.__app = [];
window.Capacitor = { Plugins: { App: { addListener: (ev, fn) => { if (ev === 'backButton') window.__voltar = fn; return Promise.resolve({ remove: () => {} }); }, minimizeApp: () => { window.__app.push('minimize'); return Promise.resolve(); }, exitApp: () => { window.__app.push('exit'); return Promise.resolve(); } }, NativeBiometric: {
  isAvailable: () => Promise.resolve({ isAvailable: window.__disp !== false }),
  verifyIdentity: (o) => { window.__chamadas.push('verify'); return window.__ok ? Promise.resolve() : Promise.reject(new Error('cancelado')); },
  setCredentials: (o) => { window.__chamadas.push('set'); window.__cofre = o; return Promise.resolve(); },
  getCredentials: (o) => window.__cofre ? Promise.resolve(window.__cofre) : Promise.reject(new Error('vazio')),
  deleteCredentials: (o) => { window.__chamadas.push('del'); window.__cofre = null; return Promise.resolve(); } } } };
"""
# adaptador ELM327 de mentira: responde como um de verdade, inclusive "NO DATA" no que o carro não tem
FAKE_OBD = """
window.__obd = { cmds: [], chamadas: [], conectado: false };
/* O PORTÃO, igual ao do plugin nativo (ObdPlugin.permitido). O teste em Python confere que as
   listas aqui são as MESMAS do Java — se alguém mudar um lado só, o teste reprova. */
window.__AT_PERMITIDOS = ['ATZ','ATE0','ATL0','ATS0','ATH0','ATH1','ATSP0','ATDP','ATDPN','ATRV','ATI','ATCAF1','ATCRA','ATSP6','ATSP7','ATAT0','ATAT1','ATAT2'];
window.__SERVICOS_LEITURA = ['01','02','03','06','07','09','0A','19','21','22','24','3E'];
window.__UDS_LEITURA = ['19','22','24','3E'];
window.__SERVICOS_PROIBIDOS = ['34','35','36','37'];
window.__portao = function (cru) {
  var c = String(cru == null ? '' : cru).trim().replace(/[ \t]/g, '').toUpperCase();
  if (!c) return false;
  var hexN = function (t, n) { return t.length === n && new RegExp('^[0-9A-F]{' + n + '}$').test(t); };
  var parN = function (t) { return t.length % 2 === 0 && (t === '' || /^[0-9A-F]+$/.test(t)); };
  if (c.indexOf('AT') === 0) {
    if (window.__AT_PERMITIDOS.indexOf(c) >= 0) return true;
    var diag = function (e) { if (hexN(e, 3)) { var n = parseInt(e, 16); return n >= 0x600 && n <= 0x7FF; } return hexN(e, 8) && (e.indexOf('18DA') === 0 || e.indexOf('18DB') === 0); };
    if (c.indexOf('ATSH') === 0) return diag(c.slice(4));
    if (c.indexOf('ATCRA') === 0) return hexN(c.slice(5), 3) || hexN(c.slice(5), 8);
    if (c.indexOf('ATFCSH') === 0) return diag(c.slice(6));
    if (c.indexOf('ATFCSD') === 0) return c === 'ATFCSD300000';
    if (c.indexOf('ATFCSM') === 0) return c.length === 7 && c[6] >= '0' && c[6] <= '2';
    if (c.indexOf('ATST') === 0) return hexN(c.slice(4), 2);
    return false;
  }
  if (!/^[0-9A-F]+$/.test(c) || c.length % 2 !== 0 || c.length < 2) return false;
  var sv = c.slice(0, 2);
  if (window.__SERVICOS_PROIBIDOS.indexOf(sv) >= 0) return false;
  if (sv === '10') return c === '1001' || c === '1003';
  if (sv === '21') return c.length === 4;
  if (window.__SERVICOS_LEITURA.indexOf(sv) >= 0) {
    return c.length <= (window.__UDS_LEITURA.indexOf(sv) >= 0 ? 32 : 14);
  }
  return false;
};
window.Capacitor = window.Capacitor || { Plugins: {} };
window.Capacitor.Plugins = window.Capacitor.Plugins || {};
var R = {
  'ATZ': 'ELM327 v1.5', 'ATE0': 'OK', 'ATL0': 'OK', 'ATS0': 'OK', 'ATH0': 'OK', 'ATSP0': 'OK',
  'ATDP': 'ISO 15765-4 (CAN 11/500)',
  '0100': '4100BFFF9803', '0120': '4120B81FE01F', '0140': '41407E9C70DD',
  '0160': '4160E0000101', '0180': '418000000001', '01A0': '41A004000000',
  '03': '4300\\r430201710300', '07': '47010130', '0A': '4A00',   // duas linhas: motor e câmbio respondendo
  '0101': '410183076121',
  '0902': '490201__VIN__',
  '010C': '410C1AF8', '0105': '41057B', '0104': '41043C', '0111': '41111A', '0106': '410697',
  '0107': '41078A', '010E': '410E88', '010F': '410F46', '010B': '410B62', '0110': '4110013A',
  '0142': '41423714', '011F': '411F0384', '0121': '41210026', '0131': '41310026', '0130': '41300006',
  // leituras novas de 19/11/2026
  '010D': '410D50', '010A': '410A32', '0108': '41088A', '0109': '41097A',
  '0123': '41231388', '0159': '41591388', '0122': '41221388', '015D': '415D6A40', '015E': '415E0046',
  '012C': '412C80', '012D': '412D80', '012E': '412E20', '012F': '412F80', '0132': '4132FFFC',
  '0133': '413365', '013C': '413C1324', '013D': '413D1324', '013E': '413E1194', '013F': '413F1194',
  '0143': '414300B4', '0144': '41448000', '0145': '41451A', '0146': '41464A', '0147': '41471A',
  '0149': '41491A', '014C': '414C1A', '014D': '414D003C', '014E': '414E0078',
  '0152': '415245', '0153': '41530BB8', '0154': '4154FFFF', '015A': '415A1A', '015C': '415C82',
  '0161': '41617D', '0162': '41627D', '0163': '4163012C', '01A6': '41A60016E360',
  // sondas e temperatura do escape (dois números no mesmo pedido)
  '0114': '41149980', '0115': '411566FF',
  '0124': '412480004000', '0125': '41258CCC4000',
  '0178': '4178031324 16A8 0000 0000'.replace(/ /g, ''),
  '020C00': '420C001AF8', '020500': '42050050', '021100': '42110030',
  // serviços avançados: calibração, CVN, contadores de uso e monitores deste ciclo
  'ATI': 'ELM327 v1.5',                       // versão que nunca existiu: o app tem de avisar que é clone
  '0904': '49040141424331323344454634353647484937',
  '0906': '490601' + '1A2B3C4D',
  '0908': '490808' + '0100' + '0050' + '0014' + '0064' + '0005' + '0064',
  '0141': '414100076101',
  '0600': '4600FF000001', '0620': '4620F0000001', '0640': '464000000001', '0660': '466000000001',
  '0680': '468000000001', '06A0': '46A0F8000000',
  '0621': '4621010100640000012C',
  // contagem de falha de combustão por cilindro: MID $A2 = cilindro 1, TID $0B média de 10 ciclos, $0C ciclo atual
  '06A1': '46A10B2400000000FFFF',
  '06A2': '46A20B2400010000FFFFA20C2400020000FFFF',
  '06A3': '46A30B2400010000FFFFA30C2400010000FFFF',
  '06A4': '46A40B2400B40000FFFFA40C2401540000FFFF',
  '06A5': '46A50B2400000000FFFFA50C2400000000FFFF',
  // ---- UDS (20/11/2026): ajuste do adaptador, sessão e os identificadores do ePTI ----
  'ATCAF1': 'OK', 'ATCAF0': 'OK', 'ATSP6': 'OK', 'ATAL': 'OK', 'ATAR': 'OK', 'ATCRA': 'OK',
  'ATSH7E0': 'OK', 'ATCRA7E8': 'OK', 'ATFCSH7E0': 'OK', 'ATFCSD300000': 'OK', 'ATFCSM1': 'OK',
  'ATSH7E1': 'OK', 'ATCRA7E9': 'OK', 'ATFCSH7E1': 'OK', 'ATST32': 'OK', 'ATSTFA': 'OK',
  '1001': '5001003200C8', '1003': '5003003200C8',
  '22F190': '62F190' + '__VIN__',
  '22FA19': '62FA1901',                                   // edição 1 da norma
  '22FA21': '62FA21000B0012',                             // cuida do ABS e do controle de estabilidade
  '22FA20': '62FA20FA19FA20FA21FA22FA23FA24',             // os dados que ele tem
  '22FA22': '62FA220200AD6E',                             // rotinas: dentro da faixa do fabricante
  '22FA23': '62FA23F101FA30',                             // atuadores: identificador de dado, parte alta
  '22FA24': '62FA240100',
  // falha por módulo: QUATRO bytes por falha (o terceiro é o tipo, que dá a causa elétrica)
  '1902FF': '5902FF0171132F' + 'C021490A',
  '14FFFFFF': '54'
};
window.__R = R;
window.Capacitor.Plugins.DtcarObd = {
  permissao: function () { window.__obd.chamadas.push('permissao'); return Promise.resolve({ concedida: true, pedeNaHora: true }); },
  pedirPermissao: function () { window.__obd.chamadas.push('pedirPermissao'); return Promise.resolve({ concedida: true }); },
  listar: function () { window.__obd.chamadas.push('listar'); return Promise.resolve({ aparelhos: [{ nome: 'vLinker FS', endereco: 'AA:BB:CC:DD:EE:FF' }] }); },
  situacao: function () { return Promise.resolve({ conectado: window.__obd.conectado, nome: 'vLinker FS', endereco: 'AA:BB:CC:DD:EE:FF' }); },
  conectar: function (o) { window.__obd.chamadas.push('conectar'); window.__obd.conectado = true; return Promise.resolve({ conectado: true, nome: 'vLinker FS', endereco: o.endereco }); },
  desconectar: function () { window.__obd.chamadas.push('desconectar'); window.__obd.conectado = false; return Promise.resolve({ conectado: false }); },
  // Cada coisa que age no carro tem método PRÓPRIO no plugin, nunca o comando() — é assim no APK de
  // verdade, e é a garantia de que uma leitura não vira comando. O teste usa os mesmos nomes.
  // como o nativo: agir exige UM módulo escolhido, nunca o endereço de difusão
  __umModulo: function () {
    var c = window.__obd.cabecalho || '';
    if (!c) return false;
    if (c.length === 3) { var n = parseInt(c, 16); return n !== 0x7DF && n >= 0x600 && n <= 0x7FF; }
    return c.length === 8 && c.indexOf('18DA') === 0;
  },
  sondarGravacao: function (o) {
    // pergunta "aceita gravar?" sem gravar: o campo 2A99 exige destravar (33); os outros aceitam (13 = só o tamanho não bateu)
    window.__obd.chamadas.push('sondarGravacao:' + o.did);
    var cab = String(window.__obd.cabecalho || '').toUpperCase(), n = parseInt(o.did, 16);
    if (!/^[0-9A-F]{4}$/.test(o.did) || (n >= 0xF180 && n <= 0xF1FF)) return Promise.reject(new Error('did-protegido'));
    if (cab !== '7E0' && cab !== '18DA10F1') return Promise.reject(new Error('so-modulo-do-motor'));
    return Promise.resolve({ perguntou: true, antes: '62' + o.did + '41414141414141', resposta: (o.did === '2A99' ? '7F2E33' : '7F2E13') + '\\r\\r>' });
  },
  gravarDado: function (o) {
    // o mesmo portão do nativo: só o módulo do motor, nunca a identificação, e só com o valor antigo lido
    window.__obd.chamadas.push('gravarDado:' + o.did + ':' + o.valor);
    var cab = String(window.__obd.cabecalho || '').toUpperCase(), n = parseInt(o.did, 16);
    if (!/^[0-9A-F]{4}$/.test(o.did) || (n >= 0xF180 && n <= 0xF1FF)) return Promise.reject(new Error('did-protegido'));
    if (cab !== '7E0' && cab !== '18DA10F1') return Promise.reject(new Error('so-modulo-do-motor'));
    window.__obd.dado = window.__obd.dado || {};
    var antes = window.__obd.dado[o.did] || '41414141414141';
    if (o.did === '2A99') return Promise.resolve({ gravou: true, antes: '62' + o.did + antes, resposta: '7F2E33\\r\\r>' });
    window.__obd.dado[o.did] = o.valor;
    return Promise.resolve({ gravou: true, antes: '62' + o.did + antes + '\\r\\r>', resposta: '6E' + o.did + '\\r\\r>' });
  },
  atuar: function (o) {
    window.__obd.chamadas.push('atuar:' + o.did + ':' + o.opcao);
    if (!window.Capacitor.Plugins.DtcarObd.__umModulo()) return Promise.reject(new Error('sem-modulo-escolhido'));
    return Promise.resolve({ resposta: '6F' + o.did + o.opcao + '\\r\\r>' });
  },
  rotina: function (o) {
    window.__obd.chamadas.push('rotina:' + o.rotina + ':' + o.sub);
    if (!window.Capacitor.Plugins.DtcarObd.__umModulo()) return Promise.reject(new Error('sem-modulo-escolhido'));
    // a primeira pergunta do resultado diz "estou trabalhando"; a segunda diz que terminou
    if (o.sub === '03') {
      window.__obd.voltas = (window.__obd.voltas || 0) + 1;
      if (window.__obd.voltas < 2) return Promise.resolve({ resposta: '7F3178\\r\\r>' });
      return Promise.resolve({ resposta: '7103' + o.rotina + '00\\r\\r>' });
    }
    return Promise.resolve({ resposta: '71' + o.sub + o.rotina + '\\r\\r>' });
  },
  // gravar (0x2E) e destravar (0x27) NÃO existem no plugin de verdade enquanto nenhuma tela
  // os usa, então também não existem aqui. O teste confere que o Java não os tem.
  reiniciarModulo: function (o) { window.__obd.chamadas.push('reiniciarModulo'); return Promise.resolve({ resposta: '5101\\r\\r>' }); },
  // apagar tem método PRÓPRIO no plugin (nunca passa pelo comando): é assim no APK de verdade
  apagar: function () {
    window.__obd.apagados = (window.__obd.apagados || 0) + 1;
    if (!window.__obd.conectado) return Promise.reject(new Error('sem-conexao'));
    if (window.__obd.recusaApagar) return Promise.resolve({ resposta: '7F 04 22\\r\\r>' });
    window.__obd.limpo = true;            // módulo de verdade: os códigos somem e as adaptações zeram
    return Promise.resolve({ resposta: '44\\r\\r>' });
  },
  comando: function (o) {
    var c = String(o.cmd || '').toUpperCase();
    window.__obd.cmds.push(c);
    if (!window.__obd.conectado) return Promise.reject(new Error('sem-conexao'));
    // O adaptador de mentira aplica A MESMA LISTA BRANCA do plugin nativo (ver PORTAO abaixo).
    // Antes ele não aplicava nada, e por isso nenhum teste de navegador provava o portão: comando
    // que o APK recusaria passava no teste. Foi assim que a sondagem de rotina, que ia pelo
    // comando() e era recusada no aparelho de verdade, passou verde aqui.
    if (!window.__portao(c)) return Promise.reject(new Error('comando-recusado'));
    if (c.indexOf('ATSH') === 0) window.__obd.cabecalho = c.slice(4);
    else if (c.indexOf('ATSP') === 0 || c === 'ATZ' || c === 'ATD' || c === 'ATWS') window.__obd.cabecalho = '';
    // cabeçalho ligado (ATH1): a resposta vem com o endereço de quem respondeu, como no adaptador de verdade
    // O carro de mentira tem TRÊS módulos: motor (7E0), câmbio (7E1) e ABS (713). Nos outros endereços
    // ninguém responde — é assim que o teste prova que a tela só mostra módulo disponível.
    if (window.__obd.cabecalho && ['7E0', '7E1', '713', '18DA10F1'].indexOf(window.__obd.cabecalho) < 0 && c.indexOf('AT') !== 0) return Promise.resolve({ resposta: 'NO DATA\\r\\r>' });
    // ABS do Polo: as quatro rodas no dado 03E8 (40,0 / 40,0 / 39,5 / 12,0 km/h — a traseira direita divergindo)
    if (window.__obd.cabecalho === '713' && c === '2203E8') { window.__obd.roda = (window.__obd.roda || 0) + 1; return Promise.resolve({ resposta: '6203E801900190018B00' + (120 + window.__obd.roda).toString(16).toUpperCase() + '\\r\\r>' }); }
    if (window.__obd.cabecalho === '713' && c.indexOf('22') === 0) return Promise.resolve({ resposta: '7F2231\\r\\r>' });
    if (window.__obd.dado && c.indexOf('22') === 0 && window.__obd.dado[c.slice(2)]) return Promise.resolve({ resposta: '62' + c.slice(2) + window.__obd.dado[c.slice(2)] + '\\r\\r>' });
    // Honda: o dado 266C (onde mora o bit do aprendizado do VTC), 40 bytes
    if (window.__obd.cabecalho === '18DA10F1' && c === '22266C') return Promise.resolve({ resposta: '62266C' + new Array(41).join('5A') + '\\r\\r>' });
    if (c === 'ATH1') { window.__obd.h1 = true; return Promise.resolve({ resposta: 'OK\\r\\r>' }); }
    if (c === 'ATH0' || c === 'ATZ') window.__obd.h1 = false;
    if (window.__obd.h1 && !window.__obd.limpo && !window.__obd.falhaNova && (c === '03' || c === '07' || c === '0A')) {
      return Promise.resolve({ resposta: (c === '03' ? '7E8024300\\r7E906430201710300' : c === '07' ? '7E80447010130' : '7E8024A00') + '\\r\\r>' });
    }
    // código teimoso: o defeito está acontecendo agora, o apagamento tira os outros e ele volta na hora
    if (window.__obd.limpo && window.__obd.ficaP0171 && c === '03') return Promise.resolve({ resposta: '4301 0171\\r\\r>' });
    if (window.__obd.limpo && (c === '03' || c === '07' || c === '0A')) return Promise.resolve({ resposta: (c === '03' ? '4300' : c === '07' ? '4700' : '4A00') + '\\r\\r>' });
    if (window.__obd.limpo && (c === '0106' || c === '0107')) return Promise.resolve({ resposta: '41' + c.slice(2) + '80\\r\\r>' });   // ajuste zerado: o módulo recomeça
    if (c === '03' && window.__obd.falhaNova) return Promise.resolve({ resposta: '4301' + window.__obd.falhaNova + '\\r\\r>' });
    if (window.__obd.motorDesligado && c === '010C') return Promise.resolve({ resposta: '410C0000\\r\\r>' });   // chave ligada, motor parado
    if (window.__obd.motorDesligado && c === '010D') return Promise.resolve({ resposta: '410D00\\r\\r>' });
    if (c === '010C') {   // rotação sobe a cada leitura: é assim que o teste vê a tela se mexer
      // a rotação sobe e volta ao começo: subindo sem parar ela estourava os 2 bytes do PID e caía
      // para um valor baixo, o que fazia o app achar que o motor estava desligado (23/11/2026)
      window.__obd.rpm = (window.__obd.rpm || 800) + 100; if (window.__obd.rpm > 3000) window.__obd.rpm = 800;
      var cru = window.__obd.rpm * 4;
      return Promise.resolve({ resposta: '410C' + ('000' + cru.toString(16).toUpperCase()).slice(-4) + '\\r\\r>' });
    }
    return Promise.resolve({ resposta: (R[c] === undefined ? 'NO DATA' : R[c]) + '\\r\\r>' });
  }
};
""".replace('__VIN__', '3942575A5A5A3337375654303034323531')
CLI = [{'id': 'c1', 'nome': 'JOÃO DA SILVA', 'telefone': '27999990000', 'doc': '12345678909', 'cep': '29700-000', 'cidade': 'Colatina', 'uf': 'ES', 'rua': 'RUA EXEMPLO, 100', 'bairro': 'CENTRO', 'situacao': 'liberado'}]
VEI = [{'id': 'v1', 'placa': 'ABC1D23', 'marca': 'Volkswagen', 'modelo': 'GOL 1.0', 'ano': '2014/2015', 'ano_fab': 2014, 'ano_mod': 2015, 'cor': 'PRATA', 'cliente_id': 'c1', 'km_atual': 80000}]
PROD = [{'id': 'p1', 'codigo': 1, 'tipo': 'produto', 'descricao': 'FILTRO OLEO TECFIL PSL560', 'referencia': 'PSL560', 'categoria': 'Filtros', 'ativo': True, 'estoque_atual': 4, 'preco_vista': 35}]
ORD = [{'id': 'o1', 'numero': 1900, 'status': 'entregue', 'cliente_id': 'c1', 'veiculo_id': 'v1', 'km_entrada': 75000, 'total': 450, 'criado_em': '2026-09-02T10:00:00-03:00', 'entregue_em': '2026-09-03T10:00:00-03:00', 'finalizada_em': '2026-09-03T10:00:00-03:00', 'recebido': 450, 'reclamacao': 'Troca de óleo e filtros', 'cliente': {'nome': 'JOÃO DA SILVA'}, 'veiculo': {'placa': 'ABC1D23', 'marca': 'Volkswagen', 'modelo': 'GOL 1.0', 'ano': '2014/2015'}, 'mecanico_nome': 'Carlos'},
       {'id': 'o2', 'numero': 1920, 'status': 'execucao', 'cliente_id': 'c1', 'veiculo_id': 'v1', 'km_entrada': 80000, 'total': 900, 'criado_em': '2026-11-10T10:00:00-03:00', 'recebido': 0, 'reclamacao': 'Revisão e freios', 'cliente': {'nome': 'JOÃO DA SILVA'}, 'veiculo': {'placa': 'ABC1D23', 'marca': 'Volkswagen', 'modelo': 'GOL 1.0', 'ano': '2014/2015'}}]
ITENS = [{'id': 'i1', 'ordem_id': 'o1', 'tipo': 'servico', 'descricao': 'SUBST. DE ÓLEO E FILTROS', 'aprovado': True, 'qtd': 1, 'valor_unit': 100, 'desconto': 0, 'posicao': 0},
         {'id': 'i2', 'ordem_id': 'o2', 'tipo': 'servico', 'descricao': 'REVISÃO COMPLETA', 'aprovado': True, 'qtd': 1, 'valor_unit': 300, 'desconto': 0, 'posicao': 0},
         {'id': 'i3', 'ordem_id': 'o2', 'tipo': 'servico', 'descricao': 'PASTILHAS DE FREIO DIANTEIRAS', 'aprovado': True, 'qtd': 1, 'valor_unit': 200, 'desconto': 0, 'posicao': 1}]
ORCS = [{'id': 'orc1', 'numero': 5, 'situacao': 'enviado', 'cliente_id': 'c1', 'veiculo_id': 'v1', 'cliente': {'nome': 'JOÃO DA SILVA'}, 'veiculo': {'placa': 'ABC1D23', 'marca': 'Volkswagen', 'modelo': 'GOL 1.0', 'ano': '2014/2015'}, 'reclamacao': 'Barulho na suspensão', 'obs_internas': 'Pedido pelo app — Fulano de Teste, 15/11/2026 09:00', 'consultor_id': UID, 'consultor_nome': 'Fulano de Teste', 'criado_em': '2026-11-15T12:00:00Z', 'atualizado_em': '2026-11-15T12:00:00Z', 'total': 0, 'validade': '2026-11-30'},
        {'id': 'orc2', 'numero': 6, 'situacao': 'aprovado', 'cliente_id': 'c1', 'veiculo_id': 'v1', 'cliente': {'nome': 'JOÃO DA SILVA'}, 'veiculo': {'placa': 'ABC1D23', 'marca': 'Volkswagen', 'modelo': 'GOL 1.0', 'ano': '2014/2015'}, 'reclamacao': 'Troca de óleo', 'obs_internas': 'Pedido pelo app — Fulano de Teste, 14/11/2026 09:00', 'consultor_id': UID, 'consultor_nome': 'Fulano de Teste', 'criado_em': '2026-11-14T12:00:00Z', 'atualizado_em': RESP_RECENTE, 'respondido_em': RESP_RECENTE, 'ordem_id': 'o2', 'os_numero': 1920, 'total': 300},
        {'id': 'orc3', 'numero': 7, 'situacao': 'aprovado', 'cliente': {'nome': 'OUTRO'}, 'veiculo': {'placa': 'QQQ1Q11'}, 'reclamacao': 'x', 'obs_internas': '', 'consultor_id': 'outra-pessoa', 'consultor_nome': 'Outra', 'criado_em': '2026-11-14T12:00:00Z', 'atualizado_em': '2026-11-15T12:00:00Z', 'ordem_id': 'o9', 'os_numero': 1999, 'total': 1}]
# lista de "Meus serviços" (v93): dois carros, um já lançado na comissão e outro a lançar (colocado pelo sistema)
MEUS_SERV = [{'os_numero': 1920, 'ordem_id': 'o2', 'placa': 'ABC1D23', 'descricao': 'REVISÃO COMPLETA', 'fim': HOJE, 'ja': False, 'automatico': True, 'dividido_com': ''},
             {'os_numero': 1900, 'ordem_id': 'o1', 'placa': 'ABC1D23', 'descricao': 'SUBST. DE ÓLEO E FILTROS', 'fim': HOJE, 'ja': True, 'automatico': False, 'dividido_com': ''}]
class Fake:
    sem_v66 = False   # banco sem o supabase/v66.sql (serviço sem O.S. ainda não ligado)
    def __init__(s, papel='admin', ativo=True, acessos=None): s.lidas_mec, s.lidas_abertas = set(), set(); s.papel, s.ativo, s.pedidos, s.refresh, s.n = papel, ativo, [], 'r0', 0; s.gravados = []; s.acessos = acessos; s.eventos = []; s.apont = []; s.vistos = []; s.orcs = json.loads(json.dumps(ORCS)); s.funcao_pedido = []; s.rpc_meus = []; s.consultas_placa = []
    def instalar(s, pg):
        def resp(route, corpo, st=200): route.fulfill(status=st, content_type='application/json', body=json.dumps(corpo), headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
        def sessao(email='teste@dtcar.com'):
            s.n += 1; s.refresh = 'r%d' % s.n
            return {'access_token': 'a.b.c', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': int(time.time()) + 3600, 'refresh_token': s.refresh,
                    'user': {'id': UID, 'email': email, 'aud': 'authenticated', 'role': 'authenticated'}}
        def h(route):
            rq = route.request; u = rq.url
            s.pedidos.append((rq.method, u.split('.co')[1].split('?')[0], u))
            if rq.method == 'OPTIONS': return route.fulfill(status=204, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
            if '/auth/v1/token' in u:
                d = json.loads(rq.post_data or '{}')
                if 'grant_type=refresh_token' in u:
                    if d.get('refresh_token') != s.refresh: return resp(route, {'error': 'invalid_grant', 'error_description': 'Invalid Refresh Token', 'msg': 'Invalid Refresh Token'}, 400)
                    return resp(route, sessao())
                if d.get('password') != 'certa': return resp(route, {'error': 'invalid_grant', 'error_description': 'Invalid login credentials', 'msg': 'Invalid login credentials'}, 400)
                return resp(route, sessao(d.get('email')))
            if '/auth/v1/logout' in u: return route.fulfill(status=204, headers={'access-control-allow-origin': '*'})
            if '/auth/v1/health' in u: return resp(route, {'name': 'GoTrue'})
            if '/functions/v1/placa' in u:   # consulta de placa de mentira: só conhece a XYZ9K88 (placa nova, fora do cadastro)
                d = json.loads(rq.post_data or '{}'); s.consultas_placa.append(d.get('placa'))
                if d.get('placa') == 'XYZ9K88': return resp(route, {'ok': True, 'encontrado': True, 'origem': 'api', 'valor_centavos': 0, 'dados': {'marca': 'FIAT', 'modelo': 'ARGO DRIVE 1.0', 'ano_fab': 2021, 'ano_mod': 2022, 'cor': 'BRANCA', 'combustivel': 'FLEX', 'motor': '1.0', 'chassi': '9BD358A1XNY000001', 'renavam': '00000000001'}})
                return resp(route, {'ok': True, 'encontrado': False, 'origem': 'api', 'valor_centavos': 0})
            if '/functions/v1/pedido' in u and getattr(s, 'sem_funcao', False): return route.fulfill(status=404, content_type='application/json', body='{"code":"NOT_FOUND"}')  # sem CORS: o navegador vê erro de rede
            if '/functions/v1/pedido' in u:
                d = json.loads(rq.post_data or '{}'); s.funcao_pedido.append(d)
                if d.get('acao') == 'novo':
                    n = 12 + len([x for x in s.funcao_pedido if x.get('acao') == 'novo']) - 1
                    o = {'id': 'orc-app%d' % n, 'numero': n, 'situacao': 'elaboracao', 'cliente_id': d.get('cliente_id') or None, 'veiculo_id': d.get('veiculo_id') or None, 'cliente': d.get('cliente') or {}, 'veiculo': {'placa': d.get('placa', ''), **(d.get('veiculo') or {})}, 'reclamacao': d['texto'], 'obs_internas': 'Pedido pelo app — Fulano de Teste, 16/11/2026 15:30', 'consultor_id': UID, 'consultor_nome': 'Fulano de Teste', 'criado_em': '2026-11-16T18:30:00Z', 'atualizado_em': '2026-11-16T18:30:00Z', 'total': 0}
                    s.orcs.insert(0, o); return resp(route, {'ok': True, 'id': o['id'], 'numero': n})
                o = next((x for x in s.orcs if x['id'] == d.get('id')), None)
                if not o: return resp(route, {'ok': False, 'erro': 'Este orçamento não existe mais.'}, 400)
                o['reclamacao'] = o['reclamacao'] + '\n— Fulano de Teste, 16/11/2026 15:31: ' + d['texto']; o['atualizado_em'] = '2026-11-16T18:31:00Z'
                return resp(route, {'ok': True, 'id': o['id'], 'numero': o['numero']})
            if '/rest/v1/agendamentos' in u and rq.method == 'GET': return resp(route, [{'id': 'ag1', 'data': HOJE, 'hora': '08:00', 'situacao': 'agendado', 'cliente': {'nome': 'JOÃO DA SILVA'}, 'veiculo': {'placa': 'ABC1D23', 'marca': 'Volkswagen', 'modelo': 'GOL 1.0'}, 'servico': 'Revisão', 'mecanico_id': UID, 'mecanico_nome': 'Fulano de Teste'},
                {'id': 'ag2', 'data': HOJE, 'hora': '09:00', 'situacao': 'cancelado', 'cliente': {'nome': 'X'}, 'veiculo': {}, 'servico': 'Óleo'}, {'id': 'ag3', 'data': HOJE, 'hora': '10:00', 'situacao': 'agendado', 'cliente': {'nome': 'MARIA'}, 'veiculo': {'placa': 'QXN1E49', 'modelo': 'ONIX'}, 'servico': 'Freios', 'mecanico_id': 'outra-pessoa', 'mecanico_nome': 'Beto'}])
            if '/rest/v1/rpc/meus_servicos_quinzena' in u:   # v93: a lista da comissão do funcionário ligado ao usuário (sem valores)
                s.rpc_meus.append(json.loads(rq.post_data or '{}'))
                if getattr(s, 'sem_v93', False): return resp(route, {'code': 'PGRST202', 'message': 'Could not find the function public.meus_servicos_quinzena(p_fim, p_inicio) in the schema cache'}, 404)
                return resp(route, MEUS_SERV)
            if '/rest/v1/mec_' in u: s.lidas_mec.add(u.split('/rest/v1/mec_')[1].split('?')[0]); u = u.replace('/rest/v1/mec_', '/rest/v1/')   # leituras do mecânico (visões sem valores, v102)
            elif s.papel == 'mecanico' and rq.method == 'GET' and re.search(r'/rest/v1/(ordens|os_itens|orcamentos|orcamento_itens|produtos|eventos|config)\?', u): s.lidas_abertas.add(u.split('/rest/v1/')[1].split('?')[0]); return resp(route, None if '/config' in u else [])   # como o banco faz (v103)
            if '/rest/v1/rpc/os_itens_feitos' in u:
                d = json.loads(rq.post_data or '{}'); s.gravados.append(('os_itens_feitos', d)); return resp(route, len(d['p_itens']))
            if '/rest/v1/rpc/veiculo_entrada' in u:
                d = json.loads(rq.post_data or '{}'); s.gravados.append(('veiculos', {'id': d['p_veiculo'], 'cliente_id': d['p_cliente'], 'km_atual': d['p_km']})); return resp(route, {**VEI[0], 'km_atual': d['p_km']})
            if '/rest/v1/rpc/apontamento_visto' in u:
                d = json.loads(rq.post_data or '{}'); s.vistos.append(d.get('p_id'))
                for a in s.apont:
                    if a['id'] == d.get('p_id'): a['indicacoes'] = [{**i, 'visto_em': '2026-11-16T19:00:00Z'} if i.get('para_id') == UID else i for i in a.get('indicacoes') or []]
                return resp(route, None)
            if '/rest/v1/servico_apontamentos' in u:
                if rq.method == 'POST':
                    d = json.loads(rq.post_data or '{}'); s.gravados.append(('servico_apontamentos', d))
                    if d.get('avulso') and s.sem_v66: return resp(route, {'code': 'PGRST204', 'message': "Could not find the 'avulso' column of 'servico_apontamentos' in the schema cache"}, 400)
                    if d.get('avulso') and any(a['perfil_id'] == d['perfil_id'] and not a.get('ordem_id') and a.get('placa') == d.get('placa') and a['situacao'] != 'finalizado' for a in s.apont): return resp(route, {'code': '23505', 'message': 'duplicate key value violates unique constraint "servico_apontamentos_aberto_placa"'}, 409)
                    if not d.get('avulso') and any(a['perfil_id'] == d['perfil_id'] and a['ordem_id'] == d['ordem_id'] and a['situacao'] != 'finalizado' for a in s.apont): return resp(route, {'code': '23505', 'message': 'duplicate key value violates unique constraint "servico_apontamentos_aberto"'}, 409)
                    a = {'id': 'ap%d' % (len(s.apont) + 1), 'inicio': '2026-11-16T18:50:00Z', 'fim': None, 'motivo_pausa': '', 'pausas': [], 'itens_executados': [], 'indicacoes': [], 'obs': '', **d}; s.apont.append(a); return resp(route, a)
                if rq.method == 'PATCH':
                    d = json.loads(rq.post_data or '{}'); s.gravados.append(('servico_apontamentos', d)); i = u.split('id=eq.')[1].split('&')[0]
                    for a in s.apont:
                        if a['id'] == i: a.update(d); return resp(route, a)
                    return resp(route, {'message': 'not found'}, 404)
                l = s.apont
                if 'perfil_id=eq.' in u: l = [a for a in l if ('perfil_id=eq.' + a['perfil_id']) in u]
                if 'situacao=neq.finalizado' in u: l = [a for a in l if a['situacao'] != 'finalizado']
                return resp(route, l)
            if '/rest/v1/perfis' in u:
                pf = {'id': UID, 'nome': 'Fulano de Teste', 'papel': s.papel, 'ativo': s.ativo}; return resp(route, pf if 'id=eq.' in u else [pf, {'id': 'outra-pessoa', 'nome': 'Beto Mecânico', 'papel': 'mecanico', 'ativo': True}])
            if rq.method == 'POST' and '/rest/v1/' in u:
                corpo = json.loads(rq.post_data or '{}'); tab = u.split('/rest/v1/')[1].split('?')[0]; s.gravados.append((tab, corpo))
                if tab == 'veiculos' and getattr(s, 'falha_veiculo', False): s.falha_veiculo = False; return resp(route, {'message': 'falha de teste'}, 500)
                if tab == 'clientes': return resp(route, {**corpo, 'id': 'c-novo'})
                if tab == 'veiculos': return resp(route, {**corpo, 'id': 'v-novo'})
                if tab == 'ordens': return resp(route, {'id': 'o-novo', 'numero': 1921})
                if tab == 'agendamentos': return resp(route, {**corpo, 'id': 'ag-novo'})
                if tab == 'eventos': ev = {**corpo, 'id': 'ev%d' % (len(s.eventos) + 1), 'criado_em': corpo.get('criado_em') or '2026-11-16T18:40:00Z'}; s.eventos.append(ev); return resp(route, ev)
                return resp(route, {})
            if rq.method == 'PATCH' and '/rest/v1/' in u:
                corpo = json.loads(rq.post_data or '{}'); tab = u.split('/rest/v1/')[1].split('?')[0]; s.gravados.append((tab, corpo)); return resp(route, {**(VEI[0] if tab == 'veiculos' else {}), **corpo})
            if '/rest/v1/clientes' in u: return resp(route, CLI)
            if '/rest/v1/veiculos' in u: return resp(route, VEI)
            if '/rest/v1/produtos' in u: return resp(route, PROD)
            if '/rest/v1/ordens' in u: return resp(route, ORD)
            if '/rest/v1/os_itens' in u: return resp(route, [] if getattr(s, 'sem_itens', False) else ITENS)
            if '/rest/v1/orcamentos' in u: return resp(route, s.orcs)
            if '/rest/v1/eventos' in u: return resp(route, [e for e in s.eventos if 'ordem_id=eq.' not in u or ('ordem_id=eq.' + e['ordem_id']) in u])
            if '/rest/v1/config' in u:
                if getattr(s, 'config_erro', False): return resp(route, {'message': 'fora do ar'}, 500)
                return resp(route, {'dados': {'validadeDias': 7, 'garantiaDias': 90, **({'appAcessos': s.acessos} if s.acessos else {})}})
            return resp(route, [])
        pg.route('**/*.supabase.co/**', h)
    def escritas(s): return [p for p in s.pedidos if p[0] in ('POST', 'PATCH', 'PUT', 'DELETE') and '/auth/v1/' not in p[1]]
    def tabela(s, nome): return [c for tb, c in s.gravados if tb == nome]
def abrir(br, fake, url, plugin=True, disponivel=True, antes=None):
    ctx = br.new_context(viewport={'width': 390, 'height': 800}, has_touch=True, is_mobile=True)
    pg = ctx.new_page(); erros = []
    # TELA LIMPA (21/11/2026): no menu do OBD, o que não é do dia a dia fica dentro de um botão. O teste
    # abre o grupo antes de procurar o que está guardado nele, como a pessoa faz.
    GRUPOS_OBD = {'#obd-mais-abrir': ('#obd-foto', '#obd-cilindros', '#obd-testes', '#obd-apagar'),
                  '#obd-avancado-abrir': ('#obd-conf', '#obd-laudo', '#obd-calib', '#obd-ciclo', '#obd-contadores', '#obd-escolh', '#obd-padrao', '#obd-todas'),
                  '#obd-adaptador-abrir': ('#obd-desligar',)}
    def abre_grupo(sel):
        if not isinstance(sel, str) or '#obd-' not in sel: return
        for botao, dentro in GRUPOS_OBD.items():
            if any(sel.startswith(d) for d in dentro) and not sel.startswith('#obd-apagar-'):
                try:
                    if pg.evaluate("b => { const e = document.querySelector(b); return !!e && e.getAttribute('aria-expanded') === 'false'; }", botao):
                        pg.evaluate("b => document.querySelector(b).click()", botao); pg.wait_for_timeout(120)
                except Exception: pass
    def com_grupo(nome):
        original = getattr(pg, nome)
        def novo(sel, *a, **k):
            abre_grupo(sel); return original(sel, *a, **k)
        setattr(pg, nome, novo)
    for nome_ in ('click', 'wait_for_selector', 'query_selector', 'inner_text', 'locator', 'is_visible', 'is_disabled', 'get_attribute', 'query_selector_all', 'check', 'uncheck'): com_grupo(nome_)
    pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: d.accept())
    fake.instalar(pg)
    if plugin: pg.add_init_script(PLUGIN + ('' if disponivel else 'window.__disp=false;'))
    # aparelho já em uso antes dos orçamentos de teste (item 2.6: só conta aviso respondido depois da 1ª abertura do aparelho)
    pg.add_init_script("try { if (!localStorage.getItem('dtcar-app-avisos-desde')) localStorage.setItem('dtcar-app-avisos-desde', JSON.stringify('2026-01-01T00:00:00Z')); } catch (e) {}")
    if antes: pg.add_init_script(antes)
    pg.goto(url); pg.wait_for_timeout(500)
    return ctx, pg, erros
def entrar(pg, email='teste@dtcar.com', senha='certa'):
    pg.fill('#lg-email', email); pg.fill('#lg-senha', senha); pg.click('button[type=submit]'); pg.wait_for_timeout(700)
    if pg.locator('.tile').count(): pg.wait_for_timeout(900)  # as telas carregam os dados do sistema
def tela(pg, r): pg.goto(URL + '#/' + r); pg.wait_for_selector('.titulo b', timeout=15000); pg.wait_for_timeout(600)
def buscar_placa(pg, placa='abc1d23'): pg.fill('#ini-placa', placa); pg.wait_for_selector('#ini-carro, #ini-novo', timeout=5000)   # a busca é automática ao completar a placa (7 caracteres)
def textos(pg):
    # os detalhes do adaptador (protocolo, versão) ficam guardados no botão "detalhes": o teste abre antes de ler
    try: pg.evaluate("() => { const e = document.querySelector('#obd-adaptador-abrir'); if (e && e.getAttribute('aria-expanded') === 'false') e.click(); }"); pg.wait_for_timeout(60)
    except Exception: pass
    return pg.inner_text('body')
def rotulos(pg): return [re.sub(r'\s*\d+$', '', b).strip() for b in pg.locator('.tile b').all_inner_texts()]  # só o nome do botão (sem a legenda e sem a bolinha de avisos)
URL = 'http://localhost:8766/app/index.html'
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        # 1) tela de entrada, erros de preenchimento e senha errada
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False)
        t(pg.is_visible('#f-login'), 'abre na tela de entrada')
        pg.click('button[type=submit]'); t('Digite o seu usuário ou e-mail' in textos(pg), 'pede o usuário ou e-mail')
        pg.fill('#lg-email', 'a@b.com'); pg.click('button[type=submit]'); t('Digite a sua senha' in textos(pg), 'pede a senha')
        entrar(pg, 'a@b.com', 'errada'); t('E-mail ou senha incorretos' in textos(pg), 'senha errada avisa')
        t(pg.input_value('#lg-email') == 'a@b.com', 'mantém o e-mail digitado após o erro')
        pg.click('.ver'); t(pg.get_attribute('#lg-senha', 'type') == 'text', 'botão Mostrar revela a senha')
        # 2) login certo como administrador, sem plugin (navegador): sem oferta de digital
        entrar(pg); t('Fulano' in textos(pg) and 'Administrador' in textos(pg) and pg.locator('.saudacao .funcao').inner_text() == 'Administrador', 'entra como administrador (nome e acesso na saudação)')
        barras = rotulos(pg); t(barras == ROTULOS, 'dez botões na ordem combinada: %s' % barras)
        # o grupo tem título, e o do carro vem depois do da oficina: com 15 botões, lista única é parede
        titulos_grupo = [x.strip() for x in pg.locator('.grp-t').all_inner_texts()]
        t(titulos_grupo == ['Na oficina', 'No carro'], 'dois grupos, com título, na ordem: %s' % titulos_grupo)
        t(barras[-1] == 'Ler o carro (OBD)', 'Ler o carro é o último do Início')
        t(pg.locator('.grade').count() == 2, 'os botões ficam dentro dos dois grupos')
        t(pg.locator('.quadro').count() == 0, 'sem plugin não oferece a digital')
        t(not f.escritas(), 'não grava nada no banco: %s' % f.escritas())
        # cada botão abre a tela real do sistema, no modo app (?app=1), levando a marca de modo app
        # cada botão abre a tela do app correspondente (desenho do protótipo), sem sair do app
        TITULOS = ['Entrada no pátio', 'Iniciar serviço', 'Meus serviços', 'Orçamento', 'Agendar serviço', 'Agenda', 'Óleo e filtros', 'Histórico de serviços', 'Consultar O.S.',
                   'Ler o carro (OBD)', 'Módulos do carro', 'Teste de atuador', 'Aprendizados e calibrações', 'Programar bico']
        ROTAS = ['entrada', 'servico', 'meus', 'orcamento', 'agendar', 'agenda', 'oleo', 'historico', 'osconsulta',
                 'obd', 'modulos', 'atuadores', 'aprendizados', 'bico']
        for i, rota in enumerate(ROTAS):
            # do carro, o Início tem só LER O CARRO (botão 10); as outras telas abrem pelas abas de dentro dele
            if i <= 9: pg.goto(URL + '#/inicio'); pg.wait_for_selector('.tile', timeout=10000); pg.click('.tile >> nth=%d' % i)
            else: pg.goto(URL + '#/obd'); pg.wait_for_selector('.abas a', timeout=10000); pg.click('.abas a[href="#/%s"]' % rota)
            pg.wait_for_selector('.titulo b', timeout=10000); pg.wait_for_timeout(250)
            t(pg.url.endswith('#/' + rota) and pg.inner_text('.titulo b') == TITULOS[i], 'botão %d abre %s: %s / %s' % (i + 1, rota, pg.url, pg.inner_text('.titulo b')))
            t(pg.locator('.cab').count() == 1 and pg.locator('.cab button[aria-label="Voltar"]').count() == 1 and pg.locator('.nav').count() == 1, 'tela %s tem o cabeçalho com Voltar e a barra de baixo' % rota)
            t(pg.evaluate('document.documentElement.scrollWidth') <= 390, 'tela %s sem rolagem lateral' % rota)
            t(pg.evaluate("getComputedStyle(document.querySelector('.rodape')).position") == 'fixed' and pg.locator('.cab button[data-acao="tema"]').count() == 1, 'tela %s: rodapé fixo e botão de tema no alto' % rota)
            t(pg.locator('.nav a').count() == 5, 'tela %s: barra de baixo com 5 lugares' % rota)
        pg.click('.nav a[href="#/mais"]'); pg.wait_for_timeout(400); t('SEU ACESSO' in textos(pg).upper() and 'teste@dtcar.com' in textos(pg) and '2.0.0' in textos(pg) and 'SOBRE O APP' in textos(pg).upper(), 'Mais mostra o acesso e a versão 2.0.0')
        t(pg.locator('#bloco-digital').count() == 0, 'sem plugin o interruptor da digital não aparece')
        # recarregar mantém a sessão (sem digital)
        pg.reload(); pg.wait_for_selector('.nav', timeout=10000); pg.wait_for_timeout(300); t('SEU ACESSO' in textos(pg).upper(), 'recarregar mantém a sessão e a rota')
        # sair
        pg.click('text=Sair do app'); pg.wait_for_timeout(400); t(pg.is_visible('#f-login'), 'sair volta para a entrada')
        pg.reload(); pg.wait_for_timeout(500); t(pg.is_visible('#f-login'), 'depois de sair, recarregar pede a senha')
        t(not er, 'sem erro de script: %s' % er); ctx.close()
        # 3) consultor entra; mecânico, pendente e inativo não
        f = Fake('consultor'); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        t('Consultor' in textos(pg) and pg.locator('.tile').count() == len(ROTULOS), 'consultor entra com as %d telas' % len(ROTULOS)); ctx.close()
        for papel, ativo in (('mecanico', True), ('pendente', True), ('admin', False)):
            f = Fake(papel, ativo); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
            t(('não está liberado' in textos(pg) or 'acesso liberado pelo administrador' in textos(pg)) and pg.locator('.tile').count() == 0, 'recusa %s ativo=%s (padrão do papel)' % (papel, ativo))
            pg.reload(); pg.wait_for_timeout(500); t(pg.is_visible('#f-login'), 'recusado não fica logado após recarregar (%s)' % papel); ctx.close()
        # 3b) acessos definidos pelo administrador em Sistema › Equipe (config.appAcessos)
        f = Fake('consultor', True, {UID: {'entra': False, 'telas': []}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        t('não está liberado para o seu login' in textos(pg) and pg.locator('.tile').count() == 0, 'consultor desligado em Equipe não entra'); ctx.close()
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['oleo', 'historico']}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        barras = rotulos(pg); t(barras == ['Óleo e filtros', 'Histórico de serviços'] and 'Mecânico' in textos(pg), 'mecânico liberado vê só as telas marcadas: %s' % barras)
        tela(pg, 'oleo'); t(pg.locator('.nav a').count() == 2, 'a barra de baixo só tem o Início e o Mais quando as telas liberadas não são dela')
        pg.goto(URL + '#/agendar'); pg.wait_for_timeout(600); t(pg.locator('.tile').count() == 2 and pg.locator('#ag-nome').count() == 0, 'tela não liberada cai no Início')
        pg.goto(URL + '#/ajuda'); pg.wait_for_timeout(500); t('Óleo e filtros, Histórico de serviços' in textos(pg), 'Mais mostra as telas liberadas'); ctx.close()
        f = Fake('consultor', True, {UID: {'entra': True, 'telas': []}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        t(pg.locator('.tile').count() == 0 and 'Nenhuma tela liberada' in textos(pg), 'liberado sem tela: entra e vê o aviso'); ctx.close()
        f = Fake('admin', True, {UID: {'entra': True, 'telas': ['oleo', 'obd']}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        barras = rotulos(pg); t('Ler o carro (OBD)' in barras and 'Agendar' in barras and 'Módulos do carro' not in barras and 'Aprendizados' not in barras, 'o administrador vê todas as telas; do carro, o Início mostra só LER O CARRO: %s' % barras)
        tela(pg, 'obd'); abas = pg.locator('.abas a').all_inner_texts(); t(any('Módulos' in a for a in abas) and any('Aprendizados' in a for a in abas), 'e Módulos e Aprendizados ficam dentro de Ler o carro (abas): %s' % abas); ctx.close()
        # horário de uso (Equipe): fora dele o colaborador não entra; o administrador entra sempre; a agenda do mecânico não tem o aviso do WhatsApp
        fora = {'de': '00:00', 'ate': '00:01', 'dias': [0, 1, 2, 3, 4, 5, 6]}; dentro = {'de': '00:00', 'ate': '23:59', 'dias': [0, 1, 2, 3, 4, 5, 6]}
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['oleo', 'agendar'], 'horario': fora}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        t('Fora do horário de trabalho' in textos(pg) and pg.locator('.tile').count() == 0 and pg.is_visible('#f-login'), 'mecânico fora do horário de uso não entra e vê o horário')
        ctx.close()
        f = Fake('admin', True, {UID: {'entra': True, 'telas': ['oleo'], 'horario': fora}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        t(pg.locator('.tile').count() > 1 and pg.is_visible('#f-login') is False, 'administrador não tem limite de horário (e vê todas as telas)'); ctx.close()
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['oleo', 'agendar'], 'horario': dentro}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        # Agendar deixou de valer para o mecânico (revisão do Codex, 23/11/2026): o banco recusa a gravação desse papel,
        # então a tela nem é oferecida — melhor que um formulário que nunca grava.
        t(rotulos(pg) == ['Óleo e filtros'], 'mecânico dentro do horário entra, sem a tela Agendar (o banco recusa esse papel)')
        t(not f.lidas_abertas and {'ordens', 'produtos', 'config', 'orcamentos'} <= f.lidas_mec, 'mecânico só lê as visões sem valores: %s / %s' % (f.lidas_mec, f.lidas_abertas))
        pg.goto(URL + '#/agendar'); pg.wait_for_timeout(600)
        t(pg.locator('#ag-nome').count() == 0, 'tentar abrir Agendar pela rota cai no Início'); ctx.close()
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['oleo', 'orcamento']}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        t(rotulos(pg) == ['Entrada no pátio', 'Orçamentos', 'Óleo e filtros'], 'mecânico liberado pode pedir orçamento (o pedido não tem preço); a Entrada no pátio acompanha o orçamento'); ctx.close()
        # Ajustes fora do ar no login: não entra (nem libera por padrão)
        f = Fake('consultor', True, {UID: {'entra': False, 'telas': []}}); f.config_erro = True; ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        t('Confira a internet' in textos(pg) and pg.locator('.tile').count() == 0, 'sem os Ajustes no login, o app não libera ninguém'); ctx.close()
        # 4) digital: oferta depois do primeiro login, "agora não", e ligar
        f = Fake(); ctx, pg, er = abrir(br, f, URL); entrar(pg)
        t(pg.is_visible('.quadro') and 'Entrar com a digital?' in textos(pg), 'oferece a digital após o primeiro login')
        pg.click('text=Agora não'); t(pg.locator('.quadro').count() == 0, 'agora não fecha o quadro')
        pg.reload(); pg.wait_for_timeout(600); t(pg.locator('.quadro').count() == 0, 'depois de recusar não oferece de novo')
        pg.goto(URL + '#/mais'); pg.wait_for_selector('#bloco-digital', timeout=10000); pg.wait_for_timeout(200)
        t(pg.is_visible('#bloco-digital') and pg.get_attribute('[data-acao=chave-digital]', 'aria-checked') == 'false', 'Ajuda mostra a chave desligada')
        pg.click('[data-acao=chave-digital]'); pg.wait_for_timeout(500)
        cofre = pg.evaluate('window.__cofre')
        t(cofre and cofre['password'] == f.refresh and cofre['server'] == 'br.com.dtcarcentroautomotivo.gestao', 'cofre guarda só a chave de renovação: %s' % cofre)
        t(cofre['password'] != 'certa', 'a senha nunca vai para o cofre')
        t(pg.get_attribute('[data-acao=chave-digital]', 'aria-checked') == 'true', 'chave fica ligada')
        t(pg.evaluate("localStorage.getItem('dtcar-app-digital')") == '1', 'marca a digital como ligada')
        # 5) app aberto de novo (a leitura da digital vale só até fechar o app): pede a digital e usa a sessão do aparelho
        pg.evaluate("sessionStorage.removeItem('dtcar-app-aberto')"); pg.evaluate('window.__chamadas = []'); pg.reload(); pg.wait_for_timeout(2500)
        t('Fulano' in textos(pg) and pg.locator('.nav').count() == 1, 'reabrir com a digital entra no app')
        t(pg.evaluate("sessionStorage.getItem('dtcar-app-aberto')") == '1', 'marca que a digital já foi lida nesta abertura')
        # voltando do sistema para a tela de botões (mesma abertura): não pede a digital de novo
        pg.reload(); pg.wait_for_timeout(1200)  # a lista de chamadas do plugin recomeça a cada carga da página
        t(pg.locator('.nav').count() == 1 and pg.evaluate('window.__chamadas.filter(x => x === "verify").length') == 0, 'voltar do sistema não pede a digital de novo')
        t(pg.evaluate('window.__cofre')['password'] == f.refresh, 'cofre acompanha a chave da sessão atual')
        # sair com a digital: só tranca
        n0 = len(f.pedidos); pg.click('text=Sair do app'); pg.wait_for_timeout(2500)
        t('verify' in pg.evaluate('window.__chamadas'), 'sair com a digital tranca: ao abrir de novo pede a digital')
        t(any(p[1] == '/auth/v1/token' and 'refresh_token' in p[2] for p in f.pedidos[n0:]), 'depois de trancar, a sessão volta pelo cofre (não ficou no aparelho)')
        t(pg.evaluate("localStorage.getItem('dtcar-app-digital')") == '1' and pg.evaluate('window.__cofre') is not None, 'sair com a digital mantém o cofre')
        # digital cancelada: mostra o botão e avisa
        pg.evaluate("window.__ok = false; sessionStorage.removeItem('dtcar-app-aberto')"); pg.reload(); pg.wait_for_timeout(1200)
        t(pg.is_visible('text=ENTRAR COM A DIGITAL'), 'tela da digital aparece'); t('Não deu para ler a digital' in textos(pg) or pg.is_visible('#aviso'), 'avisa quando a leitura falha')
        # usar senha: apaga o cofre
        pg.click('text=Entrar com usuário e senha'); pg.wait_for_timeout(600)
        t(pg.is_visible('#f-login') and pg.evaluate('window.__cofre') is None and pg.evaluate("localStorage.getItem('dtcar-app-digital')") is None, 'entrar com senha apaga o cofre e a marca')
        t(not f.escritas(), 'nenhuma gravação no banco'); t(not er, 'sem erro de script: %s' % er); ctx.close()
        # 6) chave de renovação inválida no cofre: volta para a senha e apaga o cofre
        f = Fake(); ctx, pg, er = abrir(br, f, URL); entrar(pg); pg.click('text=LIGAR A DIGITAL'); pg.wait_for_timeout(500)
        f.refresh = 'outra'; pg.evaluate("Object.keys(localStorage).filter(k => k.indexOf('auth-token') > 0).forEach(k => localStorage.removeItem(k)); sessionStorage.removeItem('dtcar-app-aberto')"); pg.reload(); pg.wait_for_timeout(1500)
        t(pg.is_visible('#f-login') and 'Entre com a senha de novo' in textos(pg), 'cofre vencido pede a senha')
        t(pg.evaluate('window.__cofre') is None, 'cofre vencido é apagado'); ctx.close()
        # 7) perfil não permitido na digital: recusa e apaga o cofre
        f = Fake(); ctx, pg, er = abrir(br, f, URL); entrar(pg); pg.click('text=LIGAR A DIGITAL'); pg.wait_for_timeout(500)
        f.papel = 'mecanico'; pg.evaluate("sessionStorage.removeItem('dtcar-app-aberto')"); pg.reload(); pg.wait_for_timeout(1500)
        t('Este app não está liberado para o seu login' in textos(pg) and pg.evaluate('window.__cofre') is None, 'papel mudado para mecânico é barrado na digital'); ctx.close()
        # 8) telas do app 2.0 com as regras do sistema (dados de mentira)
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        pg.wait_for_timeout(500)
        t(pg.evaluate("[...document.querySelectorAll('.acao-arte img, .linhas-arte img')].every(i => i.complete && i.naturalWidth > 0)"), 'as artes dos botões do Início carregam')
        t(pg.locator('.tile').first.bounding_box()['height'] >= 44, 'botão com altura de toque')
        t(pg.evaluate("getComputedStyle(document.body).fontFamily").startswith('Roboto'), 'fonte do visual aprovado (a do aparelho)')
        # Início: placa do cadastro (a busca é automática ao completar a placa) → carro aparece, sem consulta paga; a placa NÃO vai sozinha para as outras telas
        buscar_placa(pg); t('GOL 1.0' in textos(pg) and 'JOÃO DA SILVA' in textos(pg), 'placa do cadastro mostra o carro e o dono no Início')
        t(not any('/functions/v1/placa' in p[2] for p in f.pedidos), 'placa do cadastro não chama a consulta paga')
        ini = pg.inner_text('#ini-carro'); t('Dar entrada' in ini and 'Abrir orçamento' in ini and 'Ver histórico' in ini, 'o carro do Início oferece Dar entrada, Abrir orçamento e Ver histórico')
        t(pg.locator('#ini-novo').count() == 0, 'carro cadastrado não mostra o cartão "Sem cadastro"')
        tela(pg, 'oleo'); t(pg.input_value('#ol-placa') == '' and pg.locator('#veic').count() == 0 and pg.locator('#carro-inicio').count() == 1, 'a placa do Início não entra sozinha na tela de óleo: só é oferecida')
        def placa_na_tela(id_):
            pg.fill('#' + id_, 'abc1d23'); pg.keyboard.press('Enter'); pg.wait_for_selector('#veic', timeout=5000)
        # "Usar este" põe o carro do Início na tela
        pg.click('#carro-inicio .usar'); pg.wait_for_selector('#veic', timeout=5000); t('GOL 1.0' in pg.inner_text('#veic'), 'Usar este traz o carro do Início')
        pg.click('button[aria-label="Trocar o carro"]'); pg.wait_for_timeout(200); t(pg.locator('#veic').count() == 0, 'a lixeira troca o carro')
        # Óleo: litragem, viscosidade e filtros, com o estoque na frente
        placa_na_tela('ol-placa'); pg.wait_for_selector('#ol-oleo', timeout=20000); tx = textos(pg)
        t('Litragem' in tx and ' L' in tx and 'Viscosidade' in tx, 'óleo mostra litragem e viscosidade pela placa')
        t(pg.locator('.oleo-linha .visc b').count() >= 1 and pg.locator('.oleo-linha .visc b').first.inner_text().strip() not in ('', '—') and pg.locator('.oleo-linha .visc div').count() >= 2 and 'Norma' in tx and 'Fonte' in tx and pg.locator('text=Ver detalhes').count() == 0, 'viscosidade e quantidade em destaque (duas caixas), com norma e fonte à vista')
        t('FILTRO DE ÓLEO' in tx.upper() and 'Em estoque' in tx and 'PSL560' in tx, 'filtro de óleo do estoque aparece em primeiro')
        pg.click('text=Ocultar filtros'); pg.wait_for_timeout(200); t(pg.locator('#ol-filtros').count() == 0 and pg.is_visible('text=Ver filtros'), 'botão esconde os filtros')
        # sair da tela e voltar: a placa foi embora
        tela(pg, 'historico'); tela(pg, 'oleo'); t(pg.input_value('#ol-placa') == '' and pg.locator('#veic').count() == 0, 'sair da tela sem gravar limpa a placa')
        t(pg.locator('.sistema[data-sistema]').count() == 0 and pg.locator('a[href="#/peca"]').count() == 0, 'a consulta de peças por catálogo saiu do app 2.0')
        # Histórico: O.S. do carro, da mais nova para a mais antiga, com os serviços
        tela(pg, 'historico'); placa_na_tela('hs-placa'); pg.wait_for_selector('text=REVISÃO COMPLETA', timeout=10000); tx = textos(pg)
        t(tx.index('10/11/2026') < tx.index('02/09/2026') and 'PASTILHAS DE FREIO DIANTEIRAS' in tx and 'SUBST. DE ÓLEO E FILTROS' in tx, 'histórico lista as O.S. com os serviços, da mais nova para a mais antiga')
        t('80.000 km' in tx and '1920' in tx and pg.locator('button.os[data-os="o2"] .et').inner_text() == 'Aprovado · em execução', 'histórico mostra KM, número da O.S. e a etapa escrita')
        # Consultar O.S.: abertura, situação, serviços, total e link para a O.S. no modo app
        tela(pg, 'osconsulta'); placa_na_tela('oc-placa'); tx = textos(pg)
        t('OS 01920' in tx and 'Aprovado · em execução' in tx and 'R$\xa0900,00' in tx and 'Fechada' in tx, 'consulta de O.S. mostra situação escrita e total')
        t(pg.locator('a[href*="index.html"]').count() == 0 and pg.locator('button[data-os="o2"]').count() == 1, 'nenhum link para o sistema: a O.S. abre no leiaute do app')
        pg.click('button[data-os="o2"]'); pg.wait_for_selector('.quadro', timeout=10000); pg.wait_for_timeout(500); q = pg.inner_text('.quadro')
        t('OS 01920' in q and 'Aprovado · em execução' in q and 'REVISÃO COMPLETA' in q and 'PASTILHAS DE FREIO DIANTEIRAS' in q and 'R$\xa0900,00' in q, 'quadro da O.S. no app: etapa escrita, serviços e total (administrador vê valores)')
        pg.click('#os-orcar'); pg.fill('#os-area', 'Orçar também o terminal de direção'); pg.click('#os-orcar-gravar'); pg.wait_for_timeout(700)
        t(len(f.tabela('eventos')) == 1 and f.tabela('eventos')[0]['tipo'] == 'a_orcar' and f.tabela('eventos')[0]['texto'] == 'ORÇAR TAMBÉM O TERMINAL DE DIREÇÃO' and f.tabela('eventos')[0]['usuario_nome'] == 'Fulano de Teste', 'itens a orçar vão para o histórico da O.S. (evento a_orcar) com o nome: %s' % f.tabela('eventos'))
        t('ORÇAR TAMBÉM O TERMINAL DE DIREÇÃO' in pg.inner_text('.quadro').upper() and 'ITENS A ORÇAR' in pg.inner_text('.quadro').upper(), 'o quadro mostra o que foi pedido')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        pg.click('button[data-os="o1"]'); pg.wait_for_selector('.quadro'); pg.wait_for_timeout(400); t(pg.locator('#os-orcar').count() == 0 and 'Fechada' in pg.inner_text('.quadro'), 'O.S. fechada não aceita itens a orçar'); pg.keyboard.press('Escape')
        # Orçamentos: o pedido abre direto no formulário (sem botão "novo"); avisos (aprovado), abertos e acréscimo ao pedido
        tela(pg, 'orcamento'); pg.click('[data-aba="abertos"]'); tx = textos(pg); pg.click('[data-aba="novo"]')
        t(pg.locator('#pd-area').count() == 1 and pg.locator('#orc-novo').count() == 0, 'Orçamento abre direto no formulário do pedido')
        t('ORC-00006 aprovado' in tx and '1920' in tx and 'ORC-00007' not in tx, 'aviso de aprovado só para quem pediu, com o número da O.S.')
        t('ORC-00005' in tx and 'Enviado' in tx and 'Barulho na suspensão' not in tx and 'ORC-00006' not in tx.split('Orçamentos abertos')[1], 'lista só os orçamentos abertos, fechados numa barra de uma linha')
        pg.click('[data-aba="abertos"]'); pg.click('button[data-orc="orc1"]'); pg.wait_for_timeout(300); t('Barulho na suspensão' in textos(pg) and pg.locator('button[data-acrescentar="orc1"]').count() == 1, 'tocar na barra abre o pedido e o botão de acrescentar')
        t(pg.locator('.nav .bol').count() == 1 and pg.locator('.nav .bol').inner_text() == '1', 'o item Orçamentos da barra de baixo mostra 1 aviso')
        pg.click('button[data-visto="orc2"]'); pg.wait_for_timeout(500); t('ORC-00006 aprovado' not in textos(pg) and pg.locator('.nav .bol').count() == 0, 'OK no aviso tira o aviso (fica guardado no aparelho)')
        # função ainda não publicada no Supabase (404 sem CORS): a mensagem diz a causa certa, não "sem internet" (bug visto pelo Danilo em 16/11 às 21h)
        f.sem_funcao = True; pg.click('button[data-acrescentar="orc1"]'); pg.fill('#ac-area', 'Palhetas'); pg.click('#ac-gravar'); pg.wait_for_timeout(1500)
        t('falta publicar a função "pedido"' in textos(pg) and 'Confira a internet' not in textos(pg), 'função não publicada: avisa que falta publicar, não culpa a internet: %s' % textos(pg)[-300:])
        f.sem_funcao = False; pg.click('#ac-gravar'); pg.wait_for_timeout(800)
        t(f.funcao_pedido[-1] == {'acao': 'acrescentar', 'id': 'orc1', 'texto': 'PALHETAS'} and '— Fulano de Teste, 16/11/2026 15:31: PALHETAS' in textos(pg), 'acrescentar manda o texto para a função pedido e mostra a linha no pedido')
        pg.click('[data-aba="novo"]'); t('Busque a placa para começar' in pg.inner_text('#pd-enviar') and pg.locator('#pd-enviar').is_disabled(), 'pedido novo exige a placa (o botão trava e diz o motivo)')
        pg.wait_for_timeout(600); pg.fill('#pd-placa', 'abc1d23'); pg.keyboard.press('Enter'); pg.wait_for_selector('#veic', timeout=5000); t('JOÃO DA SILVA' in textos(pg) and pg.locator('#pd-nome').count() == 0, 'placa do cadastro traz carro e dono; não pede o nome')
        t('Escreva o pedido' in pg.inner_text('#pd-enviar') and pg.locator('#pd-enviar').is_disabled(), 'sem o pedido escrito o botão fica travado e diz o que falta')
        # sistemas do carro (opcional, 18/11): Freios → pastilha pede a posição; marca Dianteira; bieleta 2 un.
        pg.click('#pd-sis-abrir'); pg.wait_for_selector('#sis-carro')
        t(pg.locator('#sis-carro [data-sis]').count() >= 6 and 'Freios' in pg.inner_text('#sis-carro'), 'pedido mostra os sistemas do carro com ícones')
        pg.click('#sis-carro [data-sis="fr"]'); pg.wait_for_selector('#sis-pecas'); pg.click('[data-peca="Pastilha de freio"] .peca-topo'); pg.wait_for_timeout(200)
        t('Escolha a posição' in textos(pg), 'item marcado sem posição pede a posição')
        pg.click('[data-peca="Pastilha de freio"] .peca-pos button:has-text("Diant.")'); pg.click('button:has-text("Pronto: voltar aos sistemas")'); pg.click('#sis-carro [data-sis="sd"]'); pg.wait_for_selector('#sis-pecas')
        pg.click('[data-peca="Bieleta"] .peca-topo'); pg.click('[data-peca="Bieleta"] .peca-q button:has-text("2")'); pg.click('button:has-text("Pronto: voltar aos sistemas")'); pg.wait_for_timeout(200)
        t('SUBST. PASTILHA DE FREIO DIANTEIRA' in pg.inner_text('#pd-marcados') and '2× SUBST. BIELETA' in pg.inner_text('#pd-marcados') and pg.locator('#sis-carro [data-sis="fr"] .bolinha').inner_text() == '1', 'lista dos marcados com nome, posição e quantidade')
        pg.fill('#pd-area', 'Pastilhas e discos dianteiros'); pg.evaluate("(() => { const b = document.querySelector('#pd-enviar'); b.click(); b.click(); })()"); pg.wait_for_timeout(1200)
        novos = [d for d in f.funcao_pedido if d['acao'] == 'novo']
        t(len(novos) == 1 and novos[0]['texto'] == 'PASTILHAS E DISCOS DIANTEIROS' and novos[0].get('itens') == [{'descricao': 'SUBST. PASTILHA DE FREIO DIANTEIRA', 'qtd': 1}, {'descricao': 'SUBST. BIELETA', 'qtd': 2}] and novos[0]['placa'] == 'ABC1D23' and novos[0]['veiculo_id'] == 'v1' and novos[0]['cliente_id'] == 'c1' and novos[0]['cliente']['nome'] == 'JOÃO DA SILVA' and not any('valor_unit' in i for i in novos[0]['itens']) and not f.tabela('rpc/orcamento_salvar'), 'pedido vai pela função pedido (itens sem preço, sem orcamento_salvar; dois toques = um pedido): %s' % novos)
        t('ORC-00012 criado' in textos(pg) and pg.locator('a[href*="index.html"]').count() == 0, 'o aviso confirma o envio sem levar ao sistema')
        pg.click('[data-aba="abertos"]'); t('ORC-00012' in pg.inner_text('main') and pg.locator('#veic').count() == 0 and pg.input_value('#pd-area') == '', 'o pedido novo aparece em Orçamentos abertos e o formulário volta limpo'); pg.click('button[data-orc="orc-app12"]'); pg.wait_for_timeout(300); t('PASTILHAS E DISCOS DIANTEIROS' in textos(pg), 'abrir a barra do pedido novo mostra o texto')
        # pedido para carro fora do cadastro: modelo à mão e cliente digitado
        pg.click('[data-aba="novo"]'); pg.wait_for_timeout(800); pg.fill('#pd-placa', 'QWE4R56'); pg.keyboard.press('Enter'); pg.wait_for_selector('.achou.nao:has-text("Digite o modelo")', timeout=8000)
        pg.fill('#mm-modelo', 'onix 1.0'); pg.fill('#mm-ano', '2020'); pg.fill('#pd-nome', 'Maria Nova'); pg.fill('#pd-whats', '27988887777'); pg.fill('#pd-area', 'Troca de óleo'); pg.click('#pd-enviar'); pg.wait_for_timeout(1200)
        d = f.funcao_pedido[-1]; t(d['placa'] == 'QWE4R56' and d['veiculo'] == {'marca': '', 'modelo': 'ONIX 1.0', 'ano': '2020'} and d['cliente'] == {'nome': 'MARIA NOVA', 'telefone': '27988887777'} and d['veiculo_id'] == '' and not f.tabela('clientes') and not f.tabela('veiculos'), 'carro e cliente só digitados vão no pedido, sem cadastrar: %s' % d)
        # sem nome: DIVERSOS (o sistema não aceita pedido sem cliente)
        pg.wait_for_timeout(500); pg.fill('#pd-placa', 'QWE4R56'); pg.keyboard.press('Enter'); pg.wait_for_selector('.achou.nao', timeout=8000); pg.fill('#mm-modelo', 'celta'); pg.fill('#pd-area', 'Barulho no motor'); pg.click('#pd-enviar'); pg.wait_for_timeout(1200)
        d = f.funcao_pedido[-1]; t(d['cliente']['nome'] == 'DIVERSOS' and d['texto'] == 'BARULHO NO MOTOR', 'sem nome do cliente o pedido vai como DIVERSOS: %s' % d['cliente'])
        # chave de serviço de motor (gancho do termo, que vem na próxima etapa): desligada de início; ligada, marca o texto do pedido
        t(pg.get_attribute('#bloco-motor [data-acao=chave-motor]', 'aria-checked') == 'false', 'a chave Serviço de motor começa desligada')
        pg.wait_for_timeout(500); pg.fill('#pd-placa', 'QWE4R56'); pg.keyboard.press('Enter'); pg.wait_for_selector('.achou.nao', timeout=8000); pg.fill('#mm-modelo', 'celta'); pg.fill('#pd-area', 'Retífica'); pg.click('#bloco-motor [data-acao=chave-motor]'); pg.click('#pd-enviar'); pg.wait_for_timeout(1200)
        d = f.funcao_pedido[-1]; t(d['texto'] == 'RETÍFICA\nSERVIÇO DE MOTOR', 'com a chave ligada o pedido leva SERVIÇO DE MOTOR no texto: %s' % d['texto'])
        pg.wait_for_timeout(400); pg.fill('#pd-placa', 'abc1d23'); pg.keyboard.press('Enter'); pg.wait_for_selector('#veic'); pg.goto(URL + '#/mais'); pg.wait_for_selector('.nav'); tela(pg, 'orcamento')
        t(pg.locator('#veic').count() == 0 and pg.locator('#orc-abertos').count() == 1, 'sair do pedido sem enviar limpa tudo')
        # Início: consulta rápida da placa mostra O.S. e orçamentos abertos e o histórico, e abre a O.S. no app
        pg.goto(URL + '#/inicio'); pg.wait_for_selector('.tile'); pg.fill('#ini-placa', ''); buscar_placa(pg); pg.wait_for_selector('#ini-situacao'); tx = pg.inner_text('#ini-situacao') + pg.inner_text('#ini-ultimos')
        t('1920' in tx and 'Aprovado · em execução' in tx and 'ORC-00005' in tx and 'ORC-00012' in tx and '1900' in tx and 'R$' not in tx, 'Início: situação da placa com O.S. e orçamentos abertos e os últimos serviços, sem preço')
        pg.click('#ini-situacao button[data-os="o2"]'); pg.wait_for_selector('.quadro'); pg.wait_for_timeout(600); t('REVISÃO COMPLETA' in pg.inner_text('.quadro'), 'tocar na O.S. do Início abre o quadro da O.S.'); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        # Agendar: calendário do mês inteiro com feriados; grava na agenda e abre a mensagem do WhatsApp pronta
        f.gravados.clear(); tela(pg, 'agendar'); placa_na_tela('ag-placa'); pg.wait_for_timeout(300)
        t(pg.input_value('#ag-nome') == 'JOÃO DA SILVA' and pg.input_value('#ag-whats') == '(27) 99999-0000', 'agendar entra com o dono do carro')
        t(pg.locator('.cal-dia').count() >= 28 and pg.locator('.cal-sem span').count() == 7, 'calendário do mês inteiro')
        t(pg.locator('.cal-dia[aria-pressed=true]').inner_text().startswith(str(int(HOJE[8:10]))) and str(int(HOJE[8:10])) in pg.locator('.cal-dia[aria-pressed=true]').inner_text(), 'hoje vem marcado')
        t(pg.locator('.cal-dia[aria-pressed=true] i').inner_text() == '2', 'o dia mostra quantos serviços já tem (cancelado não conta)')
        # vai até dezembro: Natal em laranja (feriado), com o nome ao escolher
        ano_natal = int(HOJE[:4]) + (1 if HOJE[5:] > '12-25' else 0)   # depois do Natal, usa o Natal do ano que vem
        while 'dezembro de %d' % ano_natal not in pg.locator('#ag-mes').inner_text(): pg.click('button[aria-label="Próximo mês"]'); pg.wait_for_timeout(150)
        natal = pg.locator('.cal-dia.feriado', has_text='25'); t(natal.count() == 1 and 'Natal' in natal.get_attribute('aria-label'), 'feriado em cor diferente com o nome: %s' % (natal.count() and natal.get_attribute('aria-label')))
        natal.click(); pg.wait_for_timeout(200); t('Natal' in pg.inner_text('#ag-feriado') and 'feriado: Natal' in pg.inner_text('.acao .resumo'), 'escolher o feriado avisa e deixa agendar')
        # virada de ano e feriados móveis (Páscoa 2025/2026/2027), conferidos pelo próprio módulo
        pg.click('button[aria-label="Próximo mês"]'); pg.wait_for_timeout(200); t('janeiro de %d' % (ano_natal + 1) in pg.locator('#ag-mes').inner_text() and pg.locator('.cal-dia.feriado', has_text='1').first.get_attribute('aria-label').endswith('Confraternização Universal'), 'calendário vira o ano e marca o Ano-Novo')
        fer = pg.evaluate("""async () => { const m = await import('./telas.js?v=2'); const f26 = m.feriadosDoAno(2026), f27 = m.feriadosDoAno(2027), f25 = m.feriadosDoAno(2025);
          return [f26['2026-04-03'], f26['2026-02-16'], f26['2026-02-17'], f26['2026-06-04'], f26['2026-04-13'], f27['2027-03-26'], f25['2025-04-18'], f26['2026-08-22'], f26['2026-11-20']]; }""")
        t(fer == ['Sexta-feira Santa', 'Carnaval', 'Carnaval', 'Corpus Christi', 'N. Sra. da Penha (ES)', 'Sexta-feira Santa', 'Sexta-feira Santa', 'Aniversário de Colatina', 'Consciência Negra'], 'feriados móveis e locais certos: %s' % fer)
        # volta até o mês atual (o botão desabilita nele) — independe do mês em que o teste roda (em dezembro falhava)
        for _ in range(30):
            if pg.locator('button[aria-label="Mês anterior"]').is_disabled(): break
            pg.click('button[aria-label="Mês anterior"]'); pg.wait_for_timeout(150)
        t(pg.locator('button[aria-label="Mês anterior"]').is_disabled(), 'não volta para antes do mês atual')
        pg.click('.btn-chip:has-text("Freios")'); pg.click('.hora:has-text("09:30")'); pg.locator('.cal-dia:not([disabled])').last.click(); pg.wait_for_timeout(200)
        dia_escolhido = pg.locator('.cal-dia[aria-pressed=true]').get_attribute('aria-label')
        t('Freios' in pg.inner_text('.acao .resumo') and '09:30' in pg.inner_text('.acao .resumo'), 'resumo mostra serviço, dia e horário')
        t(pg.locator('.zap-mini').count() == 1 and pg.locator('.marcar').count() == 0, 'aviso pelo WhatsApp é um botão pequeno (sem o botão grande)')
        pg.click('text=Agendar e avisar o cliente'); pg.wait_for_selector('.quadro', timeout=10000)
        ag = f.tabela('agendamentos'); t(len(ag) == 1 and ag[0]['servico'] == 'Freios' and ag[0]['hora'] == '09:30' and ag[0]['cliente_id'] == 'c1' and ag[0]['veiculo_id'] == 'v1' and ag[0]['situacao'] == 'agendado' and ag[0]['data'][:7] == HOJE[:7], 'agendamento gravado: %s' % (ag and ag[0]))
        zap = pg.locator('.quadro a:has-text("WhatsApp")').get_attribute('href'); t(zap.startswith('https://wa.me/5527999990000') and 'Freios' in __import__('urllib.parse').parse.unquote(zap) and 'Mensagem%20gerada%20pelo%20sistema' in zap.replace('+', '%20'), 'mensagem do WhatsApp pronta no padrão da DTCar')
        pg.click('.quadro >> text=Voltar ao Início'); pg.wait_for_selector('.tile')
        t(not er, 'sem erro de script nas telas: %s' % er); ctx.close()
        # ENTRADA NO PÁTIO (app 2.0): cadastra o dono e o carro e manda a entrada como pedido de orçamento; nada de O.S.; tudo em CAIXA ALTA; KM vazio = 0
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        pg.fill('#ini-placa', 'XYZ9K88'); pg.wait_for_selector('#ini-novo', timeout=8000); tx = pg.inner_text('#ini-novo')
        t('Sem cadastro' in tx and 'ARGO' in tx and pg.locator('#ent-nome').count() == 1 and pg.locator('#ini-cadastrar').count() == 1, 'placa nova no Início: o carro vem da consulta, marcado "Sem cadastro", com os campos do dono')
        t(pg.get_attribute('#bloco-motor [data-acao=chave-motor]', 'aria-checked') == 'false', 'Serviço de motor começa desligado')
        pg.fill('#ent-rec', 'barulho na frente'); f.falha_veiculo = True; pg.click('#ini-cadastrar'); pg.wait_for_timeout(1200)
        t('Não foi possível registrar a entrada' in textos(pg) and len(f.tabela('clientes')) == 1 and not [d for d in f.funcao_pedido if d['acao'] == 'novo'], 'falha no meio do cadastro: avisa e não manda o pedido')
        pg.wait_for_timeout(300); pg.dblclick('#ini-cadastrar'); pg.wait_for_timeout(1500)
        cl = f.tabela('clientes'); vv = f.tabela('veiculos')
        t(len(cl) == 1 and cl[0]['nome'] == 'DIVERSOS', 'sem nome do dono o cliente é gravado como DIVERSOS, e o reenvio depois da falha reaproveita o cliente (não duplica): %s' % cl)
        vv = vv[-1:]; t(len(vv) == 1 and vv[0]['placa'] == 'XYZ9K88' and vv[0]['marca'] == 'FIAT' and vv[0]['modelo'] == 'ARGO DRIVE 1.0' and vv[0]['km_atual'] == 0 and vv[0]['cliente_id'] == 'c-novo' and vv[0]['chassi'] == '9BD358A1XNY000001', 'o carro novo é cadastrado com os dados da consulta, KM 0 e ligado ao dono: %s' % vv)
        ped = [d for d in f.funcao_pedido if d['acao'] == 'novo']
        t(len(ped) == 1 and ped[0]['texto'] == 'BARULHO NA FRENTE\nENTRADA PELO APP · KM 0' and ped[0]['placa'] == 'XYZ9K88' and ped[0]['veiculo_id'] == 'v-novo' and ped[0]['cliente_id'] == 'c-novo' and not f.tabela('ordens'), 'a entrada vai como pedido (dois toques = um pedido), em CAIXA ALTA, sem abrir O.S.: %s' % ped)
        t('Entrada registrada' in textos(pg) and pg.locator('#ini-novo').count() == 0, 'avisa que a entrada foi registrada e o cartão de cadastro some')
        # carro já cadastrado, com a chave de serviço de motor e KM maior: atualiza o KM e marca o pedido
        pg.fill('#ini-placa', ''); pg.fill('#ini-placa', 'ABC1D23'); pg.wait_for_selector('#ini-carro'); f.gravados.clear(); pg.click('[data-ini=entrada]'); pg.wait_for_selector('#ent-registrar', timeout=8000)
        t(pg.url.endswith('#/entrada') and pg.locator('#veic').count() == 1 and '1920' in pg.inner_text('#ent-aviso'), 'Dar entrada leva o carro do Início para a tela de entrada e avisa que já há O.S. aberta')
        t(pg.locator('#ent-nome').count() == 0 and 'JOÃO DA SILVA' in pg.inner_text('#ent-dono'), 'carro cadastrado não pede o dono de novo')
        pg.fill('#ent-km', '85.500'); pg.click('#bloco-motor [data-acao=chave-motor]'); pg.click('#ent-registrar'); pg.wait_for_timeout(1500)
        ped = [d for d in f.funcao_pedido if d['acao'] == 'novo'][-1]
        t(ped['texto'] == 'ENTRADA PELO APP · KM 85500\nSERVIÇO DE MOTOR' and ped['veiculo_id'] == 'v1' and ped['cliente_id'] == 'c1' and not f.tabela('clientes'), 'entrada de carro cadastrado com serviço de motor: %s' % ped['texto'])
        t(any(c.get('km_atual') == 85500 for c in f.tabela('veiculos')) and pg.url.endswith('#/inicio'), 'o KM maior atualiza o cadastro e volta ao Início')
        t(not f.tabela('ordens') and not any(p[1].endswith('sincronizar_alteracao_os') for p in f.pedidos), 'a entrada não grava nada em O.S.')
        t(not er, 'sem erro de script na entrada: %s' % er); ctx.close()
        # botão Voltar do celular (plugin App de mentira): fecha o quadro, volta ao Início e só no Início deixa o app de lado
        f = Fake(); ctx, pg, er = abrir(br, f, URL); entrar(pg); t(pg.is_visible('.quadro'), 'quadro da digital aberto')
        t(pg.evaluate('typeof window.__voltar') == 'function', 'o app registra o botão Voltar do celular')
        pg.evaluate('window.__voltar()'); pg.wait_for_timeout(300); t(pg.locator('.quadro').count() == 0 and pg.evaluate('window.__app') == [], 'Voltar fecha o quadro da digital sem sair do app')
        tela(pg, 'historico'); pg.click('.cab button[aria-label="Ajuda desta tela"]'); pg.wait_for_selector('.quadro')
        pg.evaluate('window.__voltar()'); pg.wait_for_timeout(300); t(pg.locator('.quadro').count() == 0 and pg.url.endswith('#/historico'), 'Voltar fecha o quadro e fica na tela')
        # Voltar volta uma tela por vez (pedido do Danilo, 16/11 à noite): inicio → oleo → historico → osconsulta, e volta na ordem
        tela(pg, 'oleo'); tela(pg, 'historico')
        pg.evaluate('window.__voltar()'); pg.wait_for_timeout(400); t(pg.url.endswith('#/oleo'), 'Voltar sai do Histórico para o Óleo (tela anterior), não para o Início: %s' % pg.url)
        pg.click('.cab button[aria-label="Voltar"]'); pg.wait_for_timeout(400); t(pg.url.endswith('#/historico') or pg.url.endswith('#/inicio'), 'a seta Voltar do cabeçalho faz o mesmo que o botão do celular: %s' % pg.url)
        # dentro do Orçamento: o sistema do carro escolhido é um passo; o Voltar desfaz antes de trocar de tela
        tela(pg, 'orcamento'); placa_na_tela('pd-placa'); pg.click('#pd-sis-abrir'); pg.wait_for_selector('#sis-carro'); pg.click('#sis-carro [data-sis="fr"]'); pg.wait_for_selector('#sis-pecas')
        pg.evaluate('window.__voltar()'); pg.wait_for_timeout(400); t(pg.url.endswith('#/orcamento') and pg.locator('#sis-carro').count() == 1, 'Voltar com o sistema escolhido volta para a escolha dos sistemas')
        pg.evaluate('window.__voltar()'); pg.wait_for_timeout(400); t(not pg.url.endswith('#/orcamento'), 'Voltar de novo sai da tela')
        pg.goto(URL + '#/inicio'); pg.wait_for_selector('.tile'); pg.evaluate('window.__app.length = 0'); pg.evaluate('window.__voltar()'); pg.wait_for_timeout(300); t(pg.evaluate('window.__app') == ['minimize'], 'Voltar no Início deixa o app de lado (não encerra)')
        # voltou ao Início pela barra de baixo: o Voltar no Início continua deixando o app de lado
        tela(pg, 'oleo'); pg.click('.nav a[href="#/inicio"]'); pg.wait_for_timeout(400); pg.evaluate('window.__voltar()'); pg.wait_for_timeout(300)
        t(pg.evaluate('window.__app') == ['minimize', 'minimize'] and pg.url.endswith('#/inicio'), 'Voltar no Início (depois de passar por outra tela) deixa o app de lado')
        # placa do Início fica guardada ao sair e voltar; some ao limpar
        pg.goto(URL + '#/inicio'); pg.wait_for_selector('#ini-placa'); buscar_placa(pg); tela(pg, 'oleo'); pg.goto(URL + '#/inicio'); pg.wait_for_selector('#ini-placa'); pg.wait_for_timeout(400)
        t(pg.locator('#ini-carro').count() == 1 and pg.input_value('#ini-placa') == 'ABC1D23', 'a placa buscada no Início continua lá depois de sair e voltar')
        pg.click('button[aria-label="Limpar a placa"]'); pg.wait_for_timeout(200); tela(pg, 'oleo'); pg.goto(URL + '#/inicio'); pg.wait_for_selector('#ini-placa'); pg.wait_for_timeout(300)
        t(pg.locator('#ini-carro').count() == 0 and pg.input_value('#ini-placa') == '', 'limpar tira a placa guardada'); ctx.close()
        # Iniciar serviço (v60): O.S. pela placa → iniciar; pausar com motivo; retomar; finalizar marcando o feito e indicando responsável
        f = Fake('consultor'); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'servico')
        t('QUAL CARRO VAI MEXER' in textos(pg).upper() and pg.locator('[data-iniciar]').count() == 0, 'sem placa: pede o carro')
        pg.fill('#sv-placa', 'abc1d23'); pg.keyboard.press('Enter'); pg.wait_for_selector('[data-iniciar="o2"]', timeout=8000); pg.wait_for_timeout(600); tx = textos(pg)
        t('OS 01920' in tx and 'Revisão e freios' in tx and 'REVISÃO COMPLETA' in tx and 'R$' not in tx and pg.locator('[data-iniciar]').count() == 1, 'placa com O.S. aberta mostra o que fazer, sem preço, só a O.S. aberta (a fechada não)')
        pg.click('[data-iniciar="o2"]'); pg.wait_for_selector('[data-pausar]', timeout=8000); pg.wait_for_timeout(400)
        t(f.apont and f.apont[-1]['ordem_id'] == 'o2' and f.apont[-1]['perfil_id'] == UID and f.apont[-1]['situacao'] == 'andamento', 'Iniciar grava o apontamento em andamento: %s' % (f.apont[-1:] or None))
        t('EM ANDAMENTO · OS 01920' in textos(pg).upper() and pg.locator('#sv-placa').count() == 1, 'o serviço em andamento aparece no topo e ainda dá para buscar outro carro')
        # MEUS SERVIÇOS no Início: botão com a quantidade do que está na mão do mecânico (bolinha)
        pg.goto(URL + '#/inicio'); pg.wait_for_selector('.tile'); pg.wait_for_timeout(1200)
        t(rotulos(pg)[:3] == ['Entrada no pátio', 'Iniciar serviço', 'Meus serviços'], 'Meus serviços é o 3º botão do Início')
        t(pg.locator('.tile[data-tela=meus] .bol').inner_text() == '1', 'a bolinha do botão Meus serviços conta os serviços em aberto')
        t(not pg.query_selector('#ini-meus'), 'sem cartão de Meus serviços no Início: só o botão')
        pg.goto(URL + '#/servico'); pg.wait_for_selector('[data-pausar]', timeout=8000); pg.wait_for_timeout(600)
        # a O.S. que já está em andamento não aparece de novo para iniciar
        pg.fill('#sv-placa', 'abc1d23'); pg.keyboard.press('Enter'); pg.wait_for_timeout(800)
        t(pg.locator('[data-iniciar]').count() == 0, 'a O.S. que já está em andamento não aparece de novo para iniciar')
        pg.click('[data-pausar]'); pg.wait_for_selector('.quadro'); pg.click('.btn-chip:has-text("Aguardando peças")'); pg.click('#sv-pausar-ok'); pg.wait_for_timeout(600)
        t(f.apont[-1]['situacao'] == 'pausado' and f.apont[-1]['motivo_pausa'] == 'Aguardando peças' and len(f.apont[-1]['pausas']) == 1 and 'PAUSADOS' in textos(pg).upper() and 'PAUSADO · OS 01920' in textos(pg).upper(), 'pausar grava o motivo e a hora e o serviço vai para o cartão Pausados: %s' % f.apont[-1])
        pg.click('[data-retomar]'); pg.wait_for_timeout(600)
        t(f.apont[-1]['situacao'] == 'andamento' and f.apont[-1]['pausas'][0].get('retomado_em'), 'retomar fecha a pausa')
        pg.click('[data-finalizar]'); pg.wait_for_selector('#sv-fim-ok'); pg.check('[data-feito="i2"]'); pg.select_option('[data-resp="i3"]', 'outra-pessoa'); pg.click('#sv-fim-ok'); pg.wait_for_timeout(800)
        ap = f.apont[-1]; t(ap['situacao'] == 'finalizado' and ap['fim'] and ap['itens_executados'] == ['i2'] and ap['indicacoes'][0]['para_id'] == 'outra-pessoa' and ap['indicacoes'][0]['descricao'] == 'PASTILHAS DE FREIO DIANTEIRAS', 'finalizar grava itens executados e a indicação do responsável: %s' % ap)
        t(any(tb == 'os_itens_feitos' and c == {'p_ordem': 'o2', 'p_itens': ['i2']} for tb, c in f.gravados) and not f.tabela('os_itens'), 'o item feito fica marcado como executado na O.S. (só a marca; o item não é regravado): %s' % f.gravados[-3:])
        t(pg.locator('[data-pausar]').count() == 0 and pg.locator('[data-finalizar]').count() == 0, 'depois de finalizar não há serviço aberto')
        # indicação recebida: aviso com OK (marca como visto)
        f.apont.append({'id': 'ap-x', 'ordem_id': 'o2', 'os_numero': 1920, 'perfil_id': 'outra-pessoa', 'perfil_nome': 'Beto Mecânico', 'situacao': 'finalizado', 'inicio': '2026-11-16T12:00:00Z', 'fim': '2026-11-16T13:00:00Z', 'motivo_pausa': '', 'pausas': [], 'itens_executados': [], 'indicacoes': [{'item_id': 'i3', 'descricao': 'ALINHAMENTO', 'para_id': UID, 'para_nome': 'Fulano de Teste', 'em': '2026-11-16T13:00:00Z', 'visto_em': None}]})
        pg.goto(URL + '#/inicio'); pg.wait_for_selector('.tile'); pg.wait_for_timeout(1500)
        t(pg.locator('.tile[data-tela=servico] .bol').inner_text() == '1' and pg.locator('.nav a[href="#/servico"] .bol').inner_text() == '1', 'indicação para mim aparece na bolinha de Iniciar serviço (botão e barra de baixo)')
        tela(pg, 'servico'); pg.wait_for_selector('[data-indicacao="ap-x"]'); t('Beto Mecânico' in textos(pg) and 'ALINHAMENTO' in textos(pg), 'o aviso diz quem indicou e o quê')
        pg.click('[data-indicacao="ap-x"]'); pg.wait_for_timeout(800); t(f.vistos == ['ap-x'] and pg.locator('[data-indicacao]').count() == 0, 'OK marca a indicação como vista')
        # Agenda (lista): consultor vê só os dele; tem o atalho para agendar
        tela(pg, 'agenda'); pg.wait_for_timeout(800); tx = textos(pg)
        t('JOÃO DA SILVA' in tx and 'MARIA' not in tx and pg.locator('.ag-item').count() == 1, 'consultor vê só os agendamentos em que é o mecânico'); t(pg.locator('#ag-novo').count() == 1, 'a Agenda tem o atalho + Agendar')
        t(not er, 'sem erro de script no serviço: %s' % er); ctx.close()
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'agenda'); pg.wait_for_timeout(800); tx = textos(pg)
        t('JOÃO DA SILVA' in tx and 'MARIA' in tx and 'Beto' in tx and 'Revisão' in tx and pg.locator('.ag-item').count() == 2, 'administrador vê todos os agendamentos (cancelado não) com o mecânico'); ctx.close()
        # IR PARA OUTRO CARRO PAUSA O ANTERIOR SOZINHO (app 2.0): carro sem O.S. entra no sistema como orçamento (cliente DIVERSOS) e o tempo começa
        f = Fake('consultor'); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'servico')
        pg.fill('#sv-placa', 'abc1d23'); pg.keyboard.press('Enter'); pg.wait_for_selector('[data-iniciar="o2"]', timeout=8000); pg.click('[data-iniciar="o2"]'); pg.wait_for_selector('[data-pausar]', timeout=8000)
        pg.fill('#sv-placa', 'qxn1e49'); pg.keyboard.press('Enter'); pg.wait_for_selector('#sv-sem-os', timeout=8000); pg.wait_for_timeout(300)
        t(pg.locator('#sv-sem-os').is_disabled() and 'Escreva o serviço para iniciar' in pg.inner_text('#sv-sem-os'), 'carro sem O.S.: o botão fica travado e diz o que falta')
        t('Vazio = DIVERSOS' in pg.get_attribute('#sv-cli', 'placeholder') and pg.locator('#sv-pedir').count() == 0, 'cliente vazio vira DIVERSOS')
        pg.fill('#sv-servico', 'troca de pastilhas'); pg.dblclick('#sv-sem-os'); pg.wait_for_timeout(1500)
        ap = [a for a in f.apont if a.get('avulso')]
        t(len(ap) == 1 and ap[0].get('ordem_id') is None and ap[0].get('placa') == 'QXN1E49' and ap[0]['perfil_id'] == UID and ap[0]['situacao'] == 'andamento', 'grava o apontamento só com a placa, sem O.S. (dois toques = um): %s' % ap)
        t(f.apont[0]['situacao'] == 'pausado' and f.apont[0]['motivo_pausa'] == 'Iniciou outro carro' and f.apont[0]['pausas'][-1]['motivo'] == 'Iniciou outro carro', 'o serviço que estava rodando foi pausado sozinho, com o motivo: %s' % f.apont[0])
        ped = [d for d in f.funcao_pedido if d['acao'] == 'novo']
        t(len(ped) == 1 and ped[0]['texto'].startswith('TROCA DE PASTILHAS') and ped[0]['placa'] == 'QXN1E49' and ped[0]['cliente']['nome'] == 'DIVERSOS' and ped[0]['veiculo_id'] == '' and not f.tabela('clientes') and not f.tabela('veiculos'), 'entra no sistema como orçamento, cliente DIVERSOS, em CAIXA ALTA: %s' % ped)
        t('pausado automaticamente' in textos(pg) and pg.locator('#sv-pausados').count() == 1 and pg.locator('[data-retomar]').count() == 1 and 'EM ANDAMENTO · SEM O.S.' in textos(pg).upper(), 'aviso "pausado automaticamente", cartão Pausados com Retomar e o novo em andamento')
        pg.click('[data-retomar]'); pg.wait_for_timeout(1000)
        t(f.apont[0]['situacao'] == 'andamento' and [a for a in f.apont if a.get('avulso')][0]['situacao'] == 'pausado', 'Retomar um pausado pausa o que estava rodando (um serviço por vez)')
        pg.fill('#sv-placa', 'qxn1e49'); pg.keyboard.press('Enter'); pg.wait_for_timeout(800)
        t(pg.locator('#sv-sem-os').count() == 0 and 'já iniciou o serviço neste carro' in textos(pg), 'o mesmo carro não é iniciado duas vezes')
        pg.click('[data-finalizar="ap2"]'); pg.wait_for_selector('#sv-fim-ok'); pg.click('#sv-fim-ok'); pg.wait_for_timeout(500)
        t(f.apont[1]['situacao'] == 'pausado' and 'Escreva o que você fez' in textos(pg), 'sem O.S., finalizar pede o que foi feito')
        pg.fill('#sv-feito', 'Troca da embreagem, peça da empresa'); pg.click('#sv-fim-ok'); pg.wait_for_timeout(800)
        ap = f.apont[1]; t(ap['situacao'] == 'finalizado' and ap['fim'] and ap.get('feito_texto') == 'Troca da embreagem, peça da empresa' and ap['itens_executados'] == [], 'finaliza guardando o que fez: %s' % ap)
        # MEUS SERVIÇOS (v93): a mesma lista da comissão, um carro por linha, A lançar/Pago, "adicionado pelo sistema"
        tela(pg, 'meus'); pg.wait_for_selector('#mv-lista', timeout=8000); tx = textos(pg)
        t(len(f.rpc_meus) == 1 and set(f.rpc_meus[0]) == {'p_inicio', 'p_fim'} and f.rpc_meus[0]['p_inicio'] <= HOJE <= f.rpc_meus[0]['p_fim'], 'a quinzena atual vai para a função meus_servicos_quinzena: %s' % f.rpc_meus)
        t('1920' in tx and '1900' in tx and 'A lançar' in tx and 'Pago' in tx and 'adicionado pelo sistema' in tx and '2 carros' in tx.lower() and 'R$' not in tx, 'Meus serviços mostra os carros da comissão, A lançar e Pago, o que o sistema colocou e nenhum valor')
        t(pg.locator('#mv-agora').count() == 1 and pg.locator('#mv-periodos .btn-chip').count() == 3 and pg.locator('#mv-periodos .btn-chip[aria-pressed=true]').count() == 1, 'tem o cartão Em andamento agora e as três opções de período')
        pg.click('#mv-periodos [data-periodo=anterior]'); pg.wait_for_timeout(800); t(len(f.rpc_meus) == 2 and f.rpc_meus[1]['p_fim'] < f.rpc_meus[0]['p_inicio'], 'trocar o período pede a quinzena anterior')
        t(not er, 'sem erro de script no serviço sem O.S.: %s' % er); ctx.close()
        # NA FILA: O.S. no nome da pessoa e ainda não finalizada; finaliza dali, e só então grava o apontamento
        antes = json.loads(json.dumps(ORD[1])); ORD[1]['mecanico_id'] = UID
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['meus']}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'meus'); pg.wait_for_selector('#mv-fila', timeout=8000)
        t('Pendente' in pg.inner_text('#mv-fila') and '1920' in pg.inner_text('#mv-fila') and 'R$' not in pg.inner_text('#mv-fila'), 'Na fila mostra a O.S. pendente, sem valor')
        pg.click('[data-fila-fim]'); pg.wait_for_selector('#sv-fim-ok'); pg.screenshot(path='/tmp/fila-fim.png'); pg.click('#sv-fim-ok ~ button'); pg.wait_for_timeout(600)
        t(not f.apont and pg.locator('#sv-fim-ok').count() == 0, 'cancelar o finalizar não grava nada')
        pg.screenshot(path='/tmp/fila-cel.png', full_page=True)
        pg.click('[data-fila-fim]'); pg.wait_for_selector('#sv-fim-ok'); pg.click('#sv-fim-ok'); pg.wait_for_timeout(1500)
        t(len(f.apont) == 1 and f.apont[0]['situacao'] == 'finalizado' and f.apont[0]['ordem_id'] == 'o2' and pg.locator('#mv-fila').count() == 0 and not er, 'finalizar da fila grava um apontamento finalizado e o carro sai da fila: %s %s' % (f.apont, er)); ctx.close()
        ORD[1].clear(); ORD[1].update(antes)
        # NA FILA: O.S. sem serviço lançado pergunta qual foi o serviço, e não finaliza em branco
        ORD.append({**json.loads(json.dumps(antes)), 'id': 'o-vazia', 'numero': 1993, 'status': 'diagnostico', 'mecanico_id': UID, 'reclamacao': ''})
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['meus']}}); f.sem_itens = True; ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'meus'); pg.wait_for_selector('[data-fila="o-vazia"]', timeout=8000)
        pg.click('[data-fila-fim="o-vazia"]'); pg.wait_for_selector('#sv-feito'); pg.click('#sv-fim-ok'); pg.wait_for_timeout(600)
        t(not f.apont and 'qual foi o serviço' in textos(pg).lower(), 'O.S. sem serviço: não finaliza sem dizer qual foi')
        pg.fill('#sv-feito', 'Troca das pastilhas'); pg.screenshot(path='/tmp/fila-pergunta.png'); pg.click('#sv-fim-ok'); pg.wait_for_timeout(1500)
        t(len(f.apont) == 1 and f.apont[0]['feito_texto'] == 'Troca das pastilhas' and f.apont[0]['situacao'] == 'finalizado' and not er, 'a resposta fica no apontamento: %s %s' % (f.apont, er)); ctx.close()
        ORD.pop()
        # banco ainda sem o v93: o administrador é avisado; o mecânico segue com a lista dos apontamentos
        f = Fake(); f.sem_v93 = True; ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'meus'); pg.wait_for_timeout(1200)
        t('supabase/v93.sql' in textos(pg) and pg.locator('#mv-sem-v93').count() == 1, 'sem o v93 no banco: o administrador vê o que falta rodar'); ctx.close()
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['meus']}}); f.sem_v93 = True; ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'meus'); pg.wait_for_timeout(1200)
        t(pg.locator('#mv-sem-v93').count() == 0 and not er, 'sem o v93 o mecânico não vê aviso técnico: %s' % er); ctx.close()
        # banco ainda sem o v66: o botão avisa o que falta, sem criar nada
        f = Fake('consultor'); f.sem_v66 = True; ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'servico')
        pg.fill('#sv-placa', 'qxn1e49'); pg.keyboard.press('Enter'); pg.wait_for_selector('#sv-sem-os', timeout=8000); pg.fill('#sv-servico', 'revisão'); pg.click('#sv-sem-os'); pg.wait_for_timeout(1000)
        t('v66' in textos(pg) and not [d for d in f.funcao_pedido if d['acao'] == 'novo'], 'sem o v66 no banco: avisa que falta rodar o SQL e não cria orçamento solto')
        t(not er, 'sem erro de script sem o v66: %s' % er); ctx.close()
        # ADMINISTRADOR indica o mecânico ao iniciar o serviço (pedido do Danilo, 07/12/2026): entra no nome dele (Meus serviços/Iniciar serviço dele),
        # e o administrador também pausa e finaliza no nome do mecânico
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'servico')
        t(pg.locator('#sv-mec').count() == 1 and 'Escolha o mecânico' in pg.inner_text('#sv-mec'), 'administrador vê a escolha do mecânico em Iniciar serviço')
        pg.fill('#sv-placa', 'abc1d23'); pg.keyboard.press('Enter'); pg.wait_for_selector('[data-iniciar="o2"]', timeout=8000); pg.wait_for_timeout(400)
        t(pg.locator('[data-iniciar="o2"]').is_disabled(), 'sem escolher o mecânico, Iniciar serviço fica travado')
        pg.select_option('#sv-mec', 'outra-pessoa'); pg.wait_for_timeout(300); pg.click('[data-iniciar="o2"]'); pg.wait_for_timeout(900)
        ap = f.apont[-1] if f.apont else {}
        t(ap.get('perfil_id') == 'outra-pessoa' and ap.get('perfil_nome') == 'Beto Mecânico' and ap.get('ordem_id') == 'o2' and ap.get('situacao') == 'andamento', 'iniciar grava o apontamento no nome do mecânico escolhido: %s' % ap)
        t(any(e['tipo'] == 'servico' and 'Beto Mecânico' in e['texto'] for e in f.eventos), 'o início para o mecânico fica no histórico da O.S.')
        t('Beto Mecânico' in textos(pg) and pg.locator('[data-pausar]').count() == 1 and pg.locator('[data-finalizar]').count() == 1, 'o serviço do mecânico aparece para o administrador com Pausar e Finalizar')
        # segundo carro para o mesmo mecânico: o que ele estava fazendo pausa sozinho
        pg.fill('#sv-placa', 'qxn1e49'); pg.keyboard.press('Enter'); pg.wait_for_selector('#sv-sem-os', timeout=8000); pg.wait_for_timeout(300)
        pg.fill('#sv-servico', 'diagnóstico'); pg.click('#sv-sem-os'); pg.wait_for_timeout(1500)
        t(f.apont[0]['situacao'] == 'pausado' and f.apont[0]['motivo_pausa'] == 'Iniciou outro carro' and f.apont[1]['situacao'] == 'andamento' and f.apont[1]['perfil_id'] == 'outra-pessoa' and f.apont[1].get('avulso'), 'mecânico com serviço em andamento: o anterior pausa sozinho e o novo entra no nome dele: %s' % f.apont)
        # o administrador finaliza no nome dele (o sem O.S. pede o que foi feito)
        pg.click('[data-finalizar="ap2"]'); pg.wait_for_selector('#sv-fim-ok'); pg.fill('#sv-feito', 'Diagnóstico feito'); pg.click('#sv-fim-ok'); pg.wait_for_timeout(900)
        ap = f.apont[1]; t(ap['situacao'] == 'finalizado' and ap['fim'] and ap['perfil_id'] == 'outra-pessoa', 'administrador finaliza no nome do mecânico: %s' % ap)
        pg.click('[data-retomar="ap1"]'); pg.wait_for_timeout(700); t(f.apont[0]['situacao'] == 'andamento', 'e retoma o serviço pausado do mecânico')
        pg.click('[data-pausar="ap1"]'); pg.wait_for_selector('#sv-pausar-ok'); pg.click('button:has-text("Aguardando peças")'); pg.click('#sv-pausar-ok'); pg.wait_for_timeout(700)
        t(f.apont[0]['situacao'] == 'pausado' and f.apont[0]['perfil_id'] == 'outra-pessoa' and f.apont[0]['motivo_pausa'] == 'Aguardando peças', 'administrador pausa no nome do mecânico')
        t(not er, 'sem erro de script no administrador iniciando para o mecânico: %s' % er); ctx.close()
        # o mecânico vê o que o administrador iniciou em Meus serviços e Iniciar serviço
        UID_ANT = UID; UID = 'outra-pessoa'
        try:
            f = Fake('consultor'); f.apont.append({'id': 'ap-adm', 'ordem_id': 'o2', 'os_numero': 1920, 'perfil_id': 'outra-pessoa', 'perfil_nome': 'Beto Mecânico', 'situacao': 'andamento', 'inicio': '2026-12-07T18:00:00Z', 'fim': None, 'motivo_pausa': '', 'pausas': [], 'itens_executados': [], 'indicacoes': [], 'obs': ''})
            ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); pg.wait_for_selector('.tile'); pg.wait_for_timeout(1200)
            t(pg.locator('.tile[data-tela=meus] .bol').inner_text() == '1', 'o serviço que o administrador indicou aparece na bolinha de Meus serviços do mecânico')
            tela(pg, 'servico'); pg.wait_for_timeout(500); t(pg.locator('#sv-mec').count() == 0 and pg.locator('[data-finalizar]').count() == 1, 'o mecânico vê o serviço em Iniciar serviço, sem a escolha de mecânico')
            tela(pg, 'meus'); pg.wait_for_timeout(900); t('1920' in textos(pg) and 'Em andamento' in textos(pg), 'o serviço aparece em Meus serviços do mecânico (Em andamento agora)')
            ctx.close()
        finally: UID = UID_ANT
        # ADM PRIME (itens 2.2 a 2.4, 28/11/2026: "só no meu login"): só o login do Danilo vê o bloco na O.S.
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'osconsulta'); placa_na_tela('oc-placa')
        pg.click('button[data-os="o2"]'); pg.wait_for_selector('.quadro'); pg.wait_for_timeout(500)
        t(pg.locator('#os-prime').count() == 0, 'outro administrador não vê o bloco do adm Prime')
        ctx.close()
        UID_ANTES = UID; UID = '3308d570-2896-4071-a910-5507fe63a4c3'
        try:
            f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'osconsulta'); placa_na_tela('oc-placa')
            pg.click('button[data-os="o2"]'); pg.wait_for_selector('#os-prime', timeout=8000); pg.wait_for_timeout(500)
            t(pg.locator('#os-resp').count() == 1 and pg.locator('#os-completa').count() == 1, 'adm Prime vê o responsável, iniciar para o mecânico e a tela completa')
            pg.select_option('#os-resp', 'p:outra-pessoa'); pg.wait_for_timeout(700)
            pat = [c for tb, c in f.gravados if tb == 'ordens']
            t(pat and pat[-1].get('mecanico_id') == 'outra-pessoa' and pat[-1].get('mecanico_nome') == 'Beto Mecânico', 'escolher o responsável grava o mecânico na O.S.: %s' % pat[-1:])
            t(any(e['tipo'] == 'mecanico' and 'Beto Mecânico' in e['texto'] for e in f.eventos), 'a troca fica no histórico da O.S.')
            pg.select_option('#os-para', 'p:outra-pessoa'); pg.click('#os-iniciar-para'); pg.wait_for_timeout(800)
            ap = f.apont[-1] if f.apont else {}
            t(ap.get('perfil_id') == 'outra-pessoa' and ap.get('ordem_id') == 'o2' and ap.get('situacao') == 'andamento' and ap.get('perfil_nome') == 'Beto Mecânico', 'iniciar para o mecânico grava o apontamento no nome dele: %s' % ap)
            t('No carro agora: Beto Mecânico' in pg.inner_text('#os-prime'), 'o quadro mostra quem está no carro')
            pg.select_option('#os-para', 'p:outra-pessoa'); pg.click('#os-iniciar-para'); pg.wait_for_timeout(700)
            t(len([a for a in f.apont if a['perfil_id'] == 'outra-pessoa' and a['ordem_id'] == 'o2']) == 1 and 'já está com esta O.S.' in textos(pg), 'não inicia duas vezes para o mesmo mecânico')
            t(not er, 'sem erro de script no adm Prime: %s' % er)
            pg.click('#os-completa'); pg.wait_for_timeout(800)
            t('index.html?app=1#/os/o2' in pg.url, 'tela completa abre a O.S. do sistema no modo app: %s' % pg.url); ctx.close()
        finally:
            UID = UID_ANTES
        # aviso lido não volta (item 2.6): aparelho novo não recebe os avisos antigos; o que apareceu na tela fica visto ao sair dela
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False, antes="localStorage.getItem('dtcar-teste-novo') || (localStorage.removeItem('dtcar-app-avisos-desde'), localStorage.setItem('dtcar-teste-novo', '1'))"); entrar(pg); tela(pg, 'orcamento')
        t('ORC-00006 aprovado' not in textos(pg) and pg.locator('#orc-avisos').count() == 0, 'aparelho novo (APK reinstalado) não traz de volta os avisos antigos')
        ctx.close()
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'orcamento')
        t('ORC-00006 aprovado' in textos(pg), 'aviso novo aparece')
        pg.goto(URL + '#/inicio'); pg.wait_for_selector('.tile'); pg.wait_for_timeout(600); tela(pg, 'orcamento')
        t('ORC-00006 aprovado' not in textos(pg) and pg.locator('#orc-avisos').count() == 0, 'depois de visto na tela, não volta ao abrir de novo')
        pg.reload(); pg.wait_for_timeout(1500); tela(pg, 'orcamento')
        t('ORC-00006 aprovado' not in textos(pg), 'nem depois de fechar e abrir o app')
        t(not er, 'sem erro de script nos avisos: %s' % er); ctx.close()
        # mecânico: na agenda só os dele
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['agenda', 'servico']}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'agenda'); pg.wait_for_timeout(800); tx = textos(pg)
        t('JOÃO DA SILVA' in tx and 'MARIA' not in tx and pg.locator('.ag-item').count() == 1, 'mecânico vê só os agendamentos em que é o mecânico'); ctx.close()
        # consultor: vê os valores e o aviso de somente leitura na consulta de O.S.
        f = Fake('consultor'); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'osconsulta'); placa_na_tela('oc-placa'); tx = textos(pg)
        t('R$\xa0900,00' in tx and 'Somente leitura' not in tx, 'consultor vê valores'); ctx.close()
        # mecânico liberado: sem preço em lugar nenhum; só o responsável pela O.S. acrescenta itens a orçar
        ORD[1]['mecanico_id'] = UID; ORD[1]['mecanico_nome'] = 'Fulano de Teste'
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['orcamento', 'osconsulta', 'historico']}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        tela(pg, 'osconsulta'); placa_na_tela('oc-placa'); tx = textos(pg); t('R$' not in tx and 'Total' not in tx, 'mecânico não vê preço na consulta de O.S.')
        pg.click('button[data-os="o2"]'); pg.wait_for_selector('.quadro'); pg.wait_for_timeout(400); q = pg.inner_text('.quadro')
        t('R$' not in q and pg.locator('#os-orcar').count() == 1 and 'Responsável: Fulano de Teste' in q, 'mecânico responsável vê a O.S. sem preço e pode acrescentar itens a orçar'); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        ORD[1]['mecanico_id'] = 'outro'; ORD[1]['mecanico_nome'] = 'Outro Mecânico'; ctx.close()
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['orcamento', 'osconsulta']}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg)
        tela(pg, 'osconsulta'); placa_na_tela('oc-placa'); pg.click('button[data-os="o2"]'); pg.wait_for_selector('.quadro'); pg.wait_for_timeout(400)
        t(pg.locator('#os-orcar').count() == 0 and 'Só o mecânico responsável' in pg.inner_text('.quadro'), 'mecânico que não é o responsável não acrescenta itens a orçar'); pg.keyboard.press('Escape')
        tela(pg, 'orcamento'); t(pg.locator('#pd-area').count() == 1 and 'R$' not in textos(pg), 'mecânico liberado pede orçamento, sem preço')
        # regra (17/11): o mecânico só vê os orçamentos que ele mesmo abriu (orc1 foi aberto por ele; orc-de-outro não)
        f.orcs.append({'id': 'orc-de-outro', 'numero': 9, 'situacao': 'elaboracao', 'cliente': {'nome': 'OUTRO CLIENTE'}, 'veiculo': {'placa': 'ABC1D23', 'marca': 'Volkswagen', 'modelo': 'GOL 1.0'}, 'reclamacao': 'pedido de outro', 'obs_internas': '', 'consultor_id': 'outra-pessoa', 'consultor_nome': 'Outra', 'criado_em': '2026-11-16T18:00:00Z', 'atualizado_em': '2026-11-16T18:00:00Z'})
        pg.goto(URL + '#/inicio'); pg.wait_for_selector('.tile'); pg.wait_for_timeout(1500); tela(pg, 'orcamento'); pg.wait_for_timeout(600); pg.click('[data-aba="abertos"]'); tx = textos(pg)
        t('ORC-00005' in tx and 'ORC-00009' not in tx, 'mecânico vê só os orçamentos que ele abriu: %s' % ('ORC-00009' in tx))

        ctx.close()
        del ORD[1]['mecanico_id']; del ORD[1]['mecanico_nome']
        # 8-B) DIAGNÓSTICO OBD (18/11/2026): leitura pelo adaptador ELM327, com um adaptador de mentira.
        # Etapa 1: só leitura. Confere que nada é gravado no banco e que nenhuma falha é apagada no carro.
        ctx.close()
        # sem o plugin nativo (APK antigo ou navegador comum): a tela explica em vez de quebrar
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); tela(pg, 'obd')
        t('PRECISA DO APK NOVO' in textos(pg).upper(), 'sem o plugin nativo a tela manda gerar o APK novo')
        t(pg.locator('#obd-procurar').count() == 0, 'sem o plugin não oferece procurar adaptador')
        t(not er, 'tela do OBD sem plugin não dá erro de página: %s' % er); ctx.close()
        # com o adaptador de mentira
        VEI[0]['chassi'] = '9BWZZZ377VT004251'
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False, antes=FAKE_OBD); entrar(pg); tela(pg, 'obd')
        # guarda: se o plugin de mentira tiver erro de sintaxe ele simplesmente não registra, e aí
        # TODOS os testes do OBD falhariam por um motivo que não é o do app. Falhar aqui, com esta
        # frase, economiza a caça ao defeito errado.
        t(pg.evaluate("!!(window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.DtcarObd)"),
          'o plugin de mentira registrou (sem erro de sintaxe no FAKE_OBD)')
        t(pg.evaluate("typeof window.Capacitor.Plugins.DtcarObd.atuar === 'function'"),
          'e tem a camada que age no carro, como o APK novo')
        t(pg.is_visible('#obd-procurar'), 'com o plugin a tela oferece procurar o adaptador')
        pg.fill('#obd-placa', 'abc1d23'); pg.click('button[aria-label="Buscar pela placa"]'); pg.wait_for_selector('#veic', timeout=8000)
        pg.click('#obd-procurar'); pg.wait_for_selector('.obd-ap', timeout=10000)
        t('vLinker FS' in textos(pg), 'lista o adaptador pareado')
        t(pg.evaluate("window.__obd.chamadas.includes('permissao')"), 'confere a permissão de Bluetooth antes de listar')
        pg.click('.obd-ap'); pg.wait_for_selector('#obd-acoes', timeout=15000); tx = textos(pg)
        t('CONECTADO' in tx and 'ISO 15765-4' in tx, 'conecta e mostra o protocolo do carro: %s' % ('ISO 15765-4' in tx))
        # TELA LIMPA (retorno do Danilo, 21/11/2026): no menu, só as três leituras do dia a dia; o resto dentro de botão
        pg.evaluate("() => document.querySelectorAll('#obd-tela .btn-barra[aria-expanded=\"true\"]').forEach(e => e.click())"); pg.wait_for_timeout(150)
        conta = lambda q: pg.evaluate('q => document.querySelectorAll(q).length', q)
        t(conta('#obd-acoes .btn-barra') == 6 and conta('#obd-acoes .nota:not(:empty)') == 0 and conta('#obd-avancado') == 0 and conta('#obd-foto') == 0 and conta('#obd-apagar') == 0 and conta('#obd-conf') == 0 and conta('#obd-escolha') == 0 and conta('#obd-desligar') == 0, 'menu só com botões: 3 leituras + MAIS LEITURAS, SERVIÇOS AVANÇADOS e OUTROS MÓDULOS, sem aviso embaixo (%d botões)' % conta('#obd-acoes .btn-barra'))
        if os.environ.get('FOTO_MENU'): pg.screenshot(path=os.environ['FOTO_MENU'], full_page=True)
        pg.evaluate("() => document.querySelector('#obd-mais-abrir').click()"); pg.wait_for_timeout(150)
        t(conta('#obd-foto') == 1 and conta('#obd-cilindros') == 1 and conta('#obd-testes') == 1, 'o botão abre as outras leituras')
        pg.evaluate("() => document.querySelector('#obd-outros-abrir').click()"); pg.wait_for_timeout(150)
        t(conta('#obd-ir-modulos') == 1 and conta('#obd-ir-aprendizados') == 1 and conta('#obd-ir-atuadores') == 1, 'e há o caminho para Módulos (ABS), Atuadores e Aprendizados')
        pg.evaluate("() => document.querySelectorAll('#obd-tela .btn-barra[aria-expanded=\"true\"]').forEach(e => e.click())"); pg.wait_for_timeout(150)
        cmds = pg.evaluate("window.__obd.cmds")
        t(cmds[:6] == ['ATZ', 'ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATSP0'], 'prepara o adaptador na ordem certa: %s' % cmds[:6])
        # falhas
        pg.click('#obd-falhas'); pg.wait_for_selector('#obd-r-falhas', timeout=15000); tx = pg.inner_text('#obd-r-falhas')
        t('P0171' in tx and 'P0300' in tx and 'P0130' in tx, 'lê as falhas das três situações: %s' % tx.replace('\n', ' ')[:120])
        t('ATUAL' in tx and 'PENDENTE' in tx, 'mostra a situação de cada falha escrita, não só a cor')
        t(pg.locator('#obd-r-falhas .selo.ruim').count() == 2, 'as duas confirmadas vêm com o selo vermelho')
        # a falha vem explicada: descrição, causas prováveis e de onde o texto veio (js/obdfalhas.js)
        pg.wait_for_selector('#obd-r-falhas .fx-causas', timeout=15000); fx = pg.inner_text('#obd-r-falhas')
        t('CAUSAS PROVÁVEIS' in fx.upper() and 'Honda' in fx and 'SAE' in fx and 'servem de roteiro' not in fx, 'a falha lida vem com causas prováveis e a origem escrita, sem a nota geral das fontes: ' + fx[:200])
        t(pg.locator('#obd-r-falhas .fx-desc').count() >= 2, 'cada código tem a descrição embaixo')
        # UMA TELA POR VEZ (pedido do Danilo, 21/11/2026): com as falhas abertas, só elas na tela
        t(pg.locator('#obd-r-falhas').is_visible() and not pg.locator('#obd-placa').is_visible() and not pg.locator('#obd-adaptador').is_visible(), 'com as falhas abertas, a placa e o adaptador saem da frente')
        t(pg.locator('#obd-vivo').is_visible() and pg.locator('#obd-voltar-menu').is_visible(), 'o menu de leituras vira a tira de abas no alto, com o voltar')
        pg.evaluate('window.scrollTo(0, 0)'); pg.wait_for_timeout(200); pg.screenshot(path=os.path.join(raiz, 'teste', 'telas', 'foco-falhas-celular.png'))
        cx = pg.locator('#obd-r-falhas').bounding_box(); t(cx and cx['y'] < 420, 'com a tira de abas, as falhas começam no alto da tela, sem rolar: y=%s' % (cx and round(cx['y'])))
        pg.click('#obd-voltar-menu'); pg.wait_for_timeout(300)
        t(not pg.query_selector('#obd-r-falhas') and pg.locator('#obd-adaptador').is_visible(), 'voltar traz o menu inteiro de novo')
        pg.click('#obd-falhas'); pg.wait_for_selector('#obd-r-falhas', timeout=15000)
        pg.eval_on_selector('#obd-r-falhas', "e => e.scrollIntoView({block:'start'})"); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(raiz, 'teste', 'telas', 'falhas-explicadas-celular.png'))
        # LAUDO SELADO (Etapa 3): lê, monta, sela e guarda — e o que foi guardado leva o selo
        ng = len(f.gravados); pg.click('#obd-laudo'); pg.wait_for_selector('#obd-r-laudo', timeout=30000); tl = pg.inner_text('#obd-r-laudo')
        t('LAUDO DE DIAGNÓSTICO' in tl and 'MOTOR' in tl.upper() and 'P0171' in tl and 'SELADO' in tl and 'Não é parecer sobre peça' in tl, 'o laudo traz o carro, as falhas por módulo e diz que não é parecer de peça: ' + tl[:120].replace(chr(10), ' '))
        t('EM QUE CONDIÇÃO' in tl, 'o laudo diz em que condição a leitura foi feita')
        pg.eval_on_selector('#obd-r-laudo', "e => e.scrollIntoView({block:'start'})"); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(raiz, 'teste', 'telas', 'laudo-celular.png'))
        lg = [c for (tab, c) in f.gravados[ng:] if tab == 'obd_leituras' and c.get('tipo') == 'laudo']
        t(len(lg) == 1 and len(lg[0].get('selo') or '') == 64 and lg[0]['dados']['carro']['placa'] == lg[0]['placa'], 'o laudo vai para o banco com o selo de 64 dígitos: %s' % [list(x.keys())[:4] for x in lg])
        pg.click('#obd-falhas'); pg.wait_for_selector('#obd-r-falhas', timeout=15000)
        t('P0043' not in tx and 'C3103' not in tx and 'P0201' not in tx, 'com dois módulos respondendo NÃO inventa código: %s' % tx.replace('\n', ' ')[:140])
        t('Mais de um módulo' not in tx, 'sem a nota explicando que mais de um módulo respondeu (saiu a pedido do Danilo, 23/11/2026)')
        # SEPARADO POR MÓDULO (pedido do Danilo, 21/11/2026): só quem respondeu aparece, cada um com as suas falhas
        mods = pg.locator('#obd-r-falhas .obd-mod'); t(mods.count() == 2, 'as falhas vêm separadas pelos dois módulos que responderam: %d' % mods.count())
        t('MOTOR' in mods.nth(0).inner_text().upper() and 'P0130' in mods.nth(0).inner_text() and 'P0171' not in mods.nth(0).inner_text(), 'o motor fica só com o código dele: ' + mods.nth(0).inner_text()[:80].replace(chr(10), ' '))
        t('CÂMBIO' in mods.nth(1).inner_text().upper() and 'P0171' in mods.nth(1).inner_text() and 'P0300' in mods.nth(1).inner_text(), 'e o câmbio com os dele')
        t(pg.evaluate('window.__obd.h1') is False, 'o cabeçalho é desligado de novo depois de separar')
        # chassi e monitores
        pg.click('#obd-conf'); pg.wait_for_selector('#obd-r-conf', timeout=15000); tx = pg.inner_text('#obd-r-conf')
        t('9BWZZZ377VT004251' in tx and 'CONFERE' in tx, 'confronta o chassi do módulo com o do cadastro: %s' % tx.replace('\n', ' ')[:120])
        t('ACESA' in tx, 'diz que a luz de injeção está acesa')
        t('NÃO PRONTO' in tx and 'apagada antes de o carro chegar' not in tx, 'monitor não pronto aparece escrito, sem a nota explicando (saiu a pedido do Danilo, 23/11/2026)')
        # chassi diferente do cadastro: a tela acusa
        VEI[0]['chassi'] = '9BWZZZ377VT999999'
        ctx.close(); f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False, antes=FAKE_OBD); entrar(pg); tela(pg, 'obd')
        pg.fill('#obd-placa', 'abc1d23'); pg.click('button[aria-label="Buscar pela placa"]'); pg.wait_for_selector('#veic', timeout=8000)
        pg.click('#obd-procurar'); pg.wait_for_selector('.obd-ap', timeout=10000); pg.click('.obd-ap'); pg.wait_for_selector('#obd-acoes', timeout=15000)
        pg.click('#obd-conf'); pg.wait_for_selector('#obd-r-conf', timeout=15000)
        t('DIVERGE' in pg.inner_text('#obd-r-conf'), 'chassi diferente do cadastro aparece como DIVERGE')
        # dados ao vivo, foto da falha e testes de bordo
        # DADOS AO VIVO DE VERDADE (pedido do Danilo em 19/11/2026): tem de ir mudando sozinho
        def rpm_na_tela():                       # serve nos dois jeitos: mostrador e lista
            for alvo in ('#obd-r-vivo [data-pid="12"] .mostrador-num b', '#obd-r-vivo [data-pid="12"] .linha-viva-num'):
                if pg.query_selector(alvo):
                    return re.sub(r'[^\d.,]', '', pg.inner_text(alvo)).strip()
            return None
        pg.click('#obd-vivo'); pg.wait_for_selector('#obd-r-vivo', timeout=20000)
        pg.wait_for_selector('#obd-r-vivo .selo.vivo', timeout=10000)
        t('AO VIVO' in pg.inner_text('#obd-r-vivo'), 'mostra que está ao vivo')
        a = rpm_na_tela(); pg.wait_for_timeout(1500); b = rpm_na_tela()
        t(a and b and a != b, 'o valor muda SOZINHO, sem tocar em nada: %s -> %s' % (a, b))
        t(re.search(r'\d+ volta', pg.inner_text('#obd-r-vivo')), 'mostra quantas voltas já deu')
        pg.eval_on_selector('#obd-r-vivo', "e => e.scrollIntoView({block:'start'})"); pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(raiz, 'teste', 'telas', 'obd-painel-celular.png'))
        t(pg.is_enabled('#obd-falhas'), 'as outras leituras continuam clicáveis durante a roda (elas a interrompem)')
        # REGRA DO DANILO (20/11/2026): a tela abre com as leituras PADRÃO, não com tudo
        padrao_n = pg.locator('#obd-r-vivo [data-pid]').count()
        t(5 <= padrao_n <= 14, 'o painel abre só com as padrão: %d mostradores' % padrao_n)
        t(pg.query_selector('#obd-r-vivo [data-pid="12"]') and pg.query_selector('#obd-r-vivo [data-pid="5"]'), 'rotação e temperatura do motor entre elas')
        t(not pg.query_selector('#obd-r-vivo [data-pid="35"]'), 'pressão do rail NÃO entra sozinha num carro flex')
        pg.click('#obd-vivo'); pg.wait_for_timeout(500)                     # para a roda para mexer no filtro
        pg.click('#obd-escolher'); pg.wait_for_timeout(300)
        pg.click('#obd-todas'); pg.wait_for_timeout(300)
        pg.click('#obd-escolher'); pg.wait_for_timeout(200)
        pg.click('#obd-vivo'); pg.wait_for_selector('#obd-r-vivo .selo.vivo', timeout=20000); pg.wait_for_timeout(2500)
        t(pg.locator('#obd-r-vivo [data-pid]').count() > padrao_n, 'com "todas do carro" o painel cresce: %d' % pg.locator('#obd-r-vivo [data-pid]').count())
        tx = pg.inner_text('#obd-r-vivo')
        t('14,1' in tx or '14.1' in tx, 'a tensão do módulo aparece na tela: %s' % tx.replace('\n', ' ')[:160])
        # AS LEITURAS NOVAS CHEGAM NA TELA (pedido do Danilo em 19/11/2026)
        def na_tela(pid):
            e = pg.query_selector('#obd-r-vivo [data-pid="%d"]' % pid)
            return e.inner_text().replace('\n', ' ') if e else None
        t('80' in (na_tela(0x0d) or ''), 'velocidade: %s' % na_tela(0x0d))
        t('500' in (na_tela(0x23) or '') and 'bar' in (na_tela(0x23) or '') and '50000' not in (na_tela(0x23) or '').replace('.', ''), 'pressão do rail em bar (500 bar): %s' % na_tela(0x23))
        t('2,5' in (na_tela(0x5d) or '') or '2.5' in (na_tela(0x5d) or ''), 'tempo de injeção: %s' % na_tela(0x5d))
        t('27' in (na_tela(0x52) or ''), 'etanol no tanque: %s' % na_tela(0x52))
        t('90' in (na_tela(0x5c) or ''), 'temperatura do óleo: %s' % na_tela(0x5c))
        t('450' in (na_tela(0x3c) or ''), 'temperatura do catalisador: %s' % na_tela(0x3c))
        t(na_tela(0xa6) and '150000' in na_tela(0xa6).replace('.', ''), 'odômetro do módulo: %s' % na_tela(0xa6))
        cmds0 = pg.evaluate("window.__obd.cmds")
        t('0160' in cmds0 and '01A0' in cmds0, 'anda nas faixas altas, senão o odômetro ($A6) nunca sairia')
        t(pg.locator('#obd-r-vivo .mostrador, #obd-r-vivo .linha-viva').count() >= 30, 'o painel mostra as dezenas de leituras: %d' % pg.locator('#obd-r-vivo .mostrador, #obd-r-vivo .linha-viva').count())
        # UM PEDIDO, DOIS NÚMEROS: sonda e temperatura do escape (pedido do Danilo em 19/11/2026)
        def chave(c):
            e = pg.query_selector('#obd-r-vivo [data-chave="%d"]' % c)
            return e.inner_text().replace('\n', ' ') if e else None
        t(chave(0x14 * 100 + 0) and '0,765' in chave(0x14 * 100 + 0), 'tensão da sonda 1: %s' % chave(0x14 * 100 + 0))
        t(chave(0x14 * 100 + 1), 'e o ajuste daquela sonda, do MESMO pedido: %s' % chave(0x14 * 100 + 1))
        t(chave(0x15 * 100 + 0) and not chave(0x15 * 100 + 1), 'sonda 2 veio com 0xFF no ajuste: só a tensão aparece')
        t(chave(0x24 * 100 + 0) and '1' in chave(0x24 * 100 + 0), 'sonda banda larga, lambda: %s' % chave(0x24 * 100 + 0))
        t(chave(0x24 * 100 + 1), 'e a tensão dela')
        t(chave(0x78 * 100 + 0) and '450' in chave(0x78 * 100 + 0), 'escape sensor 1: %s' % chave(0x78 * 100 + 0))
        t(chave(0x78 * 100 + 1) and '540' in chave(0x78 * 100 + 1), 'escape sensor 2: %s' % chave(0x78 * 100 + 1))
        t(not chave(0x78 * 100 + 2) and not chave(0x78 * 100 + 3), 'os sensores de escape que o carro não tem não aparecem')
        t('0178' in pg.evaluate("window.__obd.cmds"), 'a temperatura do escape é pedida de verdade')
        t('83' in tx, 'a temperatura do motor aparece na tela')
        cmds = pg.evaluate("window.__obd.cmds")
        t('0120' in cmds and '0140' in cmds, 'anda nas faixas de PID ($20 e $40), senão os PIDs altos nunca sairiam: %s' % [c for c in cmds if c.startswith('01')][:8])
        t('0142' in cmds and '0131' in cmds, 'pede a tensão do módulo ($42) e a distância desde o apagamento ($31)')
        t(cmds.count('0131') <= 2, 'o que não muda (distância desde o apagamento) é lido uma vez, não a cada volta: %d vezes' % cmds.count('0131'))
        t(cmds.count('010C') > 3, 'o que muda é relido a cada volta: rotação pedida %d vezes' % cmds.count('010C'))
        # tocar de novo para a roda
        pg.click('#obd-vivo'); pg.wait_for_timeout(1000)
        t('PARADO' in pg.inner_text('#obd-r-vivo'), 'tocar de novo para a roda')
        parado = rpm_na_tela(); pg.wait_for_timeout(1200)
        t(rpm_na_tela() == parado, 'parado fica parado: o valor não muda mais')
        # FILTRO DAS LEITURAS (pedido do Danilo em 19/11/2026)
        pg.click('#obd-escolher'); pg.wait_for_timeout(300)
        t(pg.query_selector('#obd-todas') and pg.query_selector('#obd-padrao'), 'o filtro tem "só as padrão" e "todas do carro"')
        t('respondeu agora' in pg.inner_text('#obd-escolha'), 'conectado, a tela diz que a lista é a que ESTE carro respondeu: %s' % [l for l in pg.inner_text('#obd-escolha').split('\n') if 'lista' in l][:1])
        t(pg.locator('#obd-escolha .obd-cx').count() >= 30, 'lista as leituras deste carro para marcar: %d' % pg.locator('#obd-escolha .obd-cx').count())
        t(pg.locator('#obd-escolha .sec h3').count() >= 3, 'separadas por grupo')
        # REGRA DO DANILO (20/11/2026): padrão na tela, o resto no filtro, e um botão que põe todas
        total_cx = pg.locator('#obd-escolha .obd-cx').count()
        t(pg.locator('#obd-escolha input:checked').count() == total_cx and pg.get_attribute('#obd-todas', 'aria-pressed') == 'true', '"todas do carro" deixa tudo marcado')
        pg.click('#obd-padrao'); pg.wait_for_timeout(300)
        marcadas = pg.locator('#obd-escolha input:checked').count()
        t(5 <= marcadas <= 14 and marcadas < total_cx, '"só as padrão" volta para as padrão: %d de %d' % (marcadas, total_cx))
        t(pg.get_attribute('#obd-padrao', 'aria-pressed') == 'true', 'e o filtro mostra em que modo está')
        t(pg.is_checked('#obd-escolha input[data-pid="12"]') and pg.is_checked('#obd-escolha input[data-pid="5"]'), 'rotação e temperatura do motor estão entre as padrão')
        t(not pg.is_checked('#obd-escolha input[data-pid="166"]'), 'odômetro NÃO é padrão: fica para quem quiser acrescentar')
        guard = pg.evaluate("JSON.parse(window.localStorage.getItem(Object.keys(window.localStorage).filter(k => k.indexOf('obd_leituras') === 0)[0]))")
        t(isinstance(guard, dict) and guard.get('modo') == 'padrao', 'a escolha fica guardada por carro, com o modo: %s' % guard)
        def conta_filtro():
            m = re.search(r'\((\d+) de (\d+)\)', pg.inner_text('#obd-escolher'))
            return (int(m.group(1)), int(m.group(2))) if m else (None, None)
        antes_n, total_n = conta_filtro()
        t(antes_n == marcadas and total_n >= 30, 'a conta do botão bate com o que está na tela: %s de %s' % (antes_n, total_n))
        pg.uncheck('#obd-escolha input[data-pid="5"]'); pg.wait_for_timeout(300)
        t(conta_filtro() == (marcadas - 1, total_n), 'desmarcar reduz a conta: %s' % str(conta_filtro()))
        pg.check('#obd-escolha input[data-pid="166"]'); pg.wait_for_timeout(300)
        t(conta_filtro() == (marcadas, total_n), 'e marcar uma do filtro acrescenta na tela: %s' % str(conta_filtro()))
        chaves = pg.evaluate("Object.keys(window.localStorage).filter(k => k.indexOf('obd_leituras') === 0)")
        t(len(chaves) == 1, 'a escolha é guardada numa chave por carro: %s' % chaves)
        guardadas = pg.evaluate("JSON.parse(window.localStorage.getItem(%r))" % chaves[0]) if chaves else None
        t(isinstance(guardadas, dict) and guardadas.get('modo') == 'escolha' and 5 not in guardadas.get('pids', []) and 166 in guardadas.get('pids', []),
          'guardada como escolha à mão, sem o que saiu e com o que entrou: %s' % str(guardadas)[:120])
        pg.click('#obd-todas'); pg.wait_for_timeout(300)
        t(pg.locator('#obd-escolha input:checked').count() == pg.locator('#obd-escolha .obd-cx').count(), '"todas" remarca tudo')
        pg.click('#obd-escolher'); pg.wait_for_timeout(200)

        # FALHA QUE NASCE DURANTE A LEITURA AO VIVO: a barra tem de ficar vermelha
        pg.evaluate("window.__obd.falhaNova = '0301'")       # P0301
        pg.click('#obd-vivo'); pg.wait_for_selector('#obd-falhas.alerta', timeout=30000)
        t('FALHA' in pg.inner_text('#obd-falhas'), 'o botão de falhas avisa durante a leitura: %s' % pg.inner_text('#obd-falhas'))
        pg.click('#obd-falhas'); pg.wait_for_selector('#obd-r-falhas', timeout=20000)
        t('P0301' in pg.inner_text('#obd-r-falhas'), 'e o código aparece ao abrir')
        t('alerta' not in (pg.get_attribute('#obd-falhas', 'class') or ''), 'visto o código, o botão volta ao normal')
        pg.evaluate("window.__obd.falhaNova = null")

        # LEITURA DE COMBUSTÍVEL (pedido do Danilo em 19/11/2026): a do primeiro contato
        pg.click('#obd-combustivel'); pg.wait_for_selector('#obd-comb', timeout=30000)
        # a tela redesenha no máximo 4x por segundo (23/11/2026): o cartão aparece antes de a volta inteira chegar
        for _ in range(60):
            tc = pg.inner_text('#obd-comb')
            if 'PONDO' in tc or 'TIRANDO' in tc or 'ordem' in tc: break
            pg.wait_for_timeout(250)
        tc = pg.inner_text('#obd-comb')
        t('Combustível' in pg.inner_text('#obd-r-vivo'), 'o cartão troca de nome no modo combustível')
        t('PONDO' in tc or 'TIRANDO' in tc or 'ordem' in tc, 'diz quanto o módulo está corrigindo: %s' % tc.replace('\n', ' ')[:120])
        t(pg.locator('#obd-comb .comb-banco').count() == 2, 'mostra os dois bancos separados')
        t('27' in tc and 'etanol' in tc, 'e o etanol do tanque: %s' % [l for l in tc.split('\n') if 'etanol' in l][:1])
        t('montadora publica' in tc or not pg.query_selector('#obd-comb .comb-causas'), 'quando lista causas, avisa que é lista geral e não diagnóstico')
        cmdsc = pg.evaluate("window.__obd.cmds.slice(-40)")
        t(not [c for c in cmdsc if c in ('0121', '0131', '01A6')], 'no modo combustível não pede o que não interessa (distâncias, odômetro)')
        t('0106' in pg.evaluate("window.__obd.cmds") and '0152' in pg.evaluate("window.__obd.cmds"), 'pede o ajuste e o etanol')
        pg.eval_on_selector('#obd-r-vivo', "e => e.scrollIntoView({block:'start'})"); pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(raiz, 'teste', 'telas', 'obd-combustivel-celular.png'))
        pg.click('#obd-combustivel'); pg.wait_for_timeout(600)

        # UMA LEITURA POR VEZ (pedido do Danilo em 19/11/2026)
        pg.click('#obd-vivo'); pg.wait_for_selector('#obd-r-vivo .selo.vivo', timeout=10000)
        pg.click('#obd-falhas'); pg.wait_for_selector('#obd-r-falhas', timeout=20000)
        t(not pg.query_selector('#obd-r-vivo'), 'abrir as falhas tira os dados ao vivo da tela')
        t('PARAR' not in pg.inner_text('#obd-vivo'), 'e para a roda junto')
        pg.click('#obd-conf'); pg.wait_for_selector('#obd-r-conf', timeout=20000)
        t(not pg.query_selector('#obd-r-falhas'), 'cada leitura nova troca a anterior, não empilha')
        pg.click('#obd-vivo'); pg.wait_for_selector('#obd-r-vivo', timeout=20000)
        t(not pg.query_selector('#obd-r-conf'), 'voltar aos dados ao vivo tira o cartão anterior')
        pg.click('#obd-vivo'); pg.wait_for_timeout(800)
        # OS DOIS JEITOS COM FILTRO (pedido do Danilo em 19/11/2026)
        t(pg.query_selector('#obd-r-vivo .painel-obd'), 'começa no painel de mostradores')
        t(pg.query_selector('#obd-r-vivo [data-pid="12"] .mostrador-arco .cheio'), 'o mostrador da rotação tem o arco desenhado')
        risco = pg.get_attribute('#obd-r-vivo [data-pid="12"] .mostrador-arco .cheio', 'stroke-dasharray')
        t(risco and float(risco.split()[0]) > 0, 'o arco está preenchido conforme o valor: %s' % risco)
        t('8000' in pg.inner_text('#obd-r-vivo [data-pid="12"]'), 'o fim da escala da rotação aparece no mostrador')
        pg.click('#obd-jeito-lista'); pg.wait_for_timeout(300)
        # o segundo toque acima PAROU a roda: religa antes de conferir o filtro com ela girando
        if 'PARAR' not in pg.inner_text('#obd-vivo'): pg.click('#obd-vivo'); pg.wait_for_timeout(900)
        t('PARAR' in pg.inner_text('#obd-vivo'), 'a roda está girando antes do teste do filtro')
        # O FILTRO VALE NA HORA (falha apontada pelo Danilo, 22/11/2026): marcar uma leitura com o ao vivo rodando faz ela aparecer
        pg.click('#obd-escolher'); pg.wait_for_selector('#obd-escolha input[data-pid]', timeout=5000)
        pg.click('#obd-padrao'); pg.wait_for_timeout(400)
        caixas = pg.evaluate("() => [...document.querySelectorAll('#obd-escolha input[data-pid]')].map(x => x.dataset.pid + (x.checked ? '+' : '-'))")
        novo = pg.evaluate("() => { const c = [...document.querySelectorAll('#obd-escolha input[data-pid]')].find(x => !x.checked && ['51', '10', '31', '70'].includes(x.dataset.pid)); if (!c) return null; c.click(); return c.dataset.pid; }")
        t(novo is not None, 'há leitura fora do padrão para acrescentar: %s de %s' % (novo, caixas))
        pg.wait_for_selector('#obd-r-vivo [data-pid="%s"]' % novo, timeout=15000, state='attached')
        t(True, 'leitura marcada no filtro com o ao vivo rodando aparece sem parar a leitura')
        pg.click('#obd-jeito-painel'); pg.wait_for_timeout(300); t(pg.locator('#obd-r-vivo .mostrador[data-pid="%s"]' % novo).count() == 1, 'e aparece também no PONTEIRO'); pg.click('#obd-jeito-lista'); pg.wait_for_timeout(200)
        pg.evaluate("p => document.querySelector('#obd-escolha input[data-pid=\"' + p + '\"]').click()", novo); pg.wait_for_timeout(400)
        t(pg.locator('#obd-r-vivo [data-pid="%s"]' % novo).count() == 0, 'desmarcou: sai da tela na hora')
        pg.click('#obd-padrao'); pg.wait_for_timeout(200); pg.click('#obd-escolher'); pg.wait_for_timeout(200)
        # FAIXA DE TRABALHO ao lado da leitura (pedido do Danilo, 21/11/2026)
        lv5 = pg.locator('#obd-r-vivo .linha-viva[data-pid="5"]')
        t('referência' in (lv5.get_attribute('title') or '') and 'suposto' in (lv5.get_attribute('title') or ''), 'a faixa da temperatura vem SEMPRE da tabela de referência, e de onde ela veio fica no toque longo: ' + str(lv5.get_attribute('title')))
        t(lv5.locator('.faixa-txt').count() == 0 and not any(p in lv5.inner_text() for p in ('DENTRO', 'ACIMA', 'ABAIXO', 'Faixa de trabalho')), 'sem texto embaixo: a cor e os números bastam (pedido do Danilo)')
        bz = pg.locator('#obd-r-vivo [data-pid="5"] .barra-zonas')
        t(bz.count() == 1 and bz.locator('.zona.antes').count() == 1 and bz.locator('.zona.trabalho').count() == 1 and bz.locator('.zona.depois').count() == 1 and bz.locator('.agulha').count() == 1, 'a barra tem as três zonas (antes, faixa de trabalho, depois) e a agulha do valor de agora')
        cores = pg.evaluate("() => ['antes','trabalho','depois'].map(k => getComputedStyle(document.querySelector('#obd-r-vivo [data-pid=\"5\"] .barra-zonas .zona.' + k)).backgroundColor)")
        t(len(set(cores)) == 3, 'cada zona tem a sua tonalidade: ' + str(cores))
        t(cores[2] == 'rgb(179, 38, 30)', 'acima do limite é vermelho: ' + cores[2])
        # A FAIXA NÃO MUDA COM O ACELERADOR (defeito da Amarok, 23/11/2026): mesma faixa em lenta e acelerando
        faixa_lenta = bz.locator('.barra-zonas-pes').inner_text()
        pg.evaluate("() => { window.__obd.rpmAlta = true; }")
        pg.wait_for_timeout(1200)
        t(pg.locator('#obd-r-vivo [data-pid="5"] .barra-zonas .barra-zonas-pes').inner_text() == faixa_lenta, 'a faixa da temperatura é a MESMA com o motor acelerado: ' + faixa_lenta)
        pg.evaluate("() => { window.__obd.rpmAlta = false; }")
        lz = pg.evaluate("() => { const q = k => document.querySelector('#obd-r-vivo [data-pid=\"5\"] .barra-zonas .zona.' + k).getBoundingClientRect(); const a = q('antes'), w = q('trabalho'), d = q('depois'); const tot = a.width + w.width + d.width; return [a.width / tot, w.width / tot, d.width / tot]; }")
        t(all(abs(v - 1 / 3) < 0.02 for v in lz), 'a barra aproxima: a faixa 85 a 105 ocupa o terço do meio (escala 65 a 125): ' + str([round(v, 3) for v in lz]))
        t(bz.locator('.barra-zonas-pes').inner_text().split() == ['80', '105'], 'os dois limites vêm escritos embaixo da barra')
        pg.click('#obd-jeito-painel'); pg.wait_for_timeout(300)
        corp = pg.evaluate("() => { const e = document.querySelector('#obd-r-vivo .mostrador[data-pid=\"5\"] .zona.depois'); return e ? getComputedStyle(e).stroke : ''; }")
        t(corp == 'rgb(179, 38, 30)' and pg.locator('#obd-r-vivo .mostrador[data-pid="5"] .agulha').count() == 1 and pg.locator('#obd-r-vivo .mostrador[data-pid="5"] .mostrador-pes').inner_text().split() == ['80', 'a', '105'], 'no ponteiro também: zona acima do limite em vermelho e a agulha: ' + corp)
        pg.click('#obd-jeito-lista'); pg.wait_for_timeout(300)
        t(pg.locator('#obd-r-vivo [data-pid="12"] .barra-zonas').count() == 0 and pg.locator('#obd-r-vivo [data-pid="12"] .linha-viva-barra').count() == 1, 'sem faixa, a barra continua a simples')
        t(pg.locator('#obd-r-vivo .linha-viva[data-pid="12"]').get_attribute('data-situacao') is None, 'leitura sem referência nem histórico fica sem faixa: nada inventado')
        t(not pg.query_selector('#obd-r-vivo .painel-obd'), 'o filtro LISTA troca o painel pela lista')
        t('Rota' in pg.inner_text('#obd-r-vivo') and 'rpm' in pg.inner_text('#obd-r-vivo'), 'na lista os nomes e as unidades continuam escritos')
        t(pg.query_selector('#obd-r-vivo .lista-viva-grupo h3'), 'a lista vem separada por grupo')
        pg.eval_on_selector('#obd-r-vivo', "e => e.scrollIntoView({block:'start'})"); pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(raiz, 'teste', 'telas', 'obd-lista-celular.png'))
        t(pg.query_selector('#obd-r-vivo [data-pid="12"] .linha-viva-barra i'), 'cada linha da lista mostra a posição na escala')
        t(rpm_na_tela(), 'o valor da rotação aparece na lista: %s' % rpm_na_tela())
        t(pg.evaluate("window.localStorage.getItem('obd_jeito')") == 'lista', 'a escolha do jeito fica guardada')
        pg.click('#obd-jeito-painel'); pg.wait_for_timeout(300)
        t(pg.query_selector('#obd-r-vivo .painel-obd'), 'o filtro PAINEL volta aos mostradores')
        # DIGITAL e GRÁFICO (pedido do Danilo, 21/11/2026)
        pg.click('#obd-jeito-digital'); pg.wait_for_timeout(300)
        t(pg.locator('#obd-r-vivo .digital').count() >= 3 and not pg.query_selector('#obd-r-vivo .painel-obd'), 'o filtro DIGITAL mostra os números grandes, sem ponteiro')
        pg.click('#obd-jeito-grafico'); pg.wait_for_selector('#obd-grafico', timeout=5000)
        t(pg.locator('#obd-grafico .graf-faixa').count() == 0 and 'até 3 gráficos' in pg.inner_text('#obd-grafico-aviso'), 'o GRÁFICO começa pedindo para escolher, e diz o limite')
        bts = pg.locator('#obd-grafico .graf-escolha button'); nb = bts.count()
        t(nb >= 4, 'o gráfico oferece as leituras que estão chegando: %d' % nb)
        for k in range(nb):
            if pg.query_selector('#graf-abrir') and pg.get_attribute('#graf-abrir', 'aria-expanded') != 'true': pg.click('#graf-abrir')
            pg.locator('#obd-grafico .graf-escolha button[data-chave]').nth(k).click(); pg.wait_for_timeout(60)
        nf = pg.locator('#obd-grafico .graf-faixa').count()
        t(nf == 3, 'tocando em todas as leituras, ficam 3 gráficos e não mais: %d' % nf)
        t(pg.locator('#obd-grafico .graf-leg').count() >= 3 and pg.locator('#obd-grafico .graf-faixa >> nth=0').locator('.graf-leg').count() <= 4, 'cada gráfico tem a legenda escrita, com no máximo 4 leituras')
        t('Já tem 3 gráficos' in pg.inner_text('#obd-grafico-aviso') or 'já tem 4' in pg.inner_text('#obd-grafico-aviso'), 'o que não coube é recusado com aviso escrito: ' + pg.inner_text('#obd-grafico-aviso'))
        pg.click('#graf-abrir'); pg.wait_for_timeout(200)
        t(pg.locator('#obd-grafico .graf-escolha button[data-chave]').count() == 0 and not pg.locator('#obd-escolha').is_visible() and not pg.locator('#obd-placa').is_visible(), 'com os gráficos na tela, só eles aparecem: a lista de escolha e o resto saem da frente')
        liguei = not pg.query_selector('#obd-r-vivo .selo.vivo')
        if liguei: pg.click('#obd-vivo')
        pg.wait_for_selector('#obd-grafico .graf-linha', timeout=30000, state='attached')
        t(pg.locator('#obd-grafico .graf-linha').count() >= 1, 'com a roda girando o traço aparece')
        pg.eval_on_selector('#obd-grafico', "e => e.scrollIntoView({block:'start'})"); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(raiz, 'teste', 'telas', 'grafico-celular.png'))
        antes_leg = pg.locator('#obd-grafico .graf-leg').count(); pg.click('#graf-abrir'); pg.locator('#obd-grafico .graf-escolha button.esc').first.click(); pg.wait_for_timeout(200)
        t(pg.locator('#obd-grafico .graf-leg').count() == antes_leg - 1, 'tocar numa escolhida tira ela do gráfico')
        if liguei: pg.click('#obd-vivo'); pg.wait_for_timeout(1800)
        pg.click('#obd-jeito-painel'); pg.wait_for_timeout(300)
        t(pg.evaluate("window.localStorage.getItem('obd_jeito')") == 'painel', 'volta a guardar painel')
        # parar e ligar de novo: a roda nova tem de girar. (A sobreposição de duas rodas só
        # acontece com adaptador lento, que este de mentira não imita — por isso a defesa é o
        # número da rodada em app/telas.js; aqui conferimos o que o mecânico vê.)
        pg.click('#obd-vivo'); pg.wait_for_timeout(1200)
        if 'PARAR' not in pg.inner_text('#obd-vivo'): pg.click('#obd-vivo'); pg.wait_for_timeout(1200)   # estava girando: o primeiro toque parou
        t('AO VIVO' in pg.inner_text('#obd-r-vivo') and 'PARAR' in pg.inner_text('#obd-vivo'), 'ligar de novo volta a girar')
        c = rpm_na_tela(); pg.wait_for_timeout(1200)
        t(c and rpm_na_tela() != c, 'depois de parar e ligar, o valor volta a mudar sozinho')
        pg.click('#obd-vivo'); pg.wait_for_timeout(600)
        pg.click('#obd-foto'); pg.wait_for_selector('#obd-r-foto', timeout=20000)
        t('instante em que a falha gravou' not in pg.inner_text('#obd-r-foto'), 'a foto do momento vem sem texto explicativo embaixo')
        pg.click('#obd-testes'); pg.wait_for_selector('#obd-r-testes', timeout=25000); tx = pg.inner_text('#obd-r-testes')
        t('Catalisador' in tx and 'PASSOU' in tx, 'testes de bordo chegam até o catalisador (faixa $21): %s' % tx.replace('\n', ' ')[:140])
        t('limite' in tx, 'mostra a margem que sobra até o limite')

        # FALHA DE COMBUSTÃO POR CILINDRO (pedido do Danilo em 19/11/2026): o que o corte de bico procura,
        # sem cortar nada — o próprio módulo conta.
        n_antes = len(pg.evaluate("window.__obd.cmds"))
        pg.click('#obd-cilindros'); pg.wait_for_selector('#obd-r-cilindros', timeout=25000)
        so_cil = pg.evaluate("window.__obd.cmds")[n_antes:]
        tc2 = pg.inner_text('#obd-r-cilindros')
        t(pg.locator('#obd-r-cilindros .cil-linha').count() == 4, 'mostra um cilindro por linha: %d' % pg.locator('#obd-r-cilindros .cil-linha').count())
        t('CILINDRO 3' in tc2, 'aponta o cilindro que destoa: %s' % [l for l in tc2.split('\n') if 'ilindro 3' in l][:1])
        t('340' in tc2, 'com a contagem do módulo')
        t('ignição' in tc2 and 'compressão' in tc2, 'e diz onde procurar naquele cilindro')
        t('pior' in (pg.get_attribute('#obd-r-cilindros [data-cilindro="3"]', 'class') or ''), 'a barra do cilindro 3 vem marcada')
        t('Compare os cilindros entre si' in tc2, 'avisa que a comparação é entre cilindros, não com número fixo')
        t('apagamento' in tc2, 'e que a contagem é desde o último apagamento')
        t('ordem de ignição' in tc2, 'avisa que alguns módulos mandam na ordem de ignição')
        t('06A4' in pg.evaluate("window.__obd.cmds"), 'pede os MIDs de falha de combustão de verdade')
        t('06A4' in so_cil and not [c for c in so_cil if c in ('0621', '0601')], 'o botão só lê o que precisa, não varre o serviço 06 inteiro: %s' % so_cil)

        # ODÔMETRO DO MÓDULO CONTRA O KM DO CADASTRO (pedido do Danilo em 19/11/2026)
        pg.click('#obd-conf'); pg.wait_for_selector('#obd-r-conf', timeout=25000)
        to = pg.inner_text('#obd-r-conf')
        t(pg.query_selector('#obd-odometro'), 'o cartão traz o odômetro do módulo')
        t('150.000' in to, 'com o número lido no módulo: %s' % [l for l in to.split('\n') if '150' in l][:1])
        t('80.000' in to, 'e o KM do cadastro ao lado')
        t('a mais' in to, 'módulo acima do cadastro é o normal, e a tela explica: %s' % [l for l in to.split('\n') if 'a mais' in l][:1])
        t('01A6' in pg.evaluate("window.__obd.cmds"), 'o odômetro é pedido de verdade')
        # SERVIÇOS AVANÇADOS (20/11/2026): calibração, teste drive e contadores de uso
        t(pg.evaluate("() => !!document.querySelector('#obd-avancado-abrir, #obd-avancado')"), 'tem o quadro de serviços avançados')
        t(pg.query_selector('#obd-conf') and pg.query_selector('#obd-calib') and pg.query_selector('#obd-ciclo') and pg.query_selector('#obd-contadores'),
          'com chassi, calibração, teste drive e contadores')
        pg.click('#obd-calib'); pg.wait_for_selector('#obd-r-calib', timeout=25000)
        tcal = pg.inner_text('#obd-r-calib')
        t('ABC123DEF456GHI7' in tcal, 'lê a calibração do módulo: %s' % [l for l in tcal.split('\n') if 'ABC' in l][:1])
        t('1A2B3C4D' in tcal, 'e o CVN')
        t('Primeira leitura' in tcal, 'primeira vez: guarda para comparar depois')
        t('lista pública' not in tcal, 'sem a nota explicando o CVN (saiu a pedido do Danilo, 23/11/2026)')
        pg.click('#obd-calib'); pg.wait_for_selector('#obd-r-calib', timeout=25000); pg.wait_for_timeout(300)
        t('SEM MUDANÇA' in pg.inner_text('#obd-r-calib'), 'lendo de novo, compara com a anterior: %s' % [l for l in pg.inner_text('#obd-r-calib').split('\n') if 'MUDAN' in l][:1])
        pg.evaluate("const k = Object.keys(window.localStorage).find(x => x.indexOf('obd_calib') === 0); const v = JSON.parse(window.localStorage.getItem(k)); v.cvn = ['99999999']; window.localStorage.setItem(k, JSON.stringify(v))")
        pg.click('#obd-calib'); pg.wait_for_selector('#obd-r-calib', timeout=25000); pg.wait_for_timeout(300)
        t('MUDOU' in pg.inner_text('#obd-r-calib') and 'remap' in pg.inner_text('#obd-r-calib'),
          'CVN diferente com a mesma calibração aponta reprogramação: %s' % [l for l in pg.inner_text('#obd-r-calib').split('\n') if 'MUDOU' in l][:1])
        pg.click('#obd-ciclo'); pg.wait_for_selector('#obd-r-ciclo', timeout=25000)
        tcic = pg.inner_text('#obd-r-ciclo')
        t('COMPLETOU' in tcic or 'NÃO RODOU' in tcic, 'teste drive lista os monitores deste ciclo')
        t('provar o reparo' not in tcic, 'sem a nota explicando para que serve o ciclo')
        t('0141' in pg.evaluate("window.__obd.cmds"), 'pede o PID $41 de verdade')
        pg.click('#obd-contadores'); pg.wait_for_selector('#obd-r-contadores', timeout=25000)
        tcon = pg.inner_text('#obd-r-contadores')
        t('Catalisador' in tcon and '0,2' in tcon, 'contadores mostram a razão de cada monitor: %s' % [l for l in tcon.split('\n') if 'Catalisador' in l][:1])
        t('RODA POUCO' in tcon, 'e marcam o que roda pouco (razão abaixo da mínima da CARB)')
        t('fonte secundária' not in tcon, 'sem a nota sobre a ordem dos campos (saiu a pedido do Danilo, 23/11/2026)')
        t('0908' in pg.evaluate("window.__obd.cmds"), 'pede os contadores de verdade')

        # CLONE: "v1.5" nunca existiu
        t(pg.query_selector('#obd-clone'), 'adaptador que se diz v1.5 é denunciado como clone')
        t('nunca existiu' in pg.inner_text('#obd-clone'), 'com o motivo escrito: %s' % pg.inner_text('#obd-clone')[:80])

        # APAGAR JUNTO COM A LEITURA (23/11/2026, pedido do Danilo): lendo a falha, o botão de apagar
        # está no próprio cartão da falha — não é preciso sair e caçar o botão no meio das outras leituras.
        pg.click('#obd-falhas'); pg.wait_for_selector('#obd-r-falhas', timeout=25000); pg.wait_for_timeout(600)
        t(pg.query_selector('#obd-r-falhas #obd-r-apagar'), 'o botão de apagar fica no próprio cartão das falhas')
        t('REGISTRADO' in pg.inner_text('#obd-r-apagar'), 'e também avisa que fica registrado: %s' % pg.inner_text('#obd-r-apagar'))
        # um código que continua presente depois de apagar NÃO pode sumir da tela
        pg.evaluate("window.__obd.ficaP0171 = true")
        pg.click('#obd-r-apagar'); pg.wait_for_selector('#obd-apagar-cx', timeout=25000)
        pg.click('#obd-apagar-ok'); pg.wait_for_selector('#obd-apagar-feito', timeout=30000); pg.wait_for_timeout(600)
        rf = pg.inner_text('#obd-r-falhas')
        t('P0171' in rf and 'P0300' not in rf and 'P0130' not in rf, 'apagou: só fica na lista o código que continuou no módulo: %s' % rf.replace('\n', ' ')[:110])
        t('VOLTOU' in pg.inner_text('#obd-apagar-feito').upper(), 'e o resultado diz que o código voltou')
        t(not pg.query_selector('#obd-r-apagar'), 'com a caixa do apagamento aberta, o botão de apagar não se repete')
        pg.click('#obd-apagar-fim'); pg.wait_for_timeout(500)
        pg.evaluate("window.__obd.ficaP0171 = false; window.__obd.limpo = false; window.__obd.apagados = 0")
        pg.click('#obd-falhas'); pg.wait_for_selector('#obd-r-falhas', timeout=25000); pg.wait_for_timeout(600)
        # APAGAR A FALHA, COM REGISTRO (v62, decisão do Danilo em 19/11/2026)
        t(pg.query_selector('#obd-apagar'), 'o administrador tem o botão de apagar falhas')
        t('REGISTRADO' in pg.inner_text('#obd-apagar'), 'e o botão já avisa que fica registrado: %s' % pg.inner_text('#obd-apagar'))
        pg.click('#obd-apagar'); pg.wait_for_selector('#obd-apagar-cx', timeout=25000)
        cx = pg.inner_text('#obd-apagar-cx')
        t('P0171' in cx, 'a confirmação mostra o que vai ser apagado: %s' % cx.replace('\n', ' ')[:90])
        # 23/11/2026, pedido do Danilo: a caixa não traz mais a lista de avisos — fica só o que vai
        # ser apagado, o KM e quem está apagando, que é o que o registro precisa.
        t('prontidão' not in cx.lower() and 'adaptações' not in cx, 'a caixa não repete mais os avisos: %s' % cx.replace('\n', ' ')[:110])
        t('Fica registrado quem apagou' in cx, 'mas continua dizendo que fica registrado')
        t('ABC1D23' in cx and 'Fulano' in cx, 'diz quem vai apagar e de qual carro: %s' % [l for l in cx.split('\n') if 'Fulano' in l][:1])
        t(pg.query_selector('#obd-km'), 'pede o KM do painel para o registro')
        pg.fill('#obd-km', '152300')
        t(not pg.evaluate("window.__obd.apagados || 0"), 'até aqui NADA foi apagado no carro')
        pg.click('#obd-apagar-ok'); pg.wait_for_selector('#obd-apagar-feito', timeout=30000)
        fe = pg.inner_text('#obd-apagar-feito')
        t(pg.evaluate("window.__obd.apagados") == 1, 'apagou uma vez só')
        t('LIMPOU' in fe, 'diz o que sobrou: %s' % fe.replace('\n', ' ')[:90])
        t('Ajuste depois' in fe, 'mostra o ajuste de combustível antes e depois')
        t('Nenhuma falha gravada' in pg.inner_text('#obd-r-falhas'), 'limpou de verdade: a lista de falhas na tela fica vazia')
        todos_reg = f.tabela('obd_leituras'); reg = [x for x in todos_reg if x.get('tipo') == 'apagar']
        # dois registros: o apagamento com o código teimoso (acima) e este, que limpou
        t(len(reg) == 2, 'cada apagamento gravou o seu registro: %d' % len(reg))
        t([c['codigo'] for c in (reg[0].get('codigos_depois') or [])] == ['P0171'], 'o 1º registro guardou o código que continuou: %s' % reg[0].get('codigos_depois'))
        r0 = reg[-1] if reg else {}
        t(r0.get('tipo') == 'apagar' and r0.get('perfil_nome') == 'Fulano de Teste', 'registro diz quem apagou: %s' % r0.get('perfil_nome'))
        t(r0.get('placa') == 'ABC1D23' and r0.get('km') == 152300, 'com a placa e o KM: %s / %s' % (r0.get('placa'), r0.get('km')))
        t([c['codigo'] for c in r0.get('codigos') or []] and 'P0171' in [c['codigo'] for c in r0.get('codigos') or []], 'e os códigos que estavam lá: %s' % r0.get('codigos'))
        t(r0.get('codigos_depois') == [], 'e o que sobrou depois (lista vazia, não nulo)')
        # 23/11/2026: tirar os textos explicativos NÃO pode levar junto o que é dado (apontado pelo Codex).
        # A lista dos apagamentos anteriores deste carro continua na tela; só a explicação embaixo saiu.
        ap = pg.query_selector('#obd-apagados')
        t(ap is None or ('Fulano' in pg.inner_text('#obd-apagados') and 'Monitor que ainda não terminou' not in pg.inner_text('#obd-apagados')),
          'os apagamentos anteriores do carro continuam listados, sem a nota explicativa')
        t(r0.get('vin'), 'o chassi lido entra no registro: %s' % r0.get('vin'))
        t('04' not in pg.evaluate("window.__obd.cmds"), 'o 04 NÃO passou pelo comando: foi pelo método próprio do plugin')
        pg.click('#obd-apagar-fim'); pg.wait_for_timeout(300)
        # módulo que recusa (motor ligado): avisa e não inventa que apagou
        pg.evaluate("window.__obd.recusaApagar = true; window.__obd.limpo = false")
        pg.click('#obd-apagar'); pg.wait_for_selector('#obd-apagar-cx', timeout=25000)
        pg.click('#obd-apagar-ok'); pg.wait_for_timeout(2500)
        t(not pg.query_selector('#obd-apagar-feito'), 'módulo que recusa não vira "apagou"')
        t('MOTOR DESLIGADO' in pg.inner_text('#obd-apagar-cx'), 'e a tela diz o que fazer: %s' % [l for l in pg.inner_text('#obd-apagar-cx').split('\n') if 'MOTOR' in l][:1])
        t(len([x for x in f.tabela('obd_leituras') if x.get('tipo') == 'apagar']) == 2, 'recusa não grava registro novo')
        pg.click('#obd-apagar-nao'); pg.evaluate("window.__obd.recusaApagar = false"); pg.wait_for_timeout(300)

        # o que esta etapa NÃO faz
        cmds = pg.evaluate("window.__obd.cmds")
        t('04' not in cmds and not [c for c in cmds if c.startswith('04')], 'nenhum comando de apagar falha (04) é enviado ao carro')
        t(not [c for c in cmds if c.startswith('2E') or c.startswith('34') or c.startswith('27')], 'nenhum comando de escrita no carro é enviado')
        # a leitura em si não grava nada: os únicos POST permitidos são o registro do apagamento e a
        # conferência de parâmetro, os dois gravados de propósito pelo próprio teste
        outras = [p for p in f.escritas() if 'obd_leituras' not in p[1]]
        t(not outras, 'a tela do OBD só grava o registro do apagamento, mais nada: %s' % outras)
        t(not er, 'tela do OBD sem erro de página: %s' % er)

        # ---- A CONEXÃO SOBREVIVE À TROCA DE TELA (20/11/2026) ----
        # Era assim até ontem: sair da tela desconectava. Com o diagnóstico virando família de seis
        # telas, isso passou a ser um defeito — ir da leitura para o atuador derrubava o adaptador e
        # obrigava a conectar de novo, com o carro no elevador. Agora a conexão mora acima das telas
        # (js/obdsessao.js) e quem desliga é sair de TODA a família.
        pg.evaluate("window.__obd.chamadas.length = 0")
        pg.goto(URL + '#/atuadores'); pg.wait_for_selector('.titulo b', timeout=10000); pg.wait_for_timeout(700)
        t(not pg.evaluate("window.__obd.chamadas.includes('desconectar')"),
          'ir da leitura para outra tela de diagnóstico NÃO desconecta: %s' % pg.evaluate("window.__obd.chamadas"))
        t(pg.query_selector('.diag-ligado'), 'e a tela nova já aparece com o adaptador ligado')
        t('CONECTADO' in pg.inner_text('.diag-ligado'), 'numa linha só, sem repetir o cartão inteiro')

        # ---- MÓDULOS DO CARRO: a falha com a causa elétrica ----
        pg.goto(URL + '#/modulos'); pg.wait_for_selector('.titulo b', timeout=10000)
        t(pg.query_selector('#diag-adaptador') or pg.query_selector('.diag-ligado'), 'a tela de módulos mostra o adaptador')
        pg.wait_for_selector('#diag-modulo', timeout=10000)
        # O CARRO INTEIRO POR MÓDULO (pedido do Danilo, 21/11/2026): só módulo disponível aparece
        pg.evaluate("import('../js/obdsessao.js').then(m => m.definirCarro({ placa: 'POL0A00', marca: 'Volkswagen', modelo: 'POLO 1.0 TSI', ano: '2020' }))"); pg.wait_for_timeout(600)
        t('mapa de módulos' in pg.inner_text('#carro-vez'), 'a tela sabe o carro e diz que há mapa para o modelo: ' + pg.inner_text('#carro-vez')[:90])
        pg.click('#carro-varrer'); pg.wait_for_selector('#carro-resumo', timeout=60000)
        ci = pg.inner_text('#carro-inteiro'); nm = pg.locator('#carro-inteiro .obd-mod').count()
        t(nm == 3, 'aparecem os 3 módulos que responderam, e só eles: %d' % nm)
        t('MOTOR' in ci.upper() and 'CÂMBIO' in ci.upper() and 'ABS/FREIOS' in ci.upper(), 'cada módulo com o nome escrito: ' + ci[:160].replace(chr(10), ' '))
        t('AIRBAG' not in ci.upper() and 'PAINEL' not in ci.upper() and '7E3' not in ci, 'módulo que não respondeu NÃO vira cartão na tela')
        t(pg.locator('#carro-inteiro .obd-mod >> nth=0').locator('.diag-falha').count() >= 1, 'as falhas vêm dentro do módulo de quem são')
        t(pg.query_selector('#carro-calados') and 'não responderam' in pg.inner_text('#carro-calados'), 'os calados ficam numa linha só, recolhida')
        pg.eval_on_selector('#carro-inteiro', "e => e.scrollIntoView({block:'start'})"); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(raiz, 'teste', 'telas', 'carro-inteiro-celular.png'))
        pg.click('#carro-inteiro .obd-mod[data-modulo="713"] .abrir-mod'); pg.wait_for_selector('#mod-ver-leituras', timeout=15000); pg.click('#mod-ver-leituras'); pg.wait_for_selector('#mod-leituras', timeout=15000)
        pg.click('#mod-vivo'); pg.wait_for_selector('#mod-rodas', timeout=30000)
        tr = pg.inner_text('#mod-rodas')
        t('DIANTEIRA ESQUERDA' in tr.upper() and 'TRASEIRA DIREITA' in tr.upper() and '40' in tr and '39,5' in tr, 'as quatro rodas do ABS lado a lado, com nome e valor: ' + tr.replace(chr(10), ' ')[:140])
        pg.click('#mod-rodas-grafico'); pg.wait_for_selector('#mod-leituras .graf-linha', timeout=30000, state='attached')
        t(pg.locator('#mod-leituras .graf-faixa').count() == 1 and pg.locator('#mod-leituras .graf-leg').count() == 4, 'as 4 rodas no MESMO gráfico, cada uma com a sua legenda')
        pg.click('#mod-vivo'); pg.wait_for_timeout(1500)
        pg.eval_on_selector('#mod-leituras', "e => e.scrollIntoView({block:'start'})"); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(raiz, 'teste', 'telas', 'modulo-rodas-celular.png'))
        pg.click('text=TROCAR DE MÓDULO'); pg.wait_for_selector('#diag-modulo', timeout=10000)
        # O ABS APARECE (pedido do Danilo, 23/11/2026): com a marca conhecida, a procura passa dos 7E0–7E7
        pg.evaluate("import('../js/obdsessao.js').then(m => m.definirCarro({ placa: 'ABC1D23', marca: 'Volkswagen', modelo: 'AMAROK CD 4X4', ano: '2017' }))"); pg.wait_for_timeout(400)
        t('COM ABS E AIRBAG' in pg.inner_text('#diag-modulo'), 'num VW o botão diz que a procura passa do grupo motriz: ' + pg.inner_text('#diag-modulo')[:90].replace(chr(10), ' '))
        fams = pg.evaluate("() => [...document.querySelectorAll('#diag-fam option')].map(o => o.textContent)")
        t(len(fams) > 2 and 'Volkswagen' in fams[1] and 'deste carro' in fams[1], 'a família do carro vem primeiro e com nome de gente: ' + str(fams[1:3]))
        t(pg.evaluate("() => document.querySelector('#diag-fam').value") == 'VAG', 'e já vem escolhida')
        t(any('Freio (ABS/ESP)' in x for x in pg.evaluate("() => [...document.querySelectorAll('#diag-modulo .obd-ap b')].map(e => e.textContent)")), 'o acervo lista o Freio (ABS/ESP) com nome de oficina')
        pg.click('#diag-modulo .btn-barra'); pg.wait_for_timeout(2500)
        t(pg.locator('#diag-modulo .obd-ap').count() > 0, 'a procura acha módulo que responde')
        t('7E0' in pg.inner_text('#diag-modulo'), 'e mostra o endereço de quem respondeu')
        pg.click('#diag-modulo .obd-ap >> nth=0'); pg.wait_for_selector('#mod-escolhido', timeout=10000)
        pg.click('#mod-escolhido .btn-barra >> nth=0'); pg.wait_for_selector('#mod-falhas', timeout=15000)
        tf = pg.inner_text('#mod-falhas')
        t('P0171-13' in tf, 'a falha sai com o sufixo do tipo: %s' % tf.split(chr(10))[:3])
        t('circuito aberto' in tf and 'Tipo de falha' in tf, 'e o tipo vira CAUSA ELÉTRICA, que o OBD comum não dá')
        t('confirmada' in tf, 'com a situação do código escrita')
        # o tipo 0x49 do segundo código também está na tabela
        t('falha eletrônica interna' in tf, 'o segundo código também ganha a causa')
        t('APAGAR AS FALHAS DESTE MÓDULO' in tf, 'o administrador pode apagar por módulo')

        # ---- ATUADORES: confirma antes, e DEVOLVE o controle ----
        # HONDA COM NOME (Etapa 1): só aparece em Honda, pede as condições por escrito, e registra
        pg.goto(URL + '#/atuadores'); pg.wait_for_selector('#diag-modulo', timeout=10000)
        t(not pg.query_selector('#honda-lista'), 'em carro que não é Honda a lista da Honda não existe')
        # a placa puxada vale em todas as telas do carro; o teste troca de carro direto na sessão, então esquece a placa antes
        pg.evaluate("import('./comum.js?v=2').then(m => m.esquecerPlacaDoCarro())"); pg.wait_for_timeout(200)
        pg.evaluate("import('../js/obdsessao.js').then(m => m.definirCarro({ placa: 'HND0A00', marca: 'Honda', modelo: 'CITY EX', ano: '2016' }))"); pg.wait_for_selector('#honda-lista', timeout=5000)
        th = pg.inner_text('#honda-lista'); t('Eletroventilador' in th and 'purga' in th and 'simulado' in th, 'os atuadores da Honda vêm com NOME, e a tela diz que foram conferidos em módulo simulado')
        # SEM QUESTIONÁRIO (pedido do Danilo, 21/11/2026): o app lê do carro a rotação e a velocidade e só barra
        # quando o carro diz o contrário do que o item pede. Aqui o carro simulado está com o motor LIGADO.
        pg.click('#honda-lista [data-chave="ventoinha"]'); pg.wait_for_selector('#atu-acionar', timeout=20000)
        t(pg.locator('#honda-condicoes').count() == 0 and not pg.locator('#atu-acionar').is_disabled(), 'não há questionário de condições: o botão de acionar já vem liberado')
        pg.click('#atu-acionar'); pg.wait_for_selector('#atu-registro', timeout=40000)
        t('motor está LIGADO' in textos(pg) and not any(x.startswith('atuar:013C') for x in pg.evaluate('window.__obd.chamadas')), 'com o motor ligado, o app mesmo recusa a ventoinha e NÃO aciona nada')
        pg.evaluate("window.__obd.motorDesligado = true")
        tela(pg, 'modulos'); pg.goto(URL + '#/atuadores'); pg.wait_for_selector('#diag-modulo', timeout=10000); pg.wait_for_timeout(300)
        pg.evaluate("import('../js/obdsessao.js').then(m => m.definirCarro({ placa: 'HND0A00', marca: 'Honda', modelo: 'CITY EX', ano: '2016' }))"); pg.wait_for_selector('#honda-lista', timeout=10000)
        pg.click('#honda-lista [data-chave="ventoinha"]'); pg.wait_for_selector('#atu-acionar', timeout=20000)
        na = len(f.gravados); pg.click('#atu-acionar'); pg.wait_for_selector('#atu-registro', timeout=40000)
        ch = pg.evaluate('window.__obd.chamadas'); t('atuar:013C:03' in ch and 'atuar:013C:00' in ch, 'aciona a saída 013C e devolve o controle: %s' % [x for x in ch if x.startswith('atuar:013C')][:4])
        t(pg.evaluate('window.__obd.cabecalho') in ('18DA10F1', '') and any(x == 'ATSH18DA10F1' for x in pg.evaluate('window.__obd.cmds')), 'no módulo do motor da Honda, em 29 bits')
        ra = [c for (tab, c) in f.gravados[na:] if tab == 'obd_leituras' and c.get('tipo') == 'atuar']
        t(len(ra) == 1 and ra[0]['dados'].get('honda') == 'ventoinha' and ra[0]['placa'] == 'HND0A00', 'o teste de atuador fica REGISTRADO, com quem e em qual carro: %s' % [x.get('dados', {}).get('did') for x in ra])
        pg.goto(URL + '#/aprendizados'); pg.wait_for_selector('#honda-lista', timeout=10000)
        pg.click('#honda-lista [data-chave="manut_1"]'); pg.wait_for_selector('#honda-erro', timeout=20000)
        t('painel' in pg.inner_text('#honda-erro').lower() or 'Painel' in pg.inner_text('#honda-erro'), 'módulo que não responde: o item não roda, e a tela diz qual módulo faltou: ' + pg.inner_text('#honda-erro')[:80])
        pg.click('#honda-lista [data-chave="vtc"]'); pg.wait_for_selector('#honda-antes', timeout=20000)
        t('5A' in pg.inner_text('#honda-antes') and pg.locator('#honda-condicoes').count() == 0, 'o valor antigo é lido e mostrado antes, sem questionário')
        na = len(f.gravados); pg.click('#apr-rodar'); pg.wait_for_selector('#apr-registro', timeout=60000)
        t('rotina:0218:01' in pg.evaluate('window.__obd.chamadas'), 'roda a rotina do VTC (0218)')
        rp = [c for (tab, c) in f.gravados[na:] if tab == 'obd_leituras' and c.get('tipo') == 'aprender']
        t(len(rp) == 1 and rp[0]['dados'].get('antes') == '5A' and rp[0]['dados'].get('honda') == 'vtc', 'o aprendizado fica registrado COM o valor antigo: %s' % [x.get('dados', {}).get('antes') for x in rp])
        pg.evaluate("import('../js/obdsessao.js').then(async m => { await m.soltarModulo(); m.definirCarro({ placa: 'ABC1D23', marca: 'Volkswagen', modelo: 'GOL 1.0', ano: '2015' }); })"); pg.wait_for_timeout(500)
        pg.goto(URL + '#/atuadores'); pg.wait_for_selector('#diag-modulo', timeout=10000)
        pg.click('#diag-modulo .btn-barra'); pg.wait_for_timeout(2500)
        pg.click('#diag-modulo .obd-ap >> nth=0'); pg.wait_for_selector('#atu-modulo', timeout=10000)
        pg.click('#atu-modulo .btn-barra >> nth=0'); pg.wait_for_selector('#atu-lista', timeout=15000)
        t('F101' in pg.inner_text('#atu-lista'), 'lista os atuadores que o MÓDULO informou: %s' % pg.inner_text('#atu-lista')[:90])
        t('não o nome dela' in pg.inner_text('#atu-lista'), 'e diz que o nome está em anexo que o app não tem')
        # ---- a trava da DÚVIDA ----
        # Quando o módulo responde números que cabem nas duas leituras, o app não sabe se a lista é
        # de atuador ou de rotina. Aviso sozinho não protege: o acionamento fica TRAVADO até o
        # mecânico confirmar que conferiu o número. Reparo pedido na reconferência da revisão.
        pg.evaluate("window.__R['22FA23'] = '62FA230300'")   # número que cabe nas duas leituras
        pg.click('#atu-modulo .btn-barra >> nth=0'); pg.wait_for_selector('#atu-duvida', timeout=15000)
        t('não tem certeza' in pg.inner_text('#atu-duvida'), 'o app avisa que não tem certeza da lista')
        t(pg.locator('#atu-lista .obd-ap >> nth=0').is_disabled(), 'e o acionamento fica TRAVADO')
        pg.click('#atu-duvida .link'); pg.wait_for_timeout(400)
        t(not pg.locator('#atu-lista .obd-ap >> nth=0').is_disabled(), 'destrava só depois de o mecânico confirmar')
        pg.evaluate("window.__R['22FA23'] = '62FA23F101FA30'")
        pg.click('#atu-modulo .btn-barra >> nth=0'); pg.wait_for_selector('#atu-lista', timeout=15000)
        t(not pg.query_selector('#atu-duvida'), 'com resposta clara, não há dúvida')

        pg.click('#atu-lista .obd-ap >> nth=0'); pg.wait_for_selector('.quadro', timeout=10000)
        tq = pg.inner_text('.quadro')
        t('F101' in tq and 'ACIONAR AGORA' in tq and 'Confirme cada' not in tq, 'antes de acionar, só a confirmação: qual saída e o botão, sem questionário: %s' % tq[:70])
        pg.click('.quadro .btn-acao'); pg.wait_for_selector('#atu-andando', timeout=10000)
        pg.wait_for_timeout(8000)
        ta = pg.inner_text('#atu-andando')
        t('Controle devolvido ao módulo' in ta, 'o teste DEVOLVE o controle ao módulo no fim: %s' % ta[-90:])
        ch = pg.evaluate("window.__obd.chamadas")
        t(any(c.startswith('atuar:F101:03') for c in ch), 'acionou pela opção 03 (ajuste de curta duração)')
        t(any(c.startswith('atuar:F101:00') for c in ch), 'e devolveu pela opção 00')
        t(sum(1 for c in ch if c.startswith('atuar:F101:03')) > 1, 'repetindo o acionamento enquanto o teste corre')

        # ---- APRENDIZADOS: o "estou trabalhando" não é tratado como erro ----
        pg.goto(URL + '#/aprendizados'); pg.wait_for_selector('#diag-modulo', timeout=10000)
        pg.click('#diag-modulo .btn-barra'); pg.wait_for_timeout(2500)
        pg.click('#diag-modulo .obd-ap >> nth=0'); pg.wait_for_selector('#apr-modulo', timeout=10000)
        pg.click('#apr-modulo .btn-barra >> nth=0'); pg.wait_for_selector('#apr-lista', timeout=15000)
        t('AD6E' in pg.inner_text('#apr-lista'), 'lista as rotinas que o módulo informou')
        # SONDAR SEM RODAR NADA: ia pelo comando(), que o nativo recusa (0x31 não é de leitura), e
        # por isso nunca funcionava. Agora vai pelo método próprio `rotina` com subfunção 03.
        # O adaptador de mentira aplica a lista branca, então este teste prova de verdade.
        pg.evaluate("window.__obd.chamadas.length = 0; window.__obd.voltas = 0")
        pg.click('#apr-modulo .btn-barra >> nth=1'); pg.wait_for_timeout(6000)
        ch2 = pg.evaluate("window.__obd.chamadas")
        t(any(c.startswith('rotina:') and c.endswith(':03') for c in ch2),
          'a sondagem vai pelo método próprio, pedindo o RESULTADO (subfunção 03): %s' % ch2[:4])
        t(not any(c == 'comando-recusado' for c in ch2), 'e não é recusada pelo portão')
        t('não é permitido' not in textos(pg), 'a tela não mostra recusa do portão na sondagem')
        pg.evaluate("window.__obd.voltas = 0")
        pg.click('#apr-lista .obd-ap >> nth=0'); pg.wait_for_selector('.quadro', timeout=10000)
        t('não tem botão de desfazer' in pg.inner_text('.quadro'), 'avisa que aprendizado não se desfaz')
        pg.click('.quadro .btn-acao'); pg.wait_for_selector('#apr-andando', timeout=10000)
        pg.wait_for_timeout(6000)
        tap = pg.inner_text('#apr-andando')
        t('Trabalhando' in tap, 'o 0x78 do módulo aparece como ANDAMENTO, não como erro: %s' % tap[:80])
        t('Rotina concluída' in tap, 'e a rotina chega ao fim')

        # ---- PROGRAMAR BICO: a conferência de digitação, que é o que mais vale ----
        pg.goto(URL + '#/bico'); pg.wait_for_selector('#bico-codigos', timeout=10000)
        # 23/11/2026, pedido do Danilo: o cartão de avisos saiu. A tela abre direto nos códigos;
        # o que protege a gravação continua sendo o "Confira antes" e o "O que vai acontecer no carro".
        t(not pg.query_selector('#bico-limite'), 'a tela abre direto nos códigos, sem o cartão de avisos')
        pg.fill('.bico-cod >> nth=0', 'C2GKLL0'); pg.wait_for_timeout(300)
        t1 = pg.inner_text('#bico-codigos')
        t('não usa 0' in t1, 'zero no lugar do O é pego: %s' % [l for l in t1.split(chr(10)) if 'não usa' in l][:1])
        t('C2GKLLO' in t1, 'e o app diz qual é o código certo')
        pg.click('#bico-codigos .link'); pg.wait_for_timeout(300)
        t(pg.input_value('.bico-cod >> nth=0') == 'C2GKLLO', 'o atalho corrige o código digitado')
        pg.fill('.bico-cod >> nth=0', 'AAAAAAA'); pg.wait_for_timeout(300)
        t('fábrica' in pg.inner_text('#bico-codigos'), 'AAAAAAA é recusado como valor de fábrica')
        pg.fill('.bico-cod >> nth=0', 'C2GKLLO')
        pg.check('.bico-marca input >> nth=0'); pg.wait_for_timeout(400)
        t(pg.query_selector('#bico-plano'), 'marcado o cilindro trocado, aparece o plano')
        tp = pg.inner_text('#bico-plano')
        t('ler e guardar' in tp and 'ler de volta' in tp, 'o plano lê e guarda antes de gravar, e confere lendo de volta')
        t(not pg.query_selector('#bico-gravar') and 'campo' in pg.inner_text('#bico-falta'), 'sem o campo da ECU não existe botão de gravar, e a tela diz o que falta')
        pg.fill('.bico-campo >> nth=0', 'F190'); pg.wait_for_timeout(300)
        t(not pg.query_selector('#bico-gravar') and not pg.query_selector('#bico-conferir') and 'identificação' in pg.inner_text('#bico-codigos'), 'campo de identificação (chassi) é recusado na digitação')
        pg.fill('.bico-campo >> nth=0', '2A10'); pg.wait_for_timeout(300)
        t(not pg.query_selector('#bico-gravar'), 'a opção de gravar NÃO aparece antes de o módulo dizer que aceita')
        pg.click('#bico-conferir'); pg.wait_for_selector('#bico-aceite', timeout=20000)
        t('ACEITA' in pg.inner_text('#bico-aceite') and 'sondarGravacao:2A10' in pg.evaluate('window.__obd.chamadas'), 'o app pergunta ao módulo se aceita gravar: ' + pg.inner_text('#bico-aceite')[:90].replace(chr(10), ' '))
        t(not any(x.startswith('gravarDado') for x in pg.evaluate('window.__obd.chamadas')), 'e a pergunta não grava nada')
        t(pg.query_selector('#bico-gravar') and not pg.locator('#bico-gravar').is_disabled(), 'módulo aceitou: a opção de gravar aparece')
        pg.eval_on_selector('#bico-plano', "e => e.scrollIntoView({block:'start'})"); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(raiz, 'teste', 'telas', 'bico-aceite-celular.png'))
        pg.click('#bico-gravar'); pg.wait_for_selector('#bico-adm-ok', timeout=5000)
        t(not any(x.startswith('gravarDado') for x in pg.evaluate('window.__obd.chamadas')), 'nada é gravado antes da autorização do administrador')
        t(pg.locator('#bico-adm-ok').is_disabled(), 'sem login e senha o botão de autorizar fica desligado')
        # cancelar com a conferência do administrador em curso NÃO pode gravar depois (achado do Codex)
        pg.fill('#bico-adm-email', 'adm@dtcar.com'); pg.fill('#bico-adm-senha', 'certa'); pg.evaluate("document.querySelector('#bico-adm-ok').click(); [...document.querySelectorAll('.quadro button')].find(b => b.textContent.trim() === 'Cancelar').click()"); pg.wait_for_timeout(2500)
        t(not any(x.startswith('gravarDado') for x in pg.evaluate('window.__obd.chamadas')) and not pg.query_selector('#bico-desfazer'), 'cancelou durante a conferência: nada é gravado quando a resposta chega')
        pg.click('#bico-gravar'); pg.wait_for_selector('#bico-adm-ok', timeout=5000)
        pg.fill('#bico-adm-email', 'errado@dtcar.com'); pg.fill('#bico-adm-senha', 'senha-errada'); pg.click('#bico-adm-ok'); pg.wait_for_selector('#bico-adm-erro', timeout=10000)
        t(not any(x.startswith('gravarDado') for x in pg.evaluate('window.__obd.chamadas')) and pg.input_value('#bico-adm-senha') == '', 'login errado não grava e a senha é apagada do campo: ' + pg.inner_text('#bico-adm-erro'))
        pg.fill('#bico-adm-email', 'adm@dtcar.com'); pg.fill('#bico-adm-senha', 'certa'); pg.click('#bico-adm-ok'); pg.wait_for_selector('#bico-desfazer', timeout=30000)
        ch = pg.evaluate('window.__obd.chamadas'); gr = [x for x in ch if x.startswith('gravarDado')]
        t(len(gr) == 1 and gr[0].startswith('gravarDado:2A10:'), 'grava UMA vez, no campo informado: %s' % gr)
        ta = pg.inner_text('#bico-andando')
        t('Conferido' in ta and '7E0' in ta, 'aponta o módulo do motor, grava e confere lendo de volta: ' + ta.replace(chr(10), ' ')[:200])
        t('Registrado' in ta or 'guardado no aparelho' in ta, 'e o registro de quem gravou e quem autorizou é feito ou guardado')
        t(not pg.evaluate("Object.keys(window.localStorage).some(k => /password|senha/i.test(window.localStorage.getItem(k) || '') || /autoriza/.test(k))"), 'a senha do administrador não fica guardada no aparelho')
        pg.click('#bico-desfazer'); pg.wait_for_timeout(2500)
        gr = [x for x in pg.evaluate('window.__obd.chamadas') if x.startswith('gravarDado')]
        t(len(gr) == 2 and gr[1] == 'gravarDado:2A10:41414141414141' and 'voltou para o valor' in pg.inner_text('#bico-andando'), 'DESFAZER grava de volta o valor que estava: %s' % gr)
        pg.fill('.bico-campo >> nth=0', '2A99'); pg.wait_for_timeout(300)
        t(not pg.query_selector('#bico-gravar'), 'trocou o campo: a opção de gravar some até conferir de novo')
        pg.click('#bico-conferir'); pg.wait_for_selector('#bico-aceite', timeout=20000)
        t('NÃO ACEITA' in pg.inner_text('#bico-aceite') and 'DESTRAVAR' in pg.inner_text('#bico-aceite') and not pg.query_selector('#bico-gravar'), 'módulo que exige destravar: a opção de gravar NÃO aparece, e a tela diz por quê')
        t(len([x for x in pg.evaluate('window.__obd.chamadas') if x.startswith('gravarDado')]) == 2, 'e nada foi gravado nele')
        # o cilindro não marcado não entra
        pg.fill('.bico-cod:not(.bico-campo) >> nth=1', 'C2GKLLO'); pg.wait_for_timeout(300)
        pg.check('.bico-marca input >> nth=1'); pg.wait_for_timeout(400)
        t('mesmo código' in pg.inner_text('#bico-avisos'), 'dois cilindros com o mesmo código são barrados')
        t(not pg.query_selector('#bico-plano'), 'e o plano não aparece enquanto houver aviso grave')
        pg.goto(URL + '#/obd'); pg.wait_for_selector('.titulo b', timeout=10000)
        pg.goto(URL + '#/obd'); pg.wait_for_selector('.titulo b', timeout=10000); pg.wait_for_timeout(700)
        t(not pg.evaluate("window.__obd.chamadas.includes('desconectar')"), 'voltar para a leitura também não desconecta')
        # A CONEXÃO FICA (pedido do Danilo, 21/11/2026): voltar ao Início também não desliga; só fechar o app, tirar o adaptador ou DESCONECTAR
        pg.goto(URL + '#/inicio'); pg.wait_for_selector('.tile', timeout=10000); pg.wait_for_timeout(900)
        t(not pg.evaluate("window.__obd.chamadas.includes('desconectar')"), 'voltar ao Início NÃO desconecta o adaptador: a conexão fica até fechar o app')
        # O ÚLTIMO ADAPTADOR (pedido do Danilo, 21/11/2026): CONECTAR vai direto nele, sem apontar qual
        tela(pg, 'obd'); t(pg.evaluate("() => !!document.querySelector('#obd-adaptador-abrir')"), 'de volta do Início, a leitura continua conectada')
        pg.click('#obd-desligar'); pg.wait_for_selector('#obd-procurar', timeout=10000)
        t(pg.inner_text('#obd-procurar').strip() == 'CONECTAR' and pg.locator('#obd-outro').count() == 1, 'desconectado: botão CONECTAR e a opção de outro adaptador')
        antes_c = pg.evaluate("window.__obd.chamadas.filter(c => c === 'conectar').length")
        pg.click('#obd-procurar'); pg.wait_for_selector('#obd-acoes', timeout=15000)
        t(pg.evaluate("window.__obd.chamadas.filter(c => c === 'conectar').length") == antes_c + 1 and pg.locator('.obd-ap').count() == 0, 'CONECTAR liga direto no último adaptador, sem mostrar a lista')
        pg.click('#obd-desligar'); pg.wait_for_selector('#obd-outro', timeout=10000); pg.click('#obd-outro'); pg.wait_for_selector('.obd-ap', timeout=10000)
        t(pg.locator('.obd-ap').count() >= 1 and pg.locator('#obd-acoes').count() == 0, 'OUTRO ADAPTADOR mostra a lista para escolher')
        pg.click('.obd-ap'); pg.wait_for_selector('#obd-acoes', timeout=15000)
        # SEM PLACA, registro SEM PLACA (defeito achado na leitura da Amarok, 23/11/2026): o estado da busca
        # virava a string "[object Object]" e a sessão era gravada na placa OBJECTOBJECT.
        t(pg.evaluate("() => Object.keys(window.localStorage).some(k => /OBJECTOBJECT/.test(k))") is False, 'sem placa puxada, nada é guardado em OBJECTOBJECT')
        # A ESCOLHA QUE FICOU NA PLACA ERRADA (23/11/2026): o app aproveita uma vez e limpa — senão quem já
        # usava o app perdia a escolha de leituras de uma vez (as sondas sumiram da tela do Danilo, no carro).
        pg.evaluate("() => window.localStorage.setItem('obd_leituras_OBJECTOBJECT', JSON.stringify({ modo: 'todas', pids: [] }))")
        tela(pg, 'modulos'); tela(pg, 'obd'); pg.wait_for_timeout(600)
        t(pg.evaluate("() => window.localStorage.getItem('obd_leituras')") is not None and pg.evaluate("() => window.localStorage.getItem('obd_leituras_OBJECTOBJECT')") is None, 'a escolha perdida volta para o lugar certo e sai do lugar errado')
        # A PLACA FICA (pedido do Danilo, 21/11/2026): puxou uma vez, vale nas outras telas do carro até trocar ou tirar o adaptador
        pg.fill('#obd-placa', 'abc1d23'); pg.click('button[aria-label="Buscar pela placa"]'); pg.wait_for_selector('#veic', timeout=8000)
        pg.goto(URL + '#/bico'); pg.wait_for_selector('#veic', timeout=10000); pg.wait_for_timeout(400)
        t('ABC' in pg.inner_text('#veic') and pg.locator('#veic').count() == 1, 'em Programar bico a placa já vem puxada, sem pedir de novo: %s' % pg.inner_text('#veic'))
        tela(pg, 'obd'); t('ABC' in pg.inner_text('#veic'), 'e de volta na leitura continua lá')
        pg.click('#obd-desligar'); pg.wait_for_selector('#obd-procurar', timeout=10000); pg.wait_for_timeout(300)
        t(pg.input_value('#obd-placa') == '' and pg.locator('#veic').count() == 0, 'desconectou o adaptador: a placa é esquecida')
        pg.click('#obd-procurar'); pg.wait_for_selector('#obd-acoes', timeout=15000)
        pg.fill('#obd-placa', 'abc1d23'); pg.click('button[aria-label="Buscar pela placa"]'); pg.wait_for_selector('#veic', timeout=8000)

        ctx.close()
        # MECÂNICO LIBERADO PARA O OBD, MAS SEM PERMISSÃO DE APAGAR (decisão do Danilo: apagar é do administrador,
        # que libera por pessoa em Sistema › Equipe). Sem a chave ligada, o botão nem existe na tela dele.
        f2 = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['obd']}}); ctx2, pg2, er2 = abrir(br, f2, URL, plugin=False, antes=FAKE_OBD); entrar(pg2); tela(pg2, 'obd')
        pg2.click('#obd-procurar'); pg2.wait_for_selector('.obd-ap', timeout=20000); pg2.click('.obd-ap'); pg2.wait_for_selector('#obd-acoes', timeout=30000)
        t(pg2.query_selector('#obd-falhas'), 'o mecânico liberado lê as falhas')
        t(not pg2.query_selector('#obd-apagar'), 'mas NÃO tem o botão de apagar sem o administrador liberar')
        ctx2.close()
        f2 = Fake('mecanico', True, {UID: {'entra': True, 'telas': ['obd'], 'obd_apagar': True}}); ctx2, pg2, er2 = abrir(br, f2, URL, plugin=False, antes=FAKE_OBD); entrar(pg2); tela(pg2, 'obd')
        pg2.click('#obd-procurar'); pg2.wait_for_selector('.obd-ap', timeout=20000); pg2.click('.obd-ap'); pg2.wait_for_selector('#obd-acoes', timeout=30000)
        t(pg2.query_selector('#obd-apagar'), 'liberado por pessoa, o botão aparece para ele')
        ctx2.close()
        del VEI[0]['chassi']

        # 9) a tela "Sem internet" que vai dentro do APK (app/www): abre sozinha, com a logo, e tem o botão de tentar de novo
        f = Fake(); ctx, pg, er = abrir(br, f, 'http://localhost:8766/app/www/index.html', plugin=False)
        t('Sem internet' in textos(pg) and pg.is_visible('text=Tentar de novo'), 'app/www mostra a tela Sem internet')
        t(pg.evaluate("document.querySelector('img').naturalWidth") > 0, 'logo carrega em app/www')
        t(sorted(os.listdir(os.path.join(raiz, 'app', 'www'))) == ['icons', 'index.html'], 'app/www leva só a tela offline e a logo'); ctx.close()
        # 10) configuração do Capacitor: abre o app direto do site
        cfg = json.load(open(os.path.join(raiz, 'app', 'capacitor.config.json')))
        t(cfg['server']['url'] == 'https://gestao.dtcarcentroautomotivo.com.br/app/' and cfg['server']['errorPath'] == 'index.html', 'Capacitor abre o app do site e usa a tela offline em caso de erro')
        pk = json.load(open(os.path.join(raiz, 'app', 'package.json'))); t('@capacitor/app' in pk['dependencies'] and pk['version'] == '2.0.0', 'plugin App (botão Voltar) no APK e versão 2.0.0')
        t(pk['dependencies'].get('dtcar-obd') == 'file:plugins/obd', 'plugin local do OBD declarado como dependência do APK')
        pl = json.load(open(os.path.join(raiz, 'app', 'plugins', 'obd', 'package.json'))); t(pl['capacitor']['android']['src'] == 'android', 'o plugin do OBD se apresenta ao Capacitor como módulo Android')
        mf = open(os.path.join(raiz, 'app', 'plugins', 'obd', 'android', 'src', 'main', 'AndroidManifest.xml')).read()
        pedidas = re.findall(r'<uses-permission[^>]*android:name="android\.permission\.([A-Z_]+)"', mf)
        t('BLUETOOTH_CONNECT' in pedidas, 'permissão de Bluetooth no manifesto do plugin: %s' % pedidas)
        t('BLUETOOTH_SCAN' not in pedidas, 'NÃO pede BLUETOOTH_SCAN: o app só usa aparelho já pareado, e pedir isso escreveria "posição de aparelhos próximos" no aviso do Android: %s' % pedidas)
        t(not [x for x in pedidas if 'LOCATION' in x], 'nenhuma permissão de localização: %s' % pedidas)
        t(sorted(pedidas) == ['BLUETOOTH', 'BLUETOOTH_ADMIN', 'BLUETOOTH_CONNECT'], 'só as permissões de Bluetooth necessárias: %s' % sorted(pedidas))
        jv = open(os.path.join(raiz, 'app', 'plugins', 'obd', 'android', 'src', 'main', 'java', 'br', 'com', 'dtcarcentroautomotivo', 'obd', 'ObdPlugin.java')).read()
        lista_branca = jv.split('SERVICOS_LEITURA')[1].split(';')[0]
        t('SERVICOS_LEITURA' in jv and '"04"' not in lista_branca, 'a lista branca do comando() continua sem o serviço 04: %s' % lista_branca.replace('\n', ' ')[-70:])
        t('public void apagar(' in jv and 'return porUds ? "14FFFFFF" : "04";' in jv,
          'apagar é método próprio do plugin, com o comando escrito no código (04 no OBD-II, 14 FF FF FF no UDS)')
        t('comando-recusado' in jv, 'o nativo recusa comando fora da lista branca')
        # Cada coisa que AGE no carro tem método próprio, com nome: nenhuma passa pelo comando().
        for metodo in ('atuar', 'rotina', 'reiniciarModulo'):
            t(('public void %s(' % metodo) in jv, '%s é método próprio do plugin' % metodo)
        # E a promessa que a oficina pode fazer: este app NÃO regrava módulo.
        proibidos = jv.split('SERVICOS_PROIBIDOS')[1].split(';')[0]
        for sv in ('"34"', '"35"', '"36"', '"37"'):
            t(sv in proibidos, 'serviço de transferência %s está proibido no nativo' % sv)
        t('c.equals("1001") || c.equals("1003")' in jv,
          'a sessão de PROGRAMAÇÃO (10 02) não passa do portão: só a comum e a estendida')
        t('rotinaNaFaixa' in jv and '0x0200' in jv and '0xDFFF' in jv,
          'a faixa da rotina de veículo é conferida no nativo, não no site')
        # A faixa de identificação (F180-F1FF) não se grava: chassi e número de peça não são dado
        # de calibração, e gravar chassi é coisa que só se faz com má intenção.
        t('didGravavel' in jv and '0xF180' in jv and '0xF1FF' in jv,
          'a faixa de identificação do módulo é protegida contra gravação, no nativo')
        # Resposta atrasada de um pedido não pode entrar na resposta do seguinte: seria mostrar as
        # falhas de um módulo com o nome de outro.
        t('descartarAtrasado' in jv and 'descartarAtrasado(in);' in jv,
          'a entrada é esvaziada antes de cada envio')
        # Agir em DIFUSÃO (7DF) mandaria o comando para todos os módulos: um reiniciarModulo assim
        # reinicia o carro inteiro. Os métodos que agem exigem UM módulo escolhido.
        # Difusão por REGRA, não por lista de dois endereços: em 29 bits, um funcional com outra
        # origem passaria numa lista. 11 bits: barra o funcional 7DF e o que está fora de 600-7FF.
        # 29 bits: exige o prefixo 18DA, que é o endereçamento de UM módulo.
        t('emDifusao' in jv and '0x7DF' in jv and 'startsWith("18DA")' in jv,
          'o nativo recusa agir em difusão, por regra e não por lista')
        for metodo in ('atuar', 'rotina', 'reiniciarModulo'):
            corpo = jv.split('public void %s(' % metodo)[1].split('\n    }')[0]
            t('emDifusao()' in corpo, '%s confere se há UM módulo escolhido' % metodo)
        # ---- as listas do adaptador de mentira são AS MESMAS do Java ----
        # Sem isto o portão do teste e o do aparelho poderiam divergir, e o teste de navegador
        # voltaria a não provar nada.
        def lista_java(nome):
            bloco = jv.split(nome + ' = ')[1].split(';')[0]
            return sorted(re.findall(r'"([0-9A-Fa-z]+)"', bloco))
        fk = open(os.path.join(raiz, 'teste', 'teste_app_sistema.py'), encoding='utf-8').read()
        def lista_fake(nome):
            bloco = fk.split('window.__' + nome + ' = ')[1].split(';')[0]
            return sorted(re.findall(r"'([0-9A-Fa-z]+)'", bloco))
        for nome in ('AT_PERMITIDOS', 'SERVICOS_LEITURA', 'UDS_LEITURA', 'SERVICOS_PROIBIDOS'):
            j, f = lista_java(nome), lista_fake(nome)
            t(j == f, 'a lista %s do teste é igual à do Java: Java=%s teste=%s' % (nome, j, f))
        # ---- e o que importa de verdade: a DECISÃO, sonda por sonda ----
        # teste/obd_java/sondas.txt é a fonte única; o teste do Java confere o portão de verdade
        # contra o MESMO arquivo. Comparar lista não basta: no caso do ATCAF0 as listas estavam
        # iguais e a regra em volta não.
        sondas = []
        for linha in open(os.path.join(raiz, 'teste', 'obd_java', 'sondas.txt'), encoding='utf-8'):
            x = linha.strip()
            if not x or x.startswith('#'):
                continue
            sondas.append([x.startswith('sim'), x[4:] if len(x) > 3 else ''])
        t(len(sondas) >= 100, 'o arquivo de sondas tem conteúdo: %d' % len(sondas))
        # a página do teste já fechou aqui: o espelho roda numa página em branco, só com o portão
        pp = br.new_page(); pp.add_init_script(FAKE_OBD.replace('__VIN__', '')); pp.goto('about:blank')
        erradas = pp.evaluate('''(ss) => ss.filter(x => window.__portao(x[1]) !== x[0]).map(x => (x[0] ? 'devia aceitar ' : 'devia recusar ') + JSON.stringify(x[1]))''', sondas)
        pp.close()
        t(not erradas, 'o espelho em JavaScript decide igual ao Java nas %d sondas: %s' % (len(sondas), erradas[:6]))
        # ---- 30/12/2026: visual "Oficina de Precisão" — tema claro/escuro guardado no aparelho ----
        f = Fake(); ctx, pg, er = abrir(br, f, URL, plugin=False)
        tema = lambda: pg.evaluate("document.documentElement.getAttribute('data-tema')")
        fundo = lambda: pg.evaluate("getComputedStyle(document.body).backgroundColor")
        t(tema() == 'claro', 'aparelho no claro abre claro'); claro = fundo()
        pg.click('.login [data-acao=tema]'); pg.wait_for_timeout(200); t(tema() == 'escuro' and fundo() != claro, 'o sol/lua do login liga o escuro')
        pg.reload(); pg.wait_for_timeout(700); t(tema() == 'escuro', 'o tema escuro continua depois de recarregar')
        entrar(pg); pg.wait_for_selector('.tile'); t(tema() == 'escuro', 'o tema vale depois de entrar')
        pg.click('.cab [data-acao=tema]'); pg.wait_for_timeout(200); t(tema() == 'claro', 'o sol/lua do alto volta para o claro')
        tela(pg, 'mais'); pg.click('[data-tema-opcao=escuro]'); pg.wait_for_timeout(200)
        t(tema() == 'escuro' and pg.get_attribute('[data-tema-opcao=escuro]', 'aria-pressed') == 'true', 'Mais > Aparência > Escuro')
        pg.click('[data-tema-opcao=sistema]'); pg.emulate_media(color_scheme='dark'); pg.wait_for_timeout(300); t(tema() == 'escuro', 'Sistema segue o aparelho (escuro)')
        pg.emulate_media(color_scheme='light'); pg.wait_for_timeout(300); t(tema() == 'claro', 'Sistema segue o aparelho (claro)')
        t(not er, 'tema sem erro de página: %s' % er); ctx.close()
        # ---- mecânico não vê "R$" em nenhuma tela ----
        todas = ['servico', 'oleo', 'orcamento', 'agendar', 'agenda', 'historico', 'meus', 'osconsulta', 'obd', 'modulos', 'atuadores', 'aprendizados', 'bico']
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': todas}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); pg.wait_for_selector('.tile')
        def sem_preco(onde): pg.wait_for_timeout(500); t('R$' not in pg.inner_text('body'), 'mecânico sem R$: ' + onde)
        sem_preco('Início'); buscar_placa(pg); sem_preco('Início com o carro')
        t(rotulos(pg)[-1] == 'Ler o carro (OBD)' and 'Agendar' not in rotulos(pg), 'mecânico: Ler o carro por último e sem Agendar: %s' % rotulos(pg))
        pg.click('#ini-situacao button[data-os="o2"]'); pg.wait_for_selector('.quadro'); pg.wait_for_timeout(700); sem_preco('O.S. aberta pelo Início'); pg.keyboard.press('Escape')
        for rota in [r for r in todas if r != 'agendar'] + ['entrada', 'mais']:
            tela(pg, rota)
            if pg.get_by_role('button', name='Usar este').count(): pg.get_by_role('button', name='Usar este').first.click(); pg.wait_for_timeout(900)
            sem_preco(rota)
        t(not er, 'telas do mecânico sem erro de página: %s' % er); ctx.close()
        # ---- Início com o serviço em andamento: mesmas ações de Iniciar serviço (Pausar e Finalizar) ----
        f = Fake('mecanico', True, {UID: {'entra': True, 'telas': todas}}); ctx, pg, er = abrir(br, f, URL, plugin=False); entrar(pg); pg.wait_for_selector('.tile')
        tela(pg, 'servico'); pg.fill('#sv-placa', 'abc1d23'); pg.click('button[aria-label="Buscar pela placa"]'); pg.wait_for_selector('[data-iniciar="o2"]', timeout=8000); pg.click('[data-iniciar="o2"]'); pg.wait_for_timeout(1500)
        pg.goto(URL + '#/inicio'); pg.wait_for_selector('.servico-atual', timeout=8000); pg.wait_for_timeout(700)
        cx = pg.inner_text('.servico-atual'); t('Em andamento' in cx and '1920' in cx and 'R$' not in cx, 'Início mostra o serviço em andamento, sem preço: %s' % cx)
        t(pg.locator('.servico-atual [data-pausar]').bounding_box()['height'] >= 48 and pg.locator('.servico-atual [data-finalizar]').bounding_box()['height'] >= 48, 'Pausar e Finalizar com toque de 48 px')
        if os.environ.get('FOTO_SERVICO'): pg.wait_for_timeout(4500); pg.screenshot(path=os.environ['FOTO_SERVICO'])
        pg.click('.servico-atual [data-finalizar]'); pg.wait_for_selector('#sv-fim-ok'); t(True, 'Finalizar abre o quadro de sempre'); pg.click('#sv-fim-ok ~ button'); pg.wait_for_timeout(300)
        pg.click('.servico-atual [data-pausar]'); pg.wait_for_selector('#sv-pausar-ok'); pg.click('.quadro .btn-chip:has-text("Fim do expediente")'); pg.click('#sv-pausar-ok'); pg.wait_for_selector('.servico-atual', state='detached', timeout=8000)
        t(pg.locator('.heroi').count() == 1, 'pausado, o Início volta a pedir a placa')
        t(not er, 'serviço no Início sem erro de página: %s' % er); ctx.close()
        br.close()
    print('OK: %d conferências' % ok)
finally:
    srv.terminate()
