-- DTCar Gestão — v86 (15/12/2026, pedido do Danilo): TRAVA DO SERVIÇO COM COMISSÃO JÁ PAGA, CONFERIDA ITEM A ITEM.
-- Hoje a comissão já barra o mesmo serviço pelo item (comissao_itens.item_id + índice único + fração livre): o Danilo paga a
-- comissão ANTES de fechar a O.S. e o serviço não volta a ser somado quando a O.S. fecha. Um furo ficava: se o item da O.S.
-- é APAGADO e lançado de novo (id novo), o vínculo do item pago vira nulo (on delete set null) e o serviço igual aparecia como
-- novo. Agora o serviço é reconhecido também pelo conjunto O.S. + descrição (sem diferença de maiúscula ou espaço), contado ITEM A ITEM:
-- duas linhas iguais na mesma O.S. (ex.: uma por eixo) só são barradas na quantidade que já foi paga.
--   * comissao_igual_pago(item, funcionario): verdadeiro quando o item é a repetição de um serviço já pago a esse mecânico.
--   * comissao_quinzena: a linha sai como "já lançado" (não soma, não marca) — mesmo caminho do item já pago.
--   * comissao_lancar: recusa o lançamento, com o nome do serviço, mesmo que a tela mande (a conferência final é do banco).
-- Não cria tabela nem coluna (backup, réplica, exclusões e espelho: nada a mudar). Antes e depois da virada: igual.
-- Idempotente.

create or replace function public.comissao_igual_pago(p_item uuid, p_funcionario uuid)
returns boolean language sql stable security invoker set search_path = public as $$
  with alvo as (select i.ordem_id, upper(btrim(i.descricao)) d from public.os_itens i where i.id = p_item and i.tipo = 'servico'),
  orfas as (   -- comissões vivas deste mecânico cujo item foi apagado da O.S.: o serviço foi pago e a linha sumiu
    select c.criado_em from public.comissao_itens c, alvo
     where c.ordem_id = alvo.ordem_id and c.funcionario_id = p_funcionario and c.item_id is null
       and not c.cancelado and upper(btrim(c.descricao)) = alvo.d
  ),
  fila as (   -- candidatos a "serviço lançado de novo": mesma O.S. e descrição, feitos por este mecânico, criados DEPOIS do pagamento e ainda sem comissão viva; o mais novo primeiro
    select i.id, row_number() over (order by i.criado_em desc, i.id desc) rn
      from public.os_itens i, alvo
     where i.ordem_id = alvo.ordem_id and i.tipo = 'servico' and upper(btrim(i.descricao)) = alvo.d
       and i.criado_em > (select min(criado_em) from orfas)
       and exists (select 1 from public.servico_apontamentos a join public.funcionarios f on f.perfil_id = a.perfil_id
                    where f.id = p_funcionario and a.situacao = 'finalizado' and i.id = any (a.itens_executados))
       and not exists (select 1 from public.comissao_itens c where c.item_id = i.id and c.funcionario_id = p_funcionario and not c.cancelado)
  )
  select coalesce((select f.rn <= (select count(*) from orfas) from fila f where f.id = p_item), false)
$$;
revoke all on function public.comissao_igual_pago(uuid, uuid) from public, anon;
grant execute on function public.comissao_igual_pago(uuid, uuid) to authenticated;

create or replace function public.comissao_quinzena(p_inicio date, p_fim date, p_funcionario uuid default null,
                                                   p_itens uuid[] default '{}')
returns jsonb language sql stable security invoker set search_path = public as $$
  with ap as (   -- todos os apontamentos finalizados (todos, não só os da quinzena: é como se sabe quem dividiu cada serviço)
    select a.fim, f.id funcionario_id, coalesce(nullif(f.apelido, ''), f.nome) nome, x.item_id
      from public.servico_apontamentos a
      join public.funcionarios f on f.perfil_id = a.perfil_id
      cross join unnest(a.itens_executados) x(item_id)
     where a.situacao = 'finalizado' and a.fim is not null
  ),
  donos as (select item_id, count(distinct funcionario_id) n from ap group by item_id),
  escolhidos as (   -- um por mecânico e serviço (o mesmo pode ter sido apontado mais de uma vez)
    select distinct on (funcionario_id, item_id) funcionario_id, nome, item_id, fim
      from ap
     where ((fim at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim or item_id = any (coalesce(p_itens, '{}')))
       and (p_funcionario is null or funcionario_id = p_funcionario)
     order by funcionario_id, item_id, fim desc
  ),
  linhas as (
    select e.funcionario_id, e.nome, e.fim, v.ordem_id, v.os_numero, e.item_id, v.descricao, v.placa, v.grupo, v.mao_de_obra,
           (select exists (select 1 from public.comissao_itens ci where ci.item_id = e.item_id and ci.funcionario_id = e.funcionario_id and not ci.cancelado)
                   or public.comissao_igual_pago(e.item_id, e.funcionario_id)) ja,
           least(round(1.0 / d.n, 4), public.comissao_fracao_livre(e.item_id)) fracao,
           public.comissao_pct(e.funcionario_id, v.grupo) pct,
           (select string_agg(distinct a2.nome, ', ') from ap a2 where a2.item_id = e.item_id and a2.funcionario_id <> e.funcionario_id) dividido_com
      from escolhidos e
      join donos d on d.item_id = e.item_id
      join public.comissao_itens_validos() v on v.item_id = e.item_id
  ),
  itens as (
    select l.*, round(l.mao_de_obra * l.fracao, 2) base, round(round(l.mao_de_obra * l.fracao, 2) * l.pct / 100, 2) valor from linhas l
  ),
  porfunc as (
    select funcionario_id, nome,
           count(*) filter (where not ja and fracao > 0) servicos,
           coalesce(sum(base) filter (where not ja and fracao > 0), 0) mao_de_obra_parte,
           coalesce(sum(valor) filter (where not ja and fracao > 0), 0) total,
           jsonb_agg(jsonb_build_object(
             'item_id', item_id, 'ordem_id', ordem_id, 'os_numero', os_numero, 'placa', placa, 'descricao', descricao,
             'grupo', grupo, 'mao_de_obra', mao_de_obra, 'fracao', fracao, 'base', base, 'pct', pct, 'valor', valor,
             'dividido_com', coalesce(dividido_com, ''), 'ja_lancado', ja, 'sem_saldo', fracao <= 0, 'fim', fim)
             order by os_numero, descricao) itens
      from itens group by funcionario_id, nome
  )
  select coalesce((select jsonb_agg(jsonb_build_object('funcionario_id', funcionario_id, 'nome', nome, 'servicos', servicos,
                                                       'mao_de_obra', mao_de_obra_parte, 'total', total, 'itens', itens) order by nome)
                     from porfunc), '[]'::jsonb)
$$;
revoke all on function public.comissao_quinzena(date, date, uuid, uuid[]) from public, anon;
grant execute on function public.comissao_quinzena(date, date, uuid, uuid[]) to authenticated;

create or replace function public.comissao_lancar(p jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  v_func public.funcionarios%rowtype;
  v_inicio date := (p->>'inicio')::date;
  v_fim date := (p->>'fim')::date;
  v_comp date := coalesce((p->>'competencia')::date, date_trunc('month', (p->>'fim')::date)::date);
  v_data date := coalesce((p->>'data')::date, current_date);
  v_id uuid; v_lanc uuid; v_total numeric := 0; v_mo numeric := 0; v_qtd int := 0; v_pedidos int;
  v_ordem uuid; v_status text; v_antes jsonb; v_itens jsonb; v_r jsonb; v_oss int[] := '{}'; v_falta text;
begin
  if not public.e_admin() then raise exception 'Só o administrador lança comissão.'; end if;
  if v_inicio is null or v_fim is null or v_fim < v_inicio then raise exception 'Informe a quinzena (início e fim).'; end if;
  select * into v_func from public.funcionarios where id = (p->>'funcionario_id')::uuid for update;
  if not found then raise exception 'Funcionário não encontrado.'; end if;
  if jsonb_typeof(p->'itens') <> 'array' or jsonb_array_length(p->'itens') = 0 then
    raise exception 'Nenhum serviço selecionado para lançar.'; end if;
  v_pedidos := jsonb_array_length(p->'itens');
  if exists (select 1 from jsonb_to_recordset(p->'itens') as x(item_id uuid, pct numeric) where x.pct is not null and (x.pct < 0 or x.pct > 100)) then
    raise exception 'Percentual de comissão fora de 0 a 100.'; end if;
  if exists (select 1 from public.comissoes where funcionario_id = v_func.id and inicio = v_inicio and fim = v_fim and situacao = 'lancado') then
    raise exception 'A quinzena de % a % já foi lançada para %. Cancele o lançamento antes de lançar de novo.',
      to_char(v_inicio, 'DD/MM'), to_char(v_fim, 'DD/MM/YYYY'), coalesce(nullif(v_func.apelido, ''), v_func.nome); end if;

  -- trava as O.S. envolvidas ANTES de somar as comissões vivas: dois lançamentos ao mesmo tempo no mesmo item não se perdem
  perform 1 from public.ordens o
    where o.id in (select v.ordem_id from jsonb_to_recordset(p->'itens') as ped(item_id uuid, pct numeric)
                     join public.comissao_itens_validos() v on v.item_id = ped.item_id)
    order by o.id for update;

  -- o MESMO serviço (mesma O.S., mesma descrição) já pago a este mecânico em item que foi apagado e lançado de novo na O.S.
  select string_agg(v.descricao || ' (' || coalesce(v.os_numero::text, 'O.S.') || ')', ', ') into v_falta
    from jsonb_to_recordset(p->'itens') as ped(item_id uuid, pct numeric)
    join public.comissao_itens_validos() v on v.item_id = ped.item_id
   where public.comissao_igual_pago(ped.item_id, v_func.id);
  if v_falta is not null then
    raise exception 'Estes serviços já tiveram a comissão paga a este mecânico (o item foi lançado de novo na O.S.): %. Nada foi lançado.', v_falta;
  end if;

  -- serviço cuja mão de obra já está toda comprometida em outro lançamento vivo não entra (senão pagaria mais que o serviço)
  select string_agg(v.descricao || ' (' || coalesce(v.os_numero::text, 'O.S.') || ')', ', ') into v_falta
    from jsonb_to_recordset(p->'itens') as ped(item_id uuid, pct numeric)
    join public.comissao_itens_validos() v on v.item_id = ped.item_id
   where public.comissao_fracao_livre(ped.item_id) <= 0;
  if v_falta is not null then
    raise exception 'A mão de obra destes serviços já foi toda comissionada em outro lançamento: %. Cancele aquele lançamento e lance os dois de novo.', v_falta;
  end if;

  insert into public.comissoes (funcionario_id, funcionario_nome, inicio, fim, competencia, obs, usuario_nome)
  values (v_func.id, coalesce(nullif(v_func.apelido, ''), v_func.nome), v_inicio, v_fim, v_comp,
          coalesce(p->>'obs', ''), coalesce(p->>'usuario_nome', ''))
  returning id into v_id;

  -- uma linha por serviço, com os números refeitos no banco
  insert into public.comissao_itens (comissao_id, funcionario_id, ordem_id, os_numero, placa, item_id, descricao, grupo,
                                     mao_de_obra, fracao, base, pct, valor, custo_base, dividido_com)
  select v_id, v_func.id, v.ordem_id, v.os_numero, v.placa, v.item_id, v.descricao, v.grupo,
         v.mao_de_obra, fr.fracao, round(v.mao_de_obra * fr.fracao, 2), x.pct,
         round(round(v.mao_de_obra * fr.fracao, 2) * x.pct / 100, 2),
         -- o custo que o item tinha antes de qualquer comissão: o já guardado por um lançamento vivo, ou o de hoje
         coalesce((select max(ci.custo_base) from public.comissao_itens ci where ci.item_id = v.item_id and not ci.cancelado),
                  (select i2.custo_unit from public.os_itens i2 where i2.id = v.item_id)),
         coalesce((select string_agg(distinct coalesce(nullif(f2.apelido, ''), f2.nome), ', ')
                     from public.servico_apontamentos a2
                     join public.funcionarios f2 on f2.perfil_id = a2.perfil_id
                    where a2.situacao = 'finalizado' and v.item_id = any (a2.itens_executados) and f2.id <> v_func.id), '')
    from jsonb_to_recordset(p->'itens') as ped(item_id uuid, pct numeric)
    join public.comissao_itens_validos() v on v.item_id = ped.item_id
    cross join lateral (select count(distinct f3.id) n from public.servico_apontamentos a3
                          join public.funcionarios f3 on f3.perfil_id = a3.perfil_id
                         where a3.situacao = 'finalizado' and v.item_id = any (a3.itens_executados)) d
    cross join lateral (select least(round(1.0 / greatest(d.n, 1), 4), public.comissao_fracao_livre(v.item_id)) fracao) fr
    cross join lateral (select coalesce(ped.pct, public.comissao_pct(v_func.id, v.grupo)) pct) x
   where d.n > 0 and fr.fracao > 0
     and exists (select 1 from public.servico_apontamentos a
                   join public.funcionarios f on f.perfil_id = a.perfil_id
                  where a.situacao = 'finalizado' and f.id = v_func.id and v.item_id = any (a.itens_executados));

  if (select count(*) from public.comissao_itens where comissao_id = v_id) <> v_pedidos then
    raise exception 'Algum serviço da lista não serve para comissão: tem de ser serviço aprovado, de O.S. que não foi cancelada, e este mecânico precisa ter apontado que executou. Nada foi lançado.';
  end if;

  select count(*), coalesce(sum(base), 0), coalesce(sum(valor), 0) into v_qtd, v_mo, v_total
    from public.comissao_itens where comissao_id = v_id;
  if v_total <= 0 then raise exception 'A comissão desta quinzena ficou em zero: confira os percentuais.'; end if;

  -- o custo entra nos itens das O.S. (inclusive nas fechadas, decisão do Danilo), sempre pela sincronizar_alteracao_os
  for v_ordem in select distinct ordem_id from public.comissao_itens where comissao_id = v_id and ordem_id is not null loop
    select status into v_status from public.ordens where id = v_ordem;
    select jsonb_object_agg(i.id::text, to_jsonb(i)),
           jsonb_agg(to_jsonb(i) || jsonb_build_object('custo_unit', a.base + round(a.soma / i.qtd, 2)))
      into v_antes, v_itens
      from (select ci.item_id, max(ci.custo_base) base,
                   coalesce((select round(sum(c2.valor), 2) from public.comissao_itens c2 where c2.item_id = ci.item_id and not c2.cancelado), 0) soma
              from public.comissao_itens ci
             where ci.comissao_id = v_id and ci.ordem_id = v_ordem and not ci.cancelado
             group by ci.item_id) a
      join public.os_itens i on i.id = a.item_id and i.qtd > 0;
    if v_itens is not null then
      v_r := public.sincronizar_alteracao_os(jsonb_build_object('tipo', 'itens_os', 'ordem_id', v_ordem,
               'antes', jsonb_build_object('status', v_status, 'itens', v_antes), 'itens', v_itens));
      if v_r ? 'conflito' then
        raise exception 'A O.S. mudou enquanto a comissão era lançada (%). Nada foi lançado.', v_r->>'conflito'; end if;
    end if;
    v_r := public.os_custo_recalcular(v_ordem);   -- o custo guardado na O.S. passa a contar a comissão
    if v_r ? 'conflito' then
      raise exception 'A O.S. mudou enquanto a comissão era lançada (%). Nada foi lançado.', v_r->>'conflito'; end if;
  end loop;

  -- lançamento da folha
  insert into public.funcionario_lanc (funcionario_id, competencia, data, tipo, qtd, valor, descricao, usuario_nome)
  values (v_func.id, v_comp, v_data, 'comissao', v_qtd, v_total,
          'Comissão de ' || to_char(v_inicio, 'DD/MM') || ' a ' || to_char(v_fim, 'DD/MM/YYYY') || ' (' || v_qtd || ' serviço' || case when v_qtd = 1 then '' else 's' end || ')',
          coalesce(p->>'usuario_nome', ''))
  returning id into v_lanc;

  update public.comissoes set servicos = v_qtd, mao_de_obra = v_mo, total = v_total, lanc_id = v_lanc where id = v_id;
  select coalesce(array_agg(distinct os_numero) filter (where os_numero is not null), '{}') into v_oss
    from public.comissao_itens where comissao_id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'servicos', v_qtd, 'mao_de_obra', v_mo, 'total', v_total,
                            'lanc_id', v_lanc, 'ordens', to_jsonb(v_oss));
end $$;
revoke all on function public.comissao_lancar(jsonb) from public, anon;
grant execute on function public.comissao_lancar(jsonb) to authenticated;
