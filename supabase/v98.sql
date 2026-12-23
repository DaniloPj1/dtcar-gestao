-- DTCar Gestão — v98 (23/12/2026): o Jarvis dá baixa em O.S. e desfaz o que ele mesmo gravou, por voz, pela função "jarvis-consulta"
-- (ações os_receber, recibo_cancelar, os_cancelar e os_tirar_itens). Pedido do Danilo em 22/12/2026.
-- Mesmo molde do v80/v81: só a chave de servidor (service_role) chama; assume o primeiro administrador ativo dentro da transação e usa as
-- funções de sempre (agente_receber_os, agente_fazer), então vale a mesma regra do conector e da tela: forma e conta da lista de Ajustes, data
-- não futura, valor nunca acima do saldo, recibo repetido em 10 minutos recusado, parcela baixada da mais antiga para a mais nova,
-- O.S. fecha sozinha ao quitar. A prévia (p_gravar=false) não grava nada. Tudo fica em agente_acoes e nos eventos da O.S.
--
-- jarvis_receber_os: recibo e baixa. Campos aceitos: numero, forma, conta, valor, data, receber_mesmo_repetido, pedido. Mais uma trava só desta
--   porta: O.S. com parcela em aberto que tenha boleto emitido no banco não recebe pelo Jarvis (a baixa dessa parcela é pela tela de Boletos Sicredi).
-- jarvis_fazer_desfazer: SÓ três coisas, todas do que o próprio agente gravou nos últimos 3 dias e que ainda não foi desfeito (conferido em agente_acoes):
--   cancelar_recibo (recibo lançado por receber_os), alterar_os acao=cancelar (O.S. aberta por abrir_os, ainda na entrada e sem recibo válido) e
--   alterar_os itens_remover (só os itens que lancar_itens_os gravou, em O.S. sem recibo válido). Nada é apagado: o cancelamento é o do DTCar e fica no
--   histórico; cada volta marca desfeita_em/desfeita_por na linha original de agente_acoes.
-- Sem tabela nova (nada muda em backup, banco do PC ou espelho). Teste: bash teste/teste_v98.sh
create or replace function public.jarvis_receber_os(p jsonb, p_gravar boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_oid uuid;
begin
  perform public._jarvis_como_admin();
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Informe os dados do recebimento.'; end if;
  if exists (select 1 from jsonb_object_keys(p) k where k not in ('numero', 'forma', 'conta', 'valor', 'data', 'receber_mesmo_repetido', 'pedido')) then
    raise exception 'O Jarvis só informa número, forma, conta, valor e data do recebimento.';
  end if;
  if coalesce(p->>'numero', '') ~ '^\s*[0-9]+\s*$' then
    select id into v_oid from public.ordens where numero = (p->>'numero')::int order by criado_em desc limit 1;
    if v_oid is not null and exists (select 1 from public.receber r join public.boletos b on b.receber_id = r.id
                                     where r.ordem_id = v_oid and r.status = 'aberta'
                                       and b.situacao in ('gerado', 'enviado', 'registrado', 'baixa_pedida', 'pago')) then
      raise exception 'A O.S. % tem parcela com boleto emitido no banco: a baixa dessa parcela é pela tela de Boletos Sicredi, não por voz.', p->>'numero';
    end if;
  end if;
  return public.agente_receber_os(p, p_gravar);
end $$;

create or replace function public.jarvis_fazer_desfazer(p_acao text, p jsonb, p_gravar boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_oid uuid; v_rid uuid; v_r jsonb; v_x text; v_ids text[]; v_lig uuid[];
begin
  perform public._jarvis_como_admin();
  if p_acao = 'cancelar_recibo' then
    if exists (select 1 from jsonb_object_keys(p) k where k not in ('numero', 'motivo', 'pedido')) then
      raise exception 'O Jarvis só informa o número do recibo e o motivo.'; end if;
    select r.id into v_rid from public.recibos r where r.numero = nullif(regexp_replace(coalesce(p->>'numero', ''), '\D', '', 'g'), '')::int;
    if v_rid is null then raise exception 'Recibo % não encontrado.', p->>'numero'; end if;
    if not exists (select 1 from public.agente_acoes a where a.ferramenta = 'receber_os' and a.tabela = 'recibos' and a.registro = v_rid::text
                   and a.desfeita_em is null and a.em > now() - interval '3 days') then
      raise exception 'Só desfaço por aqui um recibo que o Jarvis lançou nos últimos 3 dias. Os outros, na tela de Recibos do DTCar.'; end if;
    v_r := public.agente_fazer('cancelar_recibo', p, p_gravar);
    if coalesce(p_gravar, false) then
      update public.agente_acoes set desfeita_em = now(), desfeita_por = 'jarvis'
       where ferramenta = 'receber_os' and tabela = 'recibos' and registro = v_rid::text and desfeita_em is null;
    end if;
    return v_r;
  elsif p_acao = 'alterar_os' and p->>'acao' = 'cancelar' then
    if exists (select 1 from jsonb_object_keys(p) k where k not in ('numero', 'acao', 'motivo', 'pedido')) then
      raise exception 'O Jarvis só informa o número e o motivo ao cancelar uma O.S. que ele abriu.'; end if;
    select o.id into v_oid from public.ordens o where o.numero = nullif(regexp_replace(coalesce(p->>'numero', ''), '\D', '', 'g'), '')::int order by o.criado_em desc limit 1;
    if v_oid is null then raise exception 'O.S. % não encontrada.', p->>'numero'; end if;
    if not exists (select 1 from public.agente_acoes a where a.ferramenta = 'abrir_os' and a.tabela = 'ordens' and a.registro = v_oid::text
                   and a.desfeita_em is null and a.em > now() - interval '3 days') then
      raise exception 'Só cancelo por aqui uma O.S. que o Jarvis abriu nos últimos 3 dias. As outras, na tela da O.S.'; end if;
    if not exists (select 1 from public.ordens o where o.id = v_oid and o.status in ('diagnostico', 'aguardando')) then
      raise exception 'A O.S. % já saiu da entrada (orçamento): cancele pela tela da O.S.', p->>'numero'; end if;
    if exists (select 1 from public.recibos r where r.ordem_id = v_oid and not r.cancelado) then
      raise exception 'A O.S. % tem recibo válido: cancele o recibo antes.', p->>'numero'; end if;
    v_r := public.agente_fazer('alterar_os', p, p_gravar);
    if coalesce(p_gravar, false) then
      update public.agente_acoes set desfeita_em = now(), desfeita_por = 'jarvis'
       where ferramenta = 'abrir_os' and tabela = 'ordens' and registro = v_oid::text and desfeita_em is null;
    end if;
    return v_r;
  elsif p_acao = 'alterar_os' and p ? 'itens_remover' then
    if exists (select 1 from jsonb_object_keys(p) k where k not in ('numero', 'itens_remover', 'pedido')) then
      raise exception 'O Jarvis só informa o número da O.S. e os itens que ele lançou.'; end if;
    if jsonb_typeof(p->'itens_remover') is distinct from 'array' or jsonb_array_length(p->'itens_remover') = 0 then
      raise exception 'Informe os itens a tirar.'; end if;
    select o.id into v_oid from public.ordens o where o.numero = nullif(regexp_replace(coalesce(p->>'numero', ''), '\D', '', 'g'), '')::int order by o.criado_em desc limit 1;
    if v_oid is null then raise exception 'O.S. % não encontrada.', p->>'numero'; end if;
    if exists (select 1 from public.recibos r where r.ordem_id = v_oid and not r.cancelado) then
      raise exception 'A O.S. % tem recibo válido: cancele o recibo antes de tirar itens.', p->>'numero'; end if;
    select array_agg(distinct i->>'id') into v_ids
      from public.agente_acoes a, jsonb_array_elements(coalesce(a.depois->'itens', '[]'::jsonb)) i
     where a.ferramenta = 'lancar_itens_os' and a.registro = v_oid::text and a.desfeita_em is null and a.em > now() - interval '3 days';
    for v_x in select jsonb_array_elements_text(p->'itens_remover') loop
      if v_ids is null or not (v_x = any (v_ids)) then
        raise exception 'Esse item não foi lançado pelo Jarvis nos últimos 3 dias (ou já foi tirado): tire pela tela da O.S.'; end if;
    end loop;
    v_r := public.agente_fazer('alterar_os', p, p_gravar);
    if coalesce(p_gravar, false) then
      -- marca como desfeitos os lançamentos cujos itens saíram todos
      select array_agg(a.id) into v_lig from public.agente_acoes a
       where a.ferramenta = 'lancar_itens_os' and a.registro = v_oid::text and a.desfeita_em is null
         and not exists (select 1 from jsonb_array_elements(coalesce(a.depois->'itens', '[]'::jsonb)) i where exists (select 1 from public.os_itens oi where oi.id = (i->>'id')::uuid));
      if v_lig is not null then update public.agente_acoes set desfeita_em = now(), desfeita_por = 'jarvis' where id = any (v_lig); end if;
    end if;
    return v_r;
  end if;
  raise exception 'O Jarvis só desfaz recibo, O.S. aberta e itens lançados por ele.';
end $$;

revoke all on function public.jarvis_receber_os(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.jarvis_fazer_desfazer(text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.jarvis_receber_os(jsonb, boolean) to service_role;
grant execute on function public.jarvis_fazer_desfazer(text, jsonb, boolean) to service_role;
