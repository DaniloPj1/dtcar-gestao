-- Cenários do v93 (Meus serviços do app = espelho da comissão, sem valor). Roda depois de montar_banco.sh (até v92) + v93.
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

-- 1. cada mecânico vê só os próprios serviços; a lista não traz valor nenhum
do $$ declare r jsonb; begin
  perform pg_temp.nova_os(931); perform pg_temp.novo_item(93101, 931); perform pg_temp.novo_item(93102, 931);
  perform pg_temp.nova_os(932); perform pg_temp.novo_item(93201, 932);
  perform pg_temp.apontar(931, '88888888-8888-8888-8888-888888888888', array[93101, 93102], '2026-12-05 10:00-03', false);
  perform pg_temp.apontar(932, '66666666-6666-6666-6666-666666666666', array[93201], '2026-12-06 10:00-03', false);
  r := pg_temp.vejo('88888888-8888-8888-8888-888888888888', '2026-12-01', '2026-12-15');
  if jsonb_array_length(r) <> 2 then raise exception 'FALHOU 1a: o Zé deveria ver 2 serviços, viu %', jsonb_array_length(r); end if;
  if exists (select 1 from jsonb_array_elements(r) x where (x->>'os_numero')::int <> 931) then raise exception 'FALHOU 1b: viu serviço de outra O.S.'; end if;
  if exists (select 1 from jsonb_array_elements(r) x where x ?| array['pct', 'valor', 'mao_de_obra', 'base', 'fracao', 'total']) then raise exception 'FALHOU 1c: a lista traz valor'; end if;
  if not exists (select 1 from jsonb_array_elements(r) x where x->>'placa' = 'ABC1D23' and x->>'descricao' = 'SERVICO 93101' and (x->>'ja')::boolean = false and (x->>'automatico')::boolean = false and x->>'ordem_id' = pg_temp.u(931)::text)
    then raise exception 'FALHOU 1d: campos do item: %', r; end if;
  r := pg_temp.vejo('66666666-6666-6666-6666-666666666666', '2026-12-01', '2026-12-15');
  if jsonb_array_length(r) <> 1 or (r->0->>'os_numero')::int <> 932 then raise exception 'FALHOU 1e: o Beto deveria ver só a O.S. 932: %', r; end if;
  -- fora da quinzena não aparece
  if jsonb_array_length(pg_temp.vejo('88888888-8888-8888-8888-888888888888', '2026-12-16', '2026-12-31')) <> 0 then raise exception 'FALHOU 1f: item fora da quinzena apareceu'; end if;
end $$;

-- 2. serviço dividido mostra com quem; serviço automático (v82) vem marcado
do $$ declare r jsonb; begin
  perform pg_temp.nova_os(933); perform pg_temp.novo_item(93301, 933);
  perform pg_temp.apontar(933, '88888888-8888-8888-8888-888888888888', array[93301], '2026-12-07 10:00-03', false);
  perform pg_temp.apontar(933, '66666666-6666-6666-6666-666666666666', array[93301], '2026-12-07 11:00-03', false);
  r := pg_temp.vejo('88888888-8888-8888-8888-888888888888', '2026-12-01', '2026-12-15');
  if not exists (select 1 from jsonb_array_elements(r) x where (x->>'os_numero')::int = 933 and x->>'dividido_com' = 'Beto') then raise exception 'FALHOU 2a: não mostrou com quem dividiu: %', r; end if;
  perform pg_temp.nova_os(934); perform pg_temp.novo_item(93401, 934);
  perform pg_temp.apontar(934, '88888888-8888-8888-8888-888888888888', array[93401], '2026-12-08 10:00-03', true);
  r := pg_temp.vejo('88888888-8888-8888-8888-888888888888', '2026-12-01', '2026-12-15');
  if not exists (select 1 from jsonb_array_elements(r) x where (x->>'os_numero')::int = 934 and (x->>'automatico')::boolean) then raise exception 'FALHOU 2b: automático não veio marcado: %', r; end if;
  if exists (select 1 from jsonb_array_elements(r) x where (x->>'os_numero')::int = 931 and (x->>'automatico')::boolean) then raise exception 'FALHOU 2c: serviço apontado à mão veio como automático'; end if;
end $$;

-- 3. O.S. puxada à mão pelo administrador (apontamento no nome do mecânico, automatico = false) aparece
do $$ declare r jsonb; begin
  perform pg_temp.nova_os(935); perform pg_temp.novo_item(93501, 935);
  perform set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
  insert into public.servico_apontamentos (ordem_id, os_numero, perfil_id, perfil_nome, situacao, inicio, fim, itens_executados, obs)
  values (pg_temp.u(935), 935, '88888888-8888-8888-8888-888888888888', 'Zé', 'finalizado', '2026-12-09 10:00-03', '2026-12-09 10:00-03', array[pg_temp.u(93501)], 'Puxado pelo administrador');
  r := pg_temp.vejo('88888888-8888-8888-8888-888888888888', '2026-12-01', '2026-12-15');
  if not exists (select 1 from jsonb_array_elements(r) x where (x->>'os_numero')::int = 935 and not (x->>'automatico')::boolean) then raise exception 'FALHOU 3: O.S. puxada à mão não apareceu: %', r; end if;
end $$;

-- 4. serviço já lançado na comissão vem com ja = true (e some da soma do que falta lançar na tela)
do $$ declare r jsonb; v_com uuid; begin
  perform pg_temp.nova_os(936); perform pg_temp.novo_item(93601, 936);
  perform pg_temp.apontar(936, '88888888-8888-8888-8888-888888888888', array[93601], '2026-12-10 10:00-03', false);
  perform set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
  insert into public.comissoes (funcionario_id, inicio, fim, competencia, total, situacao) values (pg_temp.u(9301), '2026-12-01', '2026-12-15', '2026-12-01', 40, 'lancado') returning id into v_com;
  insert into public.comissao_itens (comissao_id, funcionario_id, ordem_id, os_numero, placa, item_id, descricao, mao_de_obra, fracao, base, pct, valor)
  values (v_com, pg_temp.u(9301), pg_temp.u(936), 936, 'ABC1D23', pg_temp.u(93601), 'SERVICO 93601', 100, 1, 100, 40, 40);
  r := pg_temp.vejo('88888888-8888-8888-8888-888888888888', '2026-12-01', '2026-12-15');
  if not exists (select 1 from jsonb_array_elements(r) x where (x->>'os_numero')::int = 936 and (x->>'ja')::boolean) then raise exception 'FALHOU 4a: item lançado não veio com ja = true: %', r; end if;
  if exists (select 1 from jsonb_array_elements(r) x where (x->>'os_numero')::int = 931 and (x->>'ja')::boolean) then raise exception 'FALHOU 4b: item não lançado veio como lançado'; end if;
end $$;

-- 5. sem ficha de funcionário, sem login ou fora de quinzena: lista vazia, sem erro
do $$ begin
  if pg_temp.vejo('55555555-5555-5555-5555-555555555555', '2026-12-01', '2026-12-15') <> '[]'::jsonb then raise exception 'FALHOU 5a: perfil sem ficha deveria ver lista vazia'; end if;
  perform set_config('request.jwt.claim.sub', '', false);
  if public.meus_servicos_quinzena('2026-12-01', '2026-12-15') <> '[]'::jsonb then raise exception 'FALHOU 5b: sem login deveria vir vazio'; end if;
end $$;

-- 6. permissões: autenticado executa; anônimo não. O mecânico NÃO lê as tabelas da comissão direto (a função é que lê, em nome dele)
do $$ begin
  perform set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false);
end $$;
set role anon;
do $$ begin
  begin perform public.meus_servicos_quinzena('2026-12-01', '2026-12-15'); raise exception 'FALHOU 6a: função aberta para anon';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
do $$ begin
  perform set_config('request.jwt.claim.sub', '88888888-8888-8888-8888-888888888888', false);
  if jsonb_array_length(public.meus_servicos_quinzena('2026-12-01', '2026-12-15')) < 2 then raise exception 'FALHOU 6b: o mecânico (papel authenticated) não conseguiu ler a própria lista'; end if;
  if exists (select 1 from public.comissao_itens) then raise exception 'FALHOU 6c: o mecânico leu comissao_itens direto (a função existe justamente para ele não precisar)'; end if;
end $$;
reset role;

select 'v93: todos os cenários passaram';
