-- Cenários do supabase/v83.sql (aviso de contas a pagar só de segunda a sexta).
\set ON_ERROR_STOP 1
create or replace function pg_temp.confere(ok boolean, nome text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'FALHOU: %', nome; end if; raise notice 'OK: %', nome; end $$;
create temp table h as select (now() at time zone 'America/Sao_Paulo')::date d;

-- 1) dia útil: segunda a sexta sim, sábado e domingo não (13/12/2026 é domingo)
select pg_temp.confere(public.contas_aviso_dia_util('2026-12-11'), 'sexta 11/12 é dia de aviso');
select pg_temp.confere(not public.contas_aviso_dia_util('2026-12-12'), 'sábado 12/12 não tem aviso');
select pg_temp.confere(not public.contas_aviso_dia_util('2026-12-13'), 'domingo 13/12 não tem aviso');
select pg_temp.confere(public.contas_aviso_dia_util('2026-12-14'), 'segunda 14/12 volta o aviso');
select pg_temp.confere(public.contas_aviso_dia_util('2026-12-10'), 'quinta é dia de aviso');

-- 2) agendamentos: mesmos horários, só segunda a sexta
select pg_temp.confere((select count(*) from cron.job where jobname like 'dtcar-contas-aviso-%') = 2
  and (select schedule from cron.job where jobname = 'dtcar-contas-aviso-09h') = '0 12 * * 1-5'
  and (select schedule from cron.job where jobname = 'dtcar-contas-aviso-16h') = '0 19 * * 1-5',
  'agendamentos 9h e 16h só de segunda a sexta (rodar o v83 duas vezes não duplica)');

-- 3) conta vencida hoje: em dia útil o aviso sai; no fim de semana não sai nada
insert into public.contas (descricao, favorecido, valor, vencimento) select 'Vencida', 'Teste', 100, d - 1 from h;
select pg_temp.confere(
  case when public.contas_aviso_dia_util((select d from h))
       then public.contas_aviso_enviar('manha') is not null
       else public.contas_aviso_enviar('manha') is null and not exists (select 1 from public.zap_teste) end,
  'hoje (' || to_char((select d from h), 'Dy') || '): ' || case when public.contas_aviso_dia_util((select d from h)) then 'sai' else 'não sai' end);

-- 4) teste manual forçado continua funcionando em qualquer dia
delete from public.contas_avisos;
select pg_temp.confere(public.contas_aviso_enviar('manha', true) is not null, 'forçado pelo administrador sai em qualquer dia');

-- 5) permissões: não-admin continua recusado
set teste.uid = '00000000-0000-0000-0000-00000000000b'; set teste.admin = '0';
do $$ begin perform public.contas_aviso_enviar('manha'); raise exception 'FALHOU: não-admin enviou'; exception when others then
  if sqlerrm like 'FALHOU%' then raise; end if; raise notice 'OK: não-admin recusado (%)', sqlerrm; end $$;
reset teste.uid; reset teste.admin;
