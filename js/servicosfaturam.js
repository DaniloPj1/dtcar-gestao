// Serviços que mais faturaram — contas do card do Painel (pedido do Danilo em 03/12/2026).
// Recebe as O.S. já agrupadas (agruparOS) e devolve, por serviço: quanto faturou, quantas vezes foi feito, maior e menor
// valor, os modelos de carro que mais fazem o serviço e as últimas O.S. Só leitura. Sem window/document.
const n = v => Number(v) || 0;
const valorItem = i => i.fornecida_cliente || i.aprovado === false ? 0 : n(i.qtd) * n(i.valor_unit) - n(i.desconto);
const chaveDe = s => String(s || "").trim().toLowerCase();
export const SEM_MODELO = "Modelo não informado";

/** Agrupa os itens de serviço aprovados das O.S. por descrição (mesma chave do servidor: minúsculas, sem espaços nas pontas). */
export function agruparServicos(oss) {
  const m = new Map();
  for (const o of oss || []) {
    for (const i of o.itens || []) {
      if (i.tipo !== "servico") continue;
      const v = valorItem(i); if (!(v > 0)) continue;
      const k = chaveDe(i.descricao); if (!k) continue;
      let s = m.get(k);
      if (!s) { s = { nome: String(i.descricao).trim(), v: 0, n: 0, maior: 0, menor: Infinity, modelos: new Map(), oss: [], porOs: new Map() }; m.set(k, s); }
      s.v += v; s.maior = Math.max(s.maior, v); s.menor = Math.min(s.menor, v);
      const ja = s.porOs.get(o.id);   // a mesma O.S. com o serviço lançado duas vezes conta uma vez só
      if (ja) { ja.v += v; continue; }
      s.n += 1;
      const mod = String(o.veiculo || "").trim() || SEM_MODELO;
      s.modelos.set(mod, (s.modelos.get(mod) || 0) + 1);
      const reg = { id: o.id, numero: o.numero, cliente: o.cliente, placa: o.placa, quando: o.entregue_em, v };
      s.porOs.set(o.id, reg); s.oss.push(reg);
    }
  }
  const lista = [...m.values()].map(s => ({
    nome: s.nome, v: s.v, n: s.n, maior: s.maior, menor: s.menor === Infinity ? 0 : s.menor,
    modelos: [...s.modelos.entries()].map(([nome, q]) => ({ nome, n: q })).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome)),
    oss: s.oss.sort((a, b) => String(b.quando || "").localeCompare(String(a.quando || "")))
  }));
  lista.sort((a, b) => b.v - a.v || a.nome.localeCompare(b.nome));
  return { lista, total: lista.reduce((s, x) => s + x.v, 0), quantidade: lista.reduce((s, x) => s + x.n, 0) };
}
