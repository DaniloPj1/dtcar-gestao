-- DTCar Gestão — v80 (10/12/2026): o Jarvis abre O.S. e lança itens por voz, pela função "jarvis-consulta" (ações os_abrir e os_lancar).
-- Mesmo desenho do v79 (orçamento): as ferramentas abrir_os e lancar_itens_os do conector chamam agente_abrir_os (v20) e
-- agente_lancar_itens_os (v61), que exigem um administrador logado. O Jarvis não tem login: estas duas funções, SÓ da chave de
-- servidor (service_role), assumem o primeiro administrador ativo dentro da transação e chamam as funções de sempre — as mesmas
-- regras, a mesma prévia (p_gravar=false não grava nada) e o mesmo histórico em agente_acoes (o pedido sai marcado "[Jarvis]").
-- Só abrir e INCLUIR itens: alterar, apagar, aprovar, receber e entregar continuam fora do alcance do Jarvis.
-- Sem tabela nova (nada muda em backup, banco do PC ou espelho). Antes e depois da virada o comportamento é o das funções de origem.
create or replace function public._jarvis_como_admin() returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid;
begin
  if coalesce(auth.role(), current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
    raise exception 'Só a função jarvis-consulta pode chamar isto.';
  end if;
  select id into v_uid from public.perfis where papel = 'admin' and ativo order by criado_em limit 1;
  if v_uid is null then raise exception 'Não há administrador ativo para registrar a O.S.'; end if;
  perform set_config('request.jwt.claim.sub', v_uid::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
end $$;

create or replace function public.jarvis_abrir_os(p jsonb, p_gravar boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._jarvis_como_admin();
  return public.agente_abrir_os(p, p_gravar);
end $$;

create or replace function public.jarvis_lancar_itens_os(p jsonb, p_gravar boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._jarvis_como_admin();
  return public.agente_lancar_itens_os(p, p_gravar);
end $$;

revoke all on function public._jarvis_como_admin() from public, anon, authenticated;
revoke all on function public.jarvis_abrir_os(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.jarvis_lancar_itens_os(jsonb, boolean) from public, anon, authenticated;
grant execute on function public.jarvis_abrir_os(jsonb, boolean) to service_role;
grant execute on function public.jarvis_lancar_itens_os(jsonb, boolean) to service_role;
