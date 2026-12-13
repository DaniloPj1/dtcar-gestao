-- Cenários do v84. O relógio é trocado por `set dtcar.agora` (só o teste faz isso). 12/12/2026 é sábado, 13 domingo, 14 segunda.
\set ON_ERROR_STOP on
delete from public.whatsapp_mensagens; delete from public.whatsapp_fila; delete from public.whatsapp_avisos; delete from public.whatsapp_vigias;
update public.whatsapp_conexao set alerta_telefone = '5527997696545' where id = 1;

do $$ declare cfg jsonb := public.whatsapp_avisos_cfg(); i bigint; f public.whatsapp_fila; r text; m public.whatsapp_mensagens; t text; n int; mid bigint; begin
  -- 1. calendário e horário de serviço
  if not public.whatsapp_fim_de_semana('2026-12-12 10:00-03') or not public.whatsapp_fim_de_semana('2026-12-13 23:59-03')
     or public.whatsapp_fim_de_semana('2026-12-14 07:00-03') or public.whatsapp_fim_de_semana('2026-12-11 23:59-03') then raise exception 'FALHOU 1a: fim de semana'; end if;
  if not public.whatsapp_no_expediente(cfg, '2026-12-14 07:00-03') or not public.whatsapp_no_expediente(cfg, '2026-12-14 10:59-03')
     or public.whatsapp_no_expediente(cfg, '2026-12-14 11:00-03') or public.whatsapp_no_expediente(cfg, '2026-12-14 12:59-03')
     or not public.whatsapp_no_expediente(cfg, '2026-12-14 13:00-03') or not public.whatsapp_no_expediente(cfg, '2026-12-14 17:59-03')
     or public.whatsapp_no_expediente(cfg, '2026-12-14 18:00-03') or public.whatsapp_no_expediente(cfg, '2026-12-14 06:59-03')
     or public.whatsapp_no_expediente(cfg, '2026-12-12 09:00-03') then raise exception 'FALHOU 1b: expediente'; end if;
  if public.whatsapp_proxima_janela(cfg, '2026-12-11 18:30-03') <> '2026-12-14 07:00-03'::timestamptz then raise exception 'FALHOU 1c: sexta à noite → %', public.whatsapp_proxima_janela(cfg, '2026-12-11 18:30-03'); end if;
  if public.whatsapp_proxima_janela(cfg, '2026-12-14 11:30-03') <> '2026-12-14 13:00-03'::timestamptz then raise exception 'FALHOU 1d: almoço'; end if;
  if public.whatsapp_proxima_janela(cfg, '2026-12-15 05:00-03') <> '2026-12-15 07:00-03'::timestamptz then raise exception 'FALHOU 1e: madrugada'; end if;
  if public.whatsapp_proxima_janela(cfg, '2026-12-14 08:00-03') <> '2026-12-14 13:00-03'::timestamptz then raise exception 'FALHOU 1f: dentro da manhã'; end if;

  -- 2. aviso ao Danilo
  perform set_config('dtcar.agora', '2026-12-12 10:00:00-03', false);   -- sábado
  i := public.whatsapp_interno('aviso de sábado');
  select * into f from public.whatsapp_fila where id = i;
  if f.status <> 'cancelada' or f.erro not like 'Fim de semana%' then raise exception 'FALHOU 2a: sábado deveria ser cancelado: %', f.status; end if;
  perform set_config('dtcar.agora', '2026-12-14 09:00:00-03', false);   -- segunda de manhã
  i := public.whatsapp_interno('aviso de segunda 9h');
  select * into f from public.whatsapp_fila where id = i;
  if f.status <> 'pendente' or f.liberar_em is not null then raise exception 'FALHOU 2b: no expediente sai já (%, %)', f.status, f.liberar_em; end if;
  i := public.whatsapp_interno('aviso com espera', 45);
  select * into f from public.whatsapp_fila where id = i;
  if f.liberar_em is null or f.liberar_em < '2026-12-14 09:00:40-03'::timestamptz or f.liberar_em > '2026-12-14 09:01:00-03'::timestamptz then raise exception 'FALHOU 2c: espera de 45 s: %', f.liberar_em; end if;
  perform set_config('dtcar.agora', '2026-12-14 11:30:00-03', false);   -- almoço
  i := public.whatsapp_interno('aviso no almoço');
  select * into f from public.whatsapp_fila where id = i;
  if f.status <> 'pendente' or f.liberar_em <> '2026-12-14 13:00:00-03'::timestamptz then raise exception 'FALHOU 2d: almoço espera até 13h: %', f.liberar_em; end if;
  perform set_config('dtcar.agora', '2026-12-11 18:30:00-03', false);   -- sexta à noite
  i := public.whatsapp_interno('aviso de sexta à noite');
  select * into f from public.whatsapp_fila where id = i;
  if f.status <> 'pendente' or f.liberar_em <> '2026-12-14 07:00:00-03'::timestamptz then raise exception 'FALHOU 2e: sexta à noite espera até segunda 7h: %', f.liberar_em; end if;
  -- pegar_proxima respeita a espera
  update public.whatsapp_fila set status = 'cancelada' where status = 'pendente';
end $$;

-- 3. o interruptor devolve o comportamento antigo
select set_config('dtcar.agora', '2026-12-13 10:00:00-03', false);
update public.whatsapp_conexao set avisos = coalesce(avisos, '{}'::jsonb) || '{"fds_sem_aviso": false, "so_expediente": false}'::jsonb where id = 1;
do $$ declare i bigint; f public.whatsapp_fila; begin
  i := public.whatsapp_interno('domingo com o interruptor desligado');
  select * into f from public.whatsapp_fila where id = i;
  if f.status <> 'pendente' or f.liberar_em is not null then raise exception 'FALHOU 3: interruptor desligado deveria enviar (%, %)', f.status, f.liberar_em; end if;
end $$;
update public.whatsapp_conexao set avisos = '{}'::jsonb where id = 1;

-- 4. resposta automática: desligada por padrão
insert into public.whatsapp_mensagens (msg_id, jid, telefone, nome, de_mim, texto, tipo, em)
values ('A1', '5527999000001@s.whatsapp.net', '5527999000001', 'Maria', false, 'Boa tarde, vocês abrem hoje?', 'texto', '2026-12-13 14:00-03');
select set_config('dtcar.agora', '2026-12-13 14:00:30-03', false);
do $$ declare mid bigint; r text; n int; f public.whatsapp_fila; begin
  select id into mid from public.whatsapp_mensagens where msg_id = 'A1';
  r := public.whatsapp_avisos_tratar(mid);
  if exists (select 1 from public.whatsapp_fila where pedido_por = 'resposta automática de fim de semana') then raise exception 'FALHOU 4: respondeu com a função desligada'; end if;
  raise notice 'tratada: %', r;
end $$;

-- 5. ligada: responde uma vez por contato
update public.whatsapp_conexao set avisos = '{"fds_resposta": true}'::jsonb where id = 1;
insert into public.whatsapp_mensagens (msg_id, jid, telefone, nome, de_mim, texto, tipo, em) values
 ('A2', '5527999000002@s.whatsapp.net', '5527999000002', 'João', false, 'Preciso de orçamento', 'texto', '2026-12-13 14:00-03'),
 ('A3', '5527999000002@s.whatsapp.net', '5527999000002', 'João', false, 'Alguém aí?', 'texto', '2026-12-13 14:00:20-03'),
 ('A4', '5527999000003@s.whatsapp.net', '5527999000003', 'Loja', false, 'Promoção imperdível só hoje', 'texto', '2026-12-13 14:00-03'),
 ('A5', '5527997696545@s.whatsapp.net', '5527997696545', 'Danilo', false, 'ok', 'texto', '2026-12-13 14:00-03'),
 ('A6', '120363000000000009@g.us', '', 'Grupo', false, 'oi grupo', 'texto', '2026-12-13 14:00-03'),
 ('A7', '5527999000004@s.whatsapp.net', '5527999000004', 'Pedro', false, 'oi', 'texto', '2026-12-11 14:00-03'),
 ('A8', '5527999000005@s.whatsapp.net', '5527999000005', 'Ana', false, 'PARAR', 'texto', '2026-12-13 14:00-03');
insert into public.whatsapp_optout (telefone, texto) values (public.whatsapp_chave_tel('5527999000005'), 'PARAR') on conflict do nothing;
do $$ declare r text; x public.whatsapp_mensagens; n int; f public.whatsapp_fila; begin
  for x in select * from public.whatsapp_mensagens where msg_id in ('A1','A2','A3','A4','A5','A6','A7','A8') order by msg_id loop
    update public.whatsapp_mensagens set aviso = null where id = x.id;
    r := public.whatsapp_fds_responder(x);
    raise notice 'responder % → %', x.msg_id, r;
  end loop;
  select count(*) into n from public.whatsapp_fila where pedido_por = 'resposta automática de fim de semana';
  if n <> 2 then raise exception 'FALHOU 5a: esperava 2 respostas (Maria e João), veio %', n; end if;
  select * into f from public.whatsapp_fila where pedido_por = 'resposta automática de fim de semana' and telefone = '5527999000002';
  if f.id is null or f.interno or not f.fora_horario or f.status <> 'pendente' then raise exception 'FALHOU 5b: linha da resposta errada'; end if;
  if f.texto not like '%Boa tarde! Recebemos%' or f.texto not like '%Segunda a sexta: das 7h às 11h e das 13h às 18h%' or f.texto not like '%*Mensagem gerada pelo sistema Gestão DTCar*'
     or f.texto like '%abraço%' then raise exception 'FALHOU 5c: texto: %', f.texto; end if;
  -- mesma pessoa no domingo seguinte da mesma semana não recebe de novo; no outro fim de semana recebe
  if public.whatsapp_fds_responder((select q from public.whatsapp_mensagens q where q.msg_id = 'A3')::text::public.whatsapp_mensagens) <> 'já respondida neste fim de semana' then raise exception 'FALHOU 5d: respondeu duas vezes'; end if;
  insert into public.whatsapp_mensagens (msg_id, jid, telefone, nome, de_mim, texto, tipo, em)
   values ('B1', '5527999000002@s.whatsapp.net', '5527999000002', 'João', false, 'Bom dia', 'texto', '2026-12-19 09:00-03');
  perform set_config('dtcar.agora', '2026-12-19 09:00:10-03', false);
  if public.whatsapp_fds_responder((select q from public.whatsapp_mensagens q where q.msg_id = 'B1')::text::public.whatsapp_mensagens) <> 'respondida' then raise exception 'FALHOU 5e: outro fim de semana deveria responder'; end if;
  if (select texto from public.whatsapp_fila where id = (select max(id) from public.whatsapp_fila)) not like '%Bom dia! Recebemos%' then raise exception 'FALHOU 5f: saudação da manhã'; end if;
  -- limite do fim de semana
  update public.whatsapp_conexao set avisos = '{"fds_resposta": true, "fds_max": 1}'::jsonb where id = 1;
  insert into public.whatsapp_mensagens (msg_id, jid, telefone, nome, de_mim, texto, tipo, em)
   values ('B2', '5527999000006@s.whatsapp.net', '5527999000006', 'Luis', false, 'oi', 'texto', '2026-12-19 09:00-03');
  if public.whatsapp_fds_responder((select q from public.whatsapp_mensagens q where q.msg_id = 'B2')::text::public.whatsapp_mensagens) <> 'limite do fim de semana' then raise exception 'FALHOU 5g: limite'; end if;
  update public.whatsapp_conexao set avisos = '{"fds_resposta": true}'::jsonb where id = 1;
end $$;

-- 6. caminho real: mensagem de cliente com vigia no domingo → aviso cancelado + resposta automática; o aviso de dia útil sai
delete from public.whatsapp_fila; delete from public.whatsapp_avisos; delete from public.whatsapp_fds_respostas; delete from public.whatsapp_mensagens;
insert into public.whatsapp_vigias (chave, telefone, desde, ate) values (public.whatsapp_chave_tel('5527999000010'), '5527999000010', now(), now() + interval '2 years') on conflict (chave) do update set ate = excluded.ate;
select set_config('dtcar.agora', '2026-12-13 15:00:30-03', false);
insert into public.whatsapp_mensagens (msg_id, jid, telefone, nome, de_mim, texto, tipo, em, gravada_em)
 values ('C1', '5527999000010@s.whatsapp.net', '5527999000010', 'Carlos', false, 'e o carro, ficou pronto?', 'texto', now(), now());
do $$ declare mid bigint; r text; a public.whatsapp_fila; begin
  -- a mensagem foi gravada "agora" de verdade; o relógio de teste está no domingo — a regra olha a hora da própria mensagem
  update public.whatsapp_mensagens set em = '2026-12-13 15:00-03' where msg_id = 'C1';
  select id into mid from public.whatsapp_mensagens where msg_id = 'C1';
  r := public.whatsapp_avisos_tratar(mid);
  if r <> 'aviso' then raise exception 'FALHOU 6a: %', r; end if;
  select f.* into a from public.whatsapp_fila f join public.whatsapp_avisos av on av.fila_id = f.id where av.chave = public.whatsapp_chave_tel('5527999000010');
  if a.status <> 'cancelada' then raise exception 'FALHOU 6b: aviso de domingo deveria ser cancelado: %', a.status; end if;
  if (select count(*) from public.whatsapp_fila where pedido_por = 'resposta automática de fim de semana' and status = 'pendente') <> 1 then raise exception 'FALHOU 6c: resposta automática'; end if;
end $$;

-- 7. resumo de segunda 7h
insert into public.whatsapp_mensagens (msg_id, jid, telefone, nome, de_mim, texto, tipo, em, aviso) values
 ('D1', '5527999000011@s.whatsapp.net', '5527999000011', 'Sábado', false, 'preciso de ajuda com o freio', 'texto', '2026-12-12 09:00-03', 'resumo'),
 ('D2', '5527999000011@s.whatsapp.net', '5527999000011', 'Sábado', false, 'urgente', 'texto', '2026-12-12 09:05-03', 'resumo'),
 ('D3', '5527999000012@s.whatsapp.net', '5527999000012', 'Domingo', false, 'bom dia, orçamento de pneu', 'texto', '2026-12-13 20:00-03', 'resumo'),
 ('D4', '5527999000013@s.whatsapp.net', '5527999000013', 'Sexta', false, 'mensagem de sexta de manhã (fora)', 'texto', '2026-12-11 10:00-03', 'resumo'),
 ('D5', '5527999000014@s.whatsapp.net', '5527999000014', 'Spam', false, 'promoção imperdível', 'texto', '2026-12-13 12:00-03', 'resumo');
insert into public.whatsapp_fila (telefone, texto, cliente_nome, origem, pedido_por, interno, status, erro, criado_em)
 values ('5527997696545', '⚠️ DTCar Gestão: o motor do WhatsApp no tablet está sem sinal desde 13/12 08:00.', 'Danilo', 'sistema', 'aviso automático do WhatsApp', true, 'cancelada', 'Fim de semana: sem aviso ao Danilo (entra no resumo de segunda).', '2026-12-13 08:10-03');
select set_config('dtcar.agora', '2026-12-14 07:00:05-03', false);
do $$ declare i bigint; t text; f public.whatsapp_fila; begin
  perform set_config('dtcar.agora', '2026-12-13 12:00:00-03', false);
  if public.whatsapp_resumo_segunda() is not null then raise exception 'FALHOU 7-: resumo não pode sair no fim de semana'; end if;
  perform set_config('dtcar.agora', '2026-12-14 07:00:05-03', false);
  i := public.whatsapp_resumo_segunda();
  if i is null then raise exception 'FALHOU 7a: resumo não saiu'; end if;
  select * into f from public.whatsapp_fila where id = i;
  t := f.texto;
  if f.status <> 'pendente' or f.liberar_em is not null then raise exception 'FALHOU 7b: resumo deve sair já na segunda 7h (%, %)', f.status, f.liberar_em; end if;
  if t not like '%sáb 12/12%' or t not like '%Sábado — 2 msg%' or t not like '%Domingo — 1 msg%' or t like '%de sexta de manhã%' or t like '%Propaganda: 1%' = false then
    raise exception 'FALHOU 7c: texto do resumo: %', t; end if;
  if t not like '%Avisos do sistema que ficaram sem mandar* — 1%' or t not like '%motor do WhatsApp no tablet%' then raise exception 'FALHOU 7d: avisos do sistema: %', t; end if;
  if (select count(*) from public.whatsapp_mensagens where msg_id in ('D1','D2','D3') and resumida_em is not null) <> 3 then raise exception 'FALHOU 7e: não marcou como resumidas'; end if;
  if public.whatsapp_resumo_segunda() is not null then raise exception 'FALHOU 7f: resumo saiu duas vezes'; end if;
  raise notice 'resumo: %', t;
end $$;

-- 8. "fila parada" não acusa o que está esperando a abertura do horário de serviço
select set_config('dtcar.agora', '', false);
delete from public.whatsapp_fila;
insert into public.whatsapp_fila (telefone, texto, cliente_nome, origem, pedido_por, interno, fora_horario, criado_em, liberar_em)
 values ('5527997696545', 'esperando as 13h', 'Danilo', 'sistema', 'aviso automático do WhatsApp', true, true, now() - interval '3 hours', now() + interval '1 hour');
do $$ declare r jsonb; begin
  r := public.whatsapp_vigiar();
  if r -> 'alertas' ? 'fila' then raise exception 'FALHOU 8a: acusou fila parada de mensagem que espera o horário: %', r; end if;
  update public.whatsapp_fila set liberar_em = now() - interval '40 minutes';
  update public.whatsapp_conexao set situacao = 'conectado' where id = 1;
  insert into public.whatsapp_sessao (chave, valor) values ('creds', '{"registered": true}'::jsonb) on conflict (chave) do update set valor = excluded.valor;
  r := public.whatsapp_vigiar();
  if not (r -> 'alertas' ? 'fila') then raise exception 'FALHOU 8b: deveria acusar fila parada de verdade: %', r; end if;
end $$;

-- 9. agendamento e permissões
do $$ begin
  if (select count(*) from cron.job where jobname = 'dtcar-zap-resumo-segunda-reforco') <> 1 or (select schedule from cron.job where jobname = 'dtcar-zap-resumo-segunda') <> '0 10 * * 1' then raise exception 'FALHOU 9a: agendamento'; end if;
  if (select count(*) from cron.job where jobname = 'dtcar-zap-resumo-segunda') <> 1 then raise exception 'FALHOU 9b: duplicado'; end if;
  if has_table_privilege('authenticated', 'public.whatsapp_fds_respostas', 'select') or has_table_privilege('anon', 'public.whatsapp_fds_resumos', 'select') then raise exception 'FALHOU 9c: tabelas abertas'; end if;
  if has_function_privilege('anon', 'public.whatsapp_resumo_segunda(boolean)', 'execute') or has_function_privilege('authenticated', 'public.whatsapp_fds_responder(public.whatsapp_mensagens)', 'execute') then raise exception 'FALHOU 9d: função aberta'; end if;
  raise notice 'v84 OK';
end $$;
select 'v84 OK';
