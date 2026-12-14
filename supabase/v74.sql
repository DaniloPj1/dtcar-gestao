-- =====================================================================
-- DTCar Gestão — v74 (03/12/2026): LIGAÇÃO NÃO ATENDIDA na linha pessoal do WhatsApp.
--
-- Pedido do Danilo: "eu quero esse assistente principalmente para responder quando eu não estou no horário de
-- trabalho... ou uma ligação pelo zap que eu não atendi." As escolhas dele (03/12/2026):
--   - PERDIDA (tocou e ninguém atendeu): responde na hora, em QUALQUER horário — só o silêncio da madrugada segura.
--   - RECUSADA (ele apertou recusar): espera N minutos (padrão 2) e, se ele NÃO falou com a pessoa nesse meio tempo
--     (mensagem ou reação dele), responde do mesmo jeito. Se ele falou, o banco cancela na hora do envio.
--   - Texto próprio de ligação, editável na tela (cfg.zapPessoal.ligacao.texto; vazio = o padrão abaixo).
-- Tudo configurável na tela (cfg.zapPessoal.ligacao: responder, so_fora_horario, recusada, recusada_min, texto),
-- sem SQL para mudar depois. Os filtros de sempre valem: só contato de grupo marcado para LER e RESPONDER, PARAR,
-- uma resposta por contato a cada espera_resposta_h (12 h, compartilhada com as mensagens), teto do dia.
--
-- O motor (pessoal.js 1.1) manda a ligação como um registro em whatsapp_pessoal_mensagens com tipo
-- 'ligacao' (perdida) ou 'ligacao_recusada', msg_id "lig_<id da chamada>" e texto "[ligação perdida]"/"[ligação
-- recusada]"; a reação que o Danilo dá numa mensagem vira tipo 'reacao' (de_mim), só para o cancelamento enxergar.
-- Mesmo desenho do v72: o motor filtra no tablet e o banco confere e decide. REGRA COM CÓPIA EM JS
-- (decidirLigacao em js/zappessoal.js): mudou uma, mude a outra.
--
-- Nenhuma tabela nova. Idempotente. Precisa do v72 (o v73 é independente, mas rode na ordem).
-- =====================================================================

-- a fila ganha a origem 'ligacao' (para o cancelamento da recusada saber quem conferir na hora do envio)
alter table public.whatsapp_pessoal_fila drop constraint if exists whatsapp_pessoal_fila_origem_check;
alter table public.whatsapp_pessoal_fila add constraint whatsapp_pessoal_fila_origem_check
  check (origem in ('auto', 'danilo', 'ligacao'));

-- ---------------------------------------------------------------------
-- A decisão da ligação (cópia em JS: decidirLigacao)
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_decidir_ligacao(p_tel text, p_em timestamptz, p_recusada boolean, p_cfg jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); l jsonb; g jsonb; v_espera int; v_texto text;
        v_hoje int; v_ultima timestamptz; v_dele timestamptz;
begin
  l := coalesce(c -> 'ligacao', '{}'::jsonb);
  if not coalesce((c ->> 'ligado')::boolean, false) then return jsonb_build_object('responder', false, 'motivo', 'robô desligado'); end if;
  if not coalesce((c ->> 'responder')::boolean, false) then return jsonb_build_object('responder', false, 'motivo', 'resposta automática desligada'); end if;
  if not coalesce((l ->> 'responder')::boolean, true) then return jsonb_build_object('responder', false, 'motivo', 'resposta a ligação desligada'); end if;
  if public.whatsapp_pessoal_excluido(p_tel) then return jsonb_build_object('responder', false, 'motivo', 'número do sistema'); end if;
  if exists (select 1 from public.whatsapp_optout o where o.telefone = public.whatsapp_chave_tel(p_tel))
     or exists (select 1 from public.whatsapp_pessoal_mensagens m
                 where m.chave_tel = public.whatsapp_chave_tel(p_tel) and not m.de_mim
                   and m.texto ~* '^[[:space:]]*(parar|pare|sair|stop|cancelar)[[:punct:][:space:]]*$') then
    return jsonb_build_object('responder', false, 'motivo', 'o contato pediu PARAR');
  end if;
  g := public.whatsapp_pessoal_grupo(p_tel, c);
  if g is null then return jsonb_build_object('responder', false, 'motivo', 'contato fora dos grupos'); end if;
  if not coalesce((g ->> 'ler')::boolean, true) then
    return jsonb_build_object('responder', false, 'motivo', 'o grupo "' || coalesce(g ->> 'nome', '') || '" não é lido');
  end if;
  if not coalesce((g ->> 'responder')::boolean, false) then
    return jsonb_build_object('responder', false, 'motivo', 'o grupo "' || coalesce(g ->> 'nome', '') || '" não é respondido');
  end if;
  if public.whatsapp_pessoal_no_silencio(c) then return jsonb_build_object('responder', false, 'motivo', 'silêncio da madrugada'); end if;
  -- ao contrário das mensagens, a ligação responde em qualquer horário por padrão (quem ligou está acordado):
  -- só segura pelo expediente se o Danilo LIGAR essa chave na tela
  if coalesce((l ->> 'so_fora_horario')::boolean, false) and public.whatsapp_pessoal_no_expediente(c) then
    return jsonb_build_object('responder', false, 'motivo', 'dentro do expediente');
  end if;
  if p_em is not null and p_em < now() - make_interval(mins => coalesce((c ->> 'idade_max_min')::int, 30)) then
    return jsonb_build_object('responder', false, 'motivo', 'ligação antiga');
  end if;
  v_espera := coalesce((c ->> 'espera_resposta_h')::int, 12);
  select max(f.criado_em) into v_ultima from public.whatsapp_pessoal_fila f
   where public.whatsapp_chave_tel(f.telefone) = public.whatsapp_chave_tel(p_tel)
     and f.origem in ('auto', 'ligacao') and f.situacao in ('pendente', 'enviando', 'enviada', 'erro');
  if v_ultima is not null and v_ultima > now() - make_interval(hours => v_espera) then
    return jsonb_build_object('responder', false, 'motivo', 'já respondeu a esse contato há pouco');
  end if;
  select max(m.em) into v_dele from public.whatsapp_pessoal_mensagens m
   where m.chave_tel = public.whatsapp_chave_tel(p_tel) and m.de_mim;
  if v_dele is not null and v_dele > now() - make_interval(hours => v_espera) then
    return jsonb_build_object('responder', false, 'motivo', 'o Danilo já respondeu esse contato');
  end if;
  select case when respostas_data = (now() at time zone 'America/Sao_Paulo')::date then respostas_dia else 0 end
    into v_hoje from public.whatsapp_pessoal_conexao where id = 1;
  if coalesce(v_hoje, 0) >= coalesce((c ->> 'por_dia')::int, 40) then
    return jsonb_build_object('responder', false, 'motivo', 'teto de respostas do dia');
  end if;
  if p_recusada and not coalesce((l ->> 'recusada')::boolean, true) then
    return jsonb_build_object('responder', false, 'motivo', 'ligação recusada não é respondida');
  end if;
  v_texto := nullif(btrim(coalesce(l ->> 'texto', '')), '');
  if v_texto is null then
    v_texto := 'Olá! Eu sou o assistente do WhatsApp do Danilo, da DTCar Centro Automotivo.' || chr(10)
            || 'Ele não conseguiu atender a sua ligação agora.' || chr(10)
            || 'Me diga por favor o assunto — a placa do carro e o que está acontecendo — que ele retorna assim que puder.';
  end if;
  return jsonb_build_object('responder', true, 'motivo', '', 'grupo', coalesce(g ->> 'nome', ''),
    'texto', left(v_texto, 1200),
    'espera_min', case when p_recusada then
      (case when coalesce((l ->> 'recusada_min')::int, 2) between 1 and 30 then (l ->> 'recusada_min')::int else 2 end)
    else 0 end);
end $$;
comment on function public.whatsapp_pessoal_decidir_ligacao(text, timestamptz, boolean, jsonb) is
  'O robô responde esta ligação não atendida da linha pessoal? (v74; cópia em JS: decidirLigacao de js/zappessoal.js)';

-- a espera de 12 h passa a contar também as respostas de ligação (uma resposta por contato, seja o gatilho qual for)
create or replace function public.whatsapp_pessoal_decidir(p_tel text, p_em timestamptz, p_cfg jsonb default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c jsonb := coalesce(p_cfg, public.whatsapp_pessoal_cfg()); g jsonb; v_espera int; v_texto text;
        v_hoje int; v_ultima timestamptz; v_dele timestamptz;
begin
  if not coalesce((c ->> 'ligado')::boolean, false) then return jsonb_build_object('responder', false, 'motivo', 'robô desligado'); end if;
  if not coalesce((c ->> 'responder')::boolean, false) then return jsonb_build_object('responder', false, 'motivo', 'resposta automática desligada'); end if;
  if public.whatsapp_pessoal_excluido(p_tel) then return jsonb_build_object('responder', false, 'motivo', 'número do sistema'); end if;
  if exists (select 1 from public.whatsapp_optout o where o.telefone = public.whatsapp_chave_tel(p_tel))
     or exists (select 1 from public.whatsapp_pessoal_mensagens m
                 where m.chave_tel = public.whatsapp_chave_tel(p_tel) and not m.de_mim
                   and m.texto ~* '^[[:space:]]*(parar|pare|sair|stop|cancelar)[[:punct:][:space:]]*$') then
    return jsonb_build_object('responder', false, 'motivo', 'o contato pediu PARAR');
  end if;
  g := public.whatsapp_pessoal_grupo(p_tel, c);
  if g is null then return jsonb_build_object('responder', false, 'motivo', 'contato fora dos grupos'); end if;
  if not coalesce((g ->> 'ler')::boolean, true) then
    return jsonb_build_object('responder', false, 'motivo', 'o grupo "' || coalesce(g ->> 'nome', '') || '" não é lido');
  end if;
  if not coalesce((g ->> 'responder')::boolean, false) then
    return jsonb_build_object('responder', false, 'motivo', 'o grupo "' || coalesce(g ->> 'nome', '') || '" não é respondido');
  end if;
  if public.whatsapp_pessoal_no_silencio(c) then return jsonb_build_object('responder', false, 'motivo', 'silêncio da madrugada'); end if;
  if coalesce((c ->> 'so_fora_horario')::boolean, true) and public.whatsapp_pessoal_no_expediente(c) then
    return jsonb_build_object('responder', false, 'motivo', 'dentro do expediente');
  end if;
  if p_em is not null and p_em < now() - make_interval(mins => coalesce((c ->> 'idade_max_min')::int, 30)) then
    return jsonb_build_object('responder', false, 'motivo', 'mensagem antiga');
  end if;
  v_espera := coalesce((c ->> 'espera_resposta_h')::int, 12);
  -- já respondeu esse contato há pouco? (resposta automática de mensagem OU de ligação)
  select max(f.criado_em) into v_ultima from public.whatsapp_pessoal_fila f
   where public.whatsapp_chave_tel(f.telefone) = public.whatsapp_chave_tel(p_tel)
     and f.origem in ('auto', 'ligacao') and f.situacao in ('pendente', 'enviando', 'enviada', 'erro');
  if v_ultima is not null and v_ultima > now() - make_interval(hours => v_espera) then
    return jsonb_build_object('responder', false, 'motivo', 'já respondeu a esse contato há pouco');
  end if;
  select max(m.em) into v_dele from public.whatsapp_pessoal_mensagens m
   where m.chave_tel = public.whatsapp_chave_tel(p_tel) and m.de_mim;
  if v_dele is not null and v_dele > now() - make_interval(hours => v_espera) then
    return jsonb_build_object('responder', false, 'motivo', 'o Danilo já respondeu esse contato');
  end if;
  select case when respostas_data = (now() at time zone 'America/Sao_Paulo')::date then respostas_dia else 0 end
    into v_hoje from public.whatsapp_pessoal_conexao where id = 1;
  if coalesce(v_hoje, 0) >= coalesce((c ->> 'por_dia')::int, 40) then
    return jsonb_build_object('responder', false, 'motivo', 'teto de respostas do dia');
  end if;
  v_texto := nullif(btrim(coalesce(g ->> 'resposta', '')), '');
  if v_texto is null then
    v_texto := 'Olá! Eu sou o assistente do WhatsApp do Danilo, da DTCar Centro Automotivo.' || chr(10)
            || 'Ele está fora do horário de atendimento agora e vai ver a sua mensagem no próximo expediente.' || chr(10)
            || 'Para já adiantar, me diga por favor:' || chr(10)
            || '• a placa do carro;' || chr(10) || '• o que está acontecendo com ele;' || chr(10)
            || '• se você quer orçamento ou agendar.' || chr(10) || 'Obrigado!';
  end if;
  return jsonb_build_object('responder', true, 'motivo', '', 'grupo', coalesce(g ->> 'nome', ''), 'texto', left(v_texto, 1200));
end $$;

-- ---------------------------------------------------------------------
-- O motor guarda: agora também a ligação (tipo 'ligacao'/'ligacao_recusada') e a reação do Danilo (tipo 'reacao')
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_motor_guardar(p_chave text, p_id text, p_msgs jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c jsonb; m jsonb; v_tel text; v_k text; v_em timestamptz; v_g jsonb; v_dec jsonb;
        v_guardadas int := 0; v_fora int := 0; v_resp int := 0; v_id bigint; v_fila bigint;
        v_tipo text; v_lig boolean; v_avisos text[] := '{}'; v_sufixo text;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  c := public.whatsapp_pessoal_cfg();
  if not coalesce((c ->> 'ligado')::boolean, false) then
    return jsonb_build_object('guardadas', 0, 'fora', jsonb_array_length(coalesce(p_msgs, '[]'::jsonb)), 'respostas', 0, 'motivo', 'robô desligado');
  end if;
  for m in select * from jsonb_array_elements(coalesce(p_msgs, '[]'::jsonb)) loop
    v_tel := coalesce(m ->> 'telefone', '');
    v_k := public.whatsapp_chave_tel(v_tel);
    if coalesce(m ->> 'msg_id', '') = '' or coalesce(v_k, '') = '' then v_fora := v_fora + 1; continue; end if;
    -- o filtro do banco é o que vale: contato fora de grupo marcado não é guardado
    if not public.whatsapp_pessoal_pode_ler(v_tel, c) then v_fora := v_fora + 1; continue; end if;
    v_g := public.whatsapp_pessoal_grupo(v_tel, c);
    v_em := coalesce((m ->> 'em')::timestamptz, now());
    v_tipo := coalesce(nullif(m ->> 'tipo', ''), 'texto');
    v_lig := v_tipo in ('ligacao', 'ligacao_recusada');
    insert into public.whatsapp_pessoal_mensagens
      (msg_id, telefone, chave_tel, nome, de_mim, texto, tipo, em, responde_a, grupo_nome, cliente_id)
    values (m ->> 'msg_id', regexp_replace(v_tel, '\D', '', 'g'), v_k, left(coalesce(m ->> 'nome', ''), 80),
            coalesce((m ->> 'de_mim')::boolean, false), left(coalesce(m ->> 'texto', ''), 4000),
            v_tipo, v_em, nullif(m ->> 'responde_a', ''),
            left(coalesce(v_g ->> 'nome', ''), 40), public.whatsapp_cliente_do_tel(v_tel))
    on conflict (msg_id) do nothing
    returning id into v_id;
    if v_id is null then continue; end if;         -- já estava guardada
    v_guardadas := v_guardadas + 1;
    if coalesce((m ->> 'de_mim')::boolean, false) then continue; end if;   -- o que ele mesmo escreveu (ou reagiu) não vira resposta nem aviso
    -- resposta automática: mensagem pela regra de sempre; ligação pela regra própria (v74)
    if v_lig then
      v_dec := public.whatsapp_pessoal_decidir_ligacao(v_tel, v_em, v_tipo = 'ligacao_recusada', c);
    else
      v_dec := public.whatsapp_pessoal_decidir(v_tel, v_em, c);
    end if;
    if coalesce((v_dec ->> 'responder')::boolean, false) then
      insert into public.whatsapp_pessoal_fila (telefone, texto, motivo, msg_recebida, origem, liberar_em)
      values (regexp_replace(v_tel, '\D', '', 'g'), v_dec ->> 'texto',
              left(case when v_tipo = 'ligacao_recusada' then 'ligação recusada · grupo ' || coalesce(v_dec ->> 'grupo', '')
                        when v_tipo = 'ligacao' then 'ligação perdida · grupo ' || coalesce(v_dec ->> 'grupo', '')
                        else 'grupo ' || coalesce(v_dec ->> 'grupo', '') || ' · fora do expediente' end, 200),
              m ->> 'msg_id', case when v_lig then 'ligacao' else 'auto' end,
              case when v_tipo = 'ligacao_recusada'
                   -- a recusada espera os minutos combinados pelo RELÓGIO DO BANCO (o do tablet pode estar errado:
                   -- atrasado encurtaria a janela a zero, adiantado a esticaria); na hora do envio o banco cancela
                   -- se o Danilo tiver falado com a pessoa nesse meio tempo (whatsapp_pessoal_motor_proxima)
                   then now() + make_interval(mins => coalesce((v_dec ->> 'espera_min')::int, 2)) + make_interval(secs => floor(random() * 10)::int)
                   else now() + make_interval(secs => 15 + floor(random() * 25)::int) end)
      returning id into v_fila;
      update public.whatsapp_pessoal_mensagens set resposta_fila_id = v_fila where id = v_id;
      -- numa instrução só: ler e depois gravar deixava duas gravações ao mesmo tempo furarem o teto do dia
      update public.whatsapp_pessoal_conexao
         set respostas_dia = case when respostas_data = (now() at time zone 'America/Sao_Paulo')::date
                                  then respostas_dia + 1 else 1 end,
             respostas_data = (now() at time zone 'America/Sao_Paulo')::date, atualizado_em = now()
       where id = 1;
      v_resp := v_resp + 1;
    end if;
    -- aviso ao Danilo (sai pela fila da oficina, que já conhece o número dele e o silêncio da madrugada).
    -- Um aviso por contato a cada 45 minutos: mensagem seguida do mesmo contato não vira aviso novo.
    if coalesce((c ->> 'avisar')::boolean, true) then
      if not exists (select 1 from public.whatsapp_pessoal_mensagens a
                      where a.chave_tel = v_k and a.id <> v_id and a.avisado_em is not null
                        and a.avisado_em > now() - interval '45 minutes') then
        v_sufixo := case
          when coalesce((v_dec ->> 'responder')::boolean, false) and v_tipo = 'ligacao_recusada'
            then chr(10) || '_O assistente responde em ' || coalesce(v_dec ->> 'espera_min', '2') || ' min se você não falar com a pessoa._'
          when coalesce((v_dec ->> 'responder')::boolean, false) then chr(10) || '_O assistente já respondeu._'
          else '' end;
        v_avisos := v_avisos || (
          '*' || coalesce(nullif(left(coalesce(m ->> 'nome', ''), 40), ''), '+' || regexp_replace(v_tel, '\D', '', 'g')) || '*'
          || ' (' || coalesce(v_g ->> 'nome', 'contato') || '): '
          || case when v_tipo = 'ligacao' then '📞 ligou e não foi atendida'
                  when v_tipo = 'ligacao_recusada' then '📞 ligação recusada'
                  else left(coalesce(m ->> 'texto', ''), 180) end
          || v_sufixo);
        update public.whatsapp_pessoal_mensagens set avisado_em = now() where id = v_id;
      end if;
    end if;
  end loop;
  if array_length(v_avisos, 1) > 0 then
    perform public.whatsapp_interno('📱 *Mensagens no seu número*' || chr(10) || array_to_string(v_avisos, chr(10) || chr(10)));
  end if;
  return jsonb_build_object('guardadas', v_guardadas, 'fora', v_fora, 'respostas', v_resp);
end $$;
comment on function public.whatsapp_pessoal_motor_guardar(text, text, jsonb) is 'Guarda mensagens e ligações não atendidas da linha pessoal (o banco confere o filtro de novo), decide a resposta e avisa o Danilo pela fila da oficina. (v74)';

-- ---------------------------------------------------------------------
-- O motor pega a próxima: a resposta de ligação é cancelada se o Danilo falou com a pessoa depois da chamada
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_pessoal_motor_proxima(p_chave text, p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v record; v_lig_em timestamptz;
begin
  perform public.whatsapp_pessoal_conferir(p_chave);
  if not exists (select 1 from public.whatsapp_pessoal_conexao where id = 1 and dono_id = p_id and dono_ate > now()) then
    raise exception 'O motor não está com a linha pessoal.' using errcode = '55000';
  end if;
  -- "enviando" esquecida (o motor caiu no meio) vira erro: nunca reenvia sozinha
  update public.whatsapp_pessoal_fila set situacao = 'erro', erro = 'o motor parou no meio do envio'
   where situacao = 'enviando' and criado_em < now() - interval '5 minutes';
  if exists (select 1 from public.whatsapp_pessoal_fila where situacao = 'enviando') then
    return jsonb_build_object('tem', false, 'motivo', 'uma resposta já está saindo');
  end if;
  select * into v from public.whatsapp_pessoal_fila
   where situacao = 'pendente' and liberar_em <= now() order by id limit 1 for update skip locked;
  if not found then return jsonb_build_object('tem', false); end if;
  -- o contato pediu PARAR entre a hora da fila e agora
  if exists (select 1 from public.whatsapp_optout o where o.telefone = public.whatsapp_chave_tel(v.telefone)) then
    update public.whatsapp_pessoal_fila set situacao = 'cancelada', erro = 'o contato pediu PARAR' where id = v.id;
    return jsonb_build_object('tem', false, 'motivo', 'cancelada: o contato pediu PARAR');
  end if;
  -- resposta de ligação: se o Danilo falou com a pessoa DEPOIS da chamada (mensagem ou reação dele), o robô não se mete
  if v.origem = 'ligacao' then
    select m.em into v_lig_em from public.whatsapp_pessoal_mensagens m where m.msg_id = v.msg_recebida;
    -- o `em` da chamada vem do relógio do TABLET; o criado_em é do banco. Vale o MENOR dos dois: com o relógio do
    -- tablet adiantado, a mensagem que o Danilo mandou depois da chamada ainda conta (errar para o lado de calar).
    if exists (select 1 from public.whatsapp_pessoal_mensagens m
                where m.chave_tel = public.whatsapp_chave_tel(v.telefone) and m.de_mim
                  and m.em >= least(coalesce(v_lig_em, v.criado_em), v.criado_em)) then
      update public.whatsapp_pessoal_fila set situacao = 'cancelada', erro = 'o Danilo falou com a pessoa' where id = v.id;
      -- a resposta não saiu: devolve a vaga no teto do dia (senão a recusada cancelada contaria como enviada)
      update public.whatsapp_pessoal_conexao
         set respostas_dia = greatest(0, respostas_dia - 1), atualizado_em = now()
       where id = 1 and respostas_data = (now() at time zone 'America/Sao_Paulo')::date;
      return jsonb_build_object('tem', false, 'motivo', 'cancelada: o Danilo falou com a pessoa');
    end if;
  end if;
  update public.whatsapp_pessoal_fila set situacao = 'enviando', tentativas = tentativas + 1 where id = v.id;
  return jsonb_build_object('tem', true, 'id', v.id, 'telefone', v.telefone, 'texto', v.texto);
end $$;

-- Marca que o v74 rodou, para a tela saber (mesmo papel do whatsapp_pessoal_tem_pausa do v73).
create or replace function public.whatsapp_pessoal_tem_ligacao() returns boolean
language sql immutable as $$ select true $$;

-- ---------------------------------------------------------------------
-- Permissões: as internas fechadas (lição do v72 — o revoke cobre também o banco montado do zero);
-- as motor_* abertas para o motor (chave publicável + chave do motor conferida por dentro)
-- ---------------------------------------------------------------------
revoke all on function public.whatsapp_pessoal_decidir(text, timestamptz, jsonb),
  public.whatsapp_pessoal_decidir_ligacao(text, timestamptz, boolean, jsonb)
  from public, anon, authenticated;
revoke all on function public.whatsapp_pessoal_tem_ligacao() from public, anon;
grant execute on function public.whatsapp_pessoal_tem_ligacao() to authenticated;
revoke all on function public.whatsapp_pessoal_motor_guardar(text, text, jsonb),
  public.whatsapp_pessoal_motor_proxima(text, text) from public;
grant execute on function public.whatsapp_pessoal_motor_guardar(text, text, jsonb),
  public.whatsapp_pessoal_motor_proxima(text, text) to anon, authenticated;
