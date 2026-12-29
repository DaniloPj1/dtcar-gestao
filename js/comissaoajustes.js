// Ajustes da comissão antes de lançar (v107, 29/12/2026): regra pura, sem tela, para o navegador e o programa do PC mostrarem
// a mesma coisa. Os mapas são chaveados por "mecânico|serviço": pcts = percentual digitado (texto), fora = serviço desmarcado.
export const VAZIO = { pcts: {}, fora: {} };
/** percentual como número para comparar ("50", "50.0" e 50 são iguais); vazio = null (vale o da matriz) */
const num = v => (v === undefined || v === null || String(v).trim() === "" ? null : Number(v));
const pctValido = n => n === null || (Number.isFinite(n) && n >= 0 && n <= 100);

/** linhas da tabela comissao_ajustes → mapas da tela */
export function deLinhas(linhas) {
  const r = { pcts: {}, fora: {}, puxados: [] };
  for (const l of linhas || []) {
    const k = l.funcionario_id + "|" + l.item_id;
    if (l.pct !== null && l.pct !== undefined) r.pcts[k] = String(Number(l.pct));
    if (l.fora) r.fora[k] = true;
    if (l.puxado && !r.puxados.includes(l.item_id)) r.puxados.push(l.item_id);
  }
  r.puxados.sort();
  return r;
}
/** o que está na tela e ainda não está no servidor (base): chaves de cada mapa */
export function mudancas(tela, base) {
  const chaves = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])];
  return { pcts: chaves(tela.pcts, base.pcts).filter(k => !Object.is(num((tela.pcts || {})[k]), num((base.pcts || {})[k]))),
    fora: chaves(tela.fora, base.fora).filter(k => !!(tela.fora || {})[k] !== !!(base.fora || {})[k]) };
}
export const temMudanca = m => !!(m.pcts.length || m.fora.length);
/** chegou o servidor: vale o que veio, menos onde a pessoa está mexendo agora e ainda não salvou */
export function juntar(tela, base, servidor) {
  const m = mudancas(tela, base), r = { pcts: { ...servidor.pcts }, fora: { ...servidor.fora } };
  for (const k of m.pcts) { if (num(tela.pcts[k]) === null && tela.pcts[k] === undefined) delete r.pcts[k]; else r.pcts[k] = tela.pcts[k]; }
  for (const k of m.fora) { if (tela.fora[k]) r.fora[k] = true; else delete r.fora[k]; }
  return r;
}
/** linhas a gravar, por coluna (só o que mudou: quem mexe no percentual não desfaz a marca que o outro computador pôs) */
export function paraGravar(tela, m) {
  const id = k => { const [funcionario_id, item_id] = k.split("|"); return { funcionario_id, item_id }; };
  return { pcts: m.pcts.filter(k => pctValido(num(tela.pcts[k]))).map(k => ({ ...id(k), pct: num(tela.pcts[k]) })),
    fora: m.fora.map(k => ({ ...id(k), fora: !!tela.fora[k] })) };
}
