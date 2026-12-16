-- DTCar Gestão — v89 (16/12/2026): o Jarvis cadastra cliente e veículo NOVOS (jarvis-consulta, ação salvar_cadastro; ok do Danilo em 16/12).
-- Mesmo molde do v80/v81: só a chave de servidor (service_role) chama; assume o primeiro administrador ativo na transação e usa o
-- agente_fazer('salvar_cadastro') de sempre (prévia desfaz, mesmo histórico). SOMENTE criar: editar e excluir são recusados.
-- Placa ou CPF/CNPJ que já existem também são recusados (não duplica cadastro). Sem tabela nova.
create or replace function public.jarvis_fazer_cadastro(p_acao text, p jsonb, p_gravar boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_tipo text := p->>'tipo'; v_campos jsonb := p->'campos'; v_doc text; v_placa text;
begin
  perform public._jarvis_como_admin();
  if p_acao <> 'salvar_cadastro' or p->>'acao' is distinct from 'criar'
     or exists (select 1 from jsonb_object_keys(p) k where k not in ('tipo', 'acao', 'campos', 'pedido'))
     or v_tipo is null or v_tipo not in ('cliente', 'veiculo') or jsonb_typeof(v_campos) is distinct from 'object' then
    raise exception 'O Jarvis só pode cadastrar cliente ou veículo novo.';
  end if;
  if exists (select 1 from jsonb_object_keys(v_campos) k where k <> all (case v_tipo
       when 'cliente' then array['nome', 'telefone', 'telefone2', 'doc', 'nascimento', 'email', 'cep', 'rua', 'complemento', 'bairro', 'cidade', 'uf', 'obs']
       else array['placa', 'marca', 'modelo', 'ano', 'cor', 'motor', 'combustivel', 'km_atual', 'chassi', 'cliente_id'] end)) then
    raise exception 'Campo não aceito no cadastro feito pelo Jarvis.';
  end if;
  if v_tipo = 'cliente' then
    v_doc := regexp_replace(coalesce(v_campos->>'doc', ''), '\D', '', 'g');
    if v_doc <> '' and exists (select 1 from public.clientes c where regexp_replace(coalesce(c.doc, ''), '\D', '', 'g') = v_doc) then
      raise exception 'Já existe cliente com esse CPF/CNPJ.';
    end if;
  else
    v_placa := upper(regexp_replace(coalesce(v_campos->>'placa', ''), '[^A-Za-z0-9]', '', 'g'));
    if exists (select 1 from public.veiculos v where upper(regexp_replace(coalesce(v.placa, ''), '[^A-Za-z0-9]', '', 'g')) = v_placa) then
      raise exception 'Essa placa já está cadastrada.';
    end if;
  end if;
  return public.agente_fazer(p_acao, p, p_gravar);
end $$;
revoke all on function public.jarvis_fazer_cadastro(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.jarvis_fazer_cadastro(text, jsonb, boolean) to service_role;
