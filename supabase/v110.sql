-- NOTA (29/12/2026): este arquivo foi renumerado de v108 para v110, porque o main já usou o v107 para a comissão. O SQL JÁ RODOU no banco de produção
-- com o nome antigo (v108): NÃO rode de novo. Quem monta banco do zero deve rodá-lo normalmente, na ordem dos números.
-- DTCar Gestão — v110 (28/12/2026, pedido do Danilo): alarme do S20 pela nuvem, com o PC desligado.
-- Quem vigia (A15, PC) grava o alarme aqui (junto com o que já faz); o app do S20 consulta pela função jarvis-consulta provando a chave DELE
-- (HMAC com o sha256 da chave do aparelho; nada de chave de servidor no app). SÓ CRIA COISA NOVA. Idempotente. O sha256 do aparelho NÃO vai neste arquivo
-- (é segredo): entra pelo SQL Editor numa linha só (ver o comentário no fim).

create table if not exists public.vigia_camera_alarme (
  id        bigserial primary key,
  camera    text not null check (camera ~ '^[a-z0-9_]{1,30}$'),
  texto     text not null,
  criado_em timestamptz not null default now(),
  visto_em  timestamptz
);
create index if not exists vigia_camera_alarme_aberto on public.vigia_camera_alarme (criado_em) where visto_em is null;
alter table public.vigia_camera_alarme enable row level security;
revoke all on public.vigia_camera_alarme from anon, authenticated;
grant select, insert, update on public.vigia_camera_alarme to service_role;
grant usage, select on sequence public.vigia_camera_alarme_id_seq to service_role;

create table if not exists public.vigia_camera_aparelho (
  aparelho      text primary key check (aparelho ~ '^[A-Za-z0-9._-]{1,30}$'),   -- Build.MODEL do celular (S20 FE = SM-G781B)
  chave_sha256  text not null check (chave_sha256 ~ '^[0-9a-f]{64}$')            -- sha256 da chave do aparelho (cadastro de aparelhos do PC)
);
alter table public.vigia_camera_aparelho enable row level security;
revoke all on public.vigia_camera_aparelho from anon, authenticated;
grant select, insert, update on public.vigia_camera_aparelho to service_role;

-- quem vigia grava o alarme de pessoa (chamada pela função jarvis-consulta com a chave de servidor); devolve o id
create or replace function public.vigia_camera_alarme_gravar(p_camera text, p_texto text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if p_camera is null or p_camera !~ '^[a-z0-9_]{1,30}$' then raise exception 'camera inválida'; end if;
  insert into public.vigia_camera_alarme (camera, texto) values (p_camera, left(coalesce(p_texto, ''), 200)) returning id into v_id;
  delete from public.vigia_camera_alarme where criado_em < now() - interval '2 days';
  return v_id;
end $$;
revoke all on function public.vigia_camera_alarme_gravar(text, text) from public, anon, authenticated;
grant execute on function public.vigia_camera_alarme_gravar(text, text) to service_role;

-- o que o app do S20 precisa: alarmes dos últimos 15 minutos ainda não vistos + se a vigia está armada (sinal de vida de até 3 min com vigiando <> 'nao')
create or replace function public.vigia_camera_alarme_pendentes() returns jsonb
language sql security definer set search_path = public as $$
  select jsonb_build_object(
    'armada', coalesce((select visto_em > now() - interval '3 minutes' and coalesce(info ->> 'vigiando', 'nao') not in ('', 'nao')
                          from public.vigia_camera_pulso limit 1), false),
    'alarmes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'camera', camera, 'texto', texto) order by id)
                           from public.vigia_camera_alarme where visto_em is null and criado_em > now() - interval '15 minutes'), '[]'::jsonb))
$$;
revoke all on function public.vigia_camera_alarme_pendentes() from public, anon, authenticated;
grant execute on function public.vigia_camera_alarme_pendentes() to service_role;

create or replace function public.vigia_camera_alarme_visto(p_id bigint) returns void
language sql security definer set search_path = public as $$
  update public.vigia_camera_alarme set visto_em = now() where id = p_id and visto_em is null;
$$;
revoke all on function public.vigia_camera_alarme_visto(bigint) from public, anon, authenticated;
grant execute on function public.vigia_camera_alarme_visto(bigint) to service_role;

-- Cadastro do S20 (UMA vez, no SQL Editor; o valor é o "hash" do aparelho s20fe em memoria/aparelhos.json do PC; não colar em chat nem em arquivo):
--   insert into public.vigia_camera_aparelho (aparelho, chave_sha256) values ('SM-G781B', '<sha256 de 64 caracteres>')
--   on conflict (aparelho) do update set chave_sha256 = excluded.chave_sha256;
