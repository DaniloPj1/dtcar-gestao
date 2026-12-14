-- v68 (01/12/2026): O SISTEMA PASSA A LER O GRUPO "ORÇAMENTOS E SERVIÇOS" (parte 1 de 2).
--
-- Pedido do Danilo em 01/12/2026: criou no WhatsApp da oficina o grupo "Orçamentos e serviços", só com ele e o sócio, e quer
-- que o sistema leia o que escrevem ali (agendamento de placa, contato de cliente) para depois interpretar. Esta parte só
-- GUARDA as mensagens do grupo escolhido, por 30 dias. A interpretação (agendar, cadastrar, resumo no número dele) é a parte 2.
--
-- Regras que não mudam (v65): grupo só vale se estiver escolhido em Sistema › WhatsApp (cfg.zapGrupos.<apelido>) e os
-- participantes forem só os números autorizados (o dele e o do sócio). O motor do tablet só manda ao banco mensagem de
-- grupo ESCOLHIDO; aqui o banco confere de novo e descarta o resto, sem guardar.
--
-- Mensagem de grupo continua FORA de whatsapp_mensagens (essa é a conversa de cliente, com avisos e resumo); vai para a
-- tabela própria abaixo, que só o administrador lê. Fora do backup, do banco do PC e da restauração (log operacional, 30 dias)
-- e PRESERVADA pelo espelho do sistema antigo (não existe no OS Oficina). Antes e depois da virada do período de transição
-- o comportamento é o mesmo. Idempotente.

create table if not exists public.whatsapp_grupo_mensagens (
  id bigserial primary key,
  msg_id text not null unique,
  grupo_jid text not null,
  grupo_apelido text not null,
  remetente_tel text not null default '',
  remetente_nome text not null default '',
  de_mim boolean not null default false,
  texto text not null default '',
  tipo text not null default 'texto',
  em timestamptz not null default now(),
  responde_a text,
  criado_em timestamptz not null default now()
);
comment on table public.whatsapp_grupo_mensagens is 'Mensagens dos grupos do WhatsApp escolhidos em Sistema › WhatsApp (v68). Guardadas por 30 dias; só o administrador lê.';
create index if not exists whatsapp_grupo_mensagens_ap_em on public.whatsapp_grupo_mensagens (grupo_apelido, em desc);
create index if not exists whatsapp_grupo_mensagens_em on public.whatsapp_grupo_mensagens (em);

alter table public.whatsapp_grupo_mensagens enable row level security;
drop policy if exists whatsapp_grupo_mensagens_ler on public.whatsapp_grupo_mensagens;
create policy whatsapp_grupo_mensagens_ler on public.whatsapp_grupo_mensagens for select to authenticated using (public.e_admin());
revoke all on public.whatsapp_grupo_mensagens from public, anon, authenticated;
grant select on public.whatsapp_grupo_mensagens to authenticated;
grant all on public.whatsapp_grupo_mensagens to service_role;
grant usage, select on sequence public.whatsapp_grupo_mensagens_id_seq to service_role;

-- ---------------------------------------------------------------------
-- Quais grupos o motor deve ouvir: os JIDs dos grupos escolhidos na tela (com o apelido).
-- O motor não lê a tabela config; pede por aqui, com a chave do motor.
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_motor_grupos_ler(p_chave text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare cfg jsonb; v jsonb;
begin
  perform public.whatsapp_motor_conferir(p_chave);
  select dados -> 'zapGrupos' into cfg from public.config where id = 1;
  if cfg is null or jsonb_typeof(cfg) <> 'object' then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(jsonb_build_object('apelido', x.key, 'jid', x.value ->> 'jid')), '[]'::jsonb) into v
    from jsonb_each(cfg) x
   where x.key <> 'numeros' and jsonb_typeof(x.value) = 'object' and coalesce(x.value ->> 'jid', '') ~ '^[0-9][0-9-]{4,}@g\.us$';
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Guardar as mensagens (só de grupo escolhido; qualquer outra é descartada). Devolve quantas entraram.
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_guardar_grupo_mensagens(p_msgs jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare m jsonb; g jsonb; n int := 0; k int;
begin
  for m in select * from jsonb_array_elements(coalesce(p_msgs, '[]'::jsonb)) loop
    if coalesce(m ->> 'msg_id', '') = '' or coalesce(m ->> 'grupo_jid', '') = '' then continue; end if;
    g := public.whatsapp_grupo_por_jid(m ->> 'grupo_jid');
    if g is null then continue; end if;   -- grupo que não foi escolhido na tela: não guarda nada
    insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, remetente_tel, remetente_nome, de_mim, texto, tipo, em, responde_a)
    values (m ->> 'msg_id', m ->> 'grupo_jid', g ->> 'apelido', regexp_replace(coalesce(m ->> 'remetente_tel', ''), '\D', '', 'g'),
            left(coalesce(m ->> 'remetente_nome', ''), 80), coalesce((m ->> 'de_mim')::boolean, false), left(coalesce(m ->> 'texto', ''), 4000),
            coalesce(nullif(m ->> 'tipo', ''), 'texto'), coalesce((m ->> 'em')::timestamptz, now()), nullif(left(coalesce(m ->> 'responde_a', ''), 200), ''))
    on conflict (msg_id) do nothing;
    get diagnostics k = row_count; n := n + k;
  end loop;
  return n;
end $$;

create or replace function public.whatsapp_motor_grupo_mensagens(p_chave text, p_id text, p_msgs jsonb) returns int
language plpgsql security definer set search_path = public as $$
begin
  perform public.whatsapp_motor_conferir(p_chave);
  return public.whatsapp_guardar_grupo_mensagens(p_msgs);
end $$;

-- ---------------------------------------------------------------------
-- Limpeza: 30 dias (todo dia às 03h de Brasília = 06h UTC)
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_grupo_limpar() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.whatsapp_grupo_mensagens where em < now() - interval '30 days';
  get diagnostics n = row_count;
  return n;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('dtcar-zap-grupo-limpar') where exists (select 1 from cron.job where jobname = 'dtcar-zap-grupo-limpar');
    perform cron.schedule('dtcar-zap-grupo-limpar', '0 6 * * *', $cron$ select public.whatsapp_grupo_limpar(); $cron$);
  end if;
exception when others then
  raise notice 'pg_cron não configurado: a limpeza das mensagens de grupo fica para a próxima.';
end $$;

-- ---------------------------------------------------------------------
-- Permissões: o motor chama com a chave publicável + a chave do motor (conferida dentro); o resto é interno
-- ---------------------------------------------------------------------
revoke all on function public.whatsapp_motor_grupos_ler(text) from public, authenticated;
revoke all on function public.whatsapp_motor_grupo_mensagens(text, text, jsonb) from public, authenticated;
grant execute on function public.whatsapp_motor_grupos_ler(text) to anon, service_role;
grant execute on function public.whatsapp_motor_grupo_mensagens(text, text, jsonb) to anon, service_role;
revoke all on function public.whatsapp_guardar_grupo_mensagens(jsonb) from public, anon, authenticated;
grant execute on function public.whatsapp_guardar_grupo_mensagens(jsonb) to service_role;
revoke all on function public.whatsapp_grupo_limpar() from public, anon, authenticated;
grant execute on function public.whatsapp_grupo_limpar() to service_role;

notify pgrst, 'reload schema';
