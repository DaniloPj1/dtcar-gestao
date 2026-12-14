// Composição da receita — contas da janela do Painel (pedido do Danilo em 03/12/2026, protótipo aprovado).
// Recebe as O.S. já agrupadas (agruparOS + faturadas) e devolve, por tipo (serviço, peça, terceiro): quanto faturou, o custo lançado,
// quanto sobrou e a lista de itens que mais pesam, com as últimas O.S. de cada um. Só leitura. Sem window/document.
const n = v => Number(v) || 0;
const valorItem = i => i.fornecida_cliente || i.aprovado === false ? 0 : n(i.qtd) * n(i.valor_unit) - n(i.desconto);
const custoItem = i => i.fornecida_cliente || i.aprovado === false ? 0 : n(i.qtd) * n(i.custo_unit);
const chaveDe = s => String(s || "").trim().toLowerCase();
export const TIPOS = ["servico", "peca", "terceiro"];
export const LIMITE_CUSTO = 0.8;   // abaixo disso a margem é "incompleta"

/** Por tipo: { v, custo, vCom (valor dos itens que têm custo lançado), cobertura (0 a 1), sobrou, sobrouPct, lista:[{nome,v,n,oss:[...]}] } */
export function detalharComposicao(oss) {
  const out = {};
  for (const t of TIPOS) out[t] = { v: 0, custo: 0, vCom: 0, cobertura: 1, sobrou: 0, sobrouPct: 0, lista: [], _m: new Map() };
  for (const o of oss || []) {
    for (const i of o.itens || []) {
      const d = out[i.tipo]; if (!d) continue;
      const v = valorItem(i); if (!(v > 0)) continue;
      const c = custoItem(i);
      d.v += v; d.custo += c; if (c > 0) d.vCom += v;
      const k = chaveDe(i.descricao); if (!k) continue;
      let s = d._m.get(k); if (!s) { s = { nome: String(i.descricao).trim(), v: 0, n: 0, custo: 0, vCom: 0, oss: [], _p: new Map() }; d._m.set(k, s); }
      s.v += v; s.custo += c; if (c > 0) s.vCom += v;
      const ja = s._p.get(o.id);   // a mesma O.S. com o item lançado duas vezes conta uma vez só
      if (ja) { ja.v += v; continue; }
      s.n += 1;
      const reg = { id: o.id, numero: o.numero, cliente: o.cliente, placa: o.placa, veiculo: o.veiculo, quando: o.entregue_em, v };
      s._p.set(o.id, reg); s.oss.push(reg);
    }
  }
  for (const t of TIPOS) {
    const d = out[t];
    d.cobertura = d.v > 0 ? d.vCom / d.v : 1;
    d.sobrou = d.vCom - d.custo; d.sobrouPct = d.vCom > 0 ? Math.round((d.sobrou / d.vCom) * 100) : 0;
    d.lista = [...d._m.values()].map(s => ({ nome: s.nome, v: s.v, n: s.n, custo: s.custo, vCom: s.vCom, sobrou: s.vCom - s.custo, sobrouPct: s.vCom > 0 ? Math.round(((s.vCom - s.custo) / s.vCom) * 100) : 0, oss: s.oss.sort((a, b) => String(b.quando || "").localeCompare(String(a.quando || ""))) }))
      .sort((a, b) => b.v - a.v || a.nome.localeCompare(b.nome));
    delete d._m;
  }
  return out;
}

/** Variação (%) de um valor contra o período anterior; null quando não há base. */
export const variacao = (atual, ant) => (n(ant) > 0 ? Math.round(((n(atual) - n(ant)) / n(ant)) * 100) : null);

/** Texto da margem incompleta: o tipo de pior cobertura abaixo do limite, ou "" quando está tudo coberto. */
export function avisoCusto(det) {
  let pior = null;
  for (const [t, nome] of [["peca", "das peças"], ["servico", "da mão de obra"], ["terceiro", "dos terceiros"]]) {
    const d = det[t]; if (d.v > 0 && d.cobertura < LIMITE_CUSTO && (!pior || d.cobertura < pior.c)) pior = { c: d.cobertura, nome };
  }
  return pior ? "só " + Math.round(pior.c * 100) + "% " + pior.nome + " têm custo lançado" : "";
}

/** Últimos meses (até 6) do ano já carregado: [{mes, serv, pec, ter, total}] com os meses sem faturamento de fora no começo. */
export function ultimosMeses(d, mesAtual, composicaoDoMes) {
  const r = [];
  for (let m = Math.max(0, mesAtual - 5); m <= mesAtual; m++) {
    const c = composicaoDoMes(d, m), g = nome => (c.fatias.find(f => f.nome === nome) || { v: 0 }).v;
    r.push({ mes: m, serv: g("Serviços"), pec: g("Peças"), ter: g("Terceiros"), total: c.total });
  }
  return r;
}
