-- DTCar Gestão — v103 (23/12/2026, pedido do Danilo): O MECÂNICO NÃO VÊ VALORES NEM ALTERA — parte 2 de 2 (fecha as tabelas).
-- "Não pode alterar, a não ser o meu login e o do Tiago. Os mecânicos não podem alterar nem ver valores."
-- RODAR SÓ DEPOIS do v102 e com o site novo no ar (senão o app do mecânico abre vazio).
--   * ler com dinheiro (O.S., itens, orçamentos, produtos, histórico, recibos, parcelas, boletos, vendas, estoque, notas, Ajustes): administrador e
--     consultor. O mecânico lê pelas visões mec_* (v102).
--   * alterar O.S., itens, histórico, clientes, veículos e fotos: administrador e consultor.
--   * o mecânico continua: apontando o próprio serviço, marcando o que fez (os_itens_feitos), cadastrando carro/dono novo na entrada pelo app, pedindo
--     orçamento (função "pedido") e escrevendo "itens a orçar" (evento a_orcar).
--   * whatsapp_grupos_gravar/_escolhido/_por_jid: só a função zap e as funções internas (security definer); antes qualquer login trocava a lista de grupos.
-- Só muda permissão: nenhum dado é alterado. Idempotente. Desfazer: trocar e_gestor() por e_membro() nas políticas abaixo.
-- Teste: bash teste/teste_v103.sh

begin;
do $$
declare x text[];
begin
  if to_regclass('public.mec_ordens') is null then raise exception 'Rode o v102 antes.'; end if;
  -- leitura
  foreach x slice 1 in array array[['ordens','ordens_ler'], ['os_itens','os_itens_ler'], ['orcamentos','orcamentos_ler'], ['orcamento_itens','orcamento_itens_ler'], ['eventos','eventos_ler'],
    ['produtos','produtos_ler'], ['servicos','servicos_ler'], ['config','config_ler'], ['recibos','recibos_ler'], ['receber','receber_ler'], ['boletos','boletos_ler'], ['vendas','vendas_ler'],
    ['venda_itens','venda_itens_ler'], ['estoque_mov','estoque_mov_ler'], ['notas_entrada','notas_entrada_ler'], ['produto_fornecedor','produto_fornecedor_ler']] loop
    execute format('alter policy %I on public.%I using (public.e_gestor())', x[2], x[1]);
  end loop;
  -- alterar
  foreach x slice 1 in array array[['ordens','ordens_alterar'], ['os_itens','os_itens_alterar'], ['eventos','eventos_alterar'], ['clientes','clientes_alterar'], ['veiculos','veiculos_alterar'], ['fotos','fotos_alterar']] loop
    execute format('alter policy %I on public.%I using (public.e_gestor()) with check (public.e_gestor())', x[2], x[1]);
  end loop;
  -- incluir
  foreach x slice 1 in array array[['ordens','ordens_incluir'], ['os_itens','os_itens_incluir'], ['fotos','fotos_incluir']] loop
    execute format('alter policy %I on public.%I with check (public.e_gestor())', x[2], x[1]);
  end loop;
end $$;
alter policy eventos_incluir on public.eventos with check (public.e_gestor() or (public.e_membro() and tipo = 'a_orcar'));
alter policy os_itens_excluir on public.os_itens using (public.e_gestor());
alter policy fotos_excluir on public.fotos using (public.e_gestor());
alter policy fotos_storage_incluir on storage.objects with check (bucket_id = 'fotos' and public.e_gestor());
alter policy fotos_storage_excluir on storage.objects using (bucket_id = 'fotos' and public.e_gestor());
-- funções internas dos gatilhos (security definer) que qualquer login podia chamar direto e mexer no estoque ou no recebido de uma O.S.
revoke execute on function public.estoque_sincroniza_item(uuid, uuid), public.recalcular_recebido(uuid) from public, anon, authenticated;
revoke execute on function public.whatsapp_grupos_gravar(jsonb), public.whatsapp_grupo_escolhido(text), public.whatsapp_grupo_por_jid(text) from public, anon, authenticated;
grant execute on function public.whatsapp_grupos_gravar(jsonb), public.whatsapp_grupo_escolhido(text), public.whatsapp_grupo_por_jid(text) to service_role;
commit;
