-- DTCar Gestão — v101 (23/12/2026, pedido do Danilo): ORÇAMENTO RECUSADO DO SISTEMA ANTIGO FORA DO FATURAMENTO.
-- "Se está recusado é porque não foi recebido." 27 O.S. recusadas que vieram do OS Oficina (checkin.legado) guardam o orçamento inteiro
-- e entravam como faturadas no Painel: R$ 79.365,62 (R$ 43.646,06 em 2026), todas sem nenhum recebimento.
--   * painel_resumo: igual à do v4, só muda a linha das saídas ("sa"): recusada conta só no sistema novo, onde o total é a taxa de diagnóstico.
--   * mesma regra em js/telas/relatorios.js (faturadas) e no conector (relatorio, função agente).
-- Só leitura: não altera O.S., recibo nem valor gravado. Sem tabela nova. Idempotente. Desfazer: rodar a painel_resumo do v4.
-- Teste: bash teste/teste_v101.sh

create or replace function public.painel_resumo(p_ini timestamptz, p_fim timestamptz, p_grupo text default 'dia')
returns jsonb language sql stable set search_path = public as $$
  with sa as (
    select o.* from public.ordens o
    where (o.status = 'entregue' or (o.status = 'recusado' and o.checkin->'legado' is null)) and o.entregue_em >= p_ini and o.entregue_em < p_fim and o.total > 0
  ),
  vb as (select v.* from public.vendas v where v.status = 'concluida' and v.criado_em >= p_ini and v.criado_em < p_fim),
  it as (
    select i.tipo, lower(trim(i.descricao)) as chave, i.descricao,
           i.qtd * i.valor_unit - coalesce(i.desconto, 0) as valor, i.qtd * coalesce(i.custo_unit, 0) as custo
    from public.os_itens i join sa on sa.id = i.ordem_id
    where i.aprovado is not false
    union all
    select case when vi.tipo = 'servico' then 'servico' else 'peca' end, lower(trim(vi.descricao)), vi.descricao,
           vi.qtd * vi.valor_unit - vi.desconto, vi.qtd * vi.custo_unit
    from public.venda_itens vi join vb on vb.id = vi.venda_id
  ),
  dec as (
    select o.status from public.ordens o
    where coalesce(o.orcamento_enviado_em, o.criado_em) >= p_ini and coalesce(o.orcamento_enviado_em, o.criado_em) < p_fim
      and o.status in ('execucao', 'pronto', 'entregue', 'recusado')
  ),
  mov as (
    select total, custo, forma_pagamento, entregue_em as quando from sa
    union all select total, custo, forma_pagamento, criado_em from vb
  )
  select jsonb_build_object(
    'faturamento', coalesce((select sum(total) from mov), 0),
    'faturamento_os', coalesce((select sum(total) from sa), 0),
    'balcao', coalesce((select sum(total) from vb), 0),
    'balcao_n', (select count(*) from vb),
    'custo', coalesce((select sum(custo) from mov), 0),
    'saidas', (select count(*) from sa),
    'entregues', (select count(*) from sa where status = 'entregue'),
    'prazo_medio', (select avg(extract(epoch from (entregue_em - criado_em)) / 86400) from sa where status = 'entregue'),
    'entradas', (select count(*) from public.ordens where criado_em >= p_ini and criado_em < p_fim and status <> 'cancelado'),
    'decididos', (select count(*) from dec),
    'aprovados', (select count(*) from dec where status <> 'recusado'),
    'composicao', jsonb_build_object(
      'servico', coalesce((select sum(valor) from it where tipo = 'servico'), 0),
      'peca', coalesce((select sum(valor) from it where tipo = 'peca'), 0),
      'terceiro', coalesce((select sum(valor) from it where tipo = 'terceiro'), 0),
      'custo_peca', coalesce((select sum(custo) from it where tipo = 'peca'), 0),
      'peca_com_custo', coalesce((select sum(valor) from it where tipo = 'peca' and custo > 0), 0)),
    'top_servicos', coalesce((select jsonb_agg(t) from (
        select min(descricao) as nome, sum(valor) as v, count(*) as n from it where tipo = 'servico' group by chave order by sum(valor) desc limit 6) t), '[]'::jsonb),
    'top_pecas', coalesce((select jsonb_agg(t) from (
        select min(descricao) as nome, sum(valor) as v, count(*) as n from it where tipo = 'peca' group by chave order by sum(valor) desc limit 6) t), '[]'::jsonb),
    'formas', coalesce((select jsonb_agg(t) from (
        select coalesce(nullif(forma_pagamento, ''), 'Não informado') as forma, sum(total) as v from mov group by 1 order by 2 desc) t), '[]'::jsonb),
    'serie', coalesce((select jsonb_agg(t order by t.k) from (
        select to_char(date_trunc(case when p_grupo = 'mes' then 'month' else 'day' end, quando at time zone 'America/Sao_Paulo'), 'YYYY-MM-DD') as k, sum(total) as v
        from mov group by 1) t), '[]'::jsonb),
    'recebido', coalesce((select sum(valor) from public.recibos
        where not cancelado and data >= (p_ini at time zone 'America/Sao_Paulo')::date and data <= ((p_fim - interval '1 second') at time zone 'America/Sao_Paulo')::date), 0)
  )
$$;
grant execute on function public.painel_resumo(timestamptz, timestamptz, text) to authenticated;
