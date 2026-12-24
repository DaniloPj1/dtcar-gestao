// Salvar a O.S. sem gravar por cima do que entrou por fora (revisão de 23/12/2026): a O.S. aberta no PC enquanto um item entra pelo Claude,
// pelo Jarvis, pelo app ou por outro aparelho. Antes o total saía sem o item novo. Regra pura (sem tela): compara item por item.
//   base     = itens como vieram do servidor quando a tela abriu
//   meus     = itens da tela agora
//   servidor = itens do servidor neste momento
//   removidos = ids que a pessoa apagou nesta tela
// Quem ganha, campo a campo: o que a pessoa mudou aqui; o que ela não tocou vale o do servidor.
const IGNORA = new Set(["atualizado_em", "criado_em", "posicao", "ordem_id"]);
const norm = v => v === undefined || v === null || v === "" ? null : typeof v === "object" ? JSON.stringify(v) : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : v;
export const mesmoItem = (a, b) => { for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) if (!k.startsWith("_") && !IGNORA.has(k) && norm(a[k]) !== norm(b[k])) return false; return true; };

export function juntarItens({ base = [], meus = [], servidor = [], removidos = [] }) {
  const deBase = new Map(base.map(i => [i.id, i])), noServ = new Map(servidor.map(i => [i.id, i])), nossos = new Set(meus.map(i => i.id)), fora = new Set(removidos);
  const lista = []; let entraram = 0, mudaram = 0, sairam = 0;
  for (const i of meus) {
    const b = deBase.get(i.id), s = noServ.get(i.id);
    if (!b) { lista.push(i); continue; }                         // criado nesta tela
    const toquei = !mesmoItem(i, b);
    if (!s) { if (toquei) lista.push(i); else sairam++; continue; }  // apagado por fora: some, a não ser que a pessoa tenha mexido nele
    if (mesmoItem(s, b)) { lista.push(i); continue; }
    // mudou lá (executado pelo mecânico, custo pela comissão, preço): parte do de lá e aplica só os campos em que mexi aqui
    const meu = {}; if (toquei) for (const k of Object.keys(i)) if (k.startsWith("_") || (!IGNORA.has(k) && norm(i[k]) !== norm(b[k]))) meu[k] = i[k];
    lista.push({ ...i, ...s, ...meu }); mudaram++;
  }
  for (const s of servidor) if (!nossos.has(s.id) && !fora.has(s.id) && !deBase.has(s.id)) { lista.push(s); entraram++; }
  return { lista, entraram, mudaram, sairam, mudou: entraram + mudaram + sairam > 0 };
}
