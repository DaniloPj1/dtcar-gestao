-- DTCar Gestão — v81 (10/12/2026): o Jarvis põe o técnico responsável na O.S. por voz (jarvis-consulta, ação os_tecnico).
-- Pelo mesmo molde do v80: só a chave de servidor (service_role) chama; assume o primeiro administrador ativo na transação e usa
-- o agente_fazer('alterar_os') de sempre (prévia desfaz, comissão e histórico iguais). Esta porta aceita SOMENTE a ação alterar_os
-- com os campos numero, pedido e dados = { tecnico }: nenhuma outra mudança de O.S. (etapa, itens, desconto, cliente, excluir) passa.
-- Sem tabela nova. Antes e depois da virada: igual ao alterar_os do conector.
create or replace function public.jarvis_fazer_os_tecnico(p_acao text, p jsonb, p_gravar boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._jarvis_como_admin();
  if p_acao <> 'alterar_os' then raise exception 'O Jarvis só pode pôr o técnico responsável na O.S.'; end if;
  if exists (select 1 from jsonb_object_keys(p) k where k not in ('numero', 'dados', 'pedido'))
     or jsonb_typeof(p->'dados') is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(p->'dados') k where k <> 'tecnico') then
    raise exception 'O Jarvis só pode mudar o técnico responsável da O.S.';
  end if;
  return public.agente_fazer(p_acao, p, p_gravar);
end $$;
revoke all on function public.jarvis_fazer_os_tecnico(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.jarvis_fazer_os_tecnico(text, jsonb, boolean) to service_role;
