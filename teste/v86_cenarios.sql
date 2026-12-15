-- Cenários do v86 (trava do serviço com comissão já paga, conferida item a item). Roda depois de montar_banco.sh (até v85) + v86.
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', 'danilo@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into auth.users (id, email, raw_user_meta_data) values ('88888888-8888-8888-8888-888888888888', 'mecanico@oficina.test', '{"nome": "Zé"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999999', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
insert into public.perfis (id, nome, papel, ativo) values ('88888888-8888-8888-8888-888888888888', 'Zé', 'mecanico', true) on conflict (id) do update set papel = 'mecanico', ativo = true;

create function pg_temp.u(n bigint) returns uuid language sql as $$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into public.funcionarios (id, nome, apelido, perfil_id, comissao_pct, salario, horas_mes)
values (pg_temp.u(9501), 'JOSE DA SILVA', 'Zé', '88888888-8888-8888-8888-888888888888', 40, 2000, 220)
on conflict (id) do update set comissao_pct = 40, perfil_id = excluded.perfil_id;
insert into public.clientes (id, nome) values (pg_temp.u(9600), 'Ana Souza') on conflict (id) do nothing;
insert into public.veiculos (id, cliente_id, placa, marca, modelo) values (pg_temp.u(9601), pg_temp.u(9600), 'ABC1D23', 'Fiat', 'Uno') on conflict (id) do nothing;

-- limpeza para poder rodar de novo
delete from public.comissoes where funcionario_id = pg_temp.u(9501);
delete from public.funcionario_lanc where funcionario_id = pg_temp.u(9501);
delete from public.ordens where id in (pg_temp.u(951), pg_temp.u(952), pg_temp.u(961), pg_temp.u(971));

create function pg_temp.nova_os(n int) returns void language sql as $$
  insert into public.ordens (id, numero, status, cliente_id, veiculo_id, cliente, veiculo, km_entrada, total)
  values (pg_temp.u(n), n, 'execucao', pg_temp.u(9600), pg_temp.u(9601), '{"nome": "Ana Souza"}', '{"placa": "ABC1D23"}', 1000, 0) $$;
-- item antigo (criado antes de qualquer pagamento do teste)
create function pg_temp.item(id bigint, os int, descr text) returns void language sql as $$
  insert into public.os_itens (id, ordem_id, tipo, descricao, qtd, valor_unit, custo_unit, desconto, aprovado, criado_em)
  values (pg_temp.u(id), pg_temp.u(os), 'servico', descr, 1, 100, 0, 0, true, '2026-12-01') $$;
-- item lançado de novo, DEPOIS do pagamento
create function pg_temp.item_novo(id bigint, os int, descr text) returns void language sql as $$
  insert into public.os_itens (id, ordem_id, tipo, descricao, qtd, valor_unit, custo_unit, desconto, aprovado, criado_em)
  values (pg_temp.u(id), pg_temp.u(os), 'servico', descr, 1, 100, 0, 0, true, clock_timestamp()) $$;
create function pg_temp.aponta(os int, itens bigint[]) returns void language sql as $$
  insert into public.servico_apontamentos (ordem_id, os_numero, perfil_id, perfil_nome, situacao, inicio, fim, itens_executados)
  values (pg_temp.u(os), os, '88888888-8888-8888-8888-888888888888', 'Zé', 'finalizado', '2026-12-05 09:00-03', '2026-12-05 10:00-03',
          (select array_agg(pg_temp.u(x)) from unnest(itens) x)) $$;
-- como a tela vê o item na quinzena: devolve ja_lancado (ou null se o item nem aparece)
create function pg_temp.ja(item bigint) returns boolean language sql as $$
  select (i->>'ja_lancado')::boolean from jsonb_array_elements(public.comissao_quinzena('2026-12-01', '2026-12-15', pg_temp.u(9501))) f,
         jsonb_array_elements(f->'itens') i where (i->>'item_id')::uuid = pg_temp.u(item) $$;
create function pg_temp.lancar(itens bigint[], ini date, fim date) returns jsonb language sql as $$
  select public.comissao_lancar(jsonb_build_object('funcionario_id', pg_temp.u(9501), 'inicio', ini, 'fim', fim, 'usuario_nome', 'Danilo',
    'itens', (select jsonb_agg(jsonb_build_object('item_id', pg_temp.u(x))) from unnest(itens) x))) $$;

-- 1. pago ANTES de fechar a O.S.: o item pago aparece como "já lançado" e o outro item da mesma O.S. continua livre (confere item a item)
do $$ declare r jsonb; begin
  perform pg_temp.nova_os(951);
  perform pg_temp.item(9511, 951, 'SUBST. PASTILHA DE FREIO'); perform pg_temp.item(9512, 951, 'SUBST. DISCO DE FREIO');
  perform pg_temp.aponta(951, array[9511, 9512]);
  r := pg_temp.lancar(array[9511], '2026-12-01', '2026-12-15');
  if (r->>'servicos')::int <> 1 then raise exception 'FALHOU 1a: %', r; end if;
  if pg_temp.ja(9511) is distinct from true then raise exception 'FALHOU 1b: item pago não saiu como já lançado'; end if;
  if pg_temp.ja(9512) is distinct from false then raise exception 'FALHOU 1c: o outro item da O.S. não podia ser barrado'; end if;
  if public.comissao_igual_pago(pg_temp.u(9512), pg_temp.u(9501)) then raise exception 'FALHOU 1d: item diferente tratado como o mesmo'; end if;
end $$;

-- 2. a O.S. fecha: nada muda, o item pago continua barrado
do $$ begin
  update public.ordens set status = 'entregue', entregue_em = '2026-12-06 10:00-03' where id = pg_temp.u(951);
  if pg_temp.ja(9511) is distinct from true then raise exception 'FALHOU 2a: fechar a O.S. soltou o item pago'; end if;
end $$;

-- 3. o item pago é APAGADO e lançado de novo (id novo, mesma descrição): continua barrado, e o lançamento é recusado
do $$ declare ok boolean := false; begin
  delete from public.os_itens where id = pg_temp.u(9511);
  if (select item_id from public.comissao_itens where ordem_id = pg_temp.u(951) and descricao = 'SUBST. PASTILHA DE FREIO' and not cancelado) is not null
    then raise exception 'FALHOU 3a: esperava o vínculo do item pago virar nulo'; end if;
  perform pg_temp.item_novo(9513, 951, ' subst. pastilha de freio ');   -- maiúscula e espaço diferentes: é o mesmo serviço
  perform pg_temp.aponta(951, array[9513]);
  if pg_temp.ja(9513) is distinct from true then raise exception 'FALHOU 3b: serviço repetido (item novo) não foi barrado'; end if;
  if pg_temp.ja(9512) is distinct from false then raise exception 'FALHOU 3c: outro serviço da O.S. foi barrado junto'; end if;
  begin perform pg_temp.lancar(array[9513], '2026-12-16', '2026-12-31'); exception when others then ok := sqlerrm like '%já tiveram a comissão paga%'; end;
  if not ok then raise exception 'FALHOU 3d: o banco aceitou lançar o serviço já pago'; end if;
end $$;

-- 4. duas linhas iguais na mesma O.S. (uma por eixo): paga uma, a outra continua livre; refeita a paga, só a repetição dela é barrada
do $$ declare r jsonb; ok boolean := false; begin
  perform pg_temp.nova_os(952);
  perform pg_temp.item(9521, 952, 'SUBST. AMORTECEDOR'); perform pg_temp.item(9522, 952, 'SUBST. AMORTECEDOR');
  perform pg_temp.aponta(952, array[9521, 9522]);
  r := pg_temp.lancar(array[9521], '2026-11-01', '2026-11-15');
  if pg_temp.ja(9521) is distinct from true or pg_temp.ja(9522) is distinct from false then
    raise exception 'FALHOU 4a: uma linha paga e a outra livre: % / %', pg_temp.ja(9521), pg_temp.ja(9522); end if;
  delete from public.os_itens where id = pg_temp.u(9521);
  perform pg_temp.item_novo(9523, 952, 'SUBST. AMORTECEDOR');
  perform pg_temp.aponta(952, array[9523]);
  if pg_temp.ja(9523) is distinct from true then raise exception 'FALHOU 4b: a linha refeita (nova) tinha de ficar barrada'; end if;
  if pg_temp.ja(9522) is distinct from false then raise exception 'FALHOU 4c: a outra linha, ainda não paga, tinha de ficar livre'; end if;
  begin perform pg_temp.lancar(array[9523], '2026-11-16', '2026-11-30'); exception when others then ok := sqlerrm like '%já tiveram a comissão paga%'; end;
  if not ok then raise exception 'FALHOU 4d: o banco aceitou a linha refeita'; end if;
  r := pg_temp.lancar(array[9522], '2026-11-16', '2026-11-30');   -- a que sobrou é lançada normalmente
  if (r->>'servicos')::int <> 1 then raise exception 'FALHOU 4e: %', r; end if;
end $$;

-- 5. cancelar o lançamento libera o serviço de novo (a trava só vale para comissão viva)
do $$ declare id1 uuid; begin
  select c.id into id1 from public.comissoes c where c.funcionario_id = pg_temp.u(9501) and c.inicio = '2026-12-01' and c.situacao = 'lancado';
  perform public.comissao_cancelar(id1, 'teste');
  if pg_temp.ja(9512) is distinct from false then raise exception 'FALHOU 5a'; end if;
  if pg_temp.ja(9513) is distinct from false then raise exception 'FALHOU 5b: cancelado o lançamento, o serviço refeito devia voltar a ficar livre: %', pg_temp.ja(9513); end if;
end $$;

-- 6. pago A e apagado A sem lançar nada de novo: o outro serviço igual (B, que já existia, nunca pago) continua livre
do $$ declare r jsonb; begin
  perform pg_temp.nova_os(961);
  perform pg_temp.item(9611, 961, 'SUBST. BUCHA'); perform pg_temp.item(9612, 961, 'SUBST. BUCHA');
  perform pg_temp.aponta(961, array[9611, 9612]);
  r := pg_temp.lancar(array[9611], '2026-10-01', '2026-10-15');
  delete from public.os_itens where id = pg_temp.u(9611);
  if pg_temp.ja(9612) is distinct from false then raise exception 'FALHOU 6a: B nunca foi pago e já existia, devia ficar livre'; end if;
  r := pg_temp.lancar(array[9612], '2026-10-16', '2026-10-31');
  if (r->>'servicos')::int <> 1 then raise exception 'FALHOU 6b: %', r; end if;
end $$;

-- 7. a refeita é de outro mecânico: não barra o Zé
do $$ begin
  perform pg_temp.nova_os(971);
  perform pg_temp.item(9711, 971, 'SUBST. COXIM');
  perform pg_temp.aponta(971, array[9711]);
  perform pg_temp.lancar(array[9711], '2026-09-01', '2026-09-15');
  delete from public.os_itens where id = pg_temp.u(9711);
  perform pg_temp.item_novo(9712, 971, 'SUBST. COXIM');   -- refeito, mas ninguém (Zé) o executou/apontou
  if public.comissao_igual_pago(pg_temp.u(9712), pg_temp.u(9501)) then raise exception 'FALHOU 7: item sem apontamento do mecânico foi tratado como repetição'; end if;
end $$;

select 'v86: todos os cenários passaram' as resultado;
