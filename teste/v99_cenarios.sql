-- Cenários do supabase/v99.sql (teste/teste_v99.sh): o Jarvis vigia o WhatsApp da oficina, só leitura e sem dado pessoal. Dados fictícios.
\set ON_ERROR_STOP 1
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FALHOU: %', m; end if; end $$;
create or replace function pg_temp.erro(cmd text, trecho text) returns void language plpgsql as $$
begin
  begin execute cmd; exception when others then
    if sqlerrm ilike '%' || trecho || '%' then return; end if;
    raise exception 'FALHOU: esperava erro com "%", veio "%"', trecho, sqlerrm;
  end;
  raise exception 'FALHOU: esperava erro com "%" e passou', trecho;
end $$;
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999997', 'danilo99@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999997', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
delete from public.whatsapp_mensagens where jid like '5527999%@s.whatsapp.net';
insert into public.whatsapp_conexao (id) values (1) on conflict (id) do nothing;
update public.whatsapp_conexao set situacao = 'conectado', numero = '5527988887777', detalhe = 'ok, linha 5527988887777', alerta_telefone = '5527977776666',
  motor_visto = now(), motor_info = '{"conectado": true}', vigiado_em = now(),
  alertas = jsonb_build_object('fila_parada', jsonb_build_object('texto', 'Fila parada: fale com +55 27 97777-6666', 'desde', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS')))
 where id = 1;
-- duas conversas sem resposta (uma de 5 h) e uma já lida/respondida
insert into public.whatsapp_mensagens (jid, telefone, nome, de_mim, texto, em, lida) values
  ('5527999000001@s.whatsapp.net', '5527999000001', 'Maria Cliente', false, 'Minha senha é 1234, pode olhar o carro?', now() - interval '5 hours', false),
  ('5527999000002@s.whatsapp.net', '5527999000002', 'João Cliente', false, 'Bom dia, quanto ficou?', now() - interval '3 hours', false),
  ('5527999000003@s.whatsapp.net', '5527999000003', 'Ana Cliente', true, 'Pronto, pode buscar', now() - interval '4 hours', true);

do $$
declare r jsonb; t text; n_lidas_antes int; n_msgs int;
begin
  select count(*) into n_lidas_antes from public.whatsapp_mensagens where lida; select count(*) into n_msgs from public.whatsapp_mensagens;
  perform set_config('request.jwt.claim.role', 'service_role', false);
  r := public.jarvis_whatsapp_situacao();
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  t := r::text;
  -- o que o vigia precisa
  perform pg_temp.ok(r ->> 'situacao' = 'conectado' and r ->> 'motor_do_android' = 'ligado e conectado' and (r ->> 'nao_lidas')::int >= 2 and r ? 'fila' and r ? 'envio_agora'
    and r ? 'no_horario_de_envio' and r ? 'vigiado_em', 'traz situação, motor, não lidas, fila, envio e horário: ' || t);
  perform pg_temp.ok(jsonb_array_length(r -> 'alertas') = 1 and r -> 'alertas' -> 0 ->> 'tipo' = 'fila_parada', 'traz o alerta aberto');
  perform pg_temp.ok((r ->> 'sem_resposta_quantidade')::int = 2 and (r ->> 'sem_resposta_mais_antiga_horas')::numeric between 4.9 and 5.2, 'sem resposta: só quantidade e espera: ' || t);
  -- o que NÃO pode sair
  perform pg_temp.ok(t !~ '5527' and t !~ '9777' and t !~ '8888', 'nenhum telefone no resultado: ' || t);
  perform pg_temp.ok(t !~* 'Maria|João|Ana Cliente|senha|quanto ficou', 'nenhum nome nem texto de cliente: ' || t);
  perform pg_temp.ok(not (r ? 'numero') and not (r ? 'alerta_telefone') and not (r ? 'regras') and not (r ? 'sem_resposta'), 'campos pessoais fora');
  perform pg_temp.ok(r -> 'alertas' -> 0 ->> 'texto' ilike '%(número)%', 'telefone dentro do texto do alerta trocado');
  -- só leitura: nada marcado como lido, nada novo
  perform pg_temp.ok((select count(*) from public.whatsapp_mensagens where lida) = n_lidas_antes and (select count(*) from public.whatsapp_mensagens) = n_msgs, 'não marcou lida nem gravou');
  -- sem service_role
  perform pg_temp.erro($c$select public.jarvis_whatsapp_situacao()$c$, 'Só a função jarvis-consulta');
  perform pg_temp.erro($c$set local role anon; select public.jarvis_whatsapp_situacao()$c$, 'permission denied');
  reset role;
  perform pg_temp.erro($c$set local role authenticated; select public.jarvis_whatsapp_situacao()$c$, 'permission denied');
  reset role;
  perform pg_temp.ok(has_function_privilege('service_role', 'public.jarvis_whatsapp_situacao()', 'execute') and not has_function_privilege('authenticated', 'public.jarvis_whatsapp_situacao()', 'execute'), 'permissões');
  raise notice 'v99: todos os cenários passaram';
end $$;
