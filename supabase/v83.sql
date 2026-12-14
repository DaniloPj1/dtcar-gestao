-- DTCar Gestão — v83 (13/12/2026, pedido do Danilo): O AVISO DE CONTAS A PAGAR NÃO SAI NO SÁBADO NEM NO DOMINGO.
-- Antes (v45): o robô da oficina mandava o aviso das 9h e das 16h todos os dias, inclusive no fim de semana.
-- Agora: só de segunda a sexta, nos mesmos horários de trabalho (9h e 16h de Brasília, fora da pausa do almoço das 11h às 13h).
-- O que NÃO muda: o texto, a regra de "amanhã" (na sexta o aviso das 9h já inclui o que vence até segunda, então nada
-- do fim de semana fica sem aviso; na segunda de manhã as vencidas no fim de semana aparecem em "Vencidas"),
-- o silêncio das 22h às 7h, o selo no menu e as outras mensagens do robô (resumo, avisos de resposta etc.).
-- Sem tabela nova: nada muda em backup, banco do PC, exclusões nem espelho. Idempotente (pode rodar duas vezes).
-- Antes e depois da virada do período de transição o comportamento é o mesmo.

-- Dia útil para o aviso: segunda a sexta (feriado continua não sendo considerado, como no v45).
create or replace function public.contas_aviso_dia_util(p_dia date) returns boolean
language sql immutable set search_path = public as $$
  select extract(isodow from p_dia) not in (6, 7)
$$;

-- Mesma função do v45, com uma trava a mais: no sábado e no domingo não sai nada.
-- p_forcar = true (teste manual feito pelo administrador no banco) continua valendo em qualquer dia.
create or replace function public.contas_aviso_enviar(p_turno text, p_forcar boolean default false) returns bigint
language plpgsql volatile security definer set search_path = public as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_txt text; v_id bigint; v_n int;
begin
  -- pelo site só o administrador; o agendamento (pg_cron) roda sem login
  if auth.uid() is not null and not public.e_admin() then raise exception 'Só o administrador'; end if;
  if p_turno not in ('manha', 'tarde') then raise exception 'Turno inválido: %', p_turno; end if;
  -- fim de semana: nada de aviso (pedido do Danilo, 13/12/2026)
  if not p_forcar and not public.contas_aviso_dia_util(v_hoje) then return null; end if;
  -- uma chamada por turno de cada vez (agendamento + teste manual ao mesmo tempo não mandam duas mensagens)
  perform pg_advisory_xact_lock(hashtext('dtcar-contas-aviso-' || p_turno));
  if not p_forcar and exists (select 1 from public.contas_avisos where dia = v_hoje and turno = p_turno) then return null; end if;
  v_txt := public.contas_aviso_texto(p_turno);
  if v_txt is null then return null; end if;
  v_id := public.whatsapp_interno(v_txt);
  -- sem número de alerta (ou WhatsApp desligado): nada entrou na fila; não marca o turno, para sair quando configurar
  if v_id is null then return null; end if;
  select count(*) into v_n from public.contas
   where status = 'aberta' and vencimento <= case when p_turno = 'manha' then public.contas_aviso_ate(v_hoje) else v_hoje end;
  insert into public.contas_avisos (dia, turno, fila_id, contas, texto) values (v_hoje, p_turno, v_id, v_n, v_txt)
  on conflict (dia, turno) do update set fila_id = excluded.fila_id, contas = excluded.contas, texto = excluded.texto, criado_em = now();
  return v_id;
end $$;

revoke all on function public.contas_aviso_dia_util(date) from public, anon;
revoke all on function public.contas_aviso_enviar(text, boolean) from public, anon;
grant execute on function public.contas_aviso_dia_util(date) to authenticated;
grant execute on function public.contas_aviso_enviar(text, boolean) to authenticated;

-- Agendamentos: os mesmos horários (9h = 12:00 UTC e 16h = 19:00 UTC), agora só de segunda a sexta (1-5).
-- Como o horário em UTC cai no mesmo dia da semana de Brasília, o 1-5 vale para os dois.
do $$ begin
  perform cron.unschedule(jobname) from cron.job where jobname in ('dtcar-contas-aviso-09h', 'dtcar-contas-aviso-16h');
end $$;
select cron.schedule('dtcar-contas-aviso-09h', '0 12 * * 1-5', $cron$ select public.contas_aviso_enviar('manha') $cron$);
select cron.schedule('dtcar-contas-aviso-16h', '0 19 * * 1-5', $cron$ select public.contas_aviso_enviar('tarde') $cron$);
