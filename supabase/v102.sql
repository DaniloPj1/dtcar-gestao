-- DTCar Gestão — v102 (23/12/2026, pedido do Danilo): O MECÂNICO NÃO VÊ VALORES — parte 1 de 2 (só acrescenta; nada para de funcionar).
-- A tela já escondia os valores, mas o banco entregava: com o próprio login o mecânico lia preço, custo, recibos e Ajustes.
--   * mec_<tabela>: a mesma tabela, com as mesmas colunas, sem dinheiro (valor, custo, desconto, recebido = 0; "R$ 178,00" dentro de texto vira
--     "(valor oculto)"). São as que o app e o site usam quando o login é de mecânico (js/api.js, VISAO_MEC). Só leitura, só para a equipe ativa.
--     São "security definer" DE PROPÓSITO (o v103 fecha as tabelas para o mecânico): por isso o "where e_membro()" em todas.
--   * mec_config: só os ajustes da lista abaixo (chave nova de Ajustes NÃO aparece para o mecânico até entrar na lista).
--   * os_itens_feitos(ordem, itens): marca serviços como executados, e só isso. Mecânico: só na O.S. em que tem apontamento dele.
--   * veiculo_entrada(veiculo, cliente, km): entrada do carro pelo app: sobe o KM e põe o dono se o carro não tem; nada mais.
-- COLUNA NOVA numa dessas tabelas: rode de novo o bloco das visões num vNN (ela só aparece para o mecânico depois disso; com valor, zere).
-- Sem tabela nova (backup, réplica e exclusões: nada a mudar). Idempotente. Teste: bash teste/teste_v103.sh

create or replace function public.sem_valor(t text) returns text
language sql immutable set search_path = public as $$ select regexp_replace(t, 'R\$[\s\u00A0]*-?[0-9][0-9.,]*', '(valor oculto)', 'g') $$;   -- \u00A0: o espaço duro que o navegador põe em "R$ 10,00"

do $$
declare
  v_tab text; v_lista text; r record;
  v_zero text[] := array['total', 'custo', 'desconto', 'recebido', 'valor_unit', 'custo_unit', 'preco', 'margem_vista', 'preco_vista', 'margem_prazo', 'preco_prazo', 'margem_atacado', 'preco_atacado'];
  v_vazio text[] := array['condicoes_pagamento', 'forma_pagamento', 'tabela_preco'];
  v_texto text[] := array['reclamacao', 'diagnostico', 'obs', 'obs_execucao', 'obs_internas', 'motivo_cancelamento', 'motivo', 'texto'];
begin
  foreach v_tab in array array['ordens', 'os_itens', 'orcamentos', 'orcamento_itens', 'produtos', 'servicos', 'eventos'] loop
    v_lista := '';
    for r in select column_name c, data_type d from information_schema.columns where table_schema = 'public' and table_name = v_tab order by ordinal_position loop
      v_lista := v_lista || case when v_lista = '' then '' else ', ' end || case
        when r.c = any (v_zero) then format('0::numeric as %I', r.c)
        when r.c = any (v_vazio) then format('''''::text as %I', r.c)
        when r.c = 'obs_internas' then format('regexp_replace(public.sem_valor(t.%1$I), ''[0-9]{1,3}(\.[0-9]{3})*,[0-9]{2}\M'', ''(valor oculto)'', ''g'') as %1$I', r.c)   -- anotação interna: número com centavos também some
        when r.c = any (v_texto) then format('public.sem_valor(t.%I) as %I', r.c, r.c)
        when r.c = 'aprovacao' and r.d = 'jsonb' then format('public.sem_valor((case when jsonb_typeof(t.%1$I) = ''object'' then t.%1$I - ''assinatura'' else t.%1$I end)::text)::jsonb as %1$I', r.c)
        else format('t.%I', r.c) end;
    end loop;
    execute format('drop view if exists public.%I', 'mec_' || v_tab);
    execute format('create view public.%I with (security_barrier = true) as select %s from public.%I t where public.e_membro()%s', 'mec_' || v_tab, v_lista, v_tab,
      case when v_tab = 'eventos' then ' and t.tipo not in (''recibo'', ''boleto'', ''prazo'', ''desconto'')' else '' end);
    execute format('revoke all on public.%I from public, anon, authenticated', 'mec_' || v_tab);
    execute format('grant select on public.%I to authenticated', 'mec_' || v_tab);
  end loop;
end $$;

create or replace view public.mec_config with (security_barrier = true) as
  select c.id, coalesce((select jsonb_object_agg(k.key, k.value) from jsonb_each(c.dados) k where k.key = any (array[
    'nome', 'cnpj', 'telefone', 'endereco', 'cidade', 'logo', 'appAcessos', 'appMecanico', 'atalhos', 'itensExtras', 'gruposProduto', 'situacoesOS', 'tiposCliente',
    'garantiaDias', 'validadeDias', 'exigirFotos', 'impressaoVias', 'placaAuto', 'cpfAuto', 'termoEntrada', 'termoGarantia', 'termoOrcamento'])), '{}'::jsonb) as dados, c.atualizado_em
  from public.config c where public.e_membro();
revoke all on public.mec_config from public, anon, authenticated;
grant select on public.mec_config to authenticated;

create or replace function public.os_itens_feitos(p_ordem uuid, p_itens uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int; v_st text;
begin
  if not public.e_membro() then raise exception 'Sem permissão.'; end if;
  select status into v_st from public.ordens where id = p_ordem for update;
  if v_st is null then raise exception 'O.S. não encontrada.'; end if;
  if v_st in ('cancelado', 'recusado') then raise exception 'Esta O.S. está cancelada ou recusada.'; end if;
  if not public.e_gestor() and not exists (select 1 from public.servico_apontamentos a where a.ordem_id = p_ordem and a.perfil_id = auth.uid()) then
    raise exception 'Você não tem serviço iniciado nesta O.S.'; end if;
  if v_st = 'entregue' and not public.e_gestor() then return 0; end if;   -- O.S. já entregue: nada a mudar por aqui
  update public.os_itens set executado = true where ordem_id = p_ordem and id = any (coalesce(p_itens, '{}')) and executado is not true and aprovado is not false;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.os_itens_feitos(uuid, uuid[]) from public, anon;
grant execute on function public.os_itens_feitos(uuid, uuid[]) to authenticated;

create or replace function public.veiculo_entrada(p_veiculo uuid, p_cliente uuid, p_km int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r public.veiculos;
begin
  if not public.e_membro() then raise exception 'Sem permissão.'; end if;
  update public.veiculos set km_atual = greatest(coalesce(km_atual, 0), case when p_km between 0 and 2000000 then p_km else 0 end), cliente_id = coalesce(cliente_id, p_cliente) where id = p_veiculo returning * into r;
  if r.id is null then raise exception 'Veículo não encontrado.'; end if;
  return to_jsonb(r);
end $$;
revoke all on function public.veiculo_entrada(uuid, uuid, int) from public, anon;
grant execute on function public.veiculo_entrada(uuid, uuid, int) to authenticated;
