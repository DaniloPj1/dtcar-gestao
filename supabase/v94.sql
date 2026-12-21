-- DTCar Gestão — v94 (21/12/2026): o Jarvis preenche o custo de peça que está em branco (jarvis-consulta, ação os_custo).
-- Autorizado pelo Danilo em 21/12/2026. Mesmo molde do v81: só a chave de servidor (service_role) chama; assume o primeiro
-- administrador ativo na transação e usa o agente_fazer('alterar_os') de sempre (prévia desfaz, histórico igual).
-- Esta porta aceita SOMENTE itens_alterar = [{ id, custo_unit }], em peça ou serviço de terceiro da própria O.S. aberta e que ainda
-- está SEM custo. Não troca custo já preenchido e não muda preço de venda, quantidade, etapa, desconto, cliente nem exclui nada.
-- Sem tabela nova.
create or replace function public.jarvis_fazer_os_custo(p_acao text, p jsonb, p_gravar boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_ordem uuid;
  v_item jsonb;
begin
  perform public._jarvis_como_admin();
  if p_acao <> 'alterar_os' then raise exception 'O Jarvis só pode preencher o custo das peças da O.S.'; end if;
  if exists (select 1 from jsonb_object_keys(p) k where k not in ('numero', 'itens_alterar', 'pedido'))
     or jsonb_typeof(p->'itens_alterar') is distinct from 'array'
     or jsonb_array_length(p->'itens_alterar') not between 1 and 60 then
    raise exception 'O Jarvis só pode preencher o custo das peças da O.S.';
  end if;
  select id into v_ordem from public.ordens
   where numero = (p->>'numero')::int and status::text in ('diagnostico', 'aguardando', 'execucao', 'pronto')
   order by criado_em desc limit 1;
  if v_ordem is null then raise exception 'O.S. não encontrada ou já fechada.'; end if;
  for v_item in select * from jsonb_array_elements(p->'itens_alterar') loop
    if jsonb_typeof(v_item) is distinct from 'object'
       or exists (select 1 from jsonb_object_keys(v_item) k where k not in ('id', 'custo_unit'))
       or jsonb_typeof(v_item->'custo_unit') is distinct from 'number'
       or (v_item->>'custo_unit')::numeric <= 0 or (v_item->>'custo_unit')::numeric > 500000 then
      raise exception 'Item inválido: mande só a peça e o custo (maior que zero).';
    end if;
    if not exists (select 1 from public.os_itens i where i.id = (v_item->>'id')::uuid and i.ordem_id = v_ordem
                     and i.tipo::text in ('peca', 'terceiro') and coalesce(i.custo_unit, 0) = 0) then
      raise exception 'Essa peça não está sem custo nesta O.S.';
    end if;
  end loop;
  return public.agente_fazer(p_acao, p, p_gravar);
end $$;
revoke all on function public.jarvis_fazer_os_custo(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.jarvis_fazer_os_custo(text, jsonb, boolean) to service_role;
