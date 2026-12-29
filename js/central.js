// Impressão pela Central de Impressão (outro programa do Danilo, no mesmo PC, em 127.0.0.1:8632).
// Contrato (Central 1.5.0): GET /api/dtcar/ping e POST /api/dtcar/abrir com {nome, html}. A Central monta o PDF num
// navegador sem scripts e sem rede: o HTML vai autossuficiente (CSS, fontes e imagens dentro dele).
// Não depende de tela: quem chama mostra os botões e os avisos.

const URL_PADRAO = "http://127.0.0.1:8632";
const base = () => { try { return localStorage.getItem("centralImpressaoUrl") || URL_PADRAO; } catch (e) { return URL_PADRAO; } }; // troca só para teste

const VALE_POR = 20000;
let ultima = null; // { em, resposta: Promise<boolean> }
export const esquecerCentral = () => { ultima = null; };

async function buscar(url, opcoes = {}, ms = 5000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { ...opcoes, signal: c.signal }); return { ok: r.ok, status: r.status, corpo: await (opcoes.como === "blob" ? r.blob() : r.text()) }; }
  finally { clearTimeout(t); }
}

// O Chrome (142 em diante) pergunta antes de um site falar com o próprio computador ("rede local").
async function permissaoLocal() {
  for (const name of ["loopback-network", "local-network-access"]) {
    try { return (await navigator.permissions.query({ name })).state; } catch (e) { /* esse navegador não tem essa permissão */ }
  }
  return "";
}

async function perguntar() {
  try {
    const permissao = await permissaoLocal();
    if (permissao === "denied") return false;
    // com a pergunta do Chrome na tela, espera o Danilo responder em vez de desistir em 0,7 s
    const r = await buscar(base() + "/api/dtcar/ping", { cache: "no-store" }, permissao === "prompt" ? 60000 : 700);
    const j = JSON.parse(r.corpo);
    return r.ok && j.app === "central-impressao" && j.recebe === true;
  } catch (e) { return false; }
}

/** A Central está aberta neste computador e aceitando documento? Celular e tablet nem perguntam. */
export function centralDisponivel() {
  if (window.matchMedia("(max-width:640px)").matches || /Android|iPhone|iPad/.test(navigator.userAgent)) return Promise.resolve(false);
  if (!ultima || Date.now() - ultima.em > VALE_POR) ultima = { em: Date.now(), resposta: perguntar() };
  return ultima.resposta;
}

/* ---------------- empacotar o documento ---------------- */
const emData = new Map(); // endereço → Promise do data: (fontes e imagens já convertidas)
function paraData(url) {
  if (!emData.has(url)) {
    const p = (async () => {
      let r;
      try { r = await buscar(url, { como: "blob" }); }
      // imagem que o <img> já guardou sem liberação para leitura (foto do armazenamento): busca de novo na rede
      catch (e) { r = await buscar(url, { como: "blob", cache: "reload" }); }
      if (!r.ok) throw new Error(r.status + " " + url);
      return new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => rej(f.error); f.readAsDataURL(r.corpo); });
    })();
    emData.set(url, p); p.catch(() => emData.delete(url));
  }
  return emData.get(url);
}

const URL_CSS = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/g;
const externo = u => u && !/^(data:|#)/i.test(u);

async function embutirCss(css, baseCss) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@import\s+(url\([^)]*\)|"[^"]*"|'[^']*')[^;]*;/g, "");
  const achados = new Map();
  await Promise.all([...new Set([...css.matchAll(URL_CSS)].map(m => m[1] ?? m[2] ?? m[3]).filter(externo))]
    .map(async u => { try { achados.set(u, await paraData(new URL(u, baseCss).href)); } catch (e) { achados.set(u, null); } }));
  // fonte que não carregou: sai a regra inteira (usa a reserva do computador em vez de falhar)
  css = css.replace(/@font-face\s*\{[^}]*\}/g, bloco => [...bloco.matchAll(URL_CSS)].some(m => achados.get(m[1] ?? m[2] ?? m[3]) === null) ? "" : bloco);
  return css.replace(URL_CSS, (tudo, a, b, c) => { const u = a ?? b ?? c; return externo(u) ? 'url("' + (achados.get(u) || "data:,") + '")' : tudo; });
}

async function folhasDeEstilo() {
  const nos = [...document.querySelectorAll('style, link[rel="stylesheet"]')];
  const partes = await Promise.all(nos.map(async n => {
    let css = n.textContent, baseCss = document.baseURI;
    if (n.tagName === "LINK") {
      baseCss = n.href;
      try { const r = await buscar(n.href); if (!r.ok) throw new Error(r.status); css = r.corpo; }
      catch (e) {
        // sem as letras de fora (sem internet) dá para imprimir; sem o visual do sistema, não
        if (new URL(n.href).origin !== location.origin) return "";
        throw new Error("Não consegui juntar o visual do documento. Use \"Pelo navegador\".");
      }
    }
    const media = n.getAttribute("media");
    return "<style" + (media ? ' media="' + media.replace(/"/g, "&quot;") + '"' : "") + ">" + await embutirCss(css, baseCss) + "</style>";
  }));
  return partes.join("\n");
}

/** Monta o HTML completo do que está em `el` (a tela de impressão), como ele sai no papel. */
export async function empacotarImpressao(el, titulo) {
  const copia = el.cloneNode(true);
  const desenhos = el.querySelectorAll("canvas");
  copia.querySelectorAll("canvas").forEach((c, i) => {
    const img = document.createElement("img");
    for (const a of c.attributes) img.setAttribute(a.name, a.value);
    img.setAttribute("src", desenhos[i].toDataURL()); c.replaceWith(img);
  });
  copia.querySelectorAll(".so-tela, script, style, link").forEach(n => n.remove()); // barra de botões e avisos de tela não vão para o papel
  await Promise.all([...copia.querySelectorAll("img")].map(async img => {
    img.removeAttribute("loading"); img.removeAttribute("srcset");
    const src = img.getAttribute("src");
    if (!externo(src)) return;
    try { img.setAttribute("src", await paraData(new URL(src, document.baseURI).href)); } catch (e) { img.removeAttribute("src"); }
  }));
  const estilos = await folhasDeEstilo();
  const raiz = document.documentElement.cloneNode(false), corpo = document.body.cloneNode(false), base = document.createElement("div"), nome = document.createElement("title");
  raiz.setAttribute("data-tema", "claro"); // o tema escuro da tela não vai para o papel
  base.id = "raiz"; base.appendChild(copia); corpo.appendChild(base); nome.textContent = titulo;
  const abre = no => no.outerHTML.replace(/<\/[a-z]+>$/i, "");
  return "<!doctype html>\n" + abre(raiz) + '<head><meta charset="utf-8">' + nome.outerHTML + estilos + "</head>" + corpo.outerHTML + "</html>";
}

/** Manda o documento para a tela de impressão da Central. */
export async function abrirNaCentral(nome, documento) {
  let r, j = null;
  try { r = await buscar(base() + "/api/dtcar/abrir", { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify({ nome, html: documento }) }, 60000); }
  catch (e) { throw new Error("Não consegui falar com a Central de Impressão."); }
  try { j = JSON.parse(r.corpo); } catch (e) { /* resposta que não é da Central */ }
  if (!r.ok || !j || !j.ok) throw new Error((j && j.erro) || "A Central de Impressão não aceitou o documento.");
  return { ok: true, paginas: j.paginas };
}
