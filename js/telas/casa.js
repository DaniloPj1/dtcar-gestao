// Janelas do Painel que vieram do jeito do celular (pedido do Danilo em 22/11/2026 e 25/11/2026):
// atalhos, previsão do tempo em Colatina/ES (Open-Meteo, sem chave) com a hora e o mini calendário da semana,
// notícias por prioridade (cidade › estado › país), cotação do dólar e das outras moedas (AwesomeAPI, sem chave)
// e os e-mails que chegaram, por prioridade (contabilidade › Objetiva › outros).
// Regras da casa: nada fica em "Carregando…" sem fim (tempo-limite em toda chamada), sem internet
// as janelas explicam em uma linha, e nome/descrição sempre escritos (nunca só um ícone ou cor).
import { html, useState, useEffect, useRef } from "../lib.js";
import { animarCena } from "../climacena.js";
import { Mercado, Grafico, nivelDe, NIVEIS } from "../moedascena.js";
import { URL_AVISOS, LINK_AVISOS, avisosDoMunicipio, diasDoAviso, periodoDoAviso } from "../avisosinmet.js";
import { useApp, I } from "../ui.js";
import { api } from "../api.js";
import { pode } from "../regras.js";
import { lsGet, lsSet, fmtDataHora } from "../util.js";

// Colatina/ES (sede da oficina)
const LAT = -19.5393, LON = -40.6305;
const VALE_MIN = 30; // cache no aparelho: meia hora

/** fetch com tempo-limite de 8 s: janela do painel nunca pendura a tela */
function buscar(url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  return fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(t));
}

const doCache = chave => { const c = lsGet(chave); return c && c.em && (Date.now() - c.em) / 60000 < VALE_MIN ? c.d : null; };
const paraCache = (chave, d) => { try { lsSet(chave, { em: Date.now(), d }); } catch (e) { /* cheio: segue sem cache */ } };

// ---------- Previsão do tempo ----------
/** Texto do código de tempo da OMM (o nome sempre escrito, como a etapa da O.S.) */
export function tempoTexto(c) {
  if (c === 0) return "Céu limpo";
  if (c === 1) return "Quase limpo";
  if (c === 2) return "Parcialmente nublado";
  if (c === 3) return "Nublado";
  if (c === 45 || c === 48) return "Neblina";
  if (c >= 51 && c <= 57) return "Garoa";
  if (c >= 61 && c <= 67) return "Chuva";
  if (c >= 80 && c <= 82) return "Pancadas de chuva";
  if (c >= 95) return "Tempestade";
  return "Tempo instável";
}
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const DIAS_LONGOS = ["Domingo", "Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado"];

/** Desenho do tempo no estilo dos "gadgets" de celular que o Danilo mandou em 29/11/2026: sol com brilho e volume, nuvem
    macia com sombra embaixo, gota de chuva e raio com brilho, lua — em vez do desenho chapado. É SVG com degradê (o mesmo
    desenho em qualquer tamanho, nítido no 4K e leve). Os ids dos degradês são fixos e iguais em todo desenho: o navegador
    usa a primeira definição, e todas são idênticas. Desenho de enfeite: o nome do tempo continua sempre escrito ao lado. */
const DEFS_TEMPO = html`<defs>
  <radialGradient id="dtw-sol" cx="38%" cy="34%" r="70%"><stop offset="0" stop-color="#fffbe6"/><stop offset=".3" stop-color="#ffe98a"/><stop offset=".72" stop-color="#ffc21a"/><stop offset="1" stop-color="#f29100"/></radialGradient>
  <radialGradient id="dtw-halo"><stop offset="0" stop-color="#fff2b3" stop-opacity=".9"/><stop offset=".45" stop-color="#ffd54a" stop-opacity=".35"/><stop offset="1" stop-color="#ffd54a" stop-opacity="0"/></radialGradient>
  <linearGradient id="dtw-nuvem" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#eef3f8"/><stop offset="1" stop-color="#b4c3d4"/></linearGradient>
  <linearGradient id="dtw-nuvem-cinza" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9eef3"/><stop offset=".55" stop-color="#bcc8d4"/><stop offset="1" stop-color="#7f8fa1"/></linearGradient>
  <linearGradient id="dtw-nuvem-escura" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c3ccd6"/><stop offset=".5" stop-color="#7d8a99"/><stop offset="1" stop-color="#46525f"/></linearGradient>
  <linearGradient id="dtw-gota" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#8fc3ff"/></linearGradient>
  <linearGradient id="dtw-raio" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffde7"/><stop offset=".5" stop-color="#ffe14d"/><stop offset="1" stop-color="#ffb300"/></linearGradient>
  <radialGradient id="dtw-lua" cx="35%" cy="35%" r="75%"><stop offset="0" stop-color="#fffdf2"/><stop offset=".6" stop-color="#f3e6b4"/><stop offset="1" stop-color="#d8c27e"/></radialGradient>
  <filter id="dtw-sombra" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="3" stdDeviation="2.6" flood-color="#0b1a2c" flood-opacity=".35"/></filter>
  <filter id="dtw-brilho" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`;
/** nuvem fofa: bolhas unidas, pintadas com o degradê de cima para baixo (claro em cima, sombra na barriga) */
function Nuvem({ x = 50, y = 58, e = 1, tom = "dtw-nuvem" }) {
  const b = [[-20, 6, 13], [-5, -6, 18], [13, -1, 15], [25, 8, 10], [-27, 12, 8]];
  return html`<g transform=${`translate(${x} ${y}) scale(${e})`} filter="url(#dtw-sombra)">
    <g fill=${`url(#${tom})`}>${b.map(([cx, cy, r], i) => html`<circle key=${i} cx=${cx} cy=${cy} r=${r}></circle>`)}
      <rect x="-34" y="6" width="68" height="15" rx="7.5"></rect></g>
    <ellipse cx="-6" cy="-12" rx="10" ry="6" fill="#fff" opacity=".55"></ellipse></g>`;
}
const Sol = ({ x = 50, y = 50, r = 22 }) => html`<g><circle cx=${x} cy=${y} r=${r * 2.05} fill="url(#dtw-halo)"></circle>
  <circle cx=${x} cy=${y} r=${r} fill="url(#dtw-sol)"></circle>
  <ellipse cx=${x - r * .35} cy=${y - r * .42} rx=${r * .38} ry=${r * .24} fill="#fff" opacity=".55"></ellipse></g>`;
const Lua = ({ x = 50, y = 46, r = 22 }) => html`<g filter="url(#dtw-sombra)"><path d=${`M${x + r * .35} ${y - r} a${r} ${r} 0 1 0 ${r * .7} ${r * 1.82} a${r * .82} ${r * .82} 0 1 1 ${-r * .7} ${-r * 1.82}Z`} fill="url(#dtw-lua)"></path></g>`;
const Gotas = ({ n = 3, y = 82, curta = false }) => html`<g>${Array.from({ length: n }, (_, i) => { const x = 34 + i * (36 / Math.max(1, n - 1));
  return html`<path key=${i} transform=${`translate(${x} ${y + (i % 2) * 5}) rotate(18) scale(${curta ? .7 : 1})`} d="M0 -7 C3 -1.5 4.2 1.8 0 6.5 C-4.2 1.8 -3 -1.5 0 -7Z" fill="url(#dtw-gota)" opacity=".95"></path>`; })}</g>`;
const Raio = () => html`<path filter="url(#dtw-brilho)" d="M52 62 L40 82 H49 L44 98 L62 74 H52 L58 62Z" fill="url(#dtw-raio)" stroke="#fff6c2" stroke-width=".6"></path>`;
const Nevoa = () => html`<g stroke="#eef3f8" stroke-linecap="round" opacity=".85">${[78, 86, 94].map((y, i) => html`<line key=${y} x1=${20 + i * 4} x2=${80 - i * 6} y1=${y} y2=${y} stroke-width="4"></line>`)}</g>`;

export function IconeTempo({ cod, tam = 92, noite = false }) {
  const cena = cenaDoTempo(cod);
  const d = cena === "sol" ? (noite ? html`<${Lua} x=${50} y=${48} r=${26} />` : html`<${Sol} x=${50} y=${50} r=${25} />`)
    : cena === "parcial" ? html`${noite ? html`<${Lua} x=${38} y=${36} r=${18} />` : html`<${Sol} x=${38} y=${38} r=${19} />`}<${Nuvem} x=${56} y=${62} e=${.95} />`
    : cena === "nublado" ? html`<${Nuvem} x=${40} y=${44} e=${.72} tom="dtw-nuvem-cinza" /><${Nuvem} x=${54} y=${60} e=${1} />`
    : cena === "neblina" ? html`<${Nuvem} x=${50} y=${50} e=${.95} /><${Nevoa} />`
    : cena === "garoa" ? html`<${Nuvem} x=${50} y=${50} e=${1} /><${Gotas} n=${3} y=${82} curta=${true} />`
    : cena === "chuva" ? html`<${Nuvem} x=${50} y=${48} e=${1} tom="dtw-nuvem-cinza" /><${Gotas} n=${4} y=${82} />`
    : html`<${Nuvem} x=${50} y=${46} e=${1.02} tom="dtw-nuvem-escura" /><${Raio} /><${Gotas} n=${2} y=${84} />`;
  return html`<svg class="clima-ic" width=${tam} height=${tam} viewBox="0 0 100 104" aria-hidden="true">${DEFS_TEMPO}${d}</svg>`;
}

/** Alfinete de lugar, ao lado do nome da cidade */
const Alfinete = () => html`<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.6A2.6 2.6 0 1 1 12 6.4a2.6 2.6 0 0 1 0 5.2Z" fill="currentColor"></path></svg>`;

/** Cena de fundo do quadro do tempo (pedido do Danilo em 28/11/2026: "se estiver sol, coloque a expressão atrás como se
    estivesse sol, se for chuva coloque chuva"). Devolve o nome da cena pelo código da OMM. */
export function cenaDoTempo(cod) {
  if (cod >= 95) return "tempestade";
  if ((cod >= 61 && cod <= 67) || (cod >= 80 && cod <= 82)) return "chuva";
  if (cod >= 51 && cod <= 57) return "garoa";
  if (cod === 45 || cod === 48) return "neblina";
  if (cod === 0) return "sol";
  if (cod === 1 || cod === 2) return "parcial";
  return "nublado";
}

/** É noite em Colatina agora? Pelo nascer e pôr do sol do dia, quando a previsão traz; senão, das 18h às 6h. */
export function eNoite(agora, nasce, poe) {
  const a = agora.getTime(), n = nasce ? Date.parse(nasce) : NaN, p = poe ? Date.parse(poe) : NaN;
  if (!isNaN(n) && !isNaN(p)) return a < n || a >= p;
  const h = agora.getHours(); return h < 6 || h >= 18;
}

/* Fotos do céu por tempo (Unsplash, licença Unsplash: uso livre, sem atribuição obrigatória; baixadas em 29/11/2026 e
   guardadas no próprio site em icons/clima, 20 a 80 KB cada). ESTÃO na lista do sw.js (tools_sw.py): o programa do Windows
   só tem os arquivos dessa lista, e sem elas o quadro dele ficava sem foto (foto do Danilo de 29/11/2026).
   sol 1664983208786 · parcial 1597571063304 · nublado 1532178910 · neblina 1502058665739 · garoa 1614959909713 ·
   chuva 1776260701301 · tempestade 1594760467013 · noite 1615926978230 · noite com nuvem/chuva 1581886573745 */
export function fotoDoCeu(cena, noite) {
  if (noite) return cena === "sol" || cena === "parcial" ? "noite" : cena === "tempestade" ? "tempestade" : "noite-nublado";
  return cena;
}

/** O desenho de fundo (js/climacena.js): céu, sol com raios e reflexo, lua e estrelas, nuvens andando, névoa, garoa,
    chuva com respingos ou tempestade com relâmpago. Fica atrás dos desenhos e do texto; só enfeite (aria-hidden). */
function CenaTempo({ cena, noite }) {
  const ref = useRef(null);
  useEffect(() => { const c = ref.current; if (!c) return undefined;
    const parado = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    try { return animarCena(c, { cena, noite, parado, foto: true }); } catch (e) { return undefined; }   // sem canvas: fica a foto
  }, [cena, noite]);
  // a FOTO do céu (icons/clima/*.webp, fotos do Unsplash, licença livre) fica atrás; a camada escura da esquerda segura a leitura do texto
  return html`<div class=${"clima-cena cena-" + cena + (noite ? " cena-noite" : "")} aria-hidden="true">
    <div class="clima-foto" style=${{ backgroundImage: `url(icons/clima/${fotoDoCeu(cena, noite)}.webp)` }}></div>
    <div class="clima-veu"></div>
    <canvas ref=${ref} class="clima-tela" data-cena=${cena + (noite ? "-noite" : "")}></canvas></div>`;
}

/** Relógio da janela do tempo: hora de Colatina, acertada de minuto em minuto (pedido do Danilo em 25/11/2026) */
function useAgora() {
  const [t, setT] = useState(() => new Date());
  useEffect(() => { const i = setInterval(() => setT(new Date()), 30000); return () => clearInterval(i); }, []);
  return t;
}
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** `extra`: as faixas que entram embaixo do quadro (Oficina hoje e atalhos, pedido do Danilo em 02/12/2026). O quadro do tempo não muda. */
export function ClimaJanela({ extra = null } = {}) {
  const [d, setD] = useState(() => doCache("dtcar-clima")), [erro, setErro] = useState("");
  const [sel, setSel] = useState(0);   // dia do calendário escolhido (0 = agora)
  // avisos oficiais do INMET para Colatina (extra: se a API cair, o quadro segue só com a previsão)
  const [avisos, setAvisos] = useState(() => doCache("dtcar-avisos-inmet"));
  const agora = useAgora();
  useEffect(() => { let vivo = true;
    if (avisos) return;
    buscar(URL_AVISOS).then(r => r.json()).then(j => { if (!vivo) return; const l = avisosDoMunicipio(j); setAvisos(l); paraCache("dtcar-avisos-inmet", l); })
      .catch(() => {});
    return () => { vivo = false; }; }, []);
  useEffect(() => { let vivo = true;
    if (d) return;
    buscar(`https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=America%2FSao_Paulo&forecast_days=7`)
      .then(r => r.json()).then(j => { if (!vivo) return; const dd = { agora: Math.round(j.current.temperature_2m), cod: j.current.weather_code,
        dias: j.daily.time.map((t, n) => ({ t, cod: j.daily.weather_code[n], max: Math.round(j.daily.temperature_2m_max[n]), min: Math.round(j.daily.temperature_2m_min[n]), chuva: j.daily.precipitation_probability_max[n] })),
        nasce: (j.daily.sunrise || [])[0] || "", poe: (j.daily.sunset || [])[0] || "" };
        setD(dd); paraCache("dtcar-clima", dd); })
      .catch(() => { if (vivo) setErro("Não deu para buscar a previsão agora (precisa de internet)."); });
    return () => { vivo = false; }; }, []);
  if (erro && !d) return html`<div class="clima clima-off"><span class="dica">${erro}</span>${extra}</div>`;
  if (!d) return html`<div class="clima clima-off"><span class="dica">Buscando a previsão…</span>${extra}</div>`;
  const hoje = d.dias[0] || {};
  const dia = (sel && d.dias[sel]) || null;           // um dia da semana escolhido no calendário
  const noite = !dia && eNoite(agora, d.nasce, d.poe);
  const cod = dia ? dia.cod : d.cod, cena = cenaDoTempo(cod);
  const nomeDia = x => { const dt = new Date(x.t + "T12:00:00"); return DIAS_LONGOS[dt.getDay()].replace("-feira", "") + ", " + dt.getDate(); };
  const ref = dia || hoje;
  const hhmm = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dataLonga = DIAS_LONGOS[agora.getDay()] + ", " + agora.getDate() + " de " + MESES[agora.getMonth()];
  // avisos que ainda valem; com um dia escolhido, só os que pegam aquele dia
  const vale = (avisos || []).filter(a => new Date(a.fim) > agora);
  const doDia = t => vale.filter(a => diasDoAviso(a).includes(t));
  const mostrar = dia ? doDia(dia.t) : vale;
  return html`<div class=${"clima ceu-" + cena + (noite ? " ceu-noite" : "")} data-cena=${cena + (noite ? "-noite" : "")}>
    <${CenaTempo} key=${cena + (noite ? "-n" : "")} cena=${cena} noite=${noite} />
    <div class="clima-ln">
      <div class="clima-esq">
        <div class="clima-cidade"><${Alfinete} />Colatina · ES</div>
        <div class="clima-relogio"><b>${hhmm}</b><span>${dataLonga}</span></div>
      </div>
      <div class="clima-agora">
        <div class="clima-icone"><${IconeTempo} cod=${cod} noite=${noite} tam=${180} /></div>
        <div class="clima-ag"><div class="clima-t">${dia ? dia.max : d.agora}<sup>°C</sup></div>
          <strong>${tempoTexto(cod)}${noite ? " · noite" : ""}</strong>
          ${dia ? html`<span>Previsão de ${nomeDia(dia)}</span>` : null}</div>
        <small class="clima-mm">Máxima ${ref.max}° · Mínima ${ref.min}° · Chuva ${ref.chuva}%</small>
      </div>
      <div class="clima-cal" role="group" aria-label="Previsão da semana: toque num dia para ver o tempo dele">${d.dias.map((x, n) => { const dt = new Date(x.t + "T12:00:00");
        return html`<button type="button" key=${x.t} class=${"clima-dia" + (n === 0 ? " clima-hoje" : "") + (n === sel && sel ? " clima-sel" : "")}
          aria-pressed=${n === sel} title=${n === 0 ? "Voltar para o tempo de agora" : "Ver o tempo de " + nomeDia(x)}
          onClick=${() => setSel(n === sel ? 0 : n)}>
          <span class="clima-dia-nome">${n === 0 ? "Hoje" : DIAS[dt.getDay()]} <span class="clima-dia-num">${dt.getDate()}</span></span>
          ${(() => { const av = doDia(x.t); if (!av.length) return null; const pior = av.reduce((m, a) => a.nivel > m.nivel ? a : m, av[0]);
            return html`<span class="clima-dia-aviso" style=${{ background: pior.cor }} title=${av.map(a => a.nome + ": " + a.tipo).join(" · ")}>AVISO</span>`; })()}
          <${IconeTempo} cod=${x.cod} tam=${46} />
          <span class="clima-dia-t"><b>${x.max}°</b><span class="clima-dia-min">/${x.min}°</span></span>
          <small>${tempoTexto(x.cod)}${x.chuva >= 30 ? " · " + x.chuva + "%" : ""}</small></button>`; })}</div>
      <div class="clima-rod">
        ${mostrar.length ? html`<div class="clima-avisos" aria-label="Avisos do INMET para Colatina">
          ${mostrar.slice(0, 2).map(a => html`<a key=${a.id} class="clima-aviso" style=${{ "--aviso-cor": a.cor }} data-nivel=${a.nivel}
            href=${LINK_AVISOS} target="_blank" rel="noopener noreferrer" title=${a.riscos || a.tipo}>
            <b>${a.nome}</b><span>INMET: ${a.tipo} · ${periodoDoAviso(a, agora)}</span></a>`)}
          ${mostrar.length > 2 ? html`<span class="clima-aviso-mais">e mais ${mostrar.length - 2} aviso(s) do INMET</span>` : null}</div>` : null}
        <a class="clima-link" href=${"https://www.google.com/search?q=previs%C3%A3o+do+tempo+Colatina+ES"} target="_blank" rel="noopener noreferrer">Previsão completa</a>
        <span class="clima-fonte"><a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo.com</a> · <a href=${LINK_AVISOS} target="_blank" rel="noopener noreferrer">INMET</a></span>
      </div>
    </div>
    ${extra}
  </div>`;
}

// ---------- Notícias: cidade › estado › país (pedido do Danilo em 25/11/2026) ----------
/* "As principais notícias por ordem de prioridade Cidade > Estado > País, com um filtro de notícias que afetam a
   nossa vida diretamente." Cidade e país saem do Google Notícias (RSS, sem chave); o estado continua no g1 ES, que
   já estava aqui. Tudo passa pelo mesmo proxy de CORS que a janela já usava.
   O filtro é por palavra: combustível, imposto, greve, estrada, energia, chuva e o resto do que mexe com a oficina.
   O que ele pede é "as que afetam a nossa vida diretamente", então o filtro é uma chave que ele liga e desliga — com
   o filtro ligado, notícia que não bate em nenhuma palavra não aparece; nada é escondido sem ele mandar. */
const FONTES = [
  { k: "cidade", t: "Colatina", rss: "https://news.google.com/rss/search?q=Colatina&hl=pt-BR&gl=BR&ceid=BR:pt-419", hosts: /\.google\.com\/|\.com\.br|\.com\// },
  { k: "estado", t: "Espírito Santo", rss: "https://g1.globo.com/rss/g1/es/espirito-santo/", hosts: /^https:\/\/g1\.globo\.com\//, fonte: "g1 ES" },
  { k: "pais", t: "Brasil", rss: "https://news.google.com/rss/headlines/section/topic/NATION?hl=pt-BR&gl=BR&ceid=BR:pt-419", hosts: /\.google\.com\/|\.com\.br|\.com\// },
];
/* Palavras do que mexe com a oficina e com o bolso de quem trabalha nela. Não é censura de assunto: é o filtro que ele
   liga quando quer só o que muda o dia da oficina. */
export const PALAVRAS_AFETAM = ["combust", "gasolina", "diesel", "etanol", "álcool", "posto", "petrobras", "imposto", "tribut",
  "reforma tribut", "nota fiscal", "sefaz", "receita federal", "simples nacional", "juros", "selic", "inflação", "dólar", "salário",
  "fgts", "inss", "greve", "caminhoneiro", "transporte", "frete", "estrada", "rodovia", "br-259", "es-080", "trânsito", "acidente",
  "chuva", "alagamento", "energia", "falta de luz", "apagão", "água", "peça", "autopeça", "montadora", "veícul", "carro", "ipva",
  "licenciamento", "detran", "cnh", "multa", "recall", "colatina", "oficina", "mecânic", "emprego", "comércio", "feriado"];
export const afetaAOficina = t => { const x = String(t || "").toLowerCase(); return PALAVRAS_AFETAM.some(p => x.includes(p)); };
const LS_FILTRO = "dtcar-noticias-filtro";

/** Foto da notícia, quando o RSS manda: media:content, media:thumbnail, enclosure ou a 1ª <img> do resumo. Só https. */
function fotoDoItem(i) {
  const tags = ["content", "thumbnail"].flatMap(n => [...i.getElementsByTagName("media:" + n), ...i.getElementsByTagName(n)]);
  for (const t of tags) { const u = t.getAttribute && t.getAttribute("url"); if (u && /^https:\/\//.test(u)) return u; }
  const enc = i.getElementsByTagName("enclosure")[0];
  const eu = enc && enc.getAttribute("url");
  if (eu && /^https:\/\//.test(eu) && /image|\.jpe?g|\.png|\.webp/i.test((enc.getAttribute("type") || "") + eu)) return eu;
  const resumo = ((i.querySelector("description") || {}).textContent || "") + ((i.getElementsByTagName("content:encoded")[0] || {}).textContent || "");
  const m = /<img[^>]+src=["'](https:\/\/[^"']+)["']/i.exec(resumo);
  return m ? m[1] : "";
}
/** "agora", "há 2 h", "ontem" — como no celular, em vez do horário cru */
export function hasAtras(iso, agora = Date.now()) {
  const d = new Date(iso); if (isNaN(d)) return "";
  const min = Math.round((agora - d.getTime()) / 60000);
  if (min < 2) return "agora";
  if (min < 60) return "há " + min + " min";
  const h = Math.round(min / 60);
  if (h < 24) return "há " + h + " h";
  const dias = Math.round(h / 24);
  return dias === 1 ? "ontem" : "há " + dias + " dias";
}
/** Nome da fonte: o RSS do Google manda em <source>; no g1 o título vem com " - Fonte" no fim */
const fonteDoItem = (i, titulo) => {
  const s = ((i.getElementsByTagName("source")[0] || {}).textContent || "").trim();
  if (s) return s;
  const m = / - ([^-]{2,30})$/.exec(titulo || "");
  return m ? m[1].trim() : "";
};
function lerRSS(texto, hosts, fontePadrao = "") {
  const doc = new DOMParser().parseFromString(texto, "text/xml");
  return [...doc.querySelectorAll("item")].map(i => {
    const t = (i.querySelector("title") || {}).textContent || "";
    const fonte = fonteDoItem(i, t) || fontePadrao;
    return { t: fonte && t.endsWith(" - " + fonte) ? t.slice(0, -(fonte.length + 3)) : t,
      u: (i.querySelector("link") || {}).textContent || "",
      q: (i.querySelector("pubDate") || {}).textContent || "",
      foto: fotoDoItem(i), fonte };
  }).filter(i => i.t && /^https:\/\//.test(i.u) && hosts.test(i.u));
}

export function NoticiasJanela() {
  const [d, setD] = useState(() => doCache("dtcar-noticias3")), [erro, setErro] = useState("");
  const [soAfetam, setSoAfetam] = useState(() => !!lsGet(LS_FILTRO));
  useEffect(() => { let vivo = true;
    if (d) return;
    Promise.all(FONTES.map(f => buscar("https://corsproxy.io/?url=" + encodeURIComponent(f.rss))
      .then(r => r.text()).then(x => ({ k: f.k, itens: lerRSS(x, f.hosts, f.fonte || "").slice(0, 8) })).catch(() => ({ k: f.k, itens: [], falhou: true }))))
      .then(r => { if (!vivo) return;
        if (r.every(x => !x.itens.length)) throw new Error("vazio");
        const dd = Object.fromEntries(r.map(x => [x.k, x.itens]));
        setD(dd); paraCache("dtcar-noticias3", dd); })
      .catch(() => { if (vivo) setErro("Não deu para buscar as notícias agora (precisa de internet)."); });
    return () => { vivo = false; }; }, []);
  if (erro && !d) return html`<span class="dica">${erro}</span>`;
  if (!d) return html`<span class="dica">Buscando as notícias…</span>`;
  const trocar = () => { const v = !soAfetam; setSoAfetam(v); lsSet(LS_FILTRO, v); };
  const doGrupo = k => (d[k] || []).filter(n => !soAfetam || afetaAOficina(n.t));
  const total = FONTES.reduce((s, f) => s + doGrupo(f.k).length, 0);
  return html`<div class="noticias">
    <div class="not-cab"><i aria-hidden="true"></i>Notícias
      <label class="not-filtro"><input type="checkbox" id="not-filtro" checked=${soAfetam} onChange=${trocar} /><span>Só o que afeta a oficina</span></label></div>
    ${!total ? html`<span class="dica">${soAfetam ? "Nenhuma notícia de hoje bate com o filtro. Desmarque para ver todas." : "Nenhuma notícia agora."}</span>` : null}
    ${FONTES.map(f => { const l = doGrupo(f.k).slice(0, f.k === "cidade" ? 5 : 4); if (!l.length) return null;
      return html`<div class="not-grupo" key=${f.k} data-grupo=${f.k}>
        <div class="not-grupo-t">${f.t}<span>${f.k === "cidade" ? "cidade" : f.k === "estado" ? "estado" : "país"}</span></div>
        <div class="not-cards">${l.map((n, i) => html`<${CardNoticia} key=${n.u} n=${n} grande=${i === 0 && f.k === "cidade"} />`)}</div></div>`; })}
  </div>`;
}

/** Cartão de uma notícia no estilo do celular: foto, fonte, manchete e há quanto tempo saiu.
 *  Sem foto no RSS, entra a inicial da fonte num quadrado — nada de espaço vazio nem de foto inventada. */
function CardNoticia({ n, grande = false }) {
  const [semFoto, setSemFoto] = useState(false);
  const inicial = (n.fonte || "N").trim().charAt(0).toUpperCase();
  return html`<a class=${"not-card" + (grande ? " not-card-g" : "")} href=${n.u} target="_blank" rel="noopener noreferrer">
    <div class="not-card-txt">
      <span class="not-card-fonte"><i aria-hidden="true">${inicial}</i>${n.fonte || "Notícia"}<span class="not-card-h">${hasAtras(n.q)}</span></span>
      <strong>${n.t}</strong>
    </div>
    <div class="not-card-foto">${n.foto && !semFoto ? html`<img src=${n.foto} alt="" loading="lazy" referrerpolicy="no-referrer" onError=${() => setSemFoto(true)} />` : html`<span>${inicial}</span>`}</div>
  </a>`;
}

// ---------- Cotação do dólar e de outras moedas (pedido do Danilo em 25/11/2026) ----------
/* AwesomeAPI (economia.awesomeapi.com.br), sem chave e sem cadastro — a mesma casa da API de CEP que já estava
   aprovada. O dólar fica grande, como no celular; as outras moedas ficam na lista ao lado, e a escolhida troca de
   lugar com o dólar. A variação vem SEMPRE escrita ("subiu"/"caiu"), nunca só pela cor: em P&B seria a mesma seta. */
export const MOEDAS = [["USD", "Dólar"], ["EUR", "Euro"], ["GBP", "Libra"], ["ARS", "Peso argentino"], ["BTC", "Bitcoin"]];
const LS_MOEDA = "dtcar-moeda", LS_PERIODO = "dtcar-moedas-dias", LS_CONV = "dtcar-moedas-conv";
const DIAS_SERIE = 30, PERIODOS = [7, 15, 30];

const nfm = (v, d) => Number(v).toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const fm = v => nfm(v, Number(v) >= 1000 ? 2 : 4);
const diaCurto = t => new Date(t).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");
/** "▲ Subiu R$ 0,05 (0,85%) hoje": a situação sempre escrita, nunca só pela seta ou pela cor */
export const varTxt = (pct, vl, suf) => (pct > 0.005 ? "▲ Subiu " : pct < -0.005 ? "▼ Caiu " : "■ Sem variação ")
  + (Math.abs(pct) > 0.005 ? "R$ " + fm(Math.abs(vl)) + " (" + nfm(Math.abs(pct), 2) + "%) " : "") + suf;
const subiuTxt = pct => pct > 0.005 ? "▲ Subiu" : pct < -0.005 ? "▼ Caiu" : "■ Estável";
const MOEDA_SVG = html`<svg class="mo-ic" viewBox="0 0 100 104" aria-hidden="true"><ellipse cx="50" cy="98" rx="26" ry="4" fill="rgba(0,0,0,.22)"/><circle cx="50" cy="50" r="42" fill="#f4b33a"/><circle cx="50" cy="50" r="33" fill="none" stroke="#c98a14" stroke-width="3"/><text x="50" y="66" text-anchor="middle" font-family="Barlow Condensed,Barlow,sans-serif" font-weight="700" font-size="46" fill="#9a6410" style="text-shadow:none">$</text><path d="M22 38 A32 32 0 0 1 46 19" stroke="#fff" stroke-opacity=".65" stroke-width="4" fill="none" stroke-linecap="round"/></svg>`;

/** Dados do dia a partir da resposta "last" da AwesomeAPI */
function doDia(x) {
  const bid = Number(x.bid);
  if (!Number.isFinite(bid)) return null;
  const n = v => { const r = Number(v); return Number.isFinite(r) ? r : bid; };
  return { bid, ask: n(x.ask), high: n(x.high), low: n(x.low), pct: Number(x.pctChange) || 0, vr: Number(x.varBid) || 0, em: x.create_date || "" };
}

/** Conversor: aceita "1.234,56" e "1234.56"; R$ → moeda divide pela compra, moeda → R$ multiplica */
export function converter(texto, sentido, bid) {
  const t = String(texto).trim();
  const n = parseFloat(/,/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t);
  if (!Number.isFinite(n) || !(bid > 0)) return null;
  return sentido === "brl" ? n / bid : n * bid;
}

export function MoedasJanela() {
  const [d, setD] = useState(() => doCache("dtcar-moedas2")), [erro, setErro] = useState("");
  const [moeda, setMoeda] = useState(() => lsGet(LS_MOEDA) || "USD");
  const [per, setPer] = useState(() => PERIODOS.includes(Number(lsGet(LS_PERIODO))) ? Number(lsGet(LS_PERIODO)) : 15);
  const [series, setSeries] = useState(() => doCache("dtcar-moedas-serie2") || {});
  const [conv, setConv] = useState(() => lsGet(LS_CONV) || { valor: "100", sentido: "brl" });
  const [ponto, setPonto] = useState(null);   // dia sob o cursor no gráfico (null = hoje)
  const raiz = useRef(null), telaRef = useRef(null), graRef = useRef(null), vaoRef = useRef(null), motores = useRef({});
  useEffect(() => { let vivo = true;
    if (d) return;
    buscar("https://economia.awesomeapi.com.br/json/last/" + MOEDAS.map(([k]) => k + "-BRL").join(","))
      .then(r => r.json()).then(j => { if (!vivo) return;
        const dd = {};
        for (const [k] of MOEDAS) { const x = j[k + "BRL"] && doDia(j[k + "BRL"]); if (x) dd[k] = x; }
        if (!Object.keys(dd).length) throw new Error("vazio");
        setD(dd); paraCache("dtcar-moedas2", dd); })
      .catch(() => { if (vivo) setErro("Não deu para buscar a cotação agora (precisa de internet)."); });
    return () => { vivo = false; }; }, []);
  // os últimos 30 dias da moeda escolhida: busca uma vez por moeda e guarda no aparelho (a API manda do mais novo para o mais velho)
  useEffect(() => { let vivo = true;
    if (series[moeda]) return;
    buscar("https://economia.awesomeapi.com.br/json/daily/" + moeda + "-BRL/" + DIAS_SERIE)
      .then(r => r.json()).then(j => { if (!vivo || !Array.isArray(j)) return;
        const v = j.map(x => [Number(x.timestamp) * 1000 || 0, Number(x.bid)]).filter(x => Number.isFinite(x[1])).reverse();
        if (v.length < 2) return;
        setSeries(s => { const novo = { ...s, [moeda]: v }; paraCache("dtcar-moedas-serie2", novo); return novo; }); })
      .catch(() => { /* sem gráfico: o quadro segue com os números, que é o que importa */ });
    return () => { vivo = false; }; }, [moeda, series[moeda]]);
  const dia = d && (d[moeda] || d.USD);
  const todos = (series[moeda] || []).map(([t, v]) => ({ d: t, v }));
  const sr = todos.slice(-per);
  const nivel = dia ? nivelDe(dia.pct) : NIVEIS[1];
  // motores do fundo e do gráfico: criados quando o quadro aparece, desligados quando sai
  useEffect(() => {
    if (!d || !raiz.current) return;
    const reduz = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
    const merc = Mercado(raiz.current, telaRef.current, reduz);
    const gra = Grafico(raiz.current, graRef.current, vaoRef.current, i => setPonto(i));
    motores.current = { merc, gra };
    return () => { merc.parar(); gra.parar(); motores.current = {}; };
  }, [!!d]);
  useEffect(() => { const m = motores.current; if (m.merc) m.merc.volatilidade(nivel[3]); }, [nivel[1], !!d]);
  useEffect(() => { const m = motores.current;
    if (m.merc && todos.length > 1) m.merc.serie(todos);
    if (m.gra) { m.gra.vao(vaoRef.current); if (sr.length > 1) m.gra.serie(sr); }
  }, [moeda, per, series[moeda], !!d]);
  if (erro && !d) return html`<div class="moedas moedas-off"><span class="dica">${erro}</span></div>`;
  if (!d) return html`<div class="moedas moedas-off"><span class="dica">Buscando a cotação…</span></div>`;
  const escolher = k => { setMoeda(k); lsSet(LS_MOEDA, k); setPonto(null); };
  const periodo = n => { setPer(n); lsSet(LS_PERIODO, n); setPonto(null); };
  const mudaConv = c => { setConv(c); lsSet(LS_CONV, c); };
  const nome = (MOEDAS.find(([k]) => k === moeda) || MOEDAS[0])[1];
  // com o cursor sobre um dia do gráfico, o quadro mostra aquele dia; fora dele, o dia de hoje
  const sobre = ponto != null && sr[ponto] ? sr[ponto] : null;
  const prev = sobre ? (ponto > 0 ? sr[ponto - 1].v : sobre.v) : 0;
  const rot = sobre ? nome + " em " + diaCurto(sobre.d) : nome + " hoje";
  const valor = sobre ? sobre.v : dia.bid;
  const linhaVar = !sobre ? varTxt(dia.pct, dia.vr, "hoje")
    : ponto > 0 ? varTxt(prev ? (sobre.v / prev - 1) * 100 : 0, sobre.v - prev, "sobre o dia anterior") : "Primeiro dia do período";
  const media = sr.length ? sr.reduce((a, x) => a + x.v, 0) / sr.length : null;
  const dIni = sr.length ? (dia.bid / sr[0].v - 1) * 100 : null;
  const quando = dia.em ? String(dia.em).slice(0, 16) : "";
  const quandoBR = quando ? (() => { const [a, h] = quando.split(" "); const [y, m, dd] = (a || "").split("-"); return dd + "/" + m + "/" + y + " " + (h || ""); })() : "";
  const fita = MOEDAS.filter(([k]) => d[k]).map(([k]) => html`<span key=${k}><b>${k}/BRL</b>${fm(d[k].bid)} ${d[k].pct > 0.005 ? "▲ alta" : d[k].pct < -0.005 ? "▼ queda" : "■ estável"} ${nfm(Math.abs(d[k].pct), 2)}%</span>`);
  const res = converter(conv.valor, conv.sentido, dia.bid);
  const moverCursor = e => {
    if (e.target.closest && e.target.closest("button,input,.w-conv")) return;
    const m = motores.current, r = raiz.current.getBoundingClientRect(), x = e.clientX - r.left;
    if (m.gra) m.gra.mover(x); if (m.merc) m.merc.paralaxe(x / r.width);
  };
  const sairCursor = () => { const m = motores.current; if (m.gra) m.gra.sair(); if (m.merc) m.merc.paralaxe(.5); };
  return html`<div class="moedas-caixa"><div class=${"moedas mk-" + nivel[1]} ref=${raiz} onPointerMove=${moverCursor} onPointerDown=${moverCursor}
      onPointerLeave=${sairCursor} onPointerUp=${e => { if (e.pointerType !== "mouse") sairCursor(); }}>
    <div class="mo-cena" aria-hidden="true"><canvas class="mo-tela" ref=${telaRef}></canvas><div class="mo-veu"></div></div>
    <div class="w-fita" aria-hidden="true"><div class="w-fita-trilho">${fita}${fita}${fita}${fita}</div></div>
    <canvas class="w-bg" aria-hidden="true" ref=${graRef}></canvas>
    <div class="w-conteudo">
      <div class="w-abas" role="group" aria-label="Moeda">${MOEDAS.filter(([k]) => d[k]).map(([k, t]) => html`
        <button type="button" key=${k} class="w-aba" aria-pressed=${k === moeda ? "true" : "false"} onClick=${() => escolher(k)}>
          <span>${t}</span><b>R$ ${fm(d[k].bid)}</b><small>${subiuTxt(d[k].pct)} ${nfm(Math.abs(d[k].pct), 2)}%</small></button>`)}</div>
      <div class="mo-ln">
        <div class="w-id"><div class="w-rot">${rot}${quandoBR ? html` <small class="w-quando">· atualizado em ${quandoBR}</small>` : null}</div><div class="w-val">R$ ${fm(valor)}</div>
          <div class="w-var">${linhaVar}</div></div>
        <div class="w-agora">
          <div class="w-tempo"><div class="mo-icone">${MOEDA_SVG}</div><div><strong>${nivel[2]}</strong><span>${nome} · ${nfm(Math.abs(dia.pct), 2)}% hoje</span></div></div>
          <div class="w-per" role="group" aria-label="Período">${PERIODOS.map(n => html`<button type="button" key=${n} aria-pressed=${n === per ? "true" : "false"} onClick=${() => periodo(n)}>${n} dias</button>`)}</div>
        </div>
      </div>
      <div class="w-vao" ref=${vaoRef}></div>
      <div class="w-ind">
        <div><span>Compra</span><b>${fm(dia.bid)}</b></div><div><span>Venda</span><b>${fm(dia.ask)}</b></div>
        <div><span>Máx. de hoje</span><b>${fm(dia.high)}</b></div><div><span>Mín. de hoje</span><b>${fm(dia.low)}</b></div>
        <div><span>Média ${per} dias</span><b>${media == null ? "—" : fm(media)}</b></div>
        <div><span>Há ${per} dias</span><b>${dIni == null ? "—" : (dIni >= 0 ? "+" : "−") + nfm(Math.abs(dIni), 2) + "%"}</b></div>
      </div>
      <div class="w-conv"><label for="mo-cv">Conversor</label><span class="un">${conv.sentido === "brl" ? "R$" : moeda}</span>
        <input id="mo-cv" inputmode="decimal" value=${conv.valor} aria-label="Valor a converter" onInput=${e => mudaConv({ ...conv, valor: e.target.value })} />
        <button class="troca" type="button" aria-label="Inverter o conversor" onClick=${() => mudaConv({ ...conv, sentido: conv.sentido === "brl" ? "moeda" : "brl" })}>⇄</button>
        <span class="res">${res == null ? "—" : conv.sentido === "brl" ? nfm(res, moeda === "BTC" ? 6 : 2) + " " + moeda : "R$ " + nfm(res, 2)}</span>
        <small>Pela cotação de compra: R$ ${fm(dia.bid)} por ${moeda} · Fonte: AwesomeAPI ·
          <a class="moedas-link" href="https://www.google.com/search?q=cota%C3%A7%C3%A3o+do+d%C3%B3lar+hoje" target="_blank" rel="noopener noreferrer">Ver no Google</a></small></div>
    </div>
  </div></div>`;
}

// ---------- E-mails que chegaram: contabilidade › Objetiva › outros (pedido do Danilo em 25/11/2026) ----------
/* A lista sai do que o robô do e-mail já conferiu (tabela email_robo, v64): é leitura direta do banco, não custa uma
   chamada à Microsoft a cada vez que o painel abre. Sem o v64 no banco, a janela diz o que falta em vez de quebrar.
   A prioridade é a que ele pediu: contabilidade primeiro (os remetentes de cfg.rh.remetentes), Objetiva depois, o
   resto por último. Cada linha abre a caixa de e-mail dentro do sistema. */
export const GRUPOS_EMAIL = [["contabilidade", "Contabilidade"], ["objetiva", "Objetiva"], ["outros", "Outros"]];
export function grupoDoEmail(e, remetentes = []) {
  const x = String(e || "").toLowerCase();
  if (remetentes.some(r => r && x.includes(String(r).toLowerCase()))) return "contabilidade";
  if (/contabil|loredo/.test(x)) return "contabilidade";
  if (/objetiva/.test(x)) return "objetiva";
  return "outros";
}
export function EmailsJanela() {
  const { ir, cfg } = useApp();
  const [l, setL] = useState(null), [erro, setErro] = useState("");
  useEffect(() => { let vivo = true;
    api.email.robo(40).then(r => { if (!vivo) return;
      if (r === null) { setErro("Para ver os e-mails aqui, rode o supabase/v64.sql no Supabase."); return; }
      setL(r); })
      .catch(e => { if (vivo) setErro(e.message || "Não deu para ler os e-mails agora."); });
    return () => { vivo = false; }; }, []);
  if (erro) return html`<span class="dica">${erro}</span>`;
  if (!l) return html`<span class="dica">Lendo os e-mails…</span>`;
  const remetentes = ((cfg && cfg.rh && cfg.rh.remetentes) || []);
  const porGrupo = { contabilidade: [], objetiva: [], outros: [] };
  for (const e of l) porGrupo[grupoDoEmail(e.de_email + " " + e.de_nome, remetentes)].push(e);
  const total = l.length;
  return html`<div class="emails">
    <div class="not-cab"><i aria-hidden="true"></i>E-mails recebidos<span>${total} conferidos pelo robô</span></div>
    ${!total ? html`<span class="dica">Nenhum e-mail conferido ainda.</span>` : null}
    ${GRUPOS_EMAIL.map(([k, t]) => { const g = porGrupo[k].slice(0, k === "outros" ? 4 : 5); if (!g.length) return null;
      return html`<div class="not-grupo" key=${k} data-grupo=${k}>
        <div class="not-grupo-t">${t}<span>${porGrupo[k].length}</span></div>
        ${g.map(e => html`<button type="button" key=${e.id} class="email-item" onClick=${() => ir("/email")}>
          <span class="not-h">${e.recebido_em ? fmtDataHora(e.recebido_em).slice(0, 10) : ""}</span>
          <strong>${e.assunto || "(sem assunto)"}</strong>
          <small>${e.de_nome || e.de_email}${(e.pendencias || []).length ? " · " + e.pendencias.join(", ") : ""}</small></button>`)}</div>`; })}
    <button type="button" class="emails-link" onClick=${() => ir("/email")}>Abrir a caixa de e-mail da oficina</button>
  </div>`;
}

// ---------- Atalhos ----------
export function AtalhosJanela() {
  const { ir, perfil } = useApp();
  const A = ({ rota, rot, ic, p }) => !p || pode(perfil, p) ? html`<button type="button" class="atalho" onClick=${() => ir(rota)}>${I[ic] || null}<span>${rot}</span></button>` : null;
  return html`<div class="atalhos">
    <${A} rota="/entrada" rot="Nova O.S." ic="mais" p="entrada" />
    <${A} rota="/orcamento/novo" rot="Novo orçamento" ic="nota" p="orcar" />
    <${A} rota="/cadastros?novo=1" rot="Novo cliente" ic="pessoas" p="cadastrar" />
    <${A} rota="/cadastros?aba=veiculos&novo=1" rot="Novo veículo" ic="carro" p="cadastrar" />
    <${A} rota="/agenda" rot="Agenda" ic="calendario" />
    <${A} rota="/orcamentos" rot="Orçamentos" ic="nota" p="orcar" />
    <${A} rota="/oleo-filtros" rot="Óleo e filtros" ic="gota" />
    <${A} rota="/compras" rot="Compras" ic="carrinho" p="verValores" />
    <${A} rota="/balcao" rot="Venda de balcão" ic="carrinho" p="verValores" />
    <${A} rota="/painel-financeiro" rot="Painel Financeiro" ic="grafico" p="financeiro" />
    <${A} rota="/financeiro" rot="Contas a pagar" ic="lista" p="financeiro" />
    <${A} rota="/receber" rot="Contas a receber" ic="lista" p="financeiro" />
    <${A} rota="/sefaz" rot="Notas da SEFAZ" ic="nota" p="cadastrar" />
    <${A} rota="/relatorios" rot="Relatórios" ic="grafico" p="verValores" />
  </div>`;
}

// ---------- Atalhos dentro do quadro do tempo (pedido do Danilo em 02/12/2026) ----------
/** Todos os atalhos que existem: [id, nome, rota, permissão]. Os 14 primeiros são o padrão (os de sempre). */
export const ATALHOS_CAT = [
  ["os-nova", "Nova O.S.", "/entrada", "entrada"], ["orc-novo", "Novo orçamento", "/orcamento/novo", "orcar"],
  ["cli-novo", "Novo cliente", "/cadastros?novo=1", "cadastrar"], ["vei-novo", "Novo veículo", "/cadastros?aba=veiculos&novo=1", "cadastrar"],
  ["agenda", "Agenda", "/agenda", ""], ["orcamentos", "Orçamentos", "/orcamentos", "orcar"], ["oleo", "Óleo e filtros", "/oleo-filtros", ""],
  ["compras", "Compras", "/compras", "verValores"], ["balcao", "Venda de balcão", "/balcao", "verValores"],
  ["painel-fin", "Painel Financeiro", "/painel-financeiro", "financeiro"], ["pagar", "Contas a pagar", "/financeiro", "financeiro"],
  ["receber", "Contas a receber", "/receber", "financeiro"], ["sefaz", "Notas da SEFAZ", "/sefaz", "cadastrar"], ["relatorios", "Relatórios", "/relatorios", "verValores"],
  ["ordens", "Ordens de serviço", "/ordens", ""], ["clientes", "Clientes", "/cadastros", ""], ["veiculos", "Veículos", "/cadastros?aba=veiculos", ""],
  ["produtos", "Produtos e estoque", "/cadastros?aba=produtos", ""], ["fornecedores", "Fornecedores", "/cadastros?aba=fornecedores", ""],
  ["dre", "DRE gerencial", "/dre", "financeiro"], ["fluxo", "Fluxo de Caixa Diário", "/fluxo-diario", "financeiro"], ["caixa", "Previsão de caixa", "/caixa", "financeiro"],
  ["recibos", "Recibos", "/recibos", "verValores"], ["folha", "Funcionários e folha", "/funcionarios", "financeiro"], ["comissao", "Comissão", "/comissao", "financeiro"],
];
export const ATALHOS_PADRAO = ATALHOS_CAT.slice(0, 14).map(a => a[0]);
/** Lista de atalhos que vale: a guardada nos Ajustes (cfg.atalhos) ou, sem ela, a padrão. Id que não existe mais é ignorado. */
export const atalhosDaConfig = cfg => { const l = cfg && Array.isArray(cfg.atalhos) ? cfg.atalhos.filter(id => ATALHOS_CAT.some(a => a[0] === id)) : null; return l && l.length ? l : ATALHOS_PADRAO; };

/** Faixa de atalhos: botões de contorno fino; o "+" ao lado do título abre o editor (só para quem pode mexer nos Ajustes).
 *  No editor: × tira, arrastar (ou ← → no teclado; ‹ › no celular) muda a ordem, "+ Adicionar" abre a lista dos que faltam. Vale para toda a equipe. */
export function AtalhosFaixa() {
  const { ir, perfil, cfg, avisar, recarregar } = useApp();
  const salva = atalhosDaConfig(cfg), admin = pode(perfil, "ajustes");
  const [rasc, setRasc] = useState(null), [menu, setMenu] = useState(false), [salvando, setSalvando] = useState(false), [arr, setArr] = useState(null);
  const ed = !!rasc, lista = ed ? rasc : salva, item = id => ATALHOS_CAT.find(a => a[0] === id);
  const mover = (i, j, foco) => { if (j < 0 || j >= rasc.length) return; const l = rasc.slice(); const [x] = l.splice(i, 1); l.splice(j, 0, x); setRasc(l);
    if (foco) setTimeout(() => { const e = document.querySelector('.atl-faixa [data-i="' + j + '"]'); if (e) e.focus(); }, 0); };
  const salvar = async () => { setSalvando(true);
    try { await api.salvarConfig({ ...cfg, atalhos: rasc }); await recarregar(["config"]); setRasc(null); setMenu(false); avisar("Atalhos salvos para toda a equipe."); }
    catch (e) { avisar("Não foi possível salvar: " + (e.message || e), "erro"); } finally { setSalvando(false); } };
  const visiveis = ed ? lista : lista.filter(id => { const a = item(id); return !a[3] || pode(perfil, a[3]); });
  const faltam = ATALHOS_CAT.filter(a => !lista.includes(a[0]));
  return html`<div class="cmx-faixa atl-faixa">
    <div class="cmx-cab"><div class="cmx-rot">Atalhos</div>
      ${ed ? html`<span class="cmx-dica">arraste para reordenar · ← → com o teclado</span>
        <button type="button" class="cmx-ed" onClick=${() => { setRasc(null); setMenu(false); }}>Cancelar</button>
        <button type="button" class="cmx-ed cmx-pri" disabled=${salvando} onClick=${salvar}>${salvando ? "Salvando…" : "Salvar"}</button>`
      : admin ? html`<button type="button" class="cmx-mais" aria-label="Editar atalhos" title="Editar atalhos" onClick=${() => { setRasc(salva.slice()); setMenu(false); }}>+</button>` : null}</div>
    <div class=${"cmx-atl" + (ed ? " cmx-edit" : "")} style=${{ "--c": Math.max(1, Math.ceil(visiveis.length / 2)) }}>
      ${visiveis.map((id, i) => { const a = item(id);
        return ed ? html`<span key=${id} class="cmx-at cmx-ee" draggable="true" tabindex="0" data-i=${i}
          onKeyDown=${e => { if (e.key === "ArrowLeft") { e.preventDefault(); mover(i, i - 1, true); } else if (e.key === "ArrowRight") { e.preventDefault(); mover(i, i + 1, true); } else if (e.key === "Delete") setRasc(rasc.filter(x => x !== id)); }}
          onDragStart=${() => setArr(i)} onDragOver=${e => e.preventDefault()} onDrop=${e => { e.preventDefault(); if (arr != null && arr !== i) mover(arr, i); setArr(null); }}>
          <span class="cmx-nm">${a[1]}</span><button type="button" class="cmx-x" aria-label=${"Tirar " + a[1]} onClick=${() => setRasc(rasc.filter(x => x !== id))}>×</button>
          <span class="cmx-mv"><button type="button" aria-label="Mover para antes" onClick=${() => mover(i, i - 1)}>‹</button><button type="button" aria-label="Mover para depois" onClick=${() => mover(i, i + 1)}>›</button></span></span>`
        : html`<button key=${id} type="button" class=${"cmx-at" + (i === 0 ? " cmx-primeiro" : "")} onClick=${() => ir(a[2])}>${i === 0 ? "+ " : ""}${a[1]}</button>`; })}
      ${ed ? html`<span class="cmx-menu"><button type="button" class="cmx-at cmx-tracejado" aria-expanded=${menu} onClick=${() => setMenu(!menu)}>+ Adicionar</button>
        ${menu ? html`<span class="cmx-pop">${faltam.length ? faltam.map(a => html`<button type="button" key=${a[0]} onClick=${() => { setRasc([...rasc, a[0]]); setMenu(false); }}>${a[1]}</button>`) : html`<i>Todos já estão na lista</i>`}</span>` : null}</span>` : null}
    </div></div>`;
}
