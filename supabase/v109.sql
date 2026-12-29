-- NOTA (29/12/2026): este arquivo foi renumerado de v107 para v109, porque o main já usou o v107 para a comissão. O SQL JÁ RODOU no banco de produção
-- com o nome antigo (v107): NÃO rode de novo. Quem monta banco do zero deve rodá-lo normalmente, na ordem dos números.
-- DTCar Gestão — v109 (28/12/2026, pedido do Danilo): vigia das câmeras em mais de um aparelho (servidor secundário).
-- A vigia pode rodar no A15 (aparelho principal), no PC e, como reserva sem detector, no tablet. Só UM vigia de cada vez (quem tem a "vez"):
-- evita alarme e WhatsApp repetidos. Mesma ideia do revezamento do WhatsApp (whatsapp_pegar_vez): a vez dura 90 s e é renovada a cada 30 s;
-- se o dono some, o próximo assume sozinho; menor número de prioridade vence (A15 = 1, PC = 2, tablet = 3) e retoma a vez quando volta.
-- SÓ CRIA COISA NOVA (uma tabela e duas funções); não muda nada que já existe. Idempotente.

create table if not exists public.vigia_camera_vez (
  id          int primary key default 1 check (id = 1),
  dono_id     text,
  dono        text,
  prioridade  int not null default 99,
  ate         timestamptz not null default now(),
  desde       timestamptz,
  anterior    text,
  trocou_em   timestamptz
);
alter table public.vigia_camera_vez enable row level security;
revoke all on public.vigia_camera_vez from anon, authenticated;
grant select, insert, update on public.vigia_camera_vez to service_role;

-- chamada pela função jarvis-consulta (chave de servidor). Devolve {vez, mudou, dono, anterior}.
create or replace function public.vigia_camera_vez_pegar(p_id text, p_nome text, p_prio int, p_seg int default 90) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v public.vigia_camera_vez; v_mudou boolean;
begin
  if coalesce(p_id, '') = '' or length(p_id) > 40 then raise exception 'id inválido'; end if;
  if p_prio is null or p_prio < 1 or p_prio > 99 then raise exception 'prioridade inválida'; end if;
  insert into public.vigia_camera_vez (id) values (1) on conflict (id) do nothing;
  select * into v from public.vigia_camera_vez where id = 1 for update;
  if v.dono_id is null or v.ate <= now() or v.dono_id = p_id or p_prio < v.prioridade then
    v_mudou := v.dono_id is distinct from p_id;
    update public.vigia_camera_vez set dono_id = p_id, dono = left(coalesce(p_nome, p_id), 40), prioridade = p_prio,
           ate = now() + make_interval(secs => greatest(30, least(300, coalesce(p_seg, 90)))),
           desde = case when v_mudou then now() else desde end,
           anterior = case when v_mudou then v.dono else anterior end,
           trocou_em = case when v_mudou then now() else trocou_em end
     where id = 1;
    return jsonb_build_object('vez', true, 'mudou', v_mudou, 'dono', left(coalesce(p_nome, p_id), 40),
                              'anterior', case when v_mudou then v.dono end, 'anterior_ate', case when v_mudou then v.ate end);
  end if;
  return jsonb_build_object('vez', false, 'mudou', false, 'dono', v.dono, 'ate', v.ate);
end $$;
revoke all on function public.vigia_camera_vez_pegar(text, text, int, int) from public, anon, authenticated;
grant execute on function public.vigia_camera_vez_pegar(text, text, int, int) to service_role;

-- quem para de propósito (desligando) solta a vez para o próximo assumir sem esperar os 90 s
create or replace function public.vigia_camera_vez_soltar(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.vigia_camera_vez set ate = now() where id = 1 and dono_id = p_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.vigia_camera_vez_soltar(text) from public, anon, authenticated;
grant execute on function public.vigia_camera_vez_soltar(text) to service_role;
