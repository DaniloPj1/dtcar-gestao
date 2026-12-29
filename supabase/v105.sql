-- DTCar Gestão — v105 (23/12/2026, pedido do Danilo): todo carro que entra na comissão do mecânico aparece em "Meus serviços" no app dele.
-- O v93 lia só os apontamentos. Sobravam dois casos em que o carro não aparecia, ou aparecia na quinzena errada:
--   * serviço de outra quinzena que o Danilo puxou e lançou nesta;
--   * comissão lançada cujo apontamento mudou depois, ou cujo serviço saiu da O.S.
-- Agora a lista junta as duas fontes: o que ainda está a lançar (como antes) e TUDO que está em comissão lançada, na quinzena em que foi
-- lançada. Um serviço aparece uma vez só. Continua sem valor nenhum e só com a lista de quem está logado. Nenhum dado muda. Idempotente.
create or replace function public.meus_servicos_quinzena(p_inicio date, p_fim date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_func uuid;
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  select f.id into v_func from public.funcionarios f where f.perfil_id = auth.uid() order by f.criado_em nulls last limit 1;
  if v_func is null then return '[]'::jsonb; end if;
  return coalesce((
    with lancados as (   -- o que está em comissão lançada e não cancelada, de qualquer quinzena
      select ci.item_id, ci.ordem_id, ci.os_numero, ci.placa, ci.descricao, ci.dividido_com, c.inicio, c.fim
        from public.comissao_itens ci join public.comissoes c on c.id = ci.comissao_id
       where ci.funcionario_id = v_func and not ci.cancelado and c.cancelado_em is null
    ), apontados as (
      select i from jsonb_array_elements(public.comissao_quinzena(p_inicio, p_fim, v_func)) f, jsonb_array_elements(f->'itens') i
    ), lista as (
      select l.item_id, l.ordem_id::text ordem_id, l.os_numero, l.placa, l.descricao, l.fim::text fim, true ja, coalesce(l.dividido_com, '') dividido_com
        from lancados l where l.inicio >= p_inicio and l.fim <= p_fim
      union all
      select (i->>'item_id')::uuid, i->>'ordem_id', (i->>'os_numero')::int, i->>'placa', i->>'descricao', i->>'fim',
             coalesce((i->>'ja_lancado')::boolean, false), coalesce(i->>'dividido_com', '')
        from apontados where not exists (select 1 from lancados l where l.item_id = (i->>'item_id')::uuid
               -- pago, apagado da O.S. e lançado de novo (v86): já saiu pela comissão
               or (l.item_id is null and (i->>'ja_lancado')::boolean and l.ordem_id = (i->>'ordem_id')::uuid and upper(btrim(l.descricao)) = upper(btrim(i->>'descricao'))))
    )
    select jsonb_agg(jsonb_build_object(
             'os_numero', x.os_numero, 'ordem_id', x.ordem_id, 'placa', x.placa, 'descricao', x.descricao, 'fim', x.fim, 'ja', x.ja,
             'automatico', coalesce((select a.automatico from public.servico_apontamentos a
                                      where a.perfil_id = auth.uid() and a.situacao = 'finalizado' and a.fim is not null and x.item_id = any (a.itens_executados)
                                      order by a.fim desc limit 1), false),
             'dividido_com', x.dividido_com) order by x.os_numero, x.descricao)
      from lista x
  ), '[]'::jsonb);
end $$;
revoke all on function public.meus_servicos_quinzena(date, date) from public, anon;
grant execute on function public.meus_servicos_quinzena(date, date) to authenticated;
