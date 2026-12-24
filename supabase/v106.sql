-- DTCar Gestão — v106 (24/12/2026, pedido do Danilo): vigia na nuvem. O PC do Jarvis (vigia de pessoas da câmera da oficina)
-- manda um sinal de vida a cada minuto. Se o sinal parar, ou se o PC disser que a câmera está sem imagem, durante a noite de vigia
-- (20:30 às 06:30, todos os dias) ou com a vigia ligada por comando, o sistema avisa o Danilo pelo WhatsApp da oficina, na hora
-- (fora do horário comercial também), mesmo com a oficina sem luz ou sem internet. Um aviso por problema (lembrete a cada hora, no máximo 3)
-- e um "voltou" quando o sinal volta. Reaproveita o caminho dos alertas do WhatsApp (whatsapp_conexao.alerta_telefone, whatsapp_fila);
-- a diferença é só fora_horario = true, que o alerta comum não usa. Nada de conta nova nem custo. Idempotente.

create table if not exists public.vigia_camera_pulso (
  origem    text primary key check (origem in ('pc')),
  visto_em  timestamptz not null default now(),
  info      jsonb not null default '{}'::jsonb,   -- {manual: bool, vigiando: text, camera_ok: bool, camera_sem_s: int}
  alerta    jsonb                                 -- aviso aberto: {tipo, desde, fila_id, avisado_em, avisos}
);
alter table public.vigia_camera_pulso enable row level security;
revoke all on public.vigia_camera_pulso from anon, authenticated;
grant select, insert, update on public.vigia_camera_pulso to service_role;

-- chamada pela função jarvis-consulta (chave de servidor), uma vez por minuto
create or replace function public.vigia_camera_pulso_gravar(p_origem text, p_info jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_origem is distinct from 'pc' then raise exception 'origem inválida'; end if;
  insert into public.vigia_camera_pulso (origem, visto_em, info) values ('pc', now(), coalesce(p_info, '{}'::jsonb))
  on conflict (origem) do update set visto_em = now(), info = excluded.info;
  return jsonb_build_object('ok', true);
end $$;

-- noite de vigia automática: 20:30 às 06:30 (Brasília), todos os dias (sábado e domingo iguais à semana)
create or replace function public.vigia_camera_noite(p_agora timestamptz default now()) returns boolean
language sql stable set search_path = public as $$
  select (p_agora at time zone 'America/Sao_Paulo')::time >= time '20:30' or (p_agora at time zone 'America/Sao_Paulo')::time < time '06:30'
$$;

-- aviso urgente na fila do WhatsApp da oficina para o telefone de alertas do Danilo (sai também fora do horário comercial)
-- p_arquivo (opcional): um PDF já guardado na pasta whatsapp-envio ({path, nome, tipo, bytes, origem}); sai logo depois do texto (v34).
-- O destino é SEMPRE o telefone de alertas do Danilo: nenhum parâmetro escolhe número.
create or replace function public.vigia_camera_alerta_na_fila(p_texto text, p_arquivo jsonb default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_tel text; v_id bigint; v_arq jsonb := case when jsonb_typeof(p_arquivo) = 'object' then p_arquivo end;
begin
  select alerta_telefone into v_tel from public.whatsapp_conexao where id = 1;
  if coalesce(v_tel, '') = '' then return null; end if;
  if v_arq is not null and not public.whatsapp_arquivo_valido(v_arq) then v_arq := null; end if;   -- arquivo inválido: o texto sai sozinho
  insert into public.whatsapp_fila (telefone, texto, cliente_nome, origem, pedido_por, fora_horario, arquivo)
  values (v_tel, left(p_texto, 1000), 'Alerta do sistema', 'sistema', 'alerta da vigia da câmera', true, v_arq)
  returning id into v_id;
  return v_id;
end $$;

-- conferência a cada 2 minutos (pg_cron). Devolve o estado para teste e para o registro.
create or replace function public.vigia_camera_vigiar() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  p public.vigia_camera_pulso; v_deve boolean; v_parou boolean; v_cam boolean; v_tipo text; v_texto text; v_id bigint;
  v_desde timestamptz; v_av jsonb;
begin
  select * into p from public.vigia_camera_pulso where origem = 'pc' for update;
  if p.origem is null then return jsonb_build_object('estado', 'nunca_ligado'); end if;   -- sem sinal algum ainda: a vigia não está em uso
  v_deve := public.vigia_camera_noite() or coalesce((p.info ->> 'manual')::boolean, false);
  v_parou := p.visto_em < now() - interval '6 minutes';
  v_cam := not v_parou and coalesce((p.info ->> 'camera_ok')::boolean, true) = false and coalesce((p.info ->> 'camera_sem_s')::int, 0) >= 300;
  if v_deve and (v_parou or v_cam) then
    v_tipo := case when v_parou then 'pc' else 'camera' end;
    if p.alerta is null then
      v_desde := case when v_parou then p.visto_em else now() - make_interval(secs => coalesce((p.info ->> 'camera_sem_s')::int, 0)) end;
      v_texto := case when v_parou
        then '⚠️ A VIGIA DA OFICINA PAROU: o PC do Jarvis está sem sinal desde ' || to_char(v_desde at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')
             || '. Nada está sendo vigiado. Confira se o PC está ligado, na tomada e com internet.'
        else '⚠️ A CÂMERA DA OFICINA está sem imagem desde ' || to_char(v_desde at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')
             || '. A vigia não enxerga nada. Confira a energia e o Wi-Fi da câmera.' end;
      v_id := public.vigia_camera_alerta_na_fila(v_texto);
      update public.vigia_camera_pulso set alerta = jsonb_build_object('tipo', v_tipo, 'desde', v_desde, 'fila_id', v_id, 'avisado_em', now(), 'avisos', 1) where origem = 'pc';
      return jsonb_build_object('estado', 'avisou', 'tipo', v_tipo, 'fila_id', v_id);
    end if;
    v_av := p.alerta;
    if (v_av ->> 'avisado_em')::timestamptz < now() - interval '1 hour' and coalesce((v_av ->> 'avisos')::int, 1) < 3 then   -- lembrete, no máximo 3 avisos por problema
      v_id := public.vigia_camera_alerta_na_fila('⚠️ Ainda sem a vigia da oficina (' || case when v_tipo = 'pc' then 'PC sem sinal' else 'câmera sem imagem' end
                                                 || ' desde ' || to_char((v_av ->> 'desde')::timestamptz at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI') || ').');
      update public.vigia_camera_pulso set alerta = v_av || jsonb_build_object('avisado_em', now(), 'avisos', coalesce((v_av ->> 'avisos')::int, 1) + 1) where origem = 'pc';
      return jsonb_build_object('estado', 'lembrou', 'fila_id', v_id);
    end if;
    return jsonb_build_object('estado', 'problema_aberto');
  end if;
  if p.alerta is not null and not v_parou and not v_cam then   -- o sinal voltou: cancela o aviso que ainda não saiu, ou diz que voltou
    update public.whatsapp_fila set status = 'cancelada', erro = 'A vigia voltou antes de o aviso sair.'
     where id = nullif(p.alerta ->> 'fila_id', '')::bigint and status = 'pendente';
    if not found and nullif(p.alerta ->> 'fila_id', '') is not null then
      perform public.vigia_camera_alerta_na_fila('✅ A vigia da oficina voltou a funcionar.');
    end if;
    update public.vigia_camera_pulso set alerta = null where origem = 'pc';
    return jsonb_build_object('estado', 'voltou');
  end if;
  if p.alerta is not null and not v_deve then   -- o problema passou do horário de vigia (amanhecer): fecha sem barulho
    update public.vigia_camera_pulso set alerta = null where origem = 'pc';
  end if;
  return jsonb_build_object('estado', 'ok', 'deve_vigiar', v_deve);
end $$;

revoke all on function public.vigia_camera_pulso_gravar(text, jsonb) from public, anon, authenticated;
revoke all on function public.vigia_camera_alerta_na_fila(text, jsonb) from public, anon, authenticated;
revoke all on function public.vigia_camera_vigiar() from public, anon, authenticated;
grant execute on function public.vigia_camera_pulso_gravar(text, jsonb) to service_role;
grant execute on function public.vigia_camera_alerta_na_fila(text, jsonb) to service_role;
grant execute on function public.vigia_camera_vigiar() to service_role;
grant execute on function public.vigia_camera_noite(timestamptz) to service_role;

create extension if not exists pg_cron;
do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'dtcar-vigia-camera';
end $$;
select cron.schedule('dtcar-vigia-camera', '*/2 * * * *', $cron$ select public.vigia_camera_vigiar() $cron$);

notify pgrst, 'reload schema';
