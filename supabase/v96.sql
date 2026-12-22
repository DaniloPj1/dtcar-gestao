-- =====================================================================
-- v96 — LINHA PESSOAL: ENVIO a grupo em que só o Danilo está (pedido dele em 22/12/2026, para o Jarvis)
-- =====================================================================
-- Só ENVIO. O robô da linha pessoal continua sem ler nem responder grupo (a mensagem de grupo segue descartada no motor).
-- Como funciona (tudo em tabelas NOVAS; nenhuma função nem tabela da oficina ou da linha pessoal existente é alterada):
--   1) o motor 1.6 lê no WhatsApp os grupos do número e manda ao banco SÓ os que têm um único participante, o próprio número;
--   2) o administrador libera cada grupo (whatsapp_pessoal_grupo_liberar) — nada é liberado sozinho;
--   3) whatsapp_pessoal_enviar_grupo (administrador, ou o Jarvis com o "sim" do Danilo) põe o texto na fila do grupo;
--   4) o motor pega a fila, lê os participantes de novo no WhatsApp e SÓ envia se continuar sendo só o número da linha.
-- Freio: no máximo 20 na fila e 60 por hora. Desfazer: drop das duas tabelas e das funções whatsapp_pessoal_*grupo* (nada mais depende delas).
-- Seguro rodar mais de uma vez.
-- =====================================================================

create table if not exists public.whatsapp_pessoal_grupos (
  jid text primary key,
  nome text not null default '',
  ids jsonb not null default '[]'::jsonb,        -- ids crus dos participantes (o motor compara na hora do envio)
  numeros jsonb not null default '[]'::jsonb,
  liberado boolean not null default false,        -- só o administrador liga
  liberado_em timestamptz,
  atualizado_em timestamptz not null default now()
);
create table if not exists public.whatsapp_pessoal_grupo_fila (
  id bigserial primary key,
  jid text not null,
  texto text not null,
  situacao text not null default 'pendente' check (situacao in ('pendente', 'enviando', 'enviada', 'erro', 'cancelada')),
  erro text not null default '',
  msg_id text,
  tentativas int not null default 0,
  criado_em timestamptz not null default now(),
  enviada_em timestamptz
);
alter table public.whatsapp_pessoal_grupos enable row level security;
alter table public.whatsapp_pessoal_grupo_fila enable row level security;   -- sem política: só as funções abaixo (security definer) mexem
revoke all on public.whatsapp_pessoal_grupos, public.whatsapp_pessoal_grupo_fila from public, anon, authenticated;
revoke all on sequence public.whatsapp_pessoal_grupo_fila_id_seq from public, anon, authenticated;

create or replace function public.whatsapp_pessoal_tem_grupos() returns boolean
language sql immutable as $$ select true $$;
grant execute on function public.whatsapp_pessoal_tem_grupos() to anon, authenticated;

-- O motor publica a lista dos grupos "só eu". O que não vier na lista some (e perde a liberação); grupo que mudou de
-- participantes perde a liberação também. Revalida aqui: um participante, e é o número da linha.
create or replace function public.whatsapp_pessoal_motor_grupos(p_chave text, p_id text, p_lista jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare g jsonb; v_meu text; v_n int := 0; v_jids text[] := '{}';
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  if not exists (select 1 from public.whatsapp_pessoal_conexao where id = 1 and dono_id = p_id and dono_ate > now()) then
    raise exception 'O motor não está com a linha pessoal.' using errcode = '55000';
  end if;
  select public.whatsapp_chave_tel(numero) into v_meu from public.whatsapp_pessoal_conexao where id = 1;
  if coalesce(v_meu, '') = '' then return 0; end if;
  for g in select * from jsonb_array_elements(coalesce(p_lista, '[]'::jsonb)) loop
    continue when coalesce(g ->> 'jid', '') !~ '@g\.us$';
    continue when jsonb_array_length(coalesce(g -> 'numeros', '[]'::jsonb)) <> 1 or jsonb_array_length(coalesce(g -> 'ids', '[]'::jsonb)) <> 1;
    continue when public.whatsapp_chave_tel(g -> 'numeros' ->> 0) is distinct from v_meu;
    insert into public.whatsapp_pessoal_grupos (jid, nome, ids, numeros, atualizado_em)
    values (g ->> 'jid', left(coalesce(g ->> 'nome', ''), 80), g -> 'ids', g -> 'numeros', now())
    on conflict (jid) do update
      set nome = excluded.nome, atualizado_em = now(),
          liberado = public.whatsapp_pessoal_grupos.liberado and public.whatsapp_pessoal_grupos.ids = excluded.ids,
          ids = excluded.ids, numeros = excluded.numeros;
    v_jids := v_jids || (g ->> 'jid'); v_n := v_n + 1;
  end loop;
  delete from public.whatsapp_pessoal_grupos where not (jid = any (v_jids));
  return v_n;
end $$;

create or replace function public.whatsapp_pessoal_grupos_listar() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('jid', jid, 'nome', nome, 'liberado', liberado, 'participantes', jsonb_array_length(ids),
                                                       'visto_em', atualizado_em) order by nome) from public.whatsapp_pessoal_grupos), '[]'::jsonb);
end $$;

create or replace function public.whatsapp_pessoal_grupo_liberar(p_jid text, p_liberar boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só o administrador libera grupo.' using errcode = '42501'; end if;
  update public.whatsapp_pessoal_grupos set liberado = coalesce(p_liberar, false),
         liberado_em = case when coalesce(p_liberar, false) then now() end where jid = p_jid;
  if not found then raise exception 'Grupo não encontrado (só aparecem grupos em que você é o único participante).' using errcode = '22023'; end if;
  return jsonb_build_object('jid', p_jid, 'liberado', coalesce(p_liberar, false));
end $$;

create or replace function public.whatsapp_pessoal_enviar_grupo(p_jid text, p_texto text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_txt text := btrim(coalesce(p_texto, '')); v_id bigint;
begin
  if not public.e_admin() then raise exception 'Só o administrador envia pela linha pessoal.' using errcode = '42501'; end if;
  if length(v_txt) = 0 then raise exception 'Escreva a mensagem.' using errcode = '22023'; end if;
  if length(v_txt) > 1200 then raise exception 'A mensagem passa de 1200 letras.' using errcode = '22023'; end if;
  if not exists (select 1 from public.whatsapp_pessoal_grupos where jid = p_jid and liberado) then
    raise exception 'Grupo não liberado para envio.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('wp_enviar_grupo:' || p_jid));
  select id into v_id from public.whatsapp_pessoal_grupo_fila
   where jid = p_jid and texto = v_txt and criado_em > now() - interval '20 seconds' and situacao in ('pendente', 'enviando', 'enviada')
   order by id desc limit 1;
  if v_id is not null then return jsonb_build_object('id', v_id, 'repetida', true); end if;
  if (select count(*) from public.whatsapp_pessoal_grupo_fila where situacao in ('pendente', 'enviando')) >= 20
     or (select count(*) from public.whatsapp_pessoal_grupo_fila where criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Muitas mensagens em pouco tempo. Espere o robô enviar as que estão na fila.' using errcode = '22023'; end if;
  insert into public.whatsapp_pessoal_grupo_fila (jid, texto) values (p_jid, v_txt) returning id into v_id;
  return jsonb_build_object('id', v_id, 'repetida', false);
end $$;

-- Situação das últimas mensagens de grupo (o Jarvis confere se saiu)
create or replace function public.whatsapp_pessoal_grupo_fila_ver(p_limite int default 5) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.e_admin() then raise exception 'Só o administrador vê a linha pessoal.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(x) from (select f.id, g.nome as grupo, f.situacao, f.erro, left(f.texto, 120) as texto, f.criado_em, f.enviada_em
      from public.whatsapp_pessoal_grupo_fila f left join public.whatsapp_pessoal_grupos g on g.jid = f.jid
      order by f.id desc limit least(greatest(coalesce(p_limite, 5), 1), 20)) x), '[]'::jsonb);
end $$;

create or replace function public.whatsapp_pessoal_motor_grupo_proxima(p_chave text, p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v record; g record;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  if not exists (select 1 from public.whatsapp_pessoal_conexao where id = 1 and dono_id = p_id and dono_ate > now()) then
    raise exception 'O motor não está com a linha pessoal.' using errcode = '55000';
  end if;
  update public.whatsapp_pessoal_grupo_fila set situacao = 'erro', erro = 'o motor parou no meio do envio'
   where situacao = 'enviando' and criado_em < now() - interval '5 minutes';
  -- o que esperou mais de 10 minutos não sai horas depois
  update public.whatsapp_pessoal_grupo_fila set situacao = 'cancelada', erro = 'esperou mais de 10 minutos'
   where situacao = 'pendente' and criado_em < now() - interval '10 minutes';
  if exists (select 1 from public.whatsapp_pessoal_grupo_fila where situacao = 'enviando') then
    return jsonb_build_object('tem', false, 'motivo', 'uma mensagem já está saindo');
  end if;
  select * into v from public.whatsapp_pessoal_grupo_fila where situacao = 'pendente' order by id limit 1 for update skip locked;
  if not found then return jsonb_build_object('tem', false); end if;
  select * into g from public.whatsapp_pessoal_grupos where jid = v.jid and liberado;
  if not found then
    update public.whatsapp_pessoal_grupo_fila set situacao = 'cancelada', erro = 'o grupo não está mais liberado' where id = v.id;
    return jsonb_build_object('tem', false, 'motivo', 'cancelada: o grupo não está mais liberado');
  end if;
  update public.whatsapp_pessoal_grupo_fila set situacao = 'enviando', tentativas = tentativas + 1 where id = v.id;
  return jsonb_build_object('tem', true, 'id', v.id, 'jid', v.jid, 'texto', v.texto, 'ids', g.ids, 'numeros', g.numeros);
end $$;

create or replace function public.whatsapp_pessoal_motor_grupo_resultado(
  p_chave text, p_id text, p_fila bigint, p_ok boolean, p_msg_id text default null, p_erro text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  update public.whatsapp_pessoal_grupo_fila
     set situacao = case when p_ok then 'enviada' else 'erro' end, enviada_em = case when p_ok then now() end,
         msg_id = nullif(p_msg_id, ''), erro = left(coalesce(p_erro, ''), 300)
   where id = p_fila and situacao = 'enviando';
end $$;

revoke all on function public.whatsapp_pessoal_motor_grupos(text, text, jsonb), public.whatsapp_pessoal_grupos_listar(),
  public.whatsapp_pessoal_grupo_liberar(text, boolean), public.whatsapp_pessoal_enviar_grupo(text, text),
  public.whatsapp_pessoal_grupo_fila_ver(int), public.whatsapp_pessoal_motor_grupo_proxima(text, text),
  public.whatsapp_pessoal_motor_grupo_resultado(text, text, bigint, boolean, text, text) from public, anon, authenticated;
grant execute on function public.whatsapp_pessoal_grupos_listar(), public.whatsapp_pessoal_grupo_liberar(text, boolean),
  public.whatsapp_pessoal_enviar_grupo(text, text), public.whatsapp_pessoal_grupo_fila_ver(int) to authenticated;
-- o motor entra com a chave publicável (anon) + a chave do motor, conferida dentro de cada função
grant execute on function public.whatsapp_pessoal_motor_grupos(text, text, jsonb), public.whatsapp_pessoal_motor_grupo_proxima(text, text),
  public.whatsapp_pessoal_motor_grupo_resultado(text, text, bigint, boolean, text, text) to anon, authenticated;
