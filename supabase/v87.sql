-- v87 — Orçamento vira O.S. sem TRAVAS: o que antes bloqueava agora vira RESSALVA escrita (pedido do Danilo, 15/12/2026, ORC-00036:
-- "Veículo novo: o ano deve ter 4 dígitos" impedia a aprovação).
-- Antes: a aprovação recusava (lista "erros") ano inválido, placa inválida ou em branco sem marca/modelo, marca/modelo em branco, telefone sem DDD,
-- telefone de outro cliente, cliente/veículo fora do cadastro, cliente bloqueado, item sem valor, desconto maior que os itens e orçamento sem item.
-- Agora: a O.S. abre e a prévia mostra cada um desses casos como AVISO. O que continua barrando (decisões, não ressalvas): orçamento já aprovado,
-- orçamento recusado, quem não é administrador/consultor e item de outro orçamento.
-- Dados: placa fora do padrão ou em branco = O.S. sem veículo no cadastro (a placa digitada fica na cópia da O.S.); ano fora do padrão = veículo
-- novo sem ano; desconto maior que os itens = limitado ao valor dos itens (total zero). Não muda tabela. Seguro rodar mais de uma vez.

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
