-- cenários do v101: recusada do sistema antigo não fatura; entregue (nova e antiga) e taxa de diagnóstico da recusada nova continuam
begin;
insert into public.ordens (status, total, custo, entregue_em, criado_em, checkin) values
  ('entregue', 1000, 400, '2031-03-10 12:00-03', '2031-03-01 12:00-03', '{}'),
  ('entregue', 500, 100, '2031-03-11 12:00-03', '2031-03-01 12:00-03', '{"legado": {"numero": 1}}'),
  ('recusado', 150, 0, '2031-03-12 12:00-03', '2031-03-01 12:00-03', '{}'),
  ('recusado', 9000, 3000, '2031-03-13 12:00-03', '2031-03-01 12:00-03', '{"legado": {"numero": 2}}'),
  ('cancelado', 700, 0, '2031-03-14 12:00-03', '2031-03-01 12:00-03', '{}');
do $$
declare r jsonb := public.painel_resumo('2031-03-01 00:00-03', '2031-04-01 00:00-03', 'dia');
begin
  if (r->>'faturamento')::numeric <> 1650 then raise exception 'FALHOU faturamento: %', r->>'faturamento'; end if;
  if (r->>'custo')::numeric <> 500 then raise exception 'FALHOU custo: %', r->>'custo'; end if;
  if (r->>'saidas')::int <> 3 or (r->>'entregues')::int <> 2 then raise exception 'FALHOU saídas: % / %', r->>'saidas', r->>'entregues'; end if;
end $$;
select 'v101: todos os cenários passaram' as resultado;
rollback;
