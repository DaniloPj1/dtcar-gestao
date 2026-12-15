-- v88 — Arquivo de orçamentos (pedido do Danilo, 15/12/2026): nova situação gravada "arquivado" para guardar os orçamentos que ficaram
-- sem resposta e poder consultá-los depois. Arquivar é MANUAL (um ou vários de uma vez), sem prazo automático.
-- Só orçamento em elaboração, enviado ou vencido (calculado) pode ser arquivado; aprovado (virou O.S.) e recusado não.
-- Desarquivar devolve o orçamento para EM ELABORAÇÃO com uma nova validade. `arquivado_em` e `situacao_antes` ficam só como histórico.
-- Arquivado fica fora do "em aberto", do sino, do painel e das contagens (as telas e o conector filtram pela situação), mas continua
-- pesquisável e imprimível. Nada é arquivado por este arquivo. Seguro rodar mais de uma vez.
--   orcamentos.situacao      o check passa a aceitar 'arquivado'
--   orcamentos.arquivado_em / situacao_antes   quando e de que situação veio (histórico)
--   orcamento_arquivar(ids uuid[])              administrador/consultor; tudo ou nada; recusa aprovado, recusado e já arquivado
--   orcamento_desarquivar(id, validade)         volta para elaboração com a nova validade
--   orcamento_salvar    igual ao v52, mas preserva o orçamento arquivado (não deixa mudar a situação sem desarquivar)
--   orcamento_aprovar   igual ao v87, mas recusa arquivado com aviso ("desarquive antes")
--   orcamento_tem_arquivo()   marca do v88 para a tela (esconde o recurso antes de o SQL rodar)

alter table public.orcamentos add column if not exists arquivado_em timestamptz;
alter table public.orcamentos add column if not exists situacao_antes text;

do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.orcamentos'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%elaboracao%' loop
    execute format('alter table public.orcamentos drop constraint %I', c.conname);
  end loop;
  alter table public.orcamentos add constraint orcamentos_situacao_check check (situacao in ('elaboracao', 'enviado', 'aprovado', 'recusado', 'arquivado'));
end $$;

-- o papel só de leitura do agente (v19) enxerga as duas colunas novas
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'agente_leitura') then
    grant select (arquivado_em, situacao_antes) on public.orcamentos to agente_leitura;
  end if;
end $$;

create or replace function public.orcamento_tem_arquivo() returns boolean language sql stable set search_path = public as $$ select true $$;
revoke all on function public.orcamento_tem_arquivo() from public, anon;
grant execute on function public.orcamento_tem_arquivo() to authenticated;

-- Arquiva vários de uma vez. Tudo ou nada: se um não puder, nenhum é arquivado e a mensagem diz quais.
create or replace function public.orcamento_arquivar(p_ids uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_ids uuid[]; v_n int; v_ruins text;
begin
  if not public.e_gestor() then raise exception 'Só administrador ou consultor arquiva orçamento.'; end if;
  select coalesce(array_agg(distinct x), '{}') into v_ids from unnest(coalesce(p_ids, '{}')) x where x is not null;
  if cardinality(v_ids) = 0 then raise exception 'Escolha pelo menos um orçamento para arquivar.'; end if;
  if cardinality(v_ids) > 500 then raise exception 'Arquive no máximo 500 orçamentos por vez.'; end if;
  perform 1 from public.orcamentos where id = any(v_ids) order by id for update;
  select count(*) into v_n from public.orcamentos where id = any(v_ids);
  if v_n <> cardinality(v_ids) then raise exception 'Algum orçamento escolhido não foi encontrado. Atualize a lista e tente de novo.'; end if;
  select string_agg('ORC-' || lpad(numero::text, 5, '0') || ' (' || case situacao when 'aprovado' then 'já virou O.S.' when 'recusado' then 'recusado' else 'já está arquivado' end || ')', ', ' order by numero)
    into v_ruins from public.orcamentos where id = any(v_ids) and situacao not in ('elaboracao', 'enviado');
  if v_ruins is not null then
    raise exception 'Só orçamento em elaboração, enviado ou vencido pode ser arquivado. Não pode: %.', v_ruins;
  end if;
  update public.orcamentos set situacao_antes = situacao, situacao = 'arquivado', arquivado_em = now() where id = any(v_ids);
  return jsonb_build_object('arquivados', v_n, 'ids', to_jsonb(v_ids));
end $$;
revoke all on function public.orcamento_arquivar(uuid[]) from public, anon;
grant execute on function public.orcamento_arquivar(uuid[]) to authenticated;

-- Desarquiva: volta para elaboração com a nova validade (padrão: hoje + 10 dias, que é o padrão dos Ajustes quando a tela não manda a data).
create or replace function public.orcamento_desarquivar(p_id uuid, p_validade date default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare o public.orcamentos; hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_val date;
begin
  if not public.e_gestor() then raise exception 'Só administrador ou consultor desarquiva orçamento.'; end if;
  select * into o from public.orcamentos where id = p_id for update;
  if o.id is null then raise exception 'Orçamento não encontrado.'; end if;
  if o.situacao <> 'arquivado' then raise exception 'O orçamento % não está arquivado.', 'ORC-' || lpad(o.numero::text, 5, '0'); end if;
  v_val := coalesce(p_validade, hoje + 10);
  if v_val < hoje then raise exception 'A nova validade não pode ser anterior a hoje.'; end if;
  update public.orcamentos set situacao = 'elaboracao', validade = v_val where id = o.id;
  select * into o from public.orcamentos where id = p_id;
  return to_jsonb(o);
end $$;
revoke all on function public.orcamento_desarquivar(uuid, date) from public, anon;
grant execute on function public.orcamento_desarquivar(uuid, date) to authenticated;

-- orcamento_salvar (v52) preservando o arquivado
create or replace function public.orcamento_salvar(p jsonb) returns jsonb
language plpgsql volatile security invoker set search_path = public as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid; o public.orcamentos; it jsonb; v_pos int := 0; v_sit text; v_sub numeric := 0; v_custo numeric := 0;
  v_desc numeric := greatest(coalesce(nullif(p->>'desconto', '')::numeric, 0), 0); v_ids uuid[] := '{}'; v_iid uuid; v_novo boolean := false; v_nome text;
begin
  if not public.e_gestor() then raise exception 'Só administrador ou consultor grava orçamento.'; end if;
  if jsonb_typeof(coalesce(p->'itens', '[]'::jsonb)) <> 'array' then raise exception 'itens deve ser uma lista.'; end if;
  if v_id is not null then
    select * into o from public.orcamentos where id = v_id for update;
  end if;
  if o.id is null then v_novo := true; v_id := coalesce(v_id, gen_random_uuid());
  elsif o.situacao = 'aprovado' then raise exception 'O orçamento % já virou O.S.: não pode mais ser alterado.', 'ORC-' || lpad(o.numero::text, 5, '0');
  elsif o.situacao = 'arquivado' and coalesce(nullif(p->>'situacao', ''), 'arquivado') <> 'arquivado' then
    raise exception 'O orçamento % está arquivado: desarquive antes de mudar a situação.', 'ORC-' || lpad(o.numero::text, 5, '0');
  end if;
  v_sit := coalesce(nullif(p->>'situacao', ''), o.situacao, 'elaboracao');
  if v_sit not in ('elaboracao', 'enviado', 'recusado') and not (v_sit = 'arquivado' and coalesce(o.situacao, '') = 'arquivado') then raise exception 'Situação inválida: %. O orçamento só fica "aprovado" quando vira O.S.', v_sit; end if;
  if v_sit = 'recusado' and trim(coalesce(p->>'motivo', o.motivo, '')) = '' then raise exception 'Informe o motivo da recusa.'; end if;
  if trim(coalesce(p->'cliente'->>'nome', '')) = '' then raise exception 'Informe o cliente (cadastro ou nome).'; end if;

  -- itens: confere e soma (item recusado não entra no total; peça do cliente vale zero)
  for it in select * from jsonb_array_elements(coalesce(p->'itens', '[]'::jsonb)) loop
    if coalesce(it->>'tipo', '') not in ('servico', 'peca', 'terceiro') then raise exception 'Item com tipo inválido: %.', it->>'tipo'; end if;
    if trim(coalesce(it->>'descricao', '')) = '' then raise exception 'Há item sem descrição.'; end if;
    if coalesce(nullif(it->>'qtd', '')::numeric, 0) <= 0 then raise exception 'Item "%": a quantidade deve ser maior que zero.', it->>'descricao'; end if;
    if (it->>'aprovado') is distinct from 'false' then
      v_sub := v_sub + round(coalesce(nullif(it->>'qtd', '')::numeric, 0) * coalesce(nullif(it->>'valor_unit', '')::numeric, 0) - coalesce(nullif(it->>'desconto', '')::numeric, 0), 2);
      v_custo := v_custo + round(coalesce(nullif(it->>'qtd', '')::numeric, 0) * coalesce(nullif(it->>'custo_unit', '')::numeric, 0), 2);
    end if;
  end loop;
  if v_desc > v_sub + 0.001 then raise exception 'O desconto (%) não pode ser maior que o valor dos itens (%).', v_desc, v_sub; end if;

  if v_novo then
    select nome into v_nome from public.perfis where id = auth.uid();
    insert into public.orcamentos (id, situacao, cliente_id, veiculo_id, cliente, veiculo, reclamacao, obs, obs_internas, tabela_preco, condicoes_pagamento,
        desconto, total, custo, validade, enviado_em, respondido_em, motivo, consultor_id, consultor_nome)
    values (v_id, v_sit, nullif(p->>'cliente_id', '')::uuid, nullif(p->>'veiculo_id', '')::uuid, coalesce(p->'cliente', '{}'::jsonb), coalesce(p->'veiculo', '{}'::jsonb),
        coalesce(p->>'reclamacao', ''), coalesce(p->>'obs', ''), coalesce(p->>'obs_internas', ''), coalesce(nullif(p->>'tabela_preco', ''), 'vista'), coalesce(p->>'condicoes_pagamento', ''),
        v_desc, greatest(v_sub - v_desc, 0), v_custo, nullif(p->>'validade', '')::date,
        case when v_sit = 'enviado' then now() end, case when v_sit = 'recusado' then now() end, case when v_sit = 'recusado' then trim(p->>'motivo') else '' end,
        auth.uid(), coalesce(v_nome, ''));
  else
    update public.orcamentos set situacao = v_sit, cliente_id = nullif(p->>'cliente_id', '')::uuid, veiculo_id = nullif(p->>'veiculo_id', '')::uuid,
        cliente = coalesce(p->'cliente', cliente), veiculo = coalesce(p->'veiculo', veiculo),
        reclamacao = coalesce(p->>'reclamacao', reclamacao), obs = coalesce(p->>'obs', obs), obs_internas = coalesce(p->>'obs_internas', obs_internas),
        tabela_preco = coalesce(nullif(p->>'tabela_preco', ''), tabela_preco), condicoes_pagamento = coalesce(p->>'condicoes_pagamento', condicoes_pagamento),
        desconto = v_desc, total = greatest(v_sub - v_desc, 0), custo = v_custo, validade = nullif(p->>'validade', '')::date,
        enviado_em = case when v_sit = 'enviado' then coalesce(enviado_em, now()) else enviado_em end,
        respondido_em = case when v_sit = 'recusado' then coalesce(respondido_em, now()) else null end,
        motivo = case when v_sit = 'recusado' then trim(coalesce(p->>'motivo', motivo)) else '' end
      where id = v_id;
  end if;

  for it in select * from jsonb_array_elements(coalesce(p->'itens', '[]'::jsonb)) loop
    v_pos := v_pos + 1; v_iid := coalesce(nullif(it->>'id', '')::uuid, gen_random_uuid()); v_ids := v_ids || v_iid;
    insert into public.orcamento_itens (id, orcamento_id, tipo, descricao, codigo, fornecedor, fornecedor_id, produto_id, qtd, valor_unit, custo_unit, desconto, horas,
        fornecida_cliente, qualidade, aprovado, posicao)
    values (v_iid, v_id, it->>'tipo', trim(it->>'descricao'), coalesce(it->>'codigo', ''), coalesce(it->>'fornecedor', ''), nullif(it->>'fornecedor_id', '')::uuid,
        nullif(it->>'produto_id', '')::uuid, (it->>'qtd')::numeric, coalesce(nullif(it->>'valor_unit', '')::numeric, 0), coalesce(nullif(it->>'custo_unit', '')::numeric, 0),
        coalesce(nullif(it->>'desconto', '')::numeric, 0), nullif(it->>'horas', '')::numeric, coalesce((it->>'fornecida_cliente')::boolean, false), coalesce(it->>'qualidade', ''),
        nullif(it->>'aprovado', '')::boolean, v_pos)
    on conflict (id) do update set tipo = excluded.tipo, descricao = excluded.descricao, codigo = excluded.codigo, fornecedor = excluded.fornecedor,
        fornecedor_id = excluded.fornecedor_id, produto_id = excluded.produto_id, qtd = excluded.qtd, valor_unit = excluded.valor_unit, custo_unit = excluded.custo_unit,
        desconto = excluded.desconto, horas = excluded.horas, fornecida_cliente = excluded.fornecida_cliente, qualidade = excluded.qualidade, aprovado = excluded.aprovado,
        posicao = excluded.posicao
      where orcamento_itens.orcamento_id = v_id;   -- nunca mexe em item de outro orçamento
  end loop;
  delete from public.orcamento_itens where orcamento_id = v_id and not (id = any(v_ids));

  select * into o from public.orcamentos where id = v_id;
  return to_jsonb(o) || jsonb_build_object('itens', coalesce((select jsonb_agg(to_jsonb(i) order by i.posicao) from public.orcamento_itens i where i.orcamento_id = v_id), '[]'::jsonb));
end $$;
revoke all on function public.orcamento_salvar(jsonb) from public, anon;
grant execute on function public.orcamento_salvar(jsonb) to authenticated;

-- orcamento_aprovar (v87) recusando o arquivado
create or replace function public.orcamento_aprovar(p_orcamento uuid, p_itens_fora uuid[] default '{}', p_por text default '', p_forma text default '', p_gravar boolean default false)
returns jsonb language plpgsql volatile security invoker set search_path = public as $$
declare
  o public.orcamentos; v_cli public.clientes; v_vei public.veiculos; v_ord public.ordens; v_perfil public.perfis; cfg jsonb; dup public.clientes;
  v_fora uuid[] := coalesce(p_itens_fora, '{}'); v_ref text; v_placa text; v_tel text; v_nome text; v_ano int; v_end text;
  v_sub numeric := 0; v_custo numeric := 0; v_n int := 0; v_nfora int := 0; v_lista_fora text; v_obs text; v_semvalor text;
  erros text[] := '{}'; avisos text[] := '{}'; v_resumo jsonb; hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_cli_novo boolean := false; v_vei_novo boolean := false; v_sem_placa boolean := false; v_desc numeric := 0; v_ano_txt text;
begin
  if not public.e_gestor() then raise exception 'Só administrador ou consultor aprova orçamento.'; end if;
  select * into o from public.orcamentos where id = p_orcamento for update;
  if o.id is null then raise exception 'Orçamento não encontrado.'; end if;
  v_ref := 'ORC-' || lpad(o.numero::text, 5, '0');
  if o.situacao = 'aprovado' then raise exception 'O orçamento % já foi aprovado e virou a O.S. %.', v_ref, coalesce(o.os_numero::text, '?'); end if;
  if o.situacao = 'recusado' then raise exception 'O orçamento % está recusado. Reabra o orçamento antes de aprovar.', v_ref; end if;
  if o.situacao = 'arquivado' then raise exception 'O orçamento % está arquivado. Desarquive antes de aprovar.', v_ref; end if;
  if exists (select 1 from unnest(v_fora) f where not exists (select 1 from public.orcamento_itens i where i.id = f and i.orcamento_id = o.id)) then
    raise exception 'Há item marcado como não aprovado que não é deste orçamento.';
  end if;

  -- itens que seguem (aprovados) e que ficam (não aprovados)
  select count(*), coalesce(sum(round(i.qtd * i.valor_unit - i.desconto, 2)), 0), coalesce(sum(round(i.qtd * i.custo_unit, 2)), 0),
         string_agg(i.descricao, ', ' order by i.posicao) filter (where not i.fornecida_cliente and not (i.valor_unit > 0))
    into v_n, v_sub, v_custo, v_semvalor
  from public.orcamento_itens i where i.orcamento_id = o.id and not (i.id = any(v_fora)) and i.aprovado is distinct from false;
  select count(*), string_agg(i.descricao, '; ' order by i.posicao) into v_nfora, v_lista_fora
  from public.orcamento_itens i where i.orcamento_id = o.id and (i.id = any(v_fora) or i.aprovado is false);
  if v_n = 0 then avisos := array_append(avisos, 'Nenhum item aprovado: a O.S. abre vazia, com total zero. Lance os itens nela (se o cliente não quis nada, use "Cliente recusou" no orçamento).'); end if;
  if v_semvalor is not null then avisos := array_append(avisos, 'Item sem valor (entra na O.S. com valor zero): ' || v_semvalor || '. Confira o valor na O.S.'); end if;
  v_desc := least(o.desconto, v_sub);
  if o.desconto > v_sub + 0.001 then avisos := array_append(avisos, 'O desconto do orçamento (' || o.desconto || ') ficou maior que os itens aprovados (' || v_sub || '): a O.S. abre com desconto de ' || v_sub || ' e total zero. Confira o desconto na O.S.'); end if;
  if o.validade is not null and o.validade < hoje then avisos := array_append(avisos, 'A validade do orçamento passou em ' || to_char(o.validade, 'DD/MM/YYYY') || ': confira os preços antes de aprovar.'); end if;

  -- cliente: o do cadastro, ou cadastra o que foi digitado (nome + telefone com DDD)
  v_nome := trim(coalesce(o.cliente->>'nome', '')); v_tel := regexp_replace(coalesce(o.cliente->>'telefone', ''), '\D', '', 'g');
  if o.cliente_id is not null then
    select * into v_cli from public.clientes where id = o.cliente_id;
    if v_cli.id is null then avisos := array_append(avisos, 'O cliente do orçamento não está mais no cadastro: será cadastrado de novo com os dados digitados no orçamento.'); end if;
  end if;
  if v_cli.id is null then
    if length(v_tel) = 13 and left(v_tel, 2) = '55' then v_tel := substr(v_tel, 3); end if;
    if length(v_tel) not between 10 and 11 then
      avisos := array_append(avisos, 'Cliente sem telefone com DDD válido no orçamento: o cadastro do cliente nasce com o telefone como digitado (' || coalesce(nullif(v_tel, ''), 'em branco') || '). Complete na ficha dele.');
      v_cli_novo := true;
    else
      select * into dup from public.clientes c where regexp_replace(concat_ws(' ', c.telefone, c.telefone2, c.telefone3), '\D', '', 'g') like '%' || v_tel || '%' limit 1;
      if dup.id is not null then
        if lower(public.unaccent_simples(dup.nome)) = lower(public.unaccent_simples(v_nome)) then v_cli := dup;
        else
          avisos := array_append(avisos, 'O telefone do orçamento também é de ' || dup.nome || ' no cadastro: foi cadastrado um cliente novo com o nome do orçamento. Se for a mesma pessoa, escolha o cliente "Do cadastro" no orçamento.');
          v_cli_novo := true;
        end if;
      else v_cli_novo := true; end if;
    end if;
  end if;
  if v_cli.id is not null and v_cli.situacao = 'bloqueado' then
    avisos := array_append(avisos, 'ATENÇÃO — cliente bloqueado no cadastro: ' || coalesce(nullif(v_cli.restricao, ''), 'verifique o cadastro') || '. A O.S. abre mesmo assim; confira antes de liberar o carro.');
  end if;

  -- veículo: o do cadastro, o da placa já cadastrada, ou cadastra o que foi digitado (placa, marca e modelo)
  v_placa := upper(regexp_replace(coalesce(o.veiculo->>'placa', ''), '[^A-Za-z0-9]', '', 'g'));
  if o.veiculo_id is not null then
    select * into v_vei from public.veiculos where id = o.veiculo_id;
    if v_vei.id is null then avisos := array_append(avisos, 'O veículo do orçamento não está mais no cadastro: a O.S. segue com os dados digitados no orçamento.'); end if;
  end if;
  if v_vei.id is null then
    if v_placa = '' then
      -- carro sem placa: a O.S. abre sem veículo no cadastro (marca, modelo e ano ficam só na O.S.)
      v_sem_placa := true;
      avisos := array_append(avisos, 'Veículo sem placa: a O.S. abre sem veículo no cadastro (marca, modelo e ano ficam só na O.S.).'
        || case when trim(coalesce(o.veiculo->>'marca', '')) = '' or trim(coalesce(o.veiculo->>'modelo', '')) = '' then ' Marca ou modelo em branco: complete na O.S.' else '' end);
    elsif v_placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then
      v_sem_placa := true;
      avisos := array_append(avisos, 'Placa fora do padrão (' || v_placa || '): o veículo NÃO foi cadastrado e a placa fica só na O.S. Corrija a placa na O.S. ou cadastre o veículo depois.');
    else
      select * into v_vei from public.veiculos where placa = v_placa;
      if v_vei.id is null then
        if trim(coalesce(o.veiculo->>'marca', '')) = '' or trim(coalesce(o.veiculo->>'modelo', '')) = '' then avisos := array_append(avisos, 'Veículo novo sem marca ou modelo: foi cadastrado só com a placa. Complete na ficha do veículo.'); end if;
        v_ano_txt := regexp_replace(coalesce(o.veiculo->>'ano', ''), '\D', '', 'g');
        if v_ano_txt <> '' then
          if length(v_ano_txt) = 4 and v_ano_txt::int between 1950 and extract(year from now())::int + 1 then v_ano := v_ano_txt::int;
          else avisos := array_append(avisos, 'Ano do veículo fora do padrão (' || coalesce(o.veiculo->>'ano', '') || '): foi cadastrado sem o ano. Complete na ficha do veículo.'); end if;
        end if;
        v_vei_novo := true;
      elsif v_vei.cliente_id is not null and v_cli.id is not null and v_vei.cliente_id <> v_cli.id then
        avisos := array_append(avisos, 'A placa ' || v_placa || ' está cadastrada em nome de ' || coalesce((select nome from public.clientes where id = v_vei.cliente_id), 'outro cliente') || ': o cadastro do veículo não muda; a O.S. sai no nome do cliente do orçamento.');
      end if;
    end if;
  end if;
  if v_vei.id is not null and exists (select 1 from public.ordens x where x.veiculo_id = v_vei.id and x.status in ('diagnostico', 'aguardando', 'execucao', 'pronto')) then
    avisos := array_append(avisos, 'O veículo já tem a O.S. ' || (select string_agg(x.numero::text, ', ') from public.ordens x where x.veiculo_id = v_vei.id and x.status in ('diagnostico', 'aguardando', 'execucao', 'pronto')) || ' em andamento: esta aprovação abre outra.');
  end if;

  v_resumo := jsonb_build_object('orcamento', v_ref, 'itens_aprovados', v_n, 'itens_nao_aprovados', v_nfora, 'nao_aprovados', coalesce(v_lista_fora, ''),
    'subtotal', v_sub, 'desconto', v_desc, 'total', greatest(v_sub - v_desc, 0), 'cliente_novo', v_cli_novo, 'veiculo_novo', v_vei_novo and v_vei.id is null,
    'avisos', to_jsonb(avisos));
  if array_length(erros, 1) > 0 then return v_resumo || jsonb_build_object('pode_aprovar', false, 'gravado', false, 'erros', to_jsonb(erros)); end if;
  if not coalesce(p_gravar, false) then return v_resumo || jsonb_build_object('pode_aprovar', true, 'gravado', false); end if;

  -- ===== gravação (uma transação só) =====
  select dados into cfg from public.config where id = 1;
  select * into v_perfil from public.perfis where id = auth.uid();
  if v_cli.id is null then
    insert into public.clientes (nome, telefone, cidade, uf, endereco, origem) values (coalesce(nullif(v_nome, ''), 'CLIENTE SEM NOME'), v_tel, 'Colatina', 'ES', 'Colatina/ES', 'Orçamento') returning * into v_cli;
  end if;
  if v_vei.id is null and not v_sem_placa then
    insert into public.veiculos (placa, marca, modelo, ano, cliente_id) values (v_placa, trim(coalesce(o.veiculo->>'marca', '')), trim(coalesce(o.veiculo->>'modelo', '')), coalesce(v_ano::text, ''), v_cli.id) returning * into v_vei;
  end if;
  v_end := coalesce(nullif(concat_ws(', ', nullif(trim(concat_ws(' ', to_jsonb(v_cli)->>'rua', to_jsonb(v_cli)->>'complemento')), ''), nullif(to_jsonb(v_cli)->>'bairro', ''),
            nullif(concat_ws('/', nullif(v_cli.cidade, ''), nullif(v_cli.uf, '')), ''), case when coalesce(to_jsonb(v_cli)->>'cep', '') <> '' then 'CEP ' || (to_jsonb(v_cli)->>'cep') end), ''), v_cli.endereco, '');
  -- observação que sai na O.S.: o que a oficina apontou e o cliente não aprovou
  v_obs := trim(both E'\n' from concat_ws(E'\n', nullif(trim(o.obs), ''),
    case when v_nfora > 0 then 'Itens apontados pela oficina no orçamento ' || v_ref || ' e NÃO aprovados pelo cliente: ' || v_lista_fora || '.' end));

  insert into public.ordens (status, cliente_id, veiculo_id, cliente, veiculo, km_entrada, reclamacao, checkin, consultor_id, consultor_nome, garantia_dias,
      condicoes_pagamento, tabela_preco, desconto, total, custo, validade_orcamento, orcamento_enviado_em, aprovacao, obs_execucao, obs_internas, orcamento_id, orcamento_numero)
  values ('execucao', v_cli.id, v_vei.id,
      jsonb_build_object('nome', v_cli.nome, 'telefone', coalesce(v_cli.telefone, ''), 'doc', coalesce(v_cli.doc, ''), 'endereco', v_end),
      case when v_sem_placa then jsonb_build_object('placa', v_placa, 'marca', trim(coalesce(o.veiculo->>'marca', '')), 'modelo', trim(coalesce(o.veiculo->>'modelo', '')), 'ano', coalesce(o.veiculo->>'ano', ''), 'cor', coalesce(o.veiculo->>'cor', ''), 'motor', coalesce(o.veiculo->>'motor', ''))
      else jsonb_build_object('placa', v_vei.placa, 'marca', v_vei.marca, 'modelo', v_vei.modelo, 'ano', v_vei.ano, 'cor', coalesce(v_vei.cor, ''), 'motor', coalesce(nullif(to_jsonb(v_vei)->>'combustivel', ''), v_vei.motor, '')) end,
      null, o.reclamacao, jsonb_build_object('feito', false, 'aguardando_veiculo', true, 'orcamento', v_ref),
      auth.uid(), coalesce(v_perfil.nome, ''), coalesce((cfg->>'garantiaDias')::int, 90),
      coalesce(nullif(o.condicoes_pagamento, ''), cfg->>'condicoesPadrao', ''), o.tabela_preco, v_desc, greatest(v_sub - v_desc, 0), v_custo, o.validade, o.enviado_em,
      jsonb_build_object('em', now(), 'por', coalesce(nullif(trim(p_por), ''), v_cli.nome), 'forma', coalesce(nullif(trim(p_forma), ''), 'Orçamento ' || v_ref || ' aprovado'), 'obs', '', 'assinatura', '', 'orcamento', v_ref),
      v_obs, o.obs_internas, o.id, o.numero)
  returning * into v_ord;

  -- itens aprovados entram aprovados (o gatilho do os_itens dá a baixa das peças do estoque)
  insert into public.os_itens (ordem_id, tipo, descricao, codigo, fornecedor, fornecedor_id, produto_id, qtd, valor_unit, custo_unit, desconto, horas, fornecida_cliente, qualidade, adicional, aprovado, executado, posicao)
  select v_ord.id, i.tipo, i.descricao, i.codigo, i.fornecedor,
         case when exists (select 1 from public.fornecedores f where f.id = i.fornecedor_id) then i.fornecedor_id end,
         case when exists (select 1 from public.produtos pr where pr.id = i.produto_id) then i.produto_id end,
         i.qtd, i.valor_unit, i.custo_unit, i.desconto, i.horas, i.fornecida_cliente, i.qualidade, false, true, false, row_number() over (order by i.posicao)
  from public.orcamento_itens i where i.orcamento_id = o.id and not (i.id = any(v_fora)) and i.aprovado is distinct from false;

  update public.orcamento_itens set aprovado = (not (id = any(v_fora)) and aprovado is distinct from false) where orcamento_id = o.id;
  update public.orcamentos set situacao = 'aprovado', respondido_em = now(), ordem_id = v_ord.id, os_numero = v_ord.numero, cliente_id = v_cli.id, veiculo_id = v_vei.id,
      total = greatest(v_sub - v_desc, 0), custo = v_custo, motivo = '' where id = o.id;

  insert into public.eventos (ordem_id, tipo, texto, usuario_nome)
  values (v_ord.id, 'abertura', 'O.S. aberta a partir do orçamento ' || v_ref || ', já aprovada (' || v_n || ' item(ns)).'
      || case when v_nfora > 0 then ' Não aprovados pelo cliente, apesar de apontados pela oficina: ' || v_lista_fora || '.' else '' end
      || ' O veículo ainda não deu entrada: registrar o KM quando chegar.', coalesce(v_perfil.nome, ''));

  return v_resumo || jsonb_build_object('pode_aprovar', true, 'gravado', true, 'ordem_id', v_ord.id, 'os_numero', v_ord.numero, 'cliente_novo', v_cli_novo, 'veiculo_novo', v_vei_novo);
end $$;
revoke all on function public.orcamento_aprovar(uuid, uuid[], text, text, boolean) from public, anon;
grant execute on function public.orcamento_aprovar(uuid, uuid[], text, text, boolean) to authenticated;
