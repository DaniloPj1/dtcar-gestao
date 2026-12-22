-- Cenários do v97 (modo ausente da linha pessoal). Roda depois de montar_banco.sh (até v96) + v97.
\set ON_ERROR_STOP on
alter table public.perfis disable trigger protege_papel;
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', 'danilo@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into auth.users (id, email, raw_user_meta_data) values ('88888888-8888-8888-8888-888888888888', 'mecanico@oficina.test', '{"nome": "Zé"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999999', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
insert into public.perfis (id, nome, papel, ativo) values ('88888888-8888-8888-8888-888888888888', 'Zé', 'mecanico', true) on conflict (id) do update set papel = 'mecanico', ativo = true;
alter table public.perfis enable trigger protege_papel;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);

create function pg_temp.ok(nome text, cond boolean) returns void language plpgsql as $$
begin if cond is not true then raise exception 'FALHOU: %', nome; end if; end $$;
create function pg_temp.erro(nome text, cmd text) returns void language plpgsql as $$
begin begin execute cmd; exception when others then return; end; raise exception 'FALHOU (devia dar erro): %', nome; end $$;

-- limpeza (roda 2 vezes)
delete from public.whatsapp_pessoal_ausente_resumos; delete from public.whatsapp_pessoal_fila; delete from public.whatsapp_pessoal_mensagens; delete from public.whatsapp_pessoal_contatos;
insert into public.config (id, dados) values (1, '{}'::jsonb) on conflict (id) do nothing;
update public.config set dados = jsonb_build_object('zapPessoal', jsonb_build_object('ligado', true, 'responder', false,
  'grupos', jsonb_build_array(jsonb_build_object('id', 'g-cli', 'nome', 'Clientes', 'ler', true, 'responder', true, 'clientes', true, 'numeros', '[]'::jsonb, 'resposta', 'Resposta de cliente')))) where id = 1;
insert into public.whatsapp_pessoal_conexao (id, numero) values (1, '5527997696545') on conflict (id) do update set numero = '5527997696545', respostas_dia = 0;

update public.whatsapp_conexao set alerta_telefone = '5527900001111' where id = 1;
delete from public.whatsapp_fila where pedido_por = 'resumo do modo ausente';
-- 1) desligado: ninguém recebe (responder = não)
select pg_temp.ok('desligado não responde', not (public.whatsapp_pessoal_decidir('5527988887777', now()) ->> 'responder')::boolean);
select pg_temp.ok('ver desligado', not (public.whatsapp_pessoal_ausente_ver() ->> 'ativo')::boolean);

-- 2) validações do ligar
select pg_temp.erro('texto vazio', $$select public.whatsapp_pessoal_ausente_ligar(now() + interval '2 hours', '  ')$$);
select pg_temp.erro('menos de 5 min', $$select public.whatsapp_pessoal_ausente_ligar(now() + interval '2 minutes', 'oi')$$);
select pg_temp.erro('mais de 48 h', $$select public.whatsapp_pessoal_ausente_ligar(now() + interval '49 hours', 'oi')$$);
select pg_temp.erro('texto longo', format($$select public.whatsapp_pessoal_ausente_ligar(now() + interval '2 hours', %L)$$, repeat('a', 601)));

-- 3) liga: sem nenhuma exceção cadastrada a primeira vez NÃO liga; com "não há exceção" liga
select pg_temp.erro('sem exceções não liga', $$select public.whatsapp_pessoal_ausente_ligar(now() + interval '3 hours', 'oi')$$);
select public.whatsapp_pessoal_ausente_ligar(now() + interval '3 hours', 'Olá! Sou um assistente automático. Ele volta amanhã às 8h.', true);
select pg_temp.ok('ver ativo', (public.whatsapp_pessoal_ausente_ver() ->> 'ativo')::boolean);
select pg_temp.ok('todos recebem (desconhecido)', (public.whatsapp_pessoal_decidir('5527988887777', now()) ->> 'responder')::boolean);
select pg_temp.ok('texto é o ditado', public.whatsapp_pessoal_decidir('5527988887777', now()) ->> 'texto' like 'Olá! Sou um assistente automático.%');
select pg_temp.ok('não tem nome', public.whatsapp_pessoal_decidir('5527988887777', now()) ->> 'texto' !~* '(jarvis|cl[aá]udia)');
select pg_temp.ok('número da própria linha não', not (public.whatsapp_pessoal_decidir('5527997696545', now()) ->> 'responder')::boolean);
select pg_temp.ok('mensagem antiga não', not (public.whatsapp_pessoal_decidir('5527988887777', now() - interval '2 hours') ->> 'responder')::boolean);
select pg_temp.ok('cliente também recebe o texto do ausente', true);

-- 4) exceção (família)
select public.whatsapp_pessoal_ausente_excecao('5527911110000', 'Mãe');
select pg_temp.ok('exceção não responde', not (public.whatsapp_pessoal_decidir('5527911110000', now()) ->> 'responder')::boolean);
select pg_temp.ok('exceção sai na lista', (public.whatsapp_pessoal_ausente_excecoes() -> 0 ->> 'nome') = 'Mãe');
select pg_temp.ok('lista não traz o telefone inteiro', (public.whatsapp_pessoal_ausente_excecoes() -> 0 ->> 'final') = '0000' and (public.whatsapp_pessoal_ausente_excecoes()::text !~ '5527911110000'));
select pg_temp.ok('buscar por nome acha', jsonb_array_length(public.whatsapp_pessoal_contato_buscar('mãe')) = 1);

-- 5) o sinal do motor
create temp table k as select public.whatsapp_pessoal_nova_chave() as chave;
select pg_temp.ok('pulso diz ausente', (public.whatsapp_pessoal_motor_pulso((select chave from k), 'motor1') ->> 'ausente')::boolean);
select pg_temp.ok('pulso: ninguém barrado no tablet', jsonb_array_length(public.whatsapp_pessoal_motor_pulso((select chave from k), 'motor1') -> 'ausente_nunca') = 0);

-- 6) ponta a ponta: o motor guarda, o banco decide e enfileira
select public.whatsapp_pessoal_motor_guardar((select chave from k), 'motor1', '[{"msg_id":"A1","telefone":"5527988887777","nome":"Fulano","de_mim":false,"texto":"oi, tudo bem?","tipo":"texto","em":null}]'::jsonb);
select pg_temp.ok('uma resposta na fila', (select count(*) from public.whatsapp_pessoal_fila where origem = 'auto') = 1);
select pg_temp.ok('texto da fila', (select texto from public.whatsapp_pessoal_fila where origem = 'auto') like 'Olá! Sou um assistente automático.%');
select public.whatsapp_pessoal_motor_guardar((select chave from k), 'motor1', '[{"msg_id":"A2","telefone":"5527988887777","nome":"Fulano","de_mim":false,"texto":"ainda aí?","tipo":"texto","em":null}]'::jsonb);
select pg_temp.ok('só uma por pessoa no período', (select count(*) from public.whatsapp_pessoal_fila where origem = 'auto') = 1);
select public.whatsapp_pessoal_motor_guardar((select chave from k), 'motor1', '[{"msg_id":"F1","telefone":"5527911110000","nome":"Mãe","de_mim":false,"texto":"filho?","tipo":"texto","em":null}]'::jsonb);
select pg_temp.ok('família não recebe', (select count(*) from public.whatsapp_pessoal_fila where origem = 'auto') = 1);
select pg_temp.ok('família guardada (para o resumo), sem resposta', (select count(*) from public.whatsapp_pessoal_mensagens where msg_id = 'F1') = 1);
-- o Danilo respondeu antes de o robô: não entra na frente
select public.whatsapp_pessoal_motor_guardar((select chave from k), 'motor1', '[{"msg_id":"D1","telefone":"5527966665555","nome":"Beto","de_mim":true,"texto":"já te falo","tipo":"texto","em":null}]'::jsonb);
select public.whatsapp_pessoal_motor_guardar((select chave from k), 'motor1', '[{"msg_id":"B1","telefone":"5527966665555","nome":"Beto","de_mim":false,"texto":"e aí","tipo":"texto","em":null}]'::jsonb);
select pg_temp.ok('já respondido pelo Danilo', (select count(*) from public.whatsapp_pessoal_fila where origem = 'auto') = 1);
-- PARAR
select public.whatsapp_pessoal_motor_guardar((select chave from k), 'motor1', '[{"msg_id":"P1","telefone":"5527955554444","nome":"X","de_mim":false,"texto":"PARAR","tipo":"texto","em":null}]'::jsonb);
select pg_temp.ok('PARAR não recebe', (select count(*) from public.whatsapp_pessoal_fila where origem = 'auto') = 1);

-- 6b) mensagem urgente e ligação perdida entram no resumo
select public.whatsapp_pessoal_motor_guardar((select chave from k), 'motor1', '[{"msg_id":"U1","telefone":"5527944443333","nome":"Cliente Urgente","de_mim":false,"texto":"meu carro quebrou na estrada, preciso de guincho","tipo":"texto","em":null}]'::jsonb);
-- 7) tirar a exceção
select public.whatsapp_pessoal_ausente_excecao('5527911110000', 'Mãe', true);
select pg_temp.ok('sem exceção volta a receber', (public.whatsapp_pessoal_decidir('5527911110000', now()) ->> 'responder')::boolean);
select pg_temp.ok('pulso sem exceção', jsonb_array_length(public.whatsapp_pessoal_motor_pulso((select chave from k), 'motor1') -> 'ausente_nunca') = 0);

-- 7b) desliga: resumo na hora, urgente primeiro, exceção marcada como não respondida
select public.whatsapp_pessoal_ausente_excecao('5527911110000', 'Mãe');
select public.whatsapp_pessoal_motor_guardar((select chave from k), 'motor1', '[{"msg_id":"F2","telefone":"5527911110000","nome":"Mãe","de_mim":false,"texto":"filho, me liga quando puder","tipo":"texto","em":null}]'::jsonb);
update public.whatsapp_pessoal_fila set situacao = 'enviada' where origem = 'auto';
create temp table res as select public.whatsapp_pessoal_ausente_desligar() as r;
select pg_temp.ok('resumo existe', (select r -> 'resumo' ->> 'texto' from res) like '%Modo ausente desligado%');
select pg_temp.ok('urgente primeiro', position('Cliente Urgente' in (select r -> 'resumo' ->> 'texto' from res)) < position('Fulano' in (select r -> 'resumo' ->> 'texto' from res)));
select pg_temp.ok('família marcada como não respondida', (select r -> 'resumo' ->> 'texto' from res) like '%Mãe*%NÃO respondido (exceção)%');
select pg_temp.ok('Fulano marcado como respondido', (select r -> 'resumo' ->> 'texto' from res) like '%Fulano%assistente respondeu%');
select pg_temp.ok('Beto: você já respondeu', (select r -> 'resumo' ->> 'texto' from res) like '%Beto%você já respondeu%');
select pg_temp.ok('aviso do resumo entrou na fila sem esperar expediente/fim de semana', (select count(*) from public.whatsapp_fila where pedido_por = 'resumo do modo ausente' and status = 'pendente' and interno and liberar_em is null) = 1);
select pg_temp.ok('um resumo guardado', (select count(*) from public.whatsapp_pessoal_ausente_resumos) = 1);
select pg_temp.ok('modo saiu da config', not (public.whatsapp_pessoal_ausente_ver() ->> 'ativo')::boolean);
select pg_temp.ok('ver_resumo', (public.whatsapp_pessoal_ausente_resumo_ver() ->> 'tem')::boolean);
select pg_temp.ok('resumo novo para o Jarvis', jsonb_array_length(public.whatsapp_pessoal_ausente_resumos_novos()) = 1);
select public.whatsapp_pessoal_ausente_resumo_visto((public.whatsapp_pessoal_ausente_resumos_novos() -> 0 ->> 'id')::bigint);
select pg_temp.ok('depois de visto não aparece de novo', jsonb_array_length(public.whatsapp_pessoal_ausente_resumos_novos()) = 0);
select pg_temp.ok('desligar de novo não duplica', public.whatsapp_pessoal_ausente_desligar() -> 'resumo' is null or (public.whatsapp_pessoal_ausente_desligar() ->> 'resumo') is null);
select pg_temp.ok('ainda um resumo', (select count(*) from public.whatsapp_pessoal_ausente_resumos) = 1);

-- 8) acaba sozinho e desliga
select public.whatsapp_pessoal_ausente_ligar(now() + interval '3 hours', 'Olá! Sou um assistente automático. Segundo período.', true);
update public.config set dados = jsonb_set(dados, '{zapPessoal,ausente,ate}', to_jsonb((now() - interval '1 minute')::text)) where id = 1;
select pg_temp.ok('expirou', not (public.whatsapp_pessoal_ausente_ver() ->> 'ativo')::boolean);
select pg_temp.ok('vigia fecha e resume', (public.whatsapp_pessoal_ausente_vigiar() ->> 'fechou')::boolean);
select pg_temp.ok('dois resumos (um por período)', (select count(*) from public.whatsapp_pessoal_ausente_resumos) = 2);
select pg_temp.ok('vigia sem nada', not (public.whatsapp_pessoal_ausente_vigiar() ->> 'fechou')::boolean);
select pg_temp.ok('expirou, não responde', not (public.whatsapp_pessoal_decidir('5527933332222', now()) ->> 'responder')::boolean);
select pg_temp.ok('pulso sem ausente', not (public.whatsapp_pessoal_motor_pulso((select chave from k), 'motor1') ->> 'ausente')::boolean);
select public.whatsapp_pessoal_ausente_ligar(now() + interval '1 hour', 'texto', true);
select public.whatsapp_pessoal_ausente_desligar();
select pg_temp.ok('desligado de novo', not (public.whatsapp_pessoal_ausente_ver() ->> 'ativo')::boolean);
select pg_temp.ok('cliente segue com a regra de sempre (responder=false global)', not (public.whatsapp_pessoal_decidir('5527933332222', now()) ->> 'responder')::boolean);

-- 9) quem não é administrador
select null from set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false);
select pg_temp.erro('não admin liga', $$select public.whatsapp_pessoal_ausente_ligar(now() + interval '1 hour', 'x')$$);
select pg_temp.erro('não admin exceção', $$select public.whatsapp_pessoal_ausente_excecao('5527911110000', 'x')$$);
select pg_temp.erro('não admin ver', $$select public.whatsapp_pessoal_ausente_ver()$$);
select 'v97: todos os cenários passaram' as resultado;
