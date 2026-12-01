-- Cenários do v68 (mensagens de grupo do WhatsApp guardadas por 30 dias).
-- Vale: só grupo escolhido na tela guarda; outro grupo é descartado; msg_id repetido não duplica; chave errada do motor é
-- recusada; só o administrador lê; a limpeza apaga o que passou de 30 dias; mensagem de grupo não entra nas conversas de cliente.
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', 'danilo@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999999', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
insert into auth.users (id, email, raw_user_meta_data) values ('88888888-8888-8888-8888-888888888888', 'mec@oficina.test', '{"nome": "Mecânico"}') on conflict do nothing;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
insert into public.perfis (id, nome, papel, ativo) values ('88888888-8888-8888-8888-888888888888', 'Mecânico', 'mecanico', true) on conflict (id) do update set papel = 'mecanico', ativo = true;

delete from public.whatsapp_grupo_mensagens;
delete from public.whatsapp_mensagens;
update public.config set dados = jsonb_set(coalesce(dados, '{}'::jsonb), '{zapGrupos}', jsonb_build_object(
  'numeros', jsonb_build_array('5527997696545', '5527999674855'),
  'financeiro', jsonb_build_object('jid', '120363000000000001@g.us', 'nome', 'Financeiro', 'ids', jsonb_build_array('5527997696545', '5527999674855')),
  'servicos', jsonb_build_object('jid', '120363000000000002@g.us', 'nome', 'Orçamentos e serviços', 'ids', jsonb_build_array('5527997696545', '5527999674855')))) where id = 1;

-- chave do motor: o banco guarda só o hash (v24)
update public.whatsapp_conexao set motor_hash = encode(sha256(convert_to('chave-de-teste-do-motor-v68-com-mais-de-40-caracteres', 'UTF8')), 'hex') where id = 1;

do $$ declare r jsonb; n int; c text; begin
  -- 1. lista dos grupos a ouvir: os dois escolhidos, com apelido e JID
  r := public.whatsapp_motor_grupos_ler('chave-de-teste-do-motor-v68-com-mais-de-40-caracteres');
  if jsonb_array_length(r) <> 2 or not (r @> '[{"apelido":"servicos","jid":"120363000000000002@g.us"}]'::jsonb) then raise exception 'FALHOU 1: %', r; end if;

  -- 2. chave errada do motor: recusa
  begin perform public.whatsapp_motor_grupos_ler('chave-errada'); raise exception 'FALHOU 2: aceitou chave errada';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;
  begin perform public.whatsapp_motor_grupo_mensagens('chave-errada', 'x', '[]'::jsonb); raise exception 'FALHOU 2b: aceitou chave errada';
  exception when others then if sqlerrm like 'FALHOU%' then raise; end if; end;

  -- 3. guarda só a do grupo escolhido; a de grupo desconhecido é descartada
  n := public.whatsapp_motor_grupo_mensagens('chave-de-teste-do-motor-v68-com-mais-de-40-caracteres', 'motor-1', jsonb_build_array(
    jsonb_build_object('msg_id', 'G1', 'grupo_jid', '120363000000000002@g.us', 'remetente_tel', '5527999674855', 'remetente_nome', 'Tiago', 'texto', 'Agendamento placa ABC1D23 sexta, revisão', 'tipo', 'texto', 'em', now()),
    jsonb_build_object('msg_id', 'G2', 'grupo_jid', '120363999999999999@g.us', 'remetente_tel', '5527911112222', 'texto', 'grupo de fora', 'tipo', 'texto', 'em', now())));
  if n <> 1 then raise exception 'FALHOU 3: entraram % (esperado 1)', n; end if;
  if exists (select 1 from public.whatsapp_grupo_mensagens where msg_id = 'G2') then raise exception 'FALHOU 3b: guardou grupo não escolhido'; end if;
  select grupo_apelido into c from public.whatsapp_grupo_mensagens where msg_id = 'G1';
  if c <> 'servicos' then raise exception 'FALHOU 3c: apelido %', c; end if;

  -- 4. o mesmo msg_id mandado de novo não duplica
  n := public.whatsapp_motor_grupo_mensagens('chave-de-teste-do-motor-v68-com-mais-de-40-caracteres', 'motor-1', jsonb_build_array(
    jsonb_build_object('msg_id', 'G1', 'grupo_jid', '120363000000000002@g.us', 'texto', 'repetida', 'em', now())));
  if n <> 0 or (select count(*) from public.whatsapp_grupo_mensagens) <> 1 then raise exception 'FALHOU 4: duplicou'; end if;

  -- 5. grupo tirado da tela: para de guardar
  update public.config set dados = dados #- '{zapGrupos,servicos}' where id = 1;
  n := public.whatsapp_motor_grupo_mensagens('chave-de-teste-do-motor-v68-com-mais-de-40-caracteres', 'motor-1', jsonb_build_array(
    jsonb_build_object('msg_id', 'G3', 'grupo_jid', '120363000000000002@g.us', 'texto', 'depois de tirar', 'em', now())));
  if n <> 0 then raise exception 'FALHOU 5: guardou depois de tirar o grupo'; end if;
  r := public.whatsapp_motor_grupos_ler('chave-de-teste-do-motor-v68-com-mais-de-40-caracteres');
  if jsonb_array_length(r) <> 1 then raise exception 'FALHOU 5b: %', r; end if;

  -- 6. nada disso entra nas conversas de cliente
  if exists (select 1 from public.whatsapp_mensagens) then raise exception 'FALHOU 6: mensagem de grupo foi para as conversas de cliente'; end if;

  -- 7. limpeza de 30 dias
  insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido, texto, em) values
    ('VELHA', '120363000000000002@g.us', 'servicos', 'antiga', now() - interval '31 days'),
    ('NOVA', '120363000000000002@g.us', 'servicos', 'recente', now() - interval '29 days');
  n := public.whatsapp_grupo_limpar();
  if n <> 1 or exists (select 1 from public.whatsapp_grupo_mensagens where msg_id = 'VELHA') or not exists (select 1 from public.whatsapp_grupo_mensagens where msg_id = 'NOVA') then
    raise exception 'FALHOU 7: limpeza apagou % (esperado só a de 31 dias)', n; end if;
end $$;

-- 8. quem não é administrador não lê as mensagens do grupo
select null from set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false);
set role authenticated;
do $$ declare n int; begin
  select count(*) into n from public.whatsapp_grupo_mensagens;
  if n <> 0 then raise exception 'FALHOU 8: mecânico leu % mensagens do grupo', n; end if;
end $$;
-- 9. o administrador lê
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
do $$ declare n int; begin
  select count(*) into n from public.whatsapp_grupo_mensagens;
  if n < 1 then raise exception 'FALHOU 9: administrador não leu'; end if;
end $$;
-- 10. ninguém grava direto pela API
do $$ begin
  begin insert into public.whatsapp_grupo_mensagens (msg_id, grupo_jid, grupo_apelido) values ('X', 'y@g.us', 'servicos'); raise exception 'FALHOU 10: gravou direto';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'v68 OK' as resultado;
