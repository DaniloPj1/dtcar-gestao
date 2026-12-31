-- Cenários do supabase/v98.sql (teste/teste_v98.sh): baixa de O.S. e desfazer pelo Jarvis. Dados fictícios. Para no primeiro que falhar.
\set ON_ERROR_STOP 1
create or replace function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if c is not true then raise exception 'FALHOU: %', m; end if; end $$;
-- erro esperado
create or replace function pg_temp.erro(cmd text, trecho text) returns void language plpgsql as $$
begin
  begin execute cmd; exception when others then
    if sqlerrm ilike '%' || trecho || '%' then return; end if;
    raise exception 'FALHOU: esperava erro com "%", veio "%"', trecho, sqlerrm;
  end;
  raise exception 'FALHOU: esperava erro com "%" e passou', trecho;
end $$;
-- chama como a função jarvis-consulta chama: papel service_role no banco e no token
create or replace function pg_temp.jarvis(cmd text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform set_config('request.jwt.claim.role', 'service_role', false);
  execute 'select ' || cmd into r;
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  return r;
exception when others then
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  raise;
end $$;

insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999998', 'danilo98@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999998', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
-- limpeza para poder rodar de novo
delete from public.agente_acoes where pedido like '[teste98]%';
delete from public.boletos where os_numero like '98%';
delete from public.receber where ordem_id in (select id from public.ordens where numero between 9801 and 9899);
delete from public.recibos where ordem_id in (select id from public.ordens where numero between 9801 and 9899);
delete from public.os_itens where ordem_id in (select id from public.ordens where numero between 9801 and 9899);
delete from public.eventos where ordem_id in (select id from public.ordens where numero between 9801 and 9899);
delete from public.ordens where numero between 9801 and 9899;
insert into public.clientes (id, nome, codigo) values ('00000000-0000-0000-0000-000000009800', 'Cliente Teste98', 9800) on conflict (id) do nothing;
insert into public.veiculos (id, placa, marca, modelo, ano, cliente_id) values ('00000000-0000-0000-0000-000000009801', 'TST9A98', 'Fiat', 'Uno', '2015', '00000000-0000-0000-0000-000000009800') on conflict (id) do nothing;
create or replace function pg_temp.nova_os(n int, st text) returns void language sql as $$
  insert into public.ordens (numero, status, cliente_id, veiculo_id, cliente, veiculo, km_entrada)
  values (n, st, '00000000-0000-0000-0000-000000009800', '00000000-0000-0000-0000-000000009801', '{"nome": "Cliente Teste98"}', '{"placa": "TST9A98", "marca": "Fiat", "modelo": "Uno"}', 1000) $$;

do $$
declare r jsonb; n int; o public.ordens; v_rec int; v_rec2 int; v_id uuid; v_ids jsonb;
begin
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  -- O.S. 9801: entregue, R$ 500 a receber (itens pelo próprio Jarvis, como na vida real)
  perform pg_temp.nova_os(9801, 'diagnostico');
  perform pg_temp.jarvis($c$public.jarvis_lancar_itens_os('{"numero": 9801, "pedido": "[teste98] itens", "itens": [{"tipo": "servico", "descricao": "SERVICO A", "qtd": 1, "valor_unit": 300}, {"tipo": "servico", "descricao": "SERVICO B", "qtd": 1, "valor_unit": 200}]}', true)$c$);
  update public.ordens set status = 'entregue' where numero = 9801;
  perform pg_temp.ok((select total from public.ordens where numero = 9801) = 500, 'O.S. 9801 com total 500');

  -- 1. prévia não grava nada
  select count(*) into n from public.recibos;
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801, "forma": "PIX"}', false)$c$);
  perform pg_temp.ok((r->>'pode_receber')::boolean and (r->>'gravado')::boolean is not true and (r->>'valor')::numeric = 500 and (r->>'falta_receber')::numeric = 500
    and (r->>'vai_fechar')::boolean and r->>'forma' = 'PIX' and r->>'conta_entrada' is not null and r->>'cliente' = 'Cliente Teste98', 'prévia traz O.S., cliente, total, valor, forma, conta e fecha: ' || r::text);
  perform pg_temp.ok((select count(*) from public.recibos) = n, 'prévia não gravou recibo');

  -- 2. forma não dita: não grava, nem na gravação
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801}', true)$c$);
  perform pg_temp.ok((r->>'pode_receber')::boolean is false and r->>'erros' ilike '%Forma%', 'sem forma recusa: ' || r::text);
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801, "forma": "Cheque"}', true)$c$);
  perform pg_temp.ok((r->>'pode_receber')::boolean is false, 'forma inventada recusa');
  perform pg_temp.ok((select count(*) from public.recibos) = n, 'nenhuma gravação sem forma');

  -- 3. valor acima do saldo recusa
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801, "forma": "PIX", "valor": 600}', true)$c$);
  perform pg_temp.ok((r->>'pode_receber')::boolean is false and r->>'erros' ilike '%maior que o saldo%', 'valor acima do saldo recusa');
  perform pg_temp.ok((select count(*) from public.recibos) = n, 'acima do saldo não gravou');

  -- 4. campo que não é do recebimento recusa
  perform pg_temp.erro($c$select pg_temp.jarvis('public.jarvis_receber_os(''{"numero": 9801, "forma": "PIX", "cliente_id": "x"}'', true)')$c$, 'só informa');

  -- 5. baixa parcial
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801, "forma": "pix", "valor": 200, "pedido": "[teste98] parcial"}', true)$c$);
  v_rec := (r->>'recibo')::int;
  perform pg_temp.ok((r->>'gravado')::boolean and v_rec is not null and (r->>'fechada')::boolean is not true and (r->>'valor')::numeric = 200, 'baixa parcial gravou: ' || r::text);
  select * into o from public.ordens where numero = 9801;
  perform pg_temp.ok(o.recebido = 200 and o.finalizada_em is null and o.status = 'entregue', 'parcial: recebido 200, O.S. segue aberta');
  perform pg_temp.ok(exists (select 1 from public.agente_acoes where ferramenta = 'receber_os' and registro = (select id::text from public.recibos where numero = v_rec)), 'parcial ficou no histórico');

  -- 6. "sim" repetido (mesmo valor, na hora): não grava de novo
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801, "forma": "PIX", "valor": 200}', true)$c$);
  perform pg_temp.ok((r->>'pode_receber')::boolean is false and r->>'erros' ilike '%10 minutos%', 'repetido recusa');
  perform pg_temp.ok((select count(*) from public.recibos where ordem_id = o.id and not cancelado) = 1, 'só um recibo');

  -- 7. o resto: quita e fecha
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801, "forma": "Dinheiro", "pedido": "[teste98] resto"}', true)$c$);
  v_rec2 := (r->>'recibo')::int;
  perform pg_temp.ok((r->>'gravado')::boolean and (r->>'fechada')::boolean and (r->>'valor')::numeric = 300, 'resto quita e fecha: ' || r::text);
  select * into o from public.ordens where numero = 9801;
  perform pg_temp.ok(o.recebido = 500 and o.finalizada_em is not null, 'O.S. fechada com recebido 500');
  perform pg_temp.ok((select conta_destino from public.recibos where numero = v_rec2) ~* 'esp[eé]cie', 'dinheiro entra na conta Espécie');

  -- 8. O.S. já quitada
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801, "forma": "PIX", "valor": 10}', true)$c$);
  perform pg_temp.ok((r->>'pode_receber')::boolean is false, 'O.S. quitada recusa: ' || r::text);

  -- 9. desfazer: prévia não cancela; gravar cancela, reabre a O.S., marca o histórico; de novo recusa
  r := pg_temp.jarvis(format($c$public.jarvis_fazer_desfazer('cancelar_recibo', '{"numero": %s, "pedido": "[teste98] desfaz"}', false)$c$, v_rec2));
  perform pg_temp.ok((r->>'gravado')::boolean is not true and (select not cancelado from public.recibos where numero = v_rec2), 'prévia do cancelamento não cancela');
  r := pg_temp.jarvis(format($c$public.jarvis_fazer_desfazer('cancelar_recibo', '{"numero": %s, "pedido": "[teste98] desfaz"}', true)$c$, v_rec2));
  select * into o from public.ordens where numero = 9801;
  perform pg_temp.ok((r->>'gravado')::boolean and (select cancelado from public.recibos where numero = v_rec2) and o.recebido = 200 and o.finalizada_em is null,
    'recibo cancelado, O.S. reaberta com recebido 200: ' || r::text);
  perform pg_temp.ok((select desfeita_em is not null from public.agente_acoes where ferramenta = 'receber_os' and registro = (select id::text from public.recibos where numero = v_rec2)), 'histórico marcou desfeito');
  perform pg_temp.erro(format($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''cancelar_recibo'', ''{"numero": %s}'', true)')$c$, v_rec2), 'Só desfaço');
  -- depois de desfeito dá para receber o resto de novo (e é um recibo novo, não ressuscita o velho)
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801, "forma": "PIX", "pedido": "[teste98] de novo"}', true)$c$);
  perform pg_temp.ok((r->>'gravado')::boolean and (r->>'fechada')::boolean and (r->>'recibo')::int <> v_rec2, 'recebe de novo depois de desfazer');

  -- 10. desfazer depois de alguém mexer
  --   (a) recibo lançado na tela (sem histórico do agente): recusa
  insert into public.recibos (ordem_id, cliente_id, pagador, valor, forma, conta_destino, data, obs) select id, cliente_id, 'Cliente Teste98', 1, 'PIX', 'Sicredi', current_date, 'feito na tela' from public.ordens where numero = 9801;
  perform pg_temp.erro(format($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''cancelar_recibo'', ''{"numero": %s}'', true)')$c$, (select max(numero) from public.recibos)), 'Só desfaço');
  delete from public.recibos where obs = 'feito na tela';
  --   (b) recibo do agente que a pessoa já cancelou na tela: recusa (não cancela duas vezes)
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801, "forma": "PIX", "valor": 1, "pedido": "[teste98] x"}', true)$c$);
  update public.ordens set status = 'entregue', finalizada_em = null where numero = 9801;
  select numero into v_rec from public.recibos where ordem_id = (select id from public.ordens where numero = 9801) and not cancelado order by criado_em desc limit 1;
  update public.recibos set cancelado = true, cancelado_motivo = 'cancelado na tela' where numero = v_rec;
  perform pg_temp.erro(format($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''cancelar_recibo'', ''{"numero": %s}'', true)')$c$, v_rec), 'já está cancelado');
  --   (c) passou de 3 dias: recusa
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9801, "forma": "PIX", "valor": 2, "pedido": "[teste98] velho"}', true)$c$);
  v_rec := (r->>'recibo')::int;
  update public.agente_acoes set em = now() - interval '4 days' where ferramenta = 'receber_os' and registro = (select id::text from public.recibos where numero = v_rec);
  perform pg_temp.erro(format($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''cancelar_recibo'', ''{"numero": %s}'', true)')$c$, v_rec), 'últimos 3 dias');

  -- 11. parcela com boleto emitido: recusa a baixa por voz
  perform pg_temp.nova_os(9802, 'entregue');
  update public.ordens set total = 400 where numero = 9802;
  insert into public.receber (id, ordem_id, cliente_id, cliente_nome, descricao, forma, parcela, parcelas, valor, vencimento, status)
  values ('00000000-0000-0000-0000-000000009820', (select id from public.ordens where numero = 9802), '00000000-0000-0000-0000-000000009800', 'Cliente Teste98', 'teste', 'Boleto', 1, 1, 400, current_date + 5, 'aberta');
  insert into public.boletos (receber_id, ordem_id, os_numero, valor, vencimento, nosso_numero, situacao)
  values ('00000000-0000-0000-0000-000000009820', (select id from public.ordens where numero = 9802), '9802', 400, current_date + 5, '098000001', 'registrado');
  perform pg_temp.erro($c$select pg_temp.jarvis('public.jarvis_receber_os(''{"numero": 9802, "forma": "PIX"}'', true)')$c$, 'boleto emitido');
  perform pg_temp.erro($c$select pg_temp.jarvis('public.jarvis_receber_os(''{"numero": 9802, "forma": "PIX"}'', false)')$c$, 'boleto emitido');
  perform pg_temp.ok((select count(*) from public.recibos where ordem_id = (select id from public.ordens where numero = 9802)) = 0, 'boleto: nada gravado');
  --   sem boleto ativo (baixado ou rejeitado) a mesma O.S. recebe normalmente
  update public.boletos set situacao = 'baixado' where nosso_numero = '098000001';
  r := pg_temp.jarvis($c$public.jarvis_receber_os('{"numero": 9802, "forma": "PIX", "valor": 100}', false)$c$);
  perform pg_temp.ok((r->>'pode_receber')::boolean, 'boleto baixado não trava: ' || r::text);

  -- 12. O.S. aberta pelo Jarvis: desfazer cancela (só na entrada, só se o agente abriu, sem recibo válido)
  r := pg_temp.jarvis($c$public.jarvis_abrir_os('{"placa": "TST9A98", "km": 1200, "reclamacao": "TESTE98 revisar", "pedido": "[teste98] abrir"}', true)$c$);
  perform pg_temp.ok((r->>'gravado')::boolean and (r->>'numero') is not null, 'O.S. aberta pelo Jarvis: ' || r::text);
  n := (r->>'numero')::int;
  perform pg_temp.jarvis(format($c$public.jarvis_lancar_itens_os('{"numero": %s, "pedido": "[teste98] itens", "itens": [{"tipo": "servico", "descricao": "ITEM X", "qtd": 1, "valor_unit": 50}, {"tipo": "servico", "descricao": "ITEM Y", "qtd": 1, "valor_unit": 70}]}', true)$c$, n));
  -- 12a. tirar um item do Jarvis; item de fora recusa
  select jsonb_agg(id) into v_ids from public.os_itens where ordem_id = (select id from public.ordens where numero = n) and descricao = 'ITEM X';
  r := pg_temp.jarvis(format($c$public.jarvis_fazer_desfazer('alterar_os', '{"numero": %s, "itens_remover": %s, "pedido": "[teste98] tirar"}', false)$c$, n, v_ids));
  perform pg_temp.ok((select count(*) from public.os_itens where ordem_id = (select id from public.ordens where numero = n)) = 2, 'prévia de tirar item não tirou');
  r := pg_temp.jarvis(format($c$public.jarvis_fazer_desfazer('alterar_os', '{"numero": %s, "itens_remover": %s, "pedido": "[teste98] tirar"}', true)$c$, n, v_ids));
  perform pg_temp.ok((r->>'gravado')::boolean and (select count(*) from public.os_itens where ordem_id = (select id from public.ordens where numero = n)) = 1
    and (select total from public.ordens where numero = n) = 70, 'item tirado, total 70: ' || r::text);
  insert into public.os_itens (ordem_id, tipo, descricao, qtd, valor_unit, custo_unit, desconto, aprovado) select id, 'servico', 'ITEM DA TELA', 1, 10, 0, 0, true from public.ordens where numero = n;
  select jsonb_agg(id) into v_ids from public.os_itens where ordem_id = (select id from public.ordens where numero = n) and descricao = 'ITEM DA TELA';
  perform pg_temp.erro(format($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''alterar_os'', ''{"numero": %s, "itens_remover": %s}'', true)')$c$, n, v_ids), 'não foi lançado pelo Jarvis');
  --   a tela mexeu no item do Jarvis depois (apagou): recusa em vez de inventar
  -- 12b. a O.S. de fora (aberta na tela) não cancela
  perform pg_temp.nova_os(9803, 'diagnostico');
  perform pg_temp.erro($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''alterar_os'', ''{"numero": 9803, "acao": "cancelar"}'', true)')$c$, 'Só cancelo por aqui');
  -- 12c. com recibo válido a O.S. do Jarvis não cancela (e itens não saem)
  update public.ordens set status = 'execucao' where numero = n;
  perform pg_temp.erro(format($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''alterar_os'', ''{"numero": %s, "acao": "cancelar"}'', true)')$c$, n), 'já saiu da entrada');
  update public.ordens set status = 'diagnostico' where numero = n;
  r := pg_temp.jarvis(format($c$public.jarvis_fazer_desfazer('alterar_os', '{"numero": %s, "acao": "cancelar", "motivo": "teste98", "pedido": "[teste98] cancela"}', false)$c$, n));
  perform pg_temp.ok((select status from public.ordens where numero = n) = 'diagnostico', 'prévia do cancelamento não cancelou');
  r := pg_temp.jarvis(format($c$public.jarvis_fazer_desfazer('alterar_os', '{"numero": %s, "acao": "cancelar", "motivo": "teste98", "pedido": "[teste98] cancela"}', true)$c$, n));
  perform pg_temp.ok((select status from public.ordens where numero = n) = 'cancelado', 'O.S. do Jarvis cancelada (fica no histórico, não some): ' || r::text);
  perform pg_temp.ok((select count(*) from public.ordens where numero = n) = 1, 'a O.S. não foi apagada');
  perform pg_temp.ok((select desfeita_em is not null from public.agente_acoes where ferramenta = 'abrir_os' and registro = (select id::text from public.ordens where numero = n)), 'histórico da abertura marcado desfeito');
  perform pg_temp.erro(format($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''alterar_os'', ''{"numero": %s, "acao": "cancelar"}'', true)')$c$, n), 'Só cancelo por aqui');

  -- 13. outras ações de alterar_os não passam pela porta de desfazer
  perform pg_temp.erro($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''alterar_os'', ''{"numero": 9803, "acao": "excluir"}'', true)')$c$, 'só desfaz');
  perform pg_temp.erro($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''transferir'', ''{"valor": 1}'', true)')$c$, 'só desfaz');
  perform pg_temp.erro($c$select pg_temp.jarvis('public.jarvis_fazer_desfazer(''alterar_os'', ''{"numero": 9803, "acao": "cancelar", "cliente_id": "x"}'', true)')$c$, 'só informa');

  -- 14. sem service_role: com o token comum e com o papel authenticated
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  perform pg_temp.erro($c$select public.jarvis_receber_os('{"numero": 9801, "forma": "PIX"}', false)$c$, 'Só a função jarvis-consulta');
  perform pg_temp.erro($c$select public.jarvis_fazer_desfazer('cancelar_recibo', '{"numero": 1}', false)$c$, 'Só a função jarvis-consulta');
  raise notice 'etapa 1 ok';
end $$;

-- papéis de banco: anon e authenticated nem executam; service_role executa
do $$
declare r jsonb;
begin
  perform pg_temp.erro($c$set local role anon; select public.jarvis_receber_os('{"numero": 9801, "forma": "PIX"}', false)$c$, 'permission denied');
  reset role;
  perform pg_temp.erro($c$set local role authenticated; select public.jarvis_fazer_desfazer('cancelar_recibo', '{"numero": 1}', false)$c$, 'permission denied');
  reset role;
  perform pg_temp.ok(has_function_privilege('service_role', 'public.jarvis_receber_os(jsonb,boolean)', 'execute')
    and has_function_privilege('service_role', 'public.jarvis_fazer_desfazer(text,jsonb,boolean)', 'execute')
    and not has_function_privilege('authenticated', 'public.jarvis_receber_os(jsonb,boolean)', 'execute')
    and not has_function_privilege('anon', 'public.jarvis_fazer_desfazer(text,jsonb,boolean)', 'execute'), 'permissões das funções');
  raise notice 'v98: todos os cenários passaram';
end $$;
