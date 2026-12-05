-- Cenários do v74 (ligação não atendida na linha pessoal). Rodar DEPOIS do v72_cenarios (reaproveita o cenário dele).
\set ON_ERROR_STOP on
do $$
declare CH constant text := 'chave-de-teste-do-motor-pessoal-v72-com-mais-de-40-caracteres';
        r jsonb; f record; v_em timestamptz; v_hoje_antes int; v_hoje_depois int;
begin
  if not public.whatsapp_pessoal_tem_ligacao() then raise exception 'FALHOU 0: marca do v74 ausente'; end if;

  -- cenário base: linha vinculada, motor com a vez, grupo Clientes lê e responde; silêncio fora da hora de agora
  delete from public.whatsapp_pessoal_mensagens; delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_fila;
  update public.whatsapp_pessoal_conexao
     set dono_id = 'motor-p1', dono_ate = now() + interval '90 seconds', respostas_dia = 0,
         respostas_data = (now() at time zone 'America/Sao_Paulo')::date where id = 1;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,silencio}', jsonb_build_object('de', '03:00', 'ate', '03:01')) where id = 1;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,por_dia}', '40'::jsonb) where id = 1;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,grupos,0,numeros}', jsonb_build_array('27933334444')) where id = 1;
  update public.config set dados = dados #- '{zapPessoal,ligacao}' where id = 1;

  -- 1. ligação PERDIDA de contato do grupo: responde NA HORA, mesmo dentro do expediente (padrão da ligação)
  r := public.whatsapp_pessoal_motor_guardar(CH, 'motor-p1', jsonb_build_array(jsonb_build_object(
         'msg_id', 'LIG1', 'telefone', '5527933334444', 'de_mim', false, 'texto', '[ligação perdida]',
         'tipo', 'ligacao', 'em', now()::text)));
  if coalesce((r ->> 'respostas')::int, 0) <> 1 then raise exception 'FALHOU 1: perdida não gerou resposta: %', r; end if;
  select * into f from public.whatsapp_pessoal_fila order by id desc limit 1;
  if f.origem <> 'ligacao' then raise exception 'FALHOU 1b: origem da resposta de ligação é %', f.origem; end if;
  if f.liberar_em > now() + interval '45 seconds' then raise exception 'FALHOU 1c: perdida ficou esperando demais (%)', f.liberar_em; end if;
  if f.texto not ilike '%não conseguiu atender%' then raise exception 'FALHOU 1d: texto da ligação errado: %', left(f.texto, 60); end if;
  if not exists (select 1 from public.whatsapp_fila w where w.texto like '%ligou e não foi atendida%') then
    raise exception 'FALHOU 1e: o aviso ao Danilo não citou a ligação';
  end if;

  -- 2. espera de 12 h compartilhada: mensagem logo depois NÃO ganha segunda resposta
  update public.config set dados = jsonb_set(dados, '{zapPessoal,horario,dias}', '[]'::jsonb) where id = 1;  -- força "fora do expediente"
  r := public.whatsapp_pessoal_decidir('5527933334444', now());
  if coalesce((r ->> 'responder')::boolean, true) or (r ->> 'motivo') <> 'já respondeu a esse contato há pouco' then
    raise exception 'FALHOU 2: a mensagem não viu a resposta da ligação: %', r;
  end if;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,horario,dias}', '[1,2,3,4,5,6,7]'::jsonb) where id = 1;

  -- 3. ligação RECUSADA de outro contato: a resposta espera os minutos combinados a partir da chamada
  update public.config set dados = jsonb_set(dados, '{zapPessoal,grupos,0,numeros}', jsonb_build_array('27933334444', '27955556666')) where id = 1;
  v_em := now() - interval '3 minutes';   -- relógio do tablet ATRASADO de propósito: a janela não pode encolher
  r := public.whatsapp_pessoal_motor_guardar(CH, 'motor-p1', jsonb_build_array(jsonb_build_object(
         'msg_id', 'LIG2', 'telefone', '5527955556666', 'de_mim', false, 'texto', '[ligação recusada]',
         'tipo', 'ligacao_recusada', 'em', v_em::text)));
  if coalesce((r ->> 'respostas')::int, 0) <> 1 then raise exception 'FALHOU 3: recusada não gerou resposta: %', r; end if;
  select * into f from public.whatsapp_pessoal_fila order by id desc limit 1;
  if f.liberar_em < now() + interval '110 seconds' or f.liberar_em > now() + interval '3 minutes' then
    raise exception 'FALHOU 3b: a recusada não esperou ~2 min PELO RELÓGIO DO BANCO (%)', f.liberar_em;
  end if;
  if not exists (select 1 from public.whatsapp_fila w where w.texto like '%responde em 2 min se você não falar%') then
    raise exception 'FALHOU 3c: o aviso da recusada não explicou a espera';
  end if;

  -- 4. o Danilo falou com a pessoa (mensagem dele) antes de a resposta sair: o envio é CANCELADO
  update public.whatsapp_pessoal_fila set liberar_em = now() - interval '1 second' where id = f.id;
  perform public.whatsapp_pessoal_motor_guardar(CH, 'motor-p1', jsonb_build_array(jsonb_build_object(
    'msg_id', 'DM1', 'telefone', '5527955556666', 'de_mim', true, 'texto', 'Oi, vi sua ligação!', 'tipo', 'texto', 'em', now()::text)));
  r := public.whatsapp_pessoal_motor_proxima(CH, 'motor-p1');
  if coalesce((r ->> 'tem')::boolean, true) then raise exception 'FALHOU 4: a resposta saiu mesmo com o Danilo falando: %', r; end if;
  select * into f from public.whatsapp_pessoal_fila where id = f.id;
  if f.situacao <> 'cancelada' or f.erro not ilike '%falou com a pessoa%' then
    raise exception 'FALHOU 4b: a fila não marcou o cancelamento: % / %', f.situacao, f.erro;
  end if;

  -- 5. sem manifestação do Danilo, a recusada SAI depois da espera (e a REAÇÃO dele também cancela)
  delete from public.whatsapp_pessoal_mensagens where chave_tel = public.whatsapp_chave_tel('27977778888');
  update public.config set dados = jsonb_set(dados, '{zapPessoal,grupos,0,numeros}',
    jsonb_build_array('27933334444', '27955556666', '27977778888')) where id = 1;
  perform public.whatsapp_pessoal_motor_guardar(CH, 'motor-p1', jsonb_build_array(jsonb_build_object(
    'msg_id', 'LIG3', 'telefone', '5527977778888', 'de_mim', false, 'texto', '[ligação recusada]',
    'tipo', 'ligacao_recusada', 'em', (now() - interval '5 minutes')::text)));
  update public.whatsapp_pessoal_fila set liberar_em = now() - interval '1 second' where msg_recebida = 'LIG3';
  r := public.whatsapp_pessoal_motor_proxima(CH, 'motor-p1');
  if not coalesce((r ->> 'tem')::boolean, false) then raise exception 'FALHOU 5: a recusada sem resposta do Danilo não saiu: %', r; end if;
  update public.whatsapp_pessoal_fila set situacao = 'enviada' where situacao = 'enviando';
  -- reação: outra ligação do mesmo jeito, mas o Danilo REAGE à mensagem da pessoa → cancela
  delete from public.whatsapp_pessoal_fila where msg_recebida = 'LIG4';
  delete from public.whatsapp_pessoal_mensagens where chave_tel = public.whatsapp_chave_tel('27977778888');
  perform public.whatsapp_pessoal_motor_guardar(CH, 'motor-p1', jsonb_build_array(jsonb_build_object(
    'msg_id', 'LIG4', 'telefone', '5527977778888', 'de_mim', false, 'texto', '[ligação recusada]',
    'tipo', 'ligacao_recusada', 'em', now()::text)));
  perform public.whatsapp_pessoal_motor_guardar(CH, 'motor-p1', jsonb_build_array(jsonb_build_object(
    'msg_id', 'RX1', 'telefone', '5527977778888', 'de_mim', true, 'texto', '👍', 'tipo', 'reacao', 'em', now()::text)));
  update public.whatsapp_pessoal_fila set liberar_em = now() - interval '1 second' where msg_recebida = 'LIG4';
  r := public.whatsapp_pessoal_motor_proxima(CH, 'motor-p1');
  if coalesce((r ->> 'tem')::boolean, true) then raise exception 'FALHOU 5b: a reação do Danilo não cancelou: %', r; end if;

  -- 5b. relógio do tablet ADIANTADO: a chamada chega com `em` no futuro e o Danilo responde em seguida —
  -- a resposta TEM de ser cancelada (vale o menor entre o em da chamada e o criado_em do banco)
  delete from public.whatsapp_pessoal_fila where public.whatsapp_chave_tel(telefone) = public.whatsapp_chave_tel('27977778888');
  delete from public.whatsapp_pessoal_mensagens where chave_tel = public.whatsapp_chave_tel('27977778888');
  perform public.whatsapp_pessoal_motor_guardar(CH, 'motor-p1', jsonb_build_array(jsonb_build_object(
    'msg_id', 'LIG6', 'telefone', '5527977778888', 'de_mim', false, 'texto', '[ligação recusada]',
    'tipo', 'ligacao_recusada', 'em', (now() + interval '5 minutes')::text)));
  perform public.whatsapp_pessoal_motor_guardar(CH, 'motor-p1', jsonb_build_array(jsonb_build_object(
    'msg_id', 'DM2', 'telefone', '5527977778888', 'de_mim', true, 'texto', 'Já vi, te ligo!', 'tipo', 'texto', 'em', now()::text)));
  update public.whatsapp_pessoal_fila set liberar_em = now() - interval '1 second' where msg_recebida = 'LIG6';
  select respostas_dia into v_hoje_antes from public.whatsapp_pessoal_conexao where id = 1;
  r := public.whatsapp_pessoal_motor_proxima(CH, 'motor-p1');
  if coalesce((r ->> 'tem')::boolean, true) then
    raise exception 'FALHOU 5c: com o relógio do tablet adiantado, a resposta saiu mesmo com o Danilo falando: %', r;
  end if;
  select respostas_dia into v_hoje_depois from public.whatsapp_pessoal_conexao where id = 1;
  if v_hoje_depois <> v_hoje_antes - 1 then
    raise exception 'FALHOU 5d: o cancelamento não devolveu a vaga no teto do dia (% -> %)', v_hoje_antes, v_hoje_depois;
  end if;

  -- 6. ligação de quem NÃO está em grupo nenhum: nada é guardado, nada sai
  r := public.whatsapp_pessoal_motor_guardar(CH, 'motor-p1', jsonb_build_array(jsonb_build_object(
         'msg_id', 'LIG5', 'telefone', '5527900001111', 'de_mim', false, 'texto', '[ligação perdida]',
         'tipo', 'ligacao', 'em', now()::text)));
  if coalesce((r ->> 'guardadas')::int, 1) <> 0 or coalesce((r ->> 'fora')::int, 0) <> 1 then
    raise exception 'FALHOU 6: ligação de fora dos grupos entrou: %', r;
  end if;

  -- limpa a conversa do contato dos cenários 7 a 10 (a resposta do cenário 1 contaria na espera de 12 h)
  delete from public.whatsapp_pessoal_fila where public.whatsapp_chave_tel(telefone) = public.whatsapp_chave_tel('27933334444');
  delete from public.whatsapp_pessoal_mensagens where chave_tel = public.whatsapp_chave_tel('27933334444');

  -- 7. chave "recusada" desligada: a recusada fica sem resposta (a perdida continua respondendo)
  update public.config set dados = jsonb_set(dados, '{zapPessoal,ligacao}', jsonb_build_object('recusada', false)) where id = 1;
  r := public.whatsapp_pessoal_decidir_ligacao('5527933334444', now(), true);
  if coalesce((r ->> 'responder')::boolean, true) or (r ->> 'motivo') <> 'ligação recusada não é respondida' then
    raise exception 'FALHOU 7: recusada desligada ainda responde: %', r;
  end if;
  r := public.whatsapp_pessoal_decidir_ligacao('5527933334444', now(), false);
  if (r ->> 'motivo') = 'ligação recusada não é respondida' then raise exception 'FALHOU 7b: a perdida pegou a regra da recusada'; end if;

  -- 8. chave geral da ligação desligada: nenhuma ligação é respondida
  update public.config set dados = jsonb_set(dados, '{zapPessoal,ligacao}', jsonb_build_object('responder', false)) where id = 1;
  r := public.whatsapp_pessoal_decidir_ligacao('5527933334444', now(), false);
  if coalesce((r ->> 'responder')::boolean, true) or (r ->> 'motivo') <> 'resposta a ligação desligada' then
    raise exception 'FALHOU 8: ligação com a chave desligada: %', r;
  end if;
  update public.config set dados = dados #- '{zapPessoal,ligacao}' where id = 1;

  -- 9. "só fora do expediente" ligado na ligação: dentro do expediente fica calado
  update public.config set dados = jsonb_set(dados, '{zapPessoal,ligacao}', jsonb_build_object('so_fora_horario', true)) where id = 1;
  update public.config set dados = jsonb_set(dados, '{zapPessoal,horario}', jsonb_build_object(
    'dias', '[1,2,3,4,5,6,7]'::jsonb, 'inicio', '00:00', 'fim', '23:59', 'sabado_fim', '23:59')) where id = 1;
  r := public.whatsapp_pessoal_decidir_ligacao('5527933334444', now(), false);
  if extract(hour from now() at time zone 'America/Sao_Paulo')::int between 4 and 22
     and (coalesce((r ->> 'responder')::boolean, true) or (r ->> 'motivo') <> 'dentro do expediente') then
    raise exception 'FALHOU 9: ligação não respeitou o "só fora do expediente": %', r;
  end if;
  update public.config set dados = dados #- '{zapPessoal,ligacao}' where id = 1;

  -- 10. ligação antiga (motor parado) não é respondida
  r := public.whatsapp_pessoal_decidir_ligacao('5527933334444', now() - interval '2 hours', false);
  if coalesce((r ->> 'responder')::boolean, true) or (r ->> 'motivo') <> 'ligação antiga' then
    raise exception 'FALHOU 10: ligação de 2 horas atrás foi respondida: %', r;
  end if;

  raise notice 'v74 OK — ligação não atendida';
end $$;
