-- Cenários do v105 (tudo que está na comissão aparece em Meus serviços, na quinzena certa).
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', 'danilo@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into auth.users (id, email, raw_user_meta_data) values ('88888888-8888-8888-8888-888888888888', 'mecanico@oficina.test', '{"nome": "Zé"}') on conflict do nothing;
insert into auth.users (id, email, raw_user_meta_data) values ('66666666-6666-6666-6666-666666666666', 'outro@oficina.test', '{"nome": "Beto"}') on conflict do nothing;
insert into auth.users (id, email, raw_user_meta_data) values ('55555555-5555-5555-5555-555555555555', 'semficha@oficina.test', '{"nome": "Sem Ficha"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999999', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
insert into public.perfis (id, nome, papel, ativo) values ('88888888-8888-8888-8888-888888888888', 'Zé', 'mecanico', true) on conflict (id) do update set papel = 'mecanico', ativo = true;
insert into public.perfis (id, nome, papel, ativo) values ('66666666-6666-6666-6666-666666666666', 'Beto', 'mecanico', true) on conflict (id) do update set papel = 'mecanico', ativo = true;
insert into public.perfis (id, nome, papel, ativo) values ('55555555-5555-5555-5555-555555555555', 'Sem Ficha', 'mecanico', true) on conflict (id) do update set papel = 'mecanico', ativo = true;

create function pg_temp.u(n bigint) returns uuid language sql as $$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into public.funcionarios (id, nome, apelido, perfil_id, comissao_pct, salario, horas_mes)
values (pg_temp.u(9301), 'JOSE DA SILVA', 'Zé', '88888888-8888-8888-8888-888888888888', 40, 2000, 220),
       (pg_temp.u(9302), 'ROBERTO LIMA', 'Beto', '66666666-6666-6666-6666-666666666666', 30, 2000, 220)
on conflict (id) do update set comissao_pct = excluded.comissao_pct, perfil_id = excluded.perfil_id;
insert into public.clientes (id, nome) values (pg_temp.u(9300), 'Ana Souza') on conflict (id) do nothing;
insert into public.veiculos (id, cliente_id, placa, marca, modelo) values (pg_temp.u(9310), pg_temp.u(9300), 'ABC1D23', 'Fiat', 'Uno') on conflict (id) do nothing;

-- limpeza para poder rodar de novo
delete from public.comissoes where funcionario_id in (pg_temp.u(9301), pg_temp.u(9302));
delete from public.ordens where id in (select pg_temp.u(n) from generate_series(931, 940) n);

create function pg_temp.nova_os(n int) returns void language sql as $$
  insert into public.ordens (id, numero, status, cliente_id, veiculo_id, cliente, veiculo, km_entrada, total)
  values (pg_temp.u(n), n, 'execucao', pg_temp.u(9300), pg_temp.u(9310), '{"nome": "Ana Souza"}', '{"placa": "ABC1D23"}', 1000, 0) $$;
create function pg_temp.novo_item(id bigint, os int) returns void language sql as $$
  insert into public.os_itens (id, ordem_id, tipo, descricao, qtd, valor_unit, custo_unit, desconto, aprovado)
  values (pg_temp.u(id), pg_temp.u(os), 'servico', 'SERVICO ' || id, 1, 100, 0, 0, true) $$;
create function pg_temp.apontar(os int, perfil uuid, itens bigint[], fim timestamptz, auto boolean) returns void language sql as $$
  insert into public.servico_apontamentos (ordem_id, os_numero, perfil_id, perfil_nome, situacao, inicio, fim, itens_executados, automatico)
  values (pg_temp.u(os), os, perfil, 'x', 'finalizado', fim, fim, (select array_agg(pg_temp.u(x)) from unnest(itens) x), auto) $$;
-- o que o app vê (como o mecânico do login)
create function pg_temp.vejo(quem uuid, ini date, fim date) returns jsonb language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', quem::text, false);
  return public.meus_servicos_quinzena(ini, fim);
end $$;

do $$ declare z uuid := '88888888-8888-8888-8888-888888888888'; r jsonb; v_com uuid; begin
  -- apontado em novembro, puxado e lançado na 1ª de dezembro; outro do mesmo mês fica a lançar
  perform pg_temp.nova_os(931); perform pg_temp.novo_item(93101, 931); perform pg_temp.novo_item(93102, 931); perform pg_temp.nova_os(932); perform pg_temp.novo_item(93201, 932);
  perform pg_temp.apontar(931, z, array[93101, 93102], '2026-11-20 10:00-03', false); perform pg_temp.apontar(932, z, array[93201], '2026-12-05 10:00-03', false);
  perform set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
  insert into public.comissoes (funcionario_id, inicio, fim, competencia, total, situacao) values (pg_temp.u(9301), '2026-12-01', '2026-12-15', '2026-12-01', 40, 'lancado') returning id into v_com;
  insert into public.comissao_itens (comissao_id, funcionario_id, ordem_id, os_numero, placa, item_id, descricao, mao_de_obra, fracao, base, pct, valor)
  values (v_com, pg_temp.u(9301), pg_temp.u(931), 931, 'ABC1D23', pg_temp.u(93101), 'SERVICO 93101', 100, 1, 100, 40, 40);
  r := pg_temp.vejo(z, '2026-12-01', '2026-12-15');
  if jsonb_array_length(r) <> 2 or not exists (select 1 from jsonb_array_elements(r) x where x->>'descricao' = 'SERVICO 93101' and (x->>'ja')::boolean) then raise exception 'FALHOU a: puxado de outra quinzena: %', r; end if;
  if exists (select 1 from jsonb_array_elements(r) x where x ?| array['pct', 'valor', 'mao_de_obra', 'base', 'fracao', 'total']) then raise exception 'FALHOU b: traz valor'; end if;
  r := pg_temp.vejo(z, '2026-11-16', '2026-11-30');
  if jsonb_array_length(r) <> 1 or r->0->>'descricao' <> 'SERVICO 93102' or (r->0->>'ja')::boolean then raise exception 'FALHOU c: apareceu nas duas quinzenas: %', r; end if;
  -- o apontamento some depois do lançamento: o carro continua na lista
  delete from public.servico_apontamentos where ordem_id = pg_temp.u(931);
  if not exists (select 1 from jsonb_array_elements(pg_temp.vejo(z, '2026-12-01', '2026-12-15')) x where (x->>'os_numero')::int = 931) then raise exception 'FALHOU d: sumiu sem o apontamento'; end if;
  if jsonb_array_length(pg_temp.vejo('66666666-6666-6666-6666-666666666666', '2026-12-01', '2026-12-15')) <> 0 then raise exception 'FALHOU e: outro mecânico viu'; end if;
  -- lançamento cancelado não conta
  update public.comissoes set cancelado_em = now(), situacao = 'cancelado' where id = v_com;
  if jsonb_array_length(pg_temp.vejo(z, '2026-12-01', '2026-12-15')) <> 1 then raise exception 'FALHOU f: cancelado apareceu'; end if;
  delete from public.comissoes where id = v_com;
end $$;
select 'v105: todos os cenários passaram' resultado;
