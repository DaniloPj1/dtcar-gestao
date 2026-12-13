-- DTCar Gestão — v84 (13/12/2026, pedido do Danilo): FIM DE SEMANA SEM MENSAGEM DO ROBÔ PARA ELE, RESPOSTA AUTOMÁTICA AO CLIENTE E RESUMO NA SEGUNDA.
-- O que o Danilo pediu (e escolheu na entrevista de 13/12/2026):
--  1) Sábado e domingo o robô da oficina não manda NENHUMA mensagem para o número dele (avisos de cliente que respondeu, resumos,
--     alertas do sistema). As mensagens de cliente continuam sendo gravadas e aparecem na tela do sistema.
--  2) De segunda a sexta o robô só manda para ele no horário de serviço: 7h às 11h e 13h às 18h (pausa do almoço fora). O que nasce
--     fora desse horário espera a próxima abertura (liberar_em), sem perder nada; o que nasce no fim de semana é cancelado e vira o resumo.
--  3) Segunda às 7h chega UM resumo com as mensagens de cliente do fim de semana e a contagem dos avisos do sistema.
--  4) Cliente que escrever no sábado ou no domingo recebe UMA resposta automática por fim de semana com o horário de funcionamento.
--     Nasce DESLIGADA (cfg fds_resposta = false): só liga depois de o Danilo aprovar o texto (regra: nada a cliente sem a prévia dele).
-- Tudo configurável em whatsapp_conexao.avisos (jsonb), sem novo SQL: so_expediente, expediente, fds_sem_aviso, fds_resposta, fds_texto, fds_horario, fds_max.
-- Não mexe em: whatsapp_pegar_proxima, o motor do tablet, as mensagens que o Danilo pede ao Claude (whatsapp_enviar), nem nos grupos.
-- Tabelas novas (log operacional, como whatsapp_avisos): fora do backup, do banco do PC e da restauração; preservadas pelo espelho.
-- Antes e depois da virada do período de transição o comportamento é o mesmo. Idempotente.

-- 1) Padrões. Só acrescenta chaves; o que o Danilo gravou em whatsapp_conexao.avisos continua valendo por cima.
create or replace function public.whatsapp_avisos_cfg() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'ligado', true, 'vigia_horas', 48, 'juntar_s', 45, 'ia', true,
    'fora_horario', true, 'silencio_inicio', '22:00', 'silencio_fim', '07:00',
    'so_expediente', true,
    'expediente', jsonb_build_object('dias', jsonb_build_array(1, 2, 3, 4, 5),
                                     'faixas', jsonb_build_array(jsonb_build_array('07:00', '11:00'), jsonb_build_array('13:00', '18:00'))),
    'fds_sem_aviso', true,
    'fds_resposta', false, 'fds_max', 60, 'fds_horario', 'das 7h às 11h e das 13h às 18h',
    'propaganda', jsonb_build_array('promoção', 'promocao', 'oferta', 'divulgação', 'divulgacao', 'anúncio', 'anuncio', 'patrocin',
                                    'marketing', 'clique aqui', 'imperdível', 'imperdivel', 'cupom', 'black friday', 'sorteio',
                                    'seguidores', 'impulsion', 'tráfego pago', 'trafego pago', 'parceria', 'catálogo', 'catalogo'))
    || coalesce((select avisos from public.whatsapp_conexao where id = 1), '{}'::jsonb)
$$;

-- 2) Relógio e calendário. whatsapp_agora() é o relógio de verdade; só o teste troca (set dtcar.agora), ninguém do site consegue.
create or replace function public.whatsapp_agora() returns timestamptz language sql stable set search_path = public as $$
  select coalesce(nullif(current_setting('dtcar.agora', true), '')::timestamptz, now())
$$;

create or replace function public.whatsapp_fim_de_semana(p_quando timestamptz default null) returns boolean
language sql stable set search_path = public as $$
  select extract(isodow from (coalesce(p_quando, public.whatsapp_agora()) at time zone 'America/Sao_Paulo')) in (6, 7)
$$;

-- Dentro do horário de serviço do Danilo (dias e faixas do cfg.expediente; feriado não é considerado).
create or replace function public.whatsapp_no_expediente(p_cfg jsonb, p_quando timestamptz default null) returns boolean
language sql stable set search_path = public as $$
  select extract(isodow from l)::int = any (select jsonb_array_elements_text(coalesce(p_cfg -> 'expediente' -> 'dias', '[1,2,3,4,5]'::jsonb))::int)
     and exists (select 1 from jsonb_array_elements(coalesce(p_cfg -> 'expediente' -> 'faixas', '[["07:00","11:00"],["13:00","18:00"]]'::jsonb)) f
                  where l::time >= (f ->> 0)::time and l::time < (f ->> 1)::time)
    from (select coalesce(p_quando, public.whatsapp_agora()) at time zone 'America/Sao_Paulo' l) x
$$;

-- Próxima abertura do horário de serviço depois de p_quando (null se o cfg não tiver nenhuma).
create or replace function public.whatsapp_proxima_janela(p_cfg jsonb, p_quando timestamptz default null) returns timestamptz
language sql stable set search_path = public as $$
  select min(ts) from (
    select ((d::date + (f ->> 0)::time) at time zone 'America/Sao_Paulo') ts
      from (select coalesce(p_quando, public.whatsapp_agora()) q) a,
           generate_series((a.q at time zone 'America/Sao_Paulo')::date, (a.q at time zone 'America/Sao_Paulo')::date + 8, interval '1 day') d,
           jsonb_array_elements(coalesce(p_cfg -> 'expediente' -> 'faixas', '[["07:00","11:00"],["13:00","18:00"]]'::jsonb)) f
     where extract(isodow from d)::int = any (select jsonb_array_elements_text(coalesce(p_cfg -> 'expediente' -> 'dias', '[1,2,3,4,5]'::jsonb))::int)
       and ((d::date + (f ->> 0)::time) at time zone 'America/Sao_Paulo') > a.q
  ) z
$$;

-- 3) Aviso ao Danilo: no fim de semana é cancelado (entra no resumo de segunda); fora do horário de serviço espera a próxima abertura.
create or replace function public.whatsapp_interno(p_texto text, p_esperar_s integer default 0) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_tel text; v_id bigint; v_cfg jsonb := public.whatsapp_avisos_cfg(); v_agora timestamptz := public.whatsapp_agora();
        v_fds boolean; v_lib timestamptz;
begin
  select alerta_telefone into v_tel from public.whatsapp_conexao where id = 1;
  if coalesce(v_tel, '') = '' then return null; end if;
  v_fds := coalesce((v_cfg ->> 'fds_sem_aviso')::boolean, true) and public.whatsapp_fim_de_semana(v_agora);
  v_lib := case when coalesce(p_esperar_s, 0) > 0 then v_agora + make_interval(secs => p_esperar_s) end;
  if not v_fds and coalesce((v_cfg ->> 'so_expediente')::boolean, false) and not public.whatsapp_no_expediente(v_cfg, v_agora) then
    v_lib := greatest(coalesce(v_lib, v_agora), coalesce(public.whatsapp_proxima_janela(v_cfg, v_agora), v_agora));
  end if;
  insert into public.whatsapp_fila (telefone, texto, cliente_nome, origem, pedido_por, interno, fora_horario, liberar_em, status, erro)
  values (v_tel, left(btrim(p_texto), 2000), 'Danilo (aviso do sistema)', 'sistema', 'aviso automático do WhatsApp', true,
          coalesce((v_cfg ->> 'fora_horario')::boolean, true) and not public.whatsapp_no_silencio(v_cfg),
          v_lib, case when v_fds then 'cancelada' else 'pendente' end,
          case when v_fds then 'Fim de semana: sem aviso ao Danilo (entra no resumo de segunda).' end)
  returning id into v_id;
  return v_id;
end $$;

-- 4) "Fila parada" (v32): mensagem que espera a abertura do horário de serviço não é fila parada; conta a partir do liberar_em.
create or replace function public.whatsapp_vigiar() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.whatsapp_conexao; v_vinc boolean; v_motor_vez boolean; v_novos jsonb := '{}'::jsonb; v_ant jsonb; k text;
  v_paradas int; v_fila_id bigint; v_no boolean; v_pode_sair boolean; v_acordar boolean := false; v_ult timestamptz;
  v_motivo text := '';
begin
  select * into c from public.whatsapp_conexao where id = 1 for update;
  if c.id is null then return jsonb_build_object('acordar', false); end if;
  v_ant := coalesce(c.alertas, '{}'::jsonb);
  select exists (select 1 from public.whatsapp_sessao where chave = 'creds'
                  and (valor -> 'me' ->> 'id' is not null or coalesce((valor ->> 'registered')::boolean, false))) into v_vinc;
  v_motor_vez := coalesce(c.dono = 'android' and c.dono_ate > now(), false);  -- v39: dono_ate nulo = vez solta
  v_no := public.whatsapp_no_horario(c.regras);

  -- motor do Android/tablet sem sinal (só se já existe chave do motor: senão o motor não está em uso)
  if c.motor_hash is not null and c.motor_visto is not null and c.motor_visto < now() - interval '15 minutes' and v_vinc then
    v_novos := v_novos || jsonb_build_object('motor', jsonb_build_object(
      'texto', 'O motor do WhatsApp no tablet está sem sinal desde ' || to_char(c.motor_visto at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI')
               || '. As mensagens seguem pelo Supabase, com alguns minutos de atraso. Confira se o tablet está ligado, na tomada e com Wi-Fi.',
      'desde', c.motor_visto));
  end if;
  -- celular desvinculou o sistema (havia número vinculado antes ou já houve conversa)
  if not v_vinc and c.situacao <> 'pareando' and (c.motor_hash is not null or exists (select 1 from public.whatsapp_mensagens limit 1)) then
    v_novos := v_novos || jsonb_build_object('desvinculado', jsonb_build_object(
      'texto', 'O WhatsApp da oficina está desvinculado do sistema: nada é enviado nem recebido. Vincule de novo pelo QR Code em Sistema › WhatsApp.',
      'desde', coalesce(v_ant -> 'desvinculado' -> 'desde', to_jsonb(now()))));
  end if;
  -- conexão com problema há mais de 15 min
  if v_vinc and c.situacao = 'erro' and c.atualizado_em < now() - interval '15 minutes' then
    v_novos := v_novos || jsonb_build_object('erro', jsonb_build_object(
      'texto', 'O WhatsApp da oficina está com problema de conexão: ' || coalesce(nullif(c.detalhe, ''), 'sem detalhe') || ' Confira em Sistema › WhatsApp.',
      'desde', c.atualizado_em));
  end if;
  -- resposta automática de fim de semana que não saiu em 3 h perdeu o sentido ("hoje fechada"): cancela
  update public.whatsapp_fila set status = 'cancelada', erro = 'Resposta automática de fim de semana vencida.'
   where status = 'pendente' and pedido_por = 'resposta automática de fim de semana' and criado_em < now() - interval '3 hours';
  -- fila parada: mensagem que já podia ter saído está pendente há mais de 30 min (v84: conta a partir do liberar_em, quando houver)
  select count(*) into v_paradas from public.whatsapp_fila
   where status = 'pendente' and (v_no or fora_horario)
     and greatest(criado_em, coalesce(liberar_em, criado_em)) < now() - interval '30 minutes';
  if v_paradas > 0 and v_vinc then
    v_novos := v_novos || jsonb_build_object('fila', jsonb_build_object(
      'texto', v_paradas || ' mensagem(ns) parada(s) na fila do WhatsApp há mais de 30 minutos. Confira em Sistema › WhatsApp.',
      'desde', coalesce(v_ant -> 'fila' -> 'desde', to_jsonb(now()))));
  end if;

  -- aviso pelo WhatsApp: só para "motor" (é o caso em que o WhatsApp ainda funciona, pela reserva)
  if v_novos ? 'motor' then
    if v_ant ? 'motor' then
      v_novos := jsonb_set(v_novos, '{motor,fila_id}', coalesce(v_ant -> 'motor' -> 'fila_id', 'null'::jsonb));
      v_novos := jsonb_set(v_novos, '{motor,avisado_em}', coalesce(v_ant -> 'motor' -> 'avisado_em', 'null'::jsonb));
    else
      v_fila_id := public.whatsapp_alerta_na_fila('⚠️ DTCar Gestão: ' || (v_novos -> 'motor' ->> 'texto'));
      v_novos := jsonb_set(v_novos, '{motor,fila_id}', to_jsonb(v_fila_id));
      v_novos := jsonb_set(v_novos, '{motor,avisado_em}', to_jsonb(now()));
    end if;
  elsif v_ant ? 'motor' then
    -- o motor voltou: se o aviso ainda não saiu, cancela; se saiu, avisa que voltou
    update public.whatsapp_fila set status = 'cancelada', erro = 'O motor voltou antes de o aviso sair.'
     where id = nullif(v_ant -> 'motor' ->> 'fila_id', '')::bigint and status = 'pendente';
    if not found and nullif(v_ant -> 'motor' ->> 'fila_id', '') is not null then
      perform public.whatsapp_alerta_na_fila('✅ DTCar Gestão: o motor do WhatsApp no tablet voltou a funcionar.');
    end if;
  end if;
  -- mantém o "desde" original de cada alerta que continua aberto
  for k in select jsonb_object_keys(v_novos) loop
    if v_ant ? k and k <> 'motor' then v_novos := jsonb_set(v_novos, array[k, 'desde'], v_ant -> k -> 'desde'); end if;
  end loop;

  -- sem o motor: acorda a função zap para enviar a fila / buscar as recebidas
  if v_vinc and not v_motor_vez and coalesce(c.situacao, '') <> 'pareando' and not coalesce(c.dono = 'supabase' and c.dono_ate > now(), false) then
    v_pode_sair := exists (select 1 from public.whatsapp_fila where status = 'pendente' and (v_no or fora_horario)
                            and (liberar_em is null or liberar_em <= now()))
                   and (c.proximo_envio is null or c.proximo_envio < now() + interval '4 minutes');
    v_ult := nullif(c.ultimo_teste ->> 'em', '')::timestamptz;
    if v_pode_sair then v_acordar := true; v_motivo := 'fila';
    elsif v_no and (v_ult is null or v_ult < now() - interval '15 minutes') then v_acordar := true; v_motivo := 'buscar recebidas';
    end if;
  end if;

  update public.whatsapp_conexao set alertas = v_novos, vigiado_em = now() where id = 1;
  return jsonb_build_object('acordar', v_acordar, 'motivo', v_motivo, 'alertas', v_novos);
end $$;

-- 5) Respostas automáticas de fim de semana: uma por contato por fim de semana (a chave é o sábado).
create table if not exists public.whatsapp_fds_respostas (
  chave text not null, sabado date not null, fila_id bigint, criado_em timestamptz not null default now(),
  primary key (chave, sabado));
create table if not exists public.whatsapp_fds_resumos (
  sabado date primary key, fila_id bigint, mensagens int not null default 0, criado_em timestamptz not null default now());
alter table public.whatsapp_fds_respostas enable row level security;
alter table public.whatsapp_fds_resumos enable row level security;
revoke all on public.whatsapp_fds_respostas, public.whatsapp_fds_resumos from public, anon, authenticated;

-- Devolve o motivo (texto) de ter ou não respondido; nunca falha para quem chama.
create or replace function public.whatsapp_fds_responder(m public.whatsapp_mensagens) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_cfg jsonb := public.whatsapp_avisos_cfg(); k text; v_dia date; v_sab date; v_id bigint; v_hora int; v_saud text; v_texto text; v_nome text;
begin
  if not coalesce((v_cfg ->> 'fds_resposta')::boolean, false) then return 'desligada'; end if;
  if m.de_mim or not public.whatsapp_fim_de_semana(m.em) or not public.whatsapp_fim_de_semana(public.whatsapp_agora()) then return 'fora do fim de semana'; end if;
  if m.em < public.whatsapp_agora() - interval '2 hours' then return 'antiga'; end if;
  k := public.whatsapp_chave_tel(m.telefone);
  if k = '' or length(regexp_replace(coalesce(m.telefone, ''), '\D', '', 'g')) < 10 then return 'sem número'; end if;
  if coalesce(m.jid, '') like '%@g.us' then return 'grupo'; end if;
  if coalesce(public.whatsapp_e_alerta(m.telefone), false) then return 'número de alerta'; end if;
  if exists (select 1 from public.whatsapp_optout o where o.telefone = k) then return 'PARAR'; end if;
  if public.whatsapp_e_propaganda(m.texto, v_cfg) then return 'propaganda'; end if;
  -- fornecedor e números que o Danilo listou em avisos.fds_ignorar (sócio, mecânicos) não recebem a resposta
  if coalesce(public.whatsapp_contato(m.telefone) ->> 'fornecedor', '') <> '' then return 'fornecedor'; end if;
  if exists (select 1 from jsonb_array_elements_text(coalesce(v_cfg -> 'fds_ignorar', '[]'::jsonb)) n where public.whatsapp_chave_tel(n) = k) then return 'ignorado'; end if;
  v_dia := (m.em at time zone 'America/Sao_Paulo')::date;
  v_sab := v_dia - case when extract(isodow from v_dia) = 7 then 1 else 0 end;
  if (select count(*) from public.whatsapp_fds_respostas where sabado = v_sab) >= coalesce((v_cfg ->> 'fds_max')::int, 60) then return 'limite do fim de semana'; end if;
  insert into public.whatsapp_fds_respostas (chave, sabado) values (k, v_sab) on conflict do nothing;
  if not found then return 'já respondida neste fim de semana'; end if;
  v_hora := extract(hour from (public.whatsapp_agora() at time zone 'America/Sao_Paulo'))::int;
  v_saud := case when v_hora < 12 then 'Bom dia' when v_hora < 18 then 'Boa tarde' else 'Boa noite' end;
  v_texto := coalesce(nullif(v_cfg ->> 'fds_texto', ''),
    E'🕗 *Horário de atendimento*\n\n{saudacao}! Recebemos a sua mensagem.\n\nHoje a oficina está fechada. Nosso horário de funcionamento:\n'
    || E'• Segunda a sexta: {horario}\n• Sábado e domingo: fechado\n\nResponderemos no próximo dia útil.\n\nDTCar Centro Automotivo\n*Mensagem gerada pelo sistema Gestão DTCar*');
  v_texto := replace(replace(v_texto, '{saudacao}', v_saud), '{horario}', coalesce(nullif(v_cfg ->> 'fds_horario', ''), 'das 7h às 11h e das 13h às 18h'));
  v_nome := coalesce(public.whatsapp_contato(m.telefone) ->> 'nome', '');
  insert into public.whatsapp_fila (telefone, texto, cliente_nome, origem, pedido_por, fora_horario, interno)
  values (m.telefone, left(v_texto, 2000), v_nome, 'sistema', 'resposta automática de fim de semana', true, false)
  returning id into v_id;
  update public.whatsapp_fds_respostas set fila_id = v_id where chave = k and sabado = v_sab;
  return 'respondida';
end $$;
revoke all on function public.whatsapp_fds_responder(public.whatsapp_mensagens) from public, anon, authenticated;

-- 6) Tratamento da mensagem recebida (v36): igual ao de produção, com a resposta automática de fim de semana logo antes do comando do Danilo.
create or replace function public.whatsapp_avisos_tratar(p_id bigint) returns text
language plpgsql security definer set search_path = public as $$
declare
  m public.whatsapp_mensagens; v_cfg jsonb := public.whatsapp_avisos_cfg(); v_alerta text; k text; c jsonb;
  a public.whatsapp_avisos; v_fila public.whatsapp_fila; v_linha text; v_texto text; v_res text;
begin
  select * into m from public.whatsapp_mensagens where id = p_id for update;
  if m.id is null or m.aviso is not null then return coalesce(m.aviso, 'sem mensagem'); end if;
  select alerta_telefone into v_alerta from public.whatsapp_conexao where id = 1;
  k := public.whatsapp_chave_tel(m.telefone);

  -- a oficina mandou: abre/renova a vigia (menos para o próprio Danilo)
  if m.de_mim then
    if k <> '' and length(regexp_replace(m.telefone, '\D', '', 'g')) >= 10
       and not coalesce(public.whatsapp_e_alerta(m.telefone), false)
       and not (coalesce(m.texto, '') like '%Horário de atendimento%' and exists (select 1 from public.whatsapp_fds_respostas r where r.chave = k and r.criado_em > m.em - interval '1 day')) then
      insert into public.whatsapp_vigias (chave, telefone, desde, ate)
      values (k, m.telefone, m.em, m.em + make_interval(hours => coalesce((v_cfg ->> 'vigia_horas')::int, 48)))
      on conflict (chave) do update set telefone = excluded.telefone,
        desde = case when public.whatsapp_vigias.ate < now() then excluded.desde else public.whatsapp_vigias.desde end,
        ate = greatest(public.whatsapp_vigias.ate, excluded.ate);
    end if;
    update public.whatsapp_mensagens set aviso = 'oficina' where id = m.id;
    return 'oficina';
  end if;

  if not coalesce((v_cfg ->> 'ligado')::boolean, true) then
    update public.whatsapp_mensagens set aviso = 'desligado' where id = m.id; return 'desligado';
  end if;
  if coalesce(v_alerta, '') = '' then
    update public.whatsapp_mensagens set aviso = 'sem_numero' where id = m.id; return 'sem_numero';
  end if;
  -- mensagem antiga (motor voltou depois de muito tempo, histórico do celular vinculado de novo): não avisa nem resume
  if m.em < public.whatsapp_agora() - interval '6 hours' then
    update public.whatsapp_mensagens set aviso = 'antiga' where id = m.id; return 'antiga';
  end if;
  -- áudio: espera a transcrição (até 3 minutos)
  if m.tipo = 'audio' and m.transcricao is null and m.midia_erro is null and m.gravada_em > now() - interval '3 minutes' then
    return 'esperando transcrição';
  end if;

  -- v84: sábado e domingo, o cliente recebe uma resposta automática com o horário (desligada até o Danilo aprovar o texto).
  -- Erro aqui nunca pode impedir o aviso da mensagem.
  begin
    perform public.whatsapp_fds_responder(m);
  exception when others then
    raise warning 'whatsapp_fds_responder: %', sqlerrm;
  end;

  -- mensagem do próprio Danilo para a oficina: é uma ordem (número inteiro igual ao de alerta)
  if public.whatsapp_e_alerta(m.telefone) then
    v_res := public.whatsapp_comando(m);
    update public.whatsapp_mensagens set aviso = 'comando', lida = true where id = m.id;
    return 'comando: ' || v_res;
  end if;

  c := public.whatsapp_contato(m.telefone);
  if coalesce(c ->> 'nome', '') = '' and coalesce(m.nome, '') <> '' then c := c || jsonb_build_object('nome', m.nome); end if;  -- nome do perfil
  if k <> '' and (exists (select 1 from public.whatsapp_vigias v where v.chave = k and v.ate > now())
                  or coalesce((c ->> 'tem_os')::boolean, false)) then
    v_linha := '› ' || left(btrim(coalesce(nullif(m.texto, ''), '[' || m.tipo || ']')), 600);
    -- aviso do mesmo cliente que ainda não saiu: junta
    select av.* into a from public.whatsapp_avisos av join public.whatsapp_fila f on f.id = av.fila_id
     where av.tipo = 'aviso' and av.chave = k and f.status = 'pendente' order by av.id desc limit 1 for update of av;
    if a.id is not null then
      select * into v_fila from public.whatsapp_fila where id = a.fila_id for update;
      if v_fila.status = 'pendente' and length(v_fila.texto) + length(v_linha) < 1990 then
        update public.whatsapp_fila
           set texto = regexp_replace(texto, E'\n\n_Responda em cima[^\n]*$', '') || E'\n' || v_linha
                       || E'\n\n_Responda em cima desta mensagem para eu preparar a resposta._'
         where id = v_fila.id;
        update public.whatsapp_avisos set mensagens = mensagens || m.id, atualizado_em = now() where id = a.id;
        update public.whatsapp_mensagens set aviso = 'aviso', aviso_id = a.id where id = m.id;
        return 'aviso (juntado)';
      end if;
    end if;
    v_texto := '🔔 ' || public.whatsapp_contato_rotulo(c, m.telefone) || ' respondeu:' || E'\n' || v_linha
               || E'\n\n_Responda em cima desta mensagem para eu preparar a resposta._';
    insert into public.whatsapp_avisos (tipo, chave, telefone, cliente_id, cliente_nome, mensagens, situacao)
    values ('aviso', k, m.telefone, (c ->> 'cliente_id')::uuid, coalesce(c ->> 'nome', nullif(m.nome, ''), ''), array[m.id], 'avisado')
    returning * into a;
    update public.whatsapp_avisos set fila_id = public.whatsapp_interno(v_texto, coalesce((v_cfg ->> 'juntar_s')::int, 45)) where id = a.id;
    update public.whatsapp_mensagens set aviso = 'aviso', aviso_id = a.id where id = m.id;
    return 'aviso';
  end if;

  update public.whatsapp_mensagens set aviso = 'resumo' where id = m.id;
  return 'resumo';
end $$;

-- 7) Resumo de segunda: as mensagens de cliente desde o sábado 0h + os avisos do sistema que ficaram sem mandar.
create or replace function public.whatsapp_resumo_segunda(p_forcar boolean default false) returns bigint
language plpgsql volatile security definer set search_path = public as $$
declare
  v_cfg jsonb := public.whatsapp_avisos_cfg(); v_agora timestamptz := public.whatsapp_agora();
  v_dia date := (v_agora at time zone 'America/Sao_Paulo')::date;
  v_sab date := v_dia - ((extract(dow from v_dia)::int + 1) % 7);
  v_desde timestamptz := v_sab::timestamp at time zone 'America/Sao_Paulo';
  r record; c jsonb; g text; v_linha text; v_grupos jsonb := '{}'::jsonb; v_cont jsonb := '{}'::jsonb; v_ord text[]; i int;
  v_ids bigint[] := '{}'; v_prop int := 0; v_n int := 0; v_sist int := 0; v_sis text; v_txt text; v_id bigint;
begin
  if auth.uid() is not null and not public.e_admin() then raise exception 'Só o administrador'; end if;
  if not p_forcar and public.whatsapp_fim_de_semana(v_agora) then return null; end if;  -- o resumo é de segunda
  perform pg_advisory_xact_lock(hashtext('whatsapp_resumo_segunda'));
  if not p_forcar and exists (select 1 from public.whatsapp_fds_resumos where sabado = v_sab) then return null; end if;
  for r in select coalesce(nullif(public.whatsapp_chave_tel(m.telefone), ''), m.jid) chave, max(m.telefone) telefone, max(m.nome) nome,
                  count(*) qtd, array_agg(m.id) ids, (array_agg(m.texto order by m.em desc))[1] ultimo,
                  bool_and(public.whatsapp_e_propaganda(m.texto, v_cfg)) propaganda, min(m.em) primeira
             from public.whatsapp_mensagens m
            where not m.de_mim and m.em >= v_desde and m.em <= v_agora and coalesce(m.jid, '') not like '%@g.us'
              and length(regexp_replace(coalesce(m.telefone, ''), '\D', '', 'g')) >= 10
              and not coalesce(public.whatsapp_e_alerta(m.telefone), false)
            group by 1 order by min(m.em) loop
    v_ids := v_ids || r.ids;
    c := public.whatsapp_contato(r.telefone);
    g := case when c ->> 'os_aberta' is not null then '1|*Clientes com O.S. aberta*'
              when c ->> 'cliente_id' is not null or coalesce((c ->> 'tem_os')::boolean, false) then '2|*Clientes cadastrados*'
              when coalesce((c ->> 'conversa_antes')::boolean, false) then '3|*Contatos com conversa anterior*'
              when c ->> 'fornecedor' is not null then '4|*Fornecedores*'
              else '5|*Números desconhecidos*' end;
    if r.propaganda and left(g, 1) in ('3', '4', '5') then v_prop := v_prop + r.qtd; continue; end if;
    v_linha := '• ' || coalesce(nullif(c ->> 'nome', ''), nullif(r.nome, ''), case when r.telefone <> '' then '+' || r.telefone else 'número oculto' end)
               || case when coalesce(c ->> 'veiculo', '') <> '' then ' (' || (c ->> 'veiculo') || ')' else '' end
               || ' — ' || r.qtd || ' msg: "' || left(regexp_replace(btrim(coalesce(r.ultimo, '')), '\s+', ' ', 'g'), 70)
               || case when length(btrim(coalesce(r.ultimo, ''))) > 70 then '…' else '' end || '"';
    v_cont := jsonb_set(v_cont, array[g], to_jsonb(coalesce((v_cont ->> g)::int, 0) + 1));
    if coalesce((v_cont ->> g)::int, 0) <= 10 then
      v_grupos := jsonb_set(v_grupos, array[g], coalesce(v_grupos -> g, '[]'::jsonb) || to_jsonb(v_linha));
    end if;
    v_n := v_n + 1;
  end loop;
  -- avisos do sistema que o fim de semana segurou (não conta os de cliente nem os resumos, que já estão acima)
  select count(*), string_agg('• ' || left(regexp_replace(btrim(x.texto), '\s+', ' ', 'g'), 90), E'\n' order by x.id) filter (where x.rn <= 5)
    into v_sist, v_sis
    from (select f.id, f.texto, row_number() over (order by f.id) rn from public.whatsapp_fila f
           where f.interno and f.status = 'cancelada' and f.erro like 'Fim de semana%' and f.criado_em >= v_desde
             and not exists (select 1 from public.whatsapp_avisos a where a.fila_id = f.id)) x;
  if v_n = 0 and v_sist = 0 and v_prop = 0 then return null; end if;
  v_txt := '📬 *Fim de semana — mensagens de clientes* (sáb ' || to_char(v_sab, 'DD/MM') || ' a hoje)';
  if v_n = 0 then v_txt := v_txt || E'\n_Nenhum cliente escreveu._'; end if;
  select array_agg(x order by x) into v_ord from jsonb_object_keys(v_grupos) x;
  if v_ord is not null then
    for i in 1 .. array_length(v_ord, 1) loop
      v_txt := v_txt || E'\n\n' || split_part(v_ord[i], '|', 2) || E'\n'
               || (select string_agg(l, E'\n') from jsonb_array_elements_text(v_grupos -> v_ord[i]) l)
               || case when (v_cont ->> v_ord[i])::int > 10 then E'\n• … e mais ' || ((v_cont ->> v_ord[i])::int - 10) || ' contato(s)' else '' end;
    end loop;
  end if;
  if v_prop > 0 then v_txt := v_txt || E'\n\n_Propaganda: ' || v_prop || ' mensagem(ns) ignorada(s)._'; end if;
  if v_sist > 0 then
    v_txt := v_txt || E'\n\n⚙️ *Avisos do sistema que ficaram sem mandar* — ' || v_sist || E'\n' || v_sis
             || case when v_sist > 5 then E'\n• … e mais ' || (v_sist - 5) else '' end;
  end if;
  if length(v_txt) > 1990 then v_txt := left(v_txt, 1950) || E'\n… (cortado: veja Sistema › WhatsApp)'; end if;
  v_id := public.whatsapp_interno(v_txt);
  if v_id is null or (select status from public.whatsapp_fila where id = v_id) <> 'pendente' then return null; end if;
  -- quem já está neste resumo não entra de novo no resumo comum das 8h
  update public.whatsapp_mensagens set resumida_em = now() where id = any (v_ids) and aviso = 'resumo' and resumida_em is null;
  insert into public.whatsapp_fds_resumos (sabado, fila_id, mensagens) values (v_sab, v_id, v_n)
  on conflict (sabado) do update set fila_id = excluded.fila_id, mensagens = excluded.mensagens, criado_em = now();
  return v_id;
end $$;
revoke all on function public.whatsapp_resumo_segunda(boolean) from public, anon;
grant execute on function public.whatsapp_resumo_segunda(boolean) to authenticated;

revoke all on function public.whatsapp_agora(), public.whatsapp_fim_de_semana(timestamptz), public.whatsapp_no_expediente(jsonb, timestamptz), public.whatsapp_proxima_janela(jsonb, timestamptz) from public, anon;
grant execute on function public.whatsapp_agora(), public.whatsapp_fim_de_semana(timestamptz), public.whatsapp_no_expediente(jsonb, timestamptz), public.whatsapp_proxima_janela(jsonb, timestamptz) to authenticated, service_role;

-- 8) Agendamento: segunda às 7h de Brasília (10h UTC).
do $$ begin
  perform cron.unschedule(jobname) from cron.job where jobname in ('dtcar-zap-resumo-segunda', 'dtcar-zap-resumo-segunda-reforco');
end $$;
select cron.schedule('dtcar-zap-resumo-segunda', '0 10 * * 1', $cron$ select public.whatsapp_resumo_segunda() $cron$);
select cron.schedule('dtcar-zap-resumo-segunda-reforco', '0 11 * * 1', $cron$ select public.whatsapp_resumo_segunda() $cron$);  -- segunda chance (trava por sábado evita duplicar)
