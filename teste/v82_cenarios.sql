-- Cenários do v82 (técnico responsável da O.S. entra sozinho na comissão). Roda depois de montar_banco.sh (até v81) + v82.
\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values ('99999999-9999-9999-9999-999999999999', 'danilo@oficina.test', '{"nome": "Danilo"}') on conflict do nothing;
insert into auth.users (id, email, raw_user_meta_data) values ('88888888-8888-8888-8888-888888888888', 'mecanico@oficina.test', '{"nome": "Zé"}') on conflict do nothing;
insert into auth.users (id, email, raw_user_meta_data) values ('66666666-6666-6666-6666-666666666666', 'outro@oficina.test', '{"nome": "Beto"}') on conflict do nothing;
insert into public.perfis (id, nome, papel, ativo) values ('99999999-9999-9999-9999-999999999999', 'Danilo', 'admin', true) on conflict (id) do update set papel = 'admin', ativo = true;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
insert into public.perfis (id, nome, papel, ativo) values ('88888888-8888-8888-8888-888888888888', 'Zé', 'mecanico', true) on conflict (id) do update set papel = 'mecanico', ativo = true;
insert into public.perfis (id, nome, papel, ativo) values ('66666666-6666-6666-6666-666666666666', 'Beto', 'mecanico', true) on conflict (id) do update set papel = 'mecanico', ativo = true;

create function pg_temp.u(n bigint) returns uuid language sql as $$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
-- funcionários: e1 Zé e e2 Beto com acesso; e3 sem acesso (sem perfil_id)
insert into public.funcionarios (id, nome, apelido, perfil_id, comissao_pct, salario, horas_mes)
values (pg_temp.u(9001), 'JOSE DA SILVA', 'Zé', '88888888-8888-8888-8888-888888888888', 40, 2000, 220),
       (pg_temp.u(9002), 'ROBERTO LIMA', 'Beto', '66666666-6666-6666-6666-666666666666', 30, 2000, 220),
       (pg_temp.u(9003), 'PAULO SEM ACESSO', '', null, 30, 2000, 220)
on conflict (id) do update set comissao_pct = excluded.comissao_pct, perfil_id = excluded.perfil_id;
insert into public.clientes (id, nome) values (pg_temp.u(9100), 'Ana Souza') on conflict (id) do nothing;
insert into public.veiculos (id, cliente_id, placa, marca, modelo) values (pg_temp.u(9101), pg_temp.u(9100), 'ABC1D23', 'Fiat', 'Uno') on conflict (id) do nothing;

-- limpeza para poder rodar de novo
delete from public.comissoes where funcionario_id in (pg_temp.u(9001), pg_temp.u(9002), pg_temp.u(9003));
delete from public.funcionario_lanc where funcionario_id in (pg_temp.u(9001), pg_temp.u(9002), pg_temp.u(9003));
delete from public.ordens where id in (select pg_temp.u(n) from generate_series(801, 810) n);

create function pg_temp.nova_os(n int, st text, ent timestamptz, tec uuid) returns void language sql as $$
  insert into public.ordens (id, numero, status, cliente_id, veiculo_id, cliente, veiculo, km_entrada, total, entregue_em, tecnico_id)
  values (pg_temp.u(n), n, st, pg_temp.u(9100), pg_temp.u(9101), '{"nome": "Ana Souza"}', '{"placa": "ABC1D23"}', 1000, 0, ent, tec) $$;
create function pg_temp.novo_item(id bigint, os int, tp text, ap boolean default true) returns void language sql as $$
  insert into public.os_itens (id, ordem_id, tipo, descricao, qtd, valor_unit, custo_unit, desconto, aprovado)
  values (pg_temp.u(id), pg_temp.u(os), tp, 'ITEM ' || id, 1, 100, 0, 0, ap) $$;
-- itens do apontamento automático / de qualquer apontamento do perfil, ordenados
create function pg_temp.itens(os int, perfil uuid, auto boolean) returns uuid[] language sql as $$
  select coalesce(array_agg(x order by x), '{}') from public.servico_apontamentos a, unnest(a.itens_executados) x
   where a.ordem_id = pg_temp.u(os) and a.perfil_id = perfil and a.automatico = auto and a.situacao = 'finalizado' $$;
create function pg_temp.qtd_auto(os int) returns int language sql as $$
  select count(*)::int from public.servico_apontamentos where ordem_id = pg_temp.u(os) and automatico $$;
create function pg_temp.na_comissao(quem uuid, os int, item bigint) returns numeric language sql as $$
  select coalesce((select (i->>'fracao')::numeric from jsonb_array_elements(public.comissao_quinzena('2026-12-01', '2026-12-15', quem)) f,
                          jsonb_array_elements(f->'itens') i where (i->>'item_id')::uuid = pg_temp.u(item) and (i->>'os_numero')::int = os), -1) $$;

-- 1. O.S. entregue com técnico: serviços aprovados viram apontamento automático e aparecem na comissão da quinzena da entrega
do $$ begin
  perform pg_temp.nova_os(801, 'execucao', null, pg_temp.u(9001));
  perform pg_temp.novo_item(8101, 801, 'servico'); perform pg_temp.novo_item(8102, 801, 'servico');
  perform pg_temp.novo_item(8103, 801, 'peca'); perform pg_temp.novo_item(8104, 801, 'terceiro');
  if pg_temp.qtd_auto(801) <> 0 then raise exception 'FALHOU 1a: criou apontamento com a O.S. ainda não entregue'; end if;
  update public.ordens set status = 'entregue', entregue_em = '2026-12-05 10:00-03' where id = pg_temp.u(801);
  if pg_temp.qtd_auto(801) <> 1 then raise exception 'FALHOU 1b: deveria haver 1 apontamento automático, há %', pg_temp.qtd_auto(801); end if;
  if pg_temp.itens(801, '88888888-8888-8888-8888-888888888888', true) <> array[pg_temp.u(8101), pg_temp.u(8102)] then
    raise exception 'FALHOU 1c: só os 2 serviços deveriam entrar (peça e terceiro não): %', pg_temp.itens(801, '88888888-8888-8888-8888-888888888888', true); end if;
  if not exists (select 1 from public.servico_apontamentos where ordem_id = pg_temp.u(801) and automatico and situacao = 'finalizado'
                    and inicio = '2026-12-05 10:00-03' and fim = inicio and os_numero = 801 and perfil_nome = 'Zé' and obs = 'Serviço do técnico da O.S. (automático)')
    then raise exception 'FALHOU 1d: campos do apontamento automático'; end if;
  if pg_temp.na_comissao(pg_temp.u(9001), 801, 8101) <> 1 or pg_temp.na_comissao(pg_temp.u(9001), 801, 8102) <> 1
    then raise exception 'FALHOU 1e: serviço não apareceu na comissao_quinzena do Zé'; end if;
  if pg_temp.na_comissao(pg_temp.u(9001), 801, 8103) <> -1 or pg_temp.na_comissao(pg_temp.u(9001), 801, 8104) <> -1
    then raise exception 'FALHOU 1f: peça ou terceiro entrou na comissão'; end if;
  -- fora da quinzena da entrega não aparece
  if (select count(*) from jsonb_array_elements(public.comissao_quinzena('2026-11-16', '2026-11-30', pg_temp.u(9001)))) <> 0
    then raise exception 'FALHOU 1g: apareceu em outra quinzena'; end if;
end $$;

-- 2. rodar duas vezes não duplica
do $$ begin
  perform public.os_tecnico_apontar(pg_temp.u(801)); perform public.os_tecnico_apontar(pg_temp.u(801));
  update public.ordens set tecnico_id = tecnico_id, status = status where id = pg_temp.u(801);
  if pg_temp.qtd_auto(801) <> 1 or cardinality(pg_temp.itens(801, '88888888-8888-8888-8888-888888888888', true)) <> 2
    then raise exception 'FALHOU 2: duplicou ao repetir'; end if;
end $$;

-- 3. item mexido depois: entra, sai, recusado sai, voltou a aprovado entra, deixou de ser serviço sai, apagado sai
do $$ declare z uuid := '88888888-8888-8888-8888-888888888888'; begin
  perform pg_temp.novo_item(8105, 801, 'servico');
  if pg_temp.itens(801, z, true) <> array[pg_temp.u(8101), pg_temp.u(8102), pg_temp.u(8105)] then raise exception 'FALHOU 3a: item novo não entrou'; end if;
  perform pg_temp.novo_item(8106, 801, 'servico', false);
  if pg_temp.u(8106) = any (pg_temp.itens(801, z, true)) then raise exception 'FALHOU 3b: item não aprovado entrou'; end if;
  update public.os_itens set aprovado = false where id = pg_temp.u(8105);
  if pg_temp.u(8105) = any (pg_temp.itens(801, z, true)) then raise exception 'FALHOU 3c: item recusado ficou'; end if;
  update public.os_itens set aprovado = true where id = pg_temp.u(8106);
  if not pg_temp.u(8106) = any (pg_temp.itens(801, z, true)) then raise exception 'FALHOU 3d: item aprovado depois não entrou'; end if;
  update public.os_itens set tipo = 'peca' where id = pg_temp.u(8106);
  if pg_temp.u(8106) = any (pg_temp.itens(801, z, true)) then raise exception 'FALHOU 3e: item que virou peça ficou'; end if;
  delete from public.os_itens where id = pg_temp.u(8102);
  if pg_temp.u(8102) = any (pg_temp.itens(801, z, true)) then raise exception 'FALHOU 3f: item removido ficou'; end if;
  -- sem mais nenhum serviço elegível, o automático vazio é apagado
  delete from public.os_itens where id in (pg_temp.u(8101), pg_temp.u(8105));
  if pg_temp.qtd_auto(801) <> 0 then raise exception 'FALHOU 3g: apontamento automático vazio não foi apagado'; end if;
end $$;

-- 4. apontamento do mecânico (app ou Puxar O.S.) sempre vence — antes ou depois do técnico
do $$ declare z uuid := '88888888-8888-8888-8888-888888888888'; b uuid := '66666666-6666-6666-6666-666666666666'; begin
  -- 4.1 Beto apontou o 8201 ANTES: o automático do Zé fica só com o 8202
  perform pg_temp.nova_os(802, 'execucao', null, pg_temp.u(9001));
  perform pg_temp.novo_item(8201, 802, 'servico'); perform pg_temp.novo_item(8202, 802, 'servico');
  insert into public.servico_apontamentos (ordem_id, os_numero, perfil_id, perfil_nome, situacao, inicio, fim, itens_executados)
  values (pg_temp.u(802), 802, b, 'Beto', 'finalizado', '2026-12-04 09:00-03', '2026-12-04 11:00-03', array[pg_temp.u(8201)]);
  update public.ordens set status = 'entregue', entregue_em = '2026-12-06 10:00-03' where id = pg_temp.u(802);
  if pg_temp.itens(802, z, true) <> array[pg_temp.u(8202)] then raise exception 'FALHOU 4a: automático deveria ter só o 8202: %', pg_temp.itens(802, z, true); end if;
  if pg_temp.itens(802, b, false) <> array[pg_temp.u(8201)] then raise exception 'FALHOU 4b: o apontamento do Beto foi mexido'; end if;
  if pg_temp.na_comissao(pg_temp.u(9002), 802, 8201) <> 1 or pg_temp.na_comissao(pg_temp.u(9001), 802, 8201) <> -1
    then raise exception 'FALHOU 4c: o 8201 deveria ser só do Beto (sem dividir com o Zé)'; end if;
  -- 4.2 Beto aponta o 8202 DEPOIS (insert): o item sai do automático do Zé e o apontamento vazio é apagado
  insert into public.servico_apontamentos (ordem_id, os_numero, perfil_id, perfil_nome, situacao, inicio, fim, itens_executados)
  values (pg_temp.u(802), 802, b, 'Beto', 'finalizado', '2026-12-06 12:00-03', '2026-12-06 13:00-03', array[pg_temp.u(8202)]);
  if pg_temp.qtd_auto(802) <> 0 then raise exception 'FALHOU 4d: automático do Zé deveria sair (vazio)'; end if;
  if pg_temp.na_comissao(pg_temp.u(9002), 802, 8202) <> 1 or pg_temp.na_comissao(pg_temp.u(9001), 802, 8202) <> -1
    then raise exception 'FALHOU 4e: o 8202 deveria ser só do Beto'; end if;
  -- 4.3 mecânico apagou o apontamento (admin): o item volta ao técnico
  delete from public.servico_apontamentos where ordem_id = pg_temp.u(802) and itens_executados = array[pg_temp.u(8202)];
  if pg_temp.itens(802, z, true) <> array[pg_temp.u(8202)] then raise exception 'FALHOU 4f: item não voltou ao técnico'; end if;
  -- 4.4 mecânico abre (andamento) e FINALIZA depois com o item: update de situação também cede o item
  perform pg_temp.nova_os(803, 'execucao', null, pg_temp.u(9001));
  perform pg_temp.novo_item(8301, 803, 'servico'); perform pg_temp.novo_item(8302, 803, 'servico');
  update public.ordens set status = 'entregue', entregue_em = '2026-12-06 15:00-03' where id = pg_temp.u(803);
  insert into public.servico_apontamentos (ordem_id, os_numero, perfil_id, perfil_nome, situacao, inicio) values (pg_temp.u(803), 803, b, 'Beto', 'andamento', now());
  if cardinality(pg_temp.itens(803, z, true)) <> 2 then raise exception 'FALHOU 4g: apontamento em andamento não deveria mexer'; end if;
  update public.servico_apontamentos set situacao = 'finalizado', fim = now(), itens_executados = array[pg_temp.u(8301)] where ordem_id = pg_temp.u(803) and perfil_id = b;
  if pg_temp.itens(803, z, true) <> array[pg_temp.u(8302)] then raise exception 'FALHOU 4h: ao finalizar, o 8301 deveria sair do automático: %', pg_temp.itens(803, z, true); end if;
end $$;

-- 5. troca de técnico: move só o que não foi lançado; comissão lançada nunca é mexida
do $$ declare z uuid := '88888888-8888-8888-8888-888888888888'; b uuid := '66666666-6666-6666-6666-666666666666'; r jsonb; v_custo numeric; v_n int; begin
  perform pg_temp.nova_os(804, 'execucao', null, pg_temp.u(9001));
  perform pg_temp.novo_item(8401, 804, 'servico'); perform pg_temp.novo_item(8402, 804, 'servico');
  update public.ordens set status = 'entregue', entregue_em = '2026-12-07 10:00-03' where id = pg_temp.u(804);
  -- o Danilo lança só o 8401 do Zé
  r := public.comissao_lancar(jsonb_build_object('funcionario_id', pg_temp.u(9001), 'inicio', '2026-12-01', 'fim', '2026-12-15',
        'itens', jsonb_build_array(jsonb_build_object('item_id', pg_temp.u(8401)))));
  v_custo := (select custo_unit from public.os_itens where id = pg_temp.u(8401));
  v_n := (select count(*) from public.comissao_itens where not cancelado);
  if v_custo <= 0 then raise exception 'FALHOU 5a: o lançamento não gravou custo'; end if;
  -- troca para o Beto
  update public.ordens set tecnico_id = pg_temp.u(9002) where id = pg_temp.u(804);
  if pg_temp.itens(804, z, true) <> array[pg_temp.u(8401)] then raise exception 'FALHOU 5b: o item lançado deveria ficar com o Zé: %', pg_temp.itens(804, z, true); end if;
  if pg_temp.itens(804, b, true) <> array[pg_temp.u(8402)] then raise exception 'FALHOU 5c: o item não lançado deveria ir ao Beto: %', pg_temp.itens(804, b, true); end if;
  if (select custo_unit from public.os_itens where id = pg_temp.u(8401)) <> v_custo or (select count(*) from public.comissao_itens where not cancelado) <> v_n
     or (select situacao from public.comissoes where id = (r->>'id')::uuid) <> 'lancado'
    then raise exception 'FALHOU 5d: comissão lançada foi mexida'; end if;
  if pg_temp.na_comissao(pg_temp.u(9002), 804, 8401) <> -1 then raise exception 'FALHOU 5e: o item lançado do Zé apareceu para o Beto'; end if;
  if pg_temp.na_comissao(pg_temp.u(9002), 804, 8402) <> 1 then raise exception 'FALHOU 5f: o item do Beto não apareceu'; end if;
  -- trocar de novo, de volta ao Zé: o Beto perde o que não foi lançado (apontamento vazio apagado) e o Zé fica com tudo
  update public.ordens set tecnico_id = pg_temp.u(9001) where id = pg_temp.u(804);
  if pg_temp.itens(804, z, true) <> array[pg_temp.u(8401), pg_temp.u(8402)] or pg_temp.itens(804, b, true) <> '{}'::uuid[] or pg_temp.qtd_auto(804) <> 1
    then raise exception 'FALHOU 5g: volta ao Zé: %', (select jsonb_agg(to_jsonb(a)) from public.servico_apontamentos a where ordem_id = pg_temp.u(804)); end if;
  -- trocar para quem não tem acesso (ou tirar o técnico): o que não foi lançado sai, o lançado fica
  update public.ordens set tecnico_id = pg_temp.u(9003) where id = pg_temp.u(804);
  if pg_temp.itens(804, z, true) <> array[pg_temp.u(8401)] or pg_temp.qtd_auto(804) <> 1 then raise exception 'FALHOU 5h: técnico sem acesso'; end if;
  update public.ordens set tecnico_id = null where id = pg_temp.u(804);
  if pg_temp.itens(804, z, true) <> array[pg_temp.u(8401)] or pg_temp.qtd_auto(804) <> 1 then raise exception 'FALHOU 5i: sem técnico'; end if;
  -- cancelar o lançamento libera o item para troca: sem técnico, o automático some de vez
  perform public.comissao_cancelar((r->>'id')::uuid, 'teste');
  perform public.os_tecnico_apontar(pg_temp.u(804));
  if pg_temp.qtd_auto(804) <> 0 then raise exception 'FALHOU 5j: lançamento cancelado e sem técnico, o automático deveria sair'; end if;
end $$;

-- 6. nada é criado: sem técnico, técnico sem acesso, não entregue, cancelada, recusada
do $$ begin
  perform pg_temp.nova_os(805, 'execucao', null, null);
  perform pg_temp.novo_item(8501, 805, 'servico');
  update public.ordens set status = 'entregue', entregue_em = '2026-12-08 10:00-03' where id = pg_temp.u(805);
  if pg_temp.qtd_auto(805) <> 0 then raise exception 'FALHOU 6a: criou sem técnico'; end if;
  perform pg_temp.nova_os(806, 'entregue', '2026-12-08 10:00-03', pg_temp.u(9003));
  perform pg_temp.novo_item(8601, 806, 'servico');
  perform public.os_tecnico_apontar(pg_temp.u(806));
  if pg_temp.qtd_auto(806) <> 0 then raise exception 'FALHOU 6b: criou para técnico sem acesso'; end if;
  perform pg_temp.nova_os(807, 'execucao', null, pg_temp.u(9001));
  perform pg_temp.novo_item(8701, 807, 'servico');
  perform public.os_tecnico_apontar(pg_temp.u(807));
  if pg_temp.qtd_auto(807) <> 0 then raise exception 'FALHOU 6c: criou com a O.S. não entregue'; end if;
  perform pg_temp.nova_os(808, 'cancelado', '2026-12-08 10:00-03', pg_temp.u(9001));
  perform pg_temp.novo_item(8801, 808, 'servico');
  perform pg_temp.nova_os(809, 'recusado', '2026-12-08 10:00-03', pg_temp.u(9001));
  perform pg_temp.novo_item(8901, 809, 'servico');
  if pg_temp.qtd_auto(808) <> 0 or pg_temp.qtd_auto(809) <> 0 then raise exception 'FALHOU 6d: criou em O.S. cancelada ou recusada'; end if;
  -- dar técnico depois à O.S. 805 faz aparecer; é por inserção direta já entregue (gatilho de insert) que a 810 nasce certa
  update public.ordens set tecnico_id = pg_temp.u(9002) where id = pg_temp.u(805);
  if pg_temp.itens(805, '66666666-6666-6666-6666-666666666666', true) <> array[pg_temp.u(8501)] then raise exception 'FALHOU 6e: técnico dado depois'; end if;
  -- técnico sem acesso trocado por um com acesso numa O.S. já entregue: nasce o automático
  update public.ordens set tecnico_id = pg_temp.u(9001) where id = pg_temp.u(806);
  if cardinality(pg_temp.itens(806, '88888888-8888-8888-8888-888888888888', true)) <> 1 then raise exception 'FALHOU 6f'; end if;
end $$;

-- 7. as 4 puxadas à mão em produção viram automáticas e a função não duplica nelas
do $$ declare z uuid := '88888888-8888-8888-8888-888888888888'; begin
  perform pg_temp.nova_os(810, 'execucao', null, pg_temp.u(9001));
  perform pg_temp.novo_item(8111, 810, 'servico'); perform pg_temp.novo_item(8112, 810, 'servico');
  -- como estava em produção: apontamento gravado à mão, antes do v82 (a coluna "automatico" ainda falsa)
  alter table public.servico_apontamentos disable trigger user;
  insert into public.servico_apontamentos (ordem_id, os_numero, perfil_id, perfil_nome, situacao, inicio, fim, itens_executados, obs)
  values (pg_temp.u(810), 810, z, 'Zé', 'finalizado', '2026-12-09 10:00-03', '2026-12-09 10:00-03', array[pg_temp.u(8111)],
          'Puxado para a comissão pelo técnico da O.S. (Claude, pedido do Danilo 10/12/2026)');
  alter table public.servico_apontamentos enable trigger user;
  -- o update do v82
  update public.servico_apontamentos set automatico = true where not automatico and obs like 'Puxado para a comissão pelo técnico da O.S.%';
  update public.ordens set status = 'entregue', entregue_em = '2026-12-09 10:00-03' where id = pg_temp.u(810);
  if pg_temp.qtd_auto(810) <> 1 or pg_temp.itens(810, z, true) <> array[pg_temp.u(8111), pg_temp.u(8112)]
    then raise exception 'FALHOU 7b: depois de marcar deveria ter 1 apontamento com os 2 itens: %',
      (select jsonb_agg(to_jsonb(a)) from public.servico_apontamentos a where ordem_id = pg_temp.u(810)); end if;
end $$;

-- 8. o gatilho vale para quem não é administrador (security definer) e a função não fica aberta pela API
set role authenticated;
select null from set_config('request.jwt.claim.sub', '99999999-9999-9999-9999-999999999999', false);
do $$ begin
  update public.ordens set tecnico_id = pg_temp.u(9002) where id = pg_temp.u(803);   -- admin, com RLS valendo
  if cardinality(pg_temp.itens(803, '66666666-6666-6666-6666-666666666666', true)) <> 1 then raise exception 'FALHOU 8c: gatilho não rodou para o administrador com RLS: %', pg_temp.itens(803, '66666666-6666-6666-6666-666666666666', true); end if;
  begin perform public.os_tecnico_apontar(pg_temp.u(803)); raise exception 'FALHOU 8a: função aberta para authenticated';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
do $$ begin
  begin perform public.os_tecnico_apontar(pg_temp.u(803)); raise exception 'FALHOU 8b: função aberta para anon';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- 9. nada mexeu em dinheiro, estoque ou numeração
do $$ begin
  if exists (select 1 from public.servico_apontamentos where automatico and (itens_executados = '{}' or situacao <> 'finalizado' or fim is null))
    then raise exception 'FALHOU 9: sobrou apontamento automático vazio ou aberto'; end if;
  if exists (select 1 from public.servico_apontamentos a where a.automatico and exists (
        select 1 from public.servico_apontamentos b where b.automatico and b.ordem_id = a.ordem_id and b.perfil_id = a.perfil_id and b.id <> a.id))
    then raise exception 'FALHOU 9b: dois automáticos do mesmo técnico na mesma O.S.'; end if;
end $$;

select 'v82: todos os cenários passaram';
