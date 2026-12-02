-- v71 — Fechar as funções do banco para quem não tem login
--
-- Situação encontrada em 02/12/2026 pelo verificador de segurança do Supabase:
-- 50 funções SECURITY DEFINER podiam ser chamadas pelo papel `anon`, isto é, por
-- qualquer pessoa com a chave publicável — que vai no navegador de todo mundo que
-- abre o sistema. Elas não estavam desprotegidas: as de negócio barram por dentro
-- (`finalizar_venda` levanta "Seu usuário não tem permissão para vender."). O que
-- havia era superfície à toa: o Postgres concede EXECUTE a `public` por padrão, e o
-- `grant ... to authenticated` do v4 não tira essa concessão.
--
-- Esta migração tira o acesso de quem não fez login e deixa só `authenticated`.
-- NÃO mexe em dado nenhum: só em permissão. Para desfazer, basta conceder de volta.
--
-- EXCEÇÃO IMPORTANTE: as 15 funções `whatsapp_motor_*` continuam abertas ao `anon`
-- de propósito. O motor do WhatsApp no tablet (motor-zap/motor.js) se conecta com a
-- chave anônima e se identifica pela própria chave do motor, conferida dentro da
-- função (`whatsapp_motor_com_vez`). Fechar essas pararia o envio de WhatsApp.


-- 1) Funções do motor do WhatsApp: tira o padrão do Postgres e concede explicitamente.
revoke execute on function public.whatsapp_motor_apagar_sessao(p_chave text, p_id text, p_detalhe text) from public;
grant  execute on function public.whatsapp_motor_apagar_sessao(p_chave text, p_id text, p_detalhe text) to anon, authenticated;
revoke execute on function public.whatsapp_motor_autorizados(p_chave text) from public;
grant  execute on function public.whatsapp_motor_autorizados(p_chave text) to anon, authenticated;
revoke execute on function public.whatsapp_motor_avisos(p_chave text) from public;
grant  execute on function public.whatsapp_motor_avisos(p_chave text) to anon, authenticated;
revoke execute on function public.whatsapp_motor_entrega(p_chave text, p_id text, p_lista jsonb) from public;
grant  execute on function public.whatsapp_motor_entrega(p_chave text, p_id text, p_lista jsonb) to anon, authenticated;
revoke execute on function public.whatsapp_motor_gravar(p_chave text, p_id text, p_poe jsonb, p_tira text[]) from public;
grant  execute on function public.whatsapp_motor_gravar(p_chave text, p_id text, p_poe jsonb, p_tira text[]) to anon, authenticated;
revoke execute on function public.whatsapp_motor_grupo_mensagens(p_chave text, p_id text, p_msgs jsonb) from public;
grant  execute on function public.whatsapp_motor_grupo_mensagens(p_chave text, p_id text, p_msgs jsonb) to anon, authenticated;
revoke execute on function public.whatsapp_motor_grupos(p_chave text, p_id text, p_lista jsonb) from public;
grant  execute on function public.whatsapp_motor_grupos(p_chave text, p_id text, p_lista jsonb) to anon, authenticated;
revoke execute on function public.whatsapp_motor_grupos_ler(p_chave text) from public;
grant  execute on function public.whatsapp_motor_grupos_ler(p_chave text) to anon, authenticated;
revoke execute on function public.whatsapp_motor_ler(p_chave text, p_id text, p_chaves text[]) from public;
grant  execute on function public.whatsapp_motor_ler(p_chave text, p_id text, p_chaves text[]) to anon, authenticated;
revoke execute on function public.whatsapp_motor_mensagens(p_chave text, p_id text, p_msgs jsonb) from public;
grant  execute on function public.whatsapp_motor_mensagens(p_chave text, p_id text, p_msgs jsonb) to anon, authenticated;
revoke execute on function public.whatsapp_motor_proxima(p_chave text, p_id text, p_com_arquivo boolean) from public;
grant  execute on function public.whatsapp_motor_proxima(p_chave text, p_id text, p_com_arquivo boolean) to anon, authenticated;
revoke execute on function public.whatsapp_motor_pulso(p_chave text, p_id text, p_info jsonb) from public;
grant  execute on function public.whatsapp_motor_pulso(p_chave text, p_id text, p_info jsonb) to anon, authenticated;
revoke execute on function public.whatsapp_motor_resultado(p_chave text, p_id text, p_fila_id bigint, p_ok boolean, p_msg_id text, p_jid text, p_erro text) from public;
grant  execute on function public.whatsapp_motor_resultado(p_chave text, p_id text, p_fila_id bigint, p_ok boolean, p_msg_id text, p_jid text, p_erro text) to anon, authenticated;
revoke execute on function public.whatsapp_motor_situacao(p_chave text, p_id text, p_situacao text, p_detalhe text, p_numero text, p_limpar_pedido boolean) from public;
grant  execute on function public.whatsapp_motor_situacao(p_chave text, p_id text, p_situacao text, p_detalhe text, p_numero text, p_limpar_pedido boolean) to anon, authenticated;
revoke execute on function public.whatsapp_motor_soltar(p_chave text, p_id text) from public;
grant  execute on function public.whatsapp_motor_soltar(p_chave text, p_id text) to anon, authenticated;

-- 2) Todas as demais: só quem está logado.
revoke execute on function public.cancelar_venda(p_id uuid, p_motivo text) from public, anon;
grant  execute on function public.cancelar_venda(p_id uuid, p_motivo text) to authenticated;
revoke execute on function public.comissao_lanc_protege() from public, anon;
grant  execute on function public.comissao_lanc_protege() to authenticated;
revoke execute on function public.compras_fornecedores_apagar_acesso() from public, anon;
grant  execute on function public.compras_fornecedores_apagar_acesso() to authenticated;
revoke execute on function public.contas_estorno_saldo() from public, anon;
grant  execute on function public.contas_estorno_saldo() to authenticated;
revoke execute on function public.e_admin() from public, anon;
grant  execute on function public.e_admin() to authenticated;
revoke execute on function public.e_gestor() from public, anon;
grant  execute on function public.e_gestor() to authenticated;
revoke execute on function public.e_membro() from public, anon;
grant  execute on function public.e_membro() to authenticated;
revoke execute on function public.estoque_da_ordem() from public, anon;
grant  execute on function public.estoque_da_ordem() to authenticated;
revoke execute on function public.estoque_item_gatilho() from public, anon;
grant  execute on function public.estoque_item_gatilho() to authenticated;
revoke execute on function public.estoque_ordem_gatilho() from public, anon;
grant  execute on function public.estoque_ordem_gatilho() to authenticated;
revoke execute on function public.estoque_sincroniza_item(p_item uuid, p_ordem uuid) from public, anon;
grant  execute on function public.estoque_sincroniza_item(p_item uuid, p_ordem uuid) to authenticated;
revoke execute on function public.finalizar_venda(p jsonb) from public, anon;
grant  execute on function public.finalizar_venda(p jsonb) to authenticated;
revoke execute on function public.guardar_saldos_contas(p_contas jsonb, p_pagar text, p_receber text, p_por text) from public, anon;
grant  execute on function public.guardar_saldos_contas(p_contas jsonb, p_pagar text, p_receber text, p_por text) to authenticated;
revoke execute on function public.importar_legado(p_tipo text, p_linhas jsonb, p_atualizar boolean) from public, anon;
grant  execute on function public.importar_legado(p_tipo text, p_linhas jsonb, p_atualizar boolean) to authenticated;
revoke execute on function public.importar_nfe(p jsonb) from public, anon;
grant  execute on function public.importar_nfe(p jsonb) to authenticated;
revoke execute on function public.lancar_contas(p_linhas jsonb) from public, anon;
grant  execute on function public.lancar_contas(p_linhas jsonb) to authenticated;
revoke execute on function public.movimentar_estoque(p_produto uuid, p_tipo text, p_qtd numeric, p_custo numeric, p_obs text) from public, anon;
grant  execute on function public.movimentar_estoque(p_produto uuid, p_tipo text, p_qtd numeric, p_custo numeric, p_obs text) to authenticated;
revoke execute on function public.nfe_recebida_lancada() from public, anon;
grant  execute on function public.nfe_recebida_lancada() to authenticated;
revoke execute on function public.novo_usuario() from public, anon;
grant  execute on function public.novo_usuario() to authenticated;
revoke execute on function public.pedir_consulta_sefaz() from public, anon;
grant  execute on function public.pedir_consulta_sefaz() to authenticated;
revoke execute on function public.pedir_manifestacao(p_chave text, p_tipo text, p_justificativa text) from public, anon;
grant  execute on function public.pedir_manifestacao(p_chave text, p_tipo text, p_justificativa text) to authenticated;
revoke execute on function public.protege_papel() from public, anon;
grant  execute on function public.protege_papel() to authenticated;
revoke execute on function public.recalcular_recebido(p_ordem uuid) from public, anon;
grant  execute on function public.recalcular_recebido(p_ordem uuid) to authenticated;
revoke execute on function public.recibo_cancelado_reabre() from public, anon;
grant  execute on function public.recibo_cancelado_reabre() to authenticated;
revoke execute on function public.recibos_estorno_saldo() from public, anon;
grant  execute on function public.recibos_estorno_saldo() to authenticated;
revoke execute on function public.recibos_recalcula() from public, anon;
grant  execute on function public.recibos_recalcula() to authenticated;
revoke execute on function public.registra_exclusao() from public, anon;
grant  execute on function public.registra_exclusao() to authenticated;
revoke execute on function public.saldos_contas() from public, anon;
grant  execute on function public.saldos_contas() to authenticated;
revoke execute on function public.site_conteudo_publicado() from public, anon;
grant  execute on function public.site_conteudo_publicado() to authenticated;
revoke execute on function public.transferencias_estorno_saldo() from public, anon;
grant  execute on function public.transferencias_estorno_saldo() to authenticated;
revoke execute on function public.vincular_nfe_os(p jsonb) from public, anon;
grant  execute on function public.vincular_nfe_os(p jsonb) to authenticated;
revoke execute on function public.whatsapp_grupo_escolhido(p_apelido text) from public, anon;
grant  execute on function public.whatsapp_grupo_escolhido(p_apelido text) to authenticated;
revoke execute on function public.whatsapp_grupo_por_jid(p_jid text) from public, anon;
grant  execute on function public.whatsapp_grupo_por_jid(p_jid text) to authenticated;
revoke execute on function public.whatsapp_grupos_gravar(p_lista jsonb) from public, anon;
grant  execute on function public.whatsapp_grupos_gravar(p_lista jsonb) to authenticated;
revoke execute on function public.whatsapp_pedir_grupos() from public, anon;
grant  execute on function public.whatsapp_pedir_grupos() to authenticated;

-- Conferência depois de rodar: a consulta abaixo deve voltar só as 15 do motor.
-- select p.proname
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public' and p.prosecdef
--    and has_function_privilege('anon', p.oid, 'execute')
--  order by 1;

