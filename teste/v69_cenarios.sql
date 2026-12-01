-- Cenários do v69 (IA do grupo: agenda, contato, dúvida, OK que posta no grupo).
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', 'danilo@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999999', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);

delete from public.whatsapp_mensagens; delete from public.whatsapp_grupo_mensagens; delete from public.whatsapp_grupo_propostas; delete from public.whatsapp_fila; delete from public.agendamentos;
update public.config set dados = jsonb_set(coalesce(dados, '{}'::jsonb), '{zapGrupos}', jsonb_build_object(
  'numeros', jsonb_build_array('5527997696545', '5527999674855'),
  'servicos', jsonb_build_object('jid', '120363000000000002@g.us', 'nome', 'Orçamentos e serviços', 'ids', jsonb_build_array('5527997696545', '5527999674855')))) where id = 1;
delete from public.clientes where telefone = '27998881234';
update public.whatsapp_conexao set alerta_telefone = '5527997696545' where id = 1;
insert into public.veiculos (placa, marca, modelo, ano) values ('ABC1D23', 'CHEVROLET', 'ONIX', '2018') on conflict do nothing;

do $$ declare r jsonb; s text; i bigint; n int; q record; d date := (now() at time zone 'America/Sao_Paulo')::date + 3; begin
  -- 1. mensagem entra, é pega; a do sistema (de_mim) e a antiga não
  insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, remetente_nome, texto, em) values
    ('M1', '120363000000000002@g.us', 'servicos', 'Tiago', 'Agendamento placa ABC1D23 revisão', now()),
    ('M2', '120363000000000002@g.us', 'servicos', '', 'resumo do sistema', now()),
    ('M3', '120363000000000002@g.us', 'servicos', 'Tiago', 'ontem', now() - interval '8 hours');
  update public.whatsapp_grupo_mensagens set de_mim = true where msg_id = 'M2';
  r := public.whatsapp_grupo_pegar(5);
  if jsonb_array_length(r) <> 1 or r -> 0 ->> 'msg_id' <> 'M1' then raise exception 'FALHOU 1: %', r; end if;
  if (select interpretada_em from public.whatsapp_grupo_mensagens where msg_id = 'M3') is null then raise exception 'FALHOU 1b: antiga não foi baixada'; end if;
  i := (r -> 0 ->> 'id')::bigint;

  -- 2. agendamento: grava na Agenda e manda resumo ao Danilo
  s := public.whatsapp_grupo_resultado(i, jsonb_build_object('tipo','agendamento','certeza','alta','placa','abc-1d23','cliente','Carlos','data',d::text,'hora','09:30','servico','Revisão'));
  if s <> 'agendado' then raise exception 'FALHOU 2: %', s; end if;
  select * into q from public.agendamentos;
  if q.servico <> 'Revisão' or q.data <> d or q.hora <> '09:30'::time or q.veiculo ->> 'placa' <> 'ABC1D23' then raise exception 'FALHOU 2b: %', row_to_json(q); end if;
  if (select count(*) from public.whatsapp_fila where telefone = '5527997696545' and texto like '%Agendei pelo grupo%') <> 1 then raise exception 'FALHOU 2c: sem resumo ao Danilo'; end if;
  if exists (select 1 from public.whatsapp_fila where grupo_jid is not null and grupo_jid <> '') then raise exception 'FALHOU 2d: foi ao grupo sem OK'; end if;
  if public.whatsapp_grupo_resultado(i, '{"tipo":"conversa"}'::jsonb) <> 'já interpretada' then raise exception 'FALHOU 2e: reprocessou'; end if;

  -- 3. mesmo carro, mesmo dia: não duplica
  insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, texto) values ('M4', '120363000000000002@g.us', 'servicos', 'de novo');
  i := (select id from public.whatsapp_grupo_mensagens where msg_id = 'M4');
  s := public.whatsapp_grupo_resultado(i, jsonb_build_object('tipo','agendamento','placa','ABC1D23','cliente','Carlos','data',d::text,'servico','Revisão'));
  if s <> 'já agendado' or (select count(*) from public.agendamentos) <> 1 then raise exception 'FALHOU 3: %', s; end if;

  -- 4. placa inválida / data passada: vira dúvida, nada na agenda
  insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, texto) values ('M5', '120363000000000002@g.us', 'servicos', 'agenda placa XX sexta');
  i := (select id from public.whatsapp_grupo_mensagens where msg_id = 'M5');
  s := public.whatsapp_grupo_resultado(i, jsonb_build_object('tipo','agendamento','placa','XX','data',(d - 30)::text,'servico','Revisão'));
  if s <> 'dúvida enviada' or (select count(*) from public.agendamentos) <> 1 then raise exception 'FALHOU 4: %', s; end if;

  -- 5. resposta do Danilo à dúvida reabre a mensagem com contexto
  declare v_fila text; begin
    select f.msg_id into v_fila from public.whatsapp_fila f join public.whatsapp_grupo_propostas p on p.fila_id = f.id where p.tipo = 'duvida' limit 1;
    if v_fila is null then update public.whatsapp_fila set msg_id = 'FILA-DUV' where id = (select fila_id from public.whatsapp_grupo_propostas where tipo = 'duvida' limit 1); v_fila := 'FILA-DUV'; end if;
    insert into public.whatsapp_mensagens (msg_id, jid, telefone, de_mim, texto, responde_a, tipo, em) values ('R1', '5527997696545@s.whatsapp.net', '5527997696545', false, 'a placa é ABC1D23, dia ' || d, v_fila, 'texto', now());
    s := public.whatsapp_comando((select m from public.whatsapp_mensagens m where msg_id = 'R1'));
    if s <> 'dúvida respondida' then raise exception 'FALHOU 5: %', s; end if;
    if (select interpretada_em from public.whatsapp_grupo_mensagens where msg_id = 'M5') is not null
       or (select contexto from public.whatsapp_grupo_mensagens where msg_id = 'M5') not like '%ABC1D23%' then raise exception 'FALHOU 5b'; end if;
  end;

  -- 6. OK em cima do resumo posta no grupo, uma vez só
  declare v_fila text; begin
    select f.msg_id into v_fila from public.whatsapp_fila f join public.whatsapp_grupo_propostas p on p.fila_id = f.id where p.tipo = 'agendamento' limit 1;
    if v_fila is null then update public.whatsapp_fila set msg_id = 'FILA-AG' where id = (select fila_id from public.whatsapp_grupo_propostas where tipo = 'agendamento' limit 1); v_fila := 'FILA-AG'; end if;
    insert into public.whatsapp_mensagens (msg_id, jid, telefone, de_mim, texto, responde_a, tipo, em) values ('R2', '5527997696545@s.whatsapp.net', '5527997696545', false, 'OK', v_fila, 'texto', now());
    s := public.whatsapp_comando((select m from public.whatsapp_mensagens m where msg_id = 'R2'));
    if s <> 'postado' then raise exception 'FALHOU 6: %', s; end if;
    if (select count(*) from public.whatsapp_fila where grupo_jid = '120363000000000002@g.us' and texto like '%Agendamento%ABC1D23%') <> 1 then raise exception 'FALHOU 6b: não foi para a fila do grupo'; end if;
    s := public.whatsapp_comando((select m from public.whatsapp_mensagens m where msg_id = 'R2'));
    if (select count(*) from public.whatsapp_fila where grupo_jid = '120363000000000002@g.us') <> 1 then raise exception 'FALHOU 6c: postou 2 vezes (%)', s; end if;
  end;

  -- 7. contato: cadastra; repetido não duplica; sem DDD vira dúvida
  insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, texto) values ('M6', '120363000000000002@g.us', 'servicos', 'Joao Silva 27 99888-1234');
  i := (select id from public.whatsapp_grupo_mensagens where msg_id = 'M6');
  s := public.whatsapp_grupo_resultado(i, '{"tipo":"contato","cliente":"joão silva","telefone":"+55 27 99888-1234"}'::jsonb);
  if s <> 'contato cadastrado' or not exists (select 1 from public.clientes where nome = 'JOÃO SILVA' and telefone = '27998881234') then raise exception 'FALHOU 7: %', s; end if;
  insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, texto) values ('M7', '120363000000000002@g.us', 'servicos', 'de novo');
  i := (select id from public.whatsapp_grupo_mensagens where msg_id = 'M7');
  s := public.whatsapp_grupo_resultado(i, '{"tipo":"contato","cliente":"Joao","telefone":"27998881234"}'::jsonb);
  if s <> 'contato já cadastrado' or (select count(*) from public.clientes where telefone = '27998881234') <> 1 then raise exception 'FALHOU 7b: %', s; end if;
  insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, texto) values ('M8', '120363000000000002@g.us', 'servicos', 'Maria 99777-0000');
  i := (select id from public.whatsapp_grupo_mensagens where msg_id = 'M8');
  s := public.whatsapp_grupo_resultado(i, '{"tipo":"contato","cliente":"Maria","telefone":"997770000"}'::jsonb);
  if s <> 'dúvida enviada' then raise exception 'FALHOU 7c: %', s; end if;

  -- 8. conversa: não registra nada; certeza baixa: pergunta; erro 3x desiste
  insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, texto) values ('M9', '120363000000000002@g.us', 'servicos', 'bom dia pessoal'), ('M10', '120363000000000002@g.us', 'servicos', 'talvez agendar algo');
  i := (select id from public.whatsapp_grupo_mensagens where msg_id = 'M9');
  n := (select count(*) from public.whatsapp_fila);
  if public.whatsapp_grupo_resultado(i, '{"tipo":"conversa"}'::jsonb) <> 'conversa' or (select count(*) from public.whatsapp_fila) <> n then raise exception 'FALHOU 8'; end if;
  i := (select id from public.whatsapp_grupo_mensagens where msg_id = 'M10');
  s := public.whatsapp_grupo_resultado(i, '{"tipo":"agendamento","certeza":"baixa","pergunta":"Qual placa?"}'::jsonb);
  if s <> 'dúvida enviada' or (select count(*) from public.agendamentos) <> 1 then raise exception 'FALHOU 8b: %', s; end if;
  insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, texto) values ('M11', '120363000000000002@g.us', 'servicos', 'x');
  i := (select id from public.whatsapp_grupo_mensagens where msg_id = 'M11');
  perform public.whatsapp_grupo_resultado(i, null, 'timeout'); perform public.whatsapp_grupo_resultado(i, null, 'timeout'); perform public.whatsapp_grupo_resultado(i, null, 'timeout');
  if (select interpretada_em from public.whatsapp_grupo_mensagens where id = i) is null then raise exception 'FALHOU 8c: não desistiu'; end if;

  -- 9. resposta sem relação com proposta: segue o comando de cliente (não quebra)
  insert into public.whatsapp_mensagens (msg_id, jid, telefone, de_mim, texto, tipo, em) values ('R3', '5527997696545@s.whatsapp.net', '5527997696545', false, 'OK', 'texto', now());
  perform public.whatsapp_comando((select m from public.whatsapp_mensagens m where msg_id = 'R3'));

  -- 11. dúvida respondida sobre mensagem de mais de 6 h NÃO é descartada
  insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, texto, em, contexto) values ('M12', '120363000000000002@g.us', 'servicos', 'agenda aquele carro', now() - interval '9 hours', 'Resposta do Danilo: placa ABC1D23');
  if not exists (select 1 from jsonb_array_elements(public.whatsapp_grupo_pegar(10)) e where e ->> 'msg_id' = 'M12') then raise exception 'FALHOU 11: reaberta com contexto foi descartada por ser antiga'; end if;

  -- 12. agendamento cancelado na Agenda antes do OK: não posta resumo velho
  declare v_fila text; v_ag uuid; v_prop bigint; begin
    insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, texto) values ('M13', '120363000000000002@g.us', 'servicos', 'agenda ABC1D23');
    i := (select id from public.whatsapp_grupo_mensagens where msg_id = 'M13');
    s := public.whatsapp_grupo_resultado(i, jsonb_build_object('tipo','agendamento','placa','ABC1D23','cliente','Carlos','data',(d + 5)::text,'servico','Freio'));
    if s <> 'agendado' then raise exception 'FALHOU 12: %', s; end if;
    select id, agendamento_id into v_prop, v_ag from public.whatsapp_grupo_propostas where tipo = 'agendamento' and situacao = 'aguardando_ok' order by id desc limit 1;
    update public.whatsapp_fila set msg_id = 'FILA-AG2' where id = (select fila_id from public.whatsapp_grupo_propostas where id = v_prop);
    update public.agendamentos set situacao = 'cancelado', motivo = 'cliente desistiu' where id = v_ag;
    insert into public.whatsapp_mensagens (msg_id, jid, telefone, de_mim, texto, responde_a, tipo, em) values ('R4', '5527997696545@s.whatsapp.net', '5527997696545', false, 'OK', 'FILA-AG2', 'texto', now());
    n := (select count(*) from public.whatsapp_fila where grupo_jid = '120363000000000002@g.us');
    s := public.whatsapp_comando((select m from public.whatsapp_mensagens m where msg_id = 'R4'));
    if s <> 'proposta desatualizada' or (select count(*) from public.whatsapp_fila where grupo_jid = '120363000000000002@g.us') <> n then raise exception 'FALHOU 12b: % (postou resumo de agendamento cancelado)', s; end if;
  end;

  -- 10. só o administrador lê as propostas; permissões
  if has_table_privilege('anon', 'public.whatsapp_grupo_propostas', 'select') then raise exception 'FALHOU 10: anon lê'; end if;
  if has_function_privilege('anon', 'public.whatsapp_grupo_resultado(bigint,jsonb,text,boolean)', 'execute') then raise exception 'FALHOU 10b: anon executa'; end if;
end $$;
select 'v69 OK' as resultado;
