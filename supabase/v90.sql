-- DTCar Gestão — v90 (19/12/2026): acertos de banco da revisão de 19/12 — nada muda na tela, nenhuma tabela operacional nova.
-- Pode rodar mais de uma vez (a segunda rodada não muda nada).
--
-- 1) Banco do PC (réplica): "comissao_itens" era a única das 42 tabelas da réplica (TABELAS_REPLICA em js/replica.js) sem a coluna
--    "atualizado_em". A cada ciclo o PC pedia "o que mudou desde…" nessa tabela e o banco devolvia erro (119 vezes por dia no log);
--    o erro era engolido e os serviços das comissões só chegavam ao PC na carga completa de 6 em 6 horas. Agora a tabela ganha a
--    coluna, o gatilho que a atualiza em toda alteração (toca_atualizado, igual às outras) e o índice. As linhas que já existem
--    ficam com a data de agora: o PC busca todas uma vez e depois só o que mudar. A exclusão já era registrada desde o v61
--    (gatilho comissao_itens_exclusao). Nada muda no js: a réplica e o backup leem com "select *".
--
-- 2) Limpeza do histórico dos agendamentos: cron.job_run_details guarda uma linha por execução de cada agendamento (~3.000 por dia,
--    104 mil linhas / 22 MB desde 28/10) e nunca era limpa. Novo agendamento "dtcar-cron-limpar", todo dia às 05h UTC (2h da manhã
--    em Colatina), apaga o histórico com mais de 7 dias. Os agendamentos em si (cron.job) não são tocados.
--
-- 3) Funções que sobraram de um rascunho rodado direto no painel e nunca entraram no repositório: agente_buscar_orcamento,
--    agente_orcamentos, agente_orcamento, agente_orcamento_aprovar e as auxiliares agente_orc_item_confere/agente_orc_item_estoque.
--    O conector (ferramentas buscar_orcamento/orcamento) lê as tabelas direto e grava pela orcamento_salvar/orcamento_aprovar;
--    nenhum código do repositório, agendamento ou outra função as chama (conferido em produção em 19/12). O mesmo rascunho tinha
--    acrescentado ao agente_fazer as ações 'orcamento'/'orcamento_aprovar' apontando para elas, que ninguém usa: o agente_fazer
--    volta a ser exatamente o do v50 (mesmo texto, mesmas ações).
--    Fica de pé: whatsapp_pessoal_grupo nas DUAS assinaturas — (text, jsonb) é a entrada curta do v76 que chama a de 3 parâmetros
--    (text, jsonb, boolean); as duas são usadas.
--
-- 4) Registro de exclusões (tabela "exclusoes") da época do espelho do OS Oficina: 80.576 linhas de 31/10 a 02/11/2026 (as cargas do
--    espelho apagavam e recarregavam tudo), 9,4 MB. O banco do PC lê essa tabela pela sequência ("seq") e guarda só a maior que já
--    viu (marca "exclusoes:seq" em js/replica.js); as linhas antigas têm seq menor que todas as de depois da virada, então apagá-las
--    não muda nada para o PC (e ele ainda faz carga completa de 6 em 6 horas). O v13 já fazia essa mesma limpeza (mais de 90 dias).
--    Antes de apagar, as linhas são COPIADAS para arquivo.exclusoes_espelho_2026_11 (esquema "arquivo", fora da API do site, do
--    backup, da réplica do PC e do espelho — é só guarda). Só é apagado o que já está na cópia.
--    Para restaurar:  insert into public.exclusoes select * from arquivo.exclusoes_espelho_2026_11 on conflict (seq) do nothing;
--    Depois de conferido, a cópia pode ser apagada com: drop table arquivo.exclusoes_espelho_2026_11;

-- 1) comissao_itens com atualizado_em (banco do PC)
alter table public.comissao_itens add column if not exists atualizado_em timestamptz not null default now();
create index if not exists comissao_itens_atualizado on public.comissao_itens (atualizado_em);
drop trigger if exists comissao_itens_toca on public.comissao_itens;
create trigger comissao_itens_toca before update on public.comissao_itens for each row execute function public.toca_atualizado();

-- 2) limpeza diária do histórico dos agendamentos (mais de 7 dias)
do $$ begin
  perform cron.unschedule(jobname) from cron.job where jobname = 'dtcar-cron-limpar';
end $$;
select cron.schedule('dtcar-cron-limpar', '0 5 * * *',
  $cron$ delete from cron.job_run_details where end_time < now() - interval '7 days' $cron$);

-- 3) funções órfãs do rascunho do orçamento + agente_fazer igual ao do v50
create or replace function public.agente_fazer(p_acao text, p jsonb, p_gravar boolean default false) returns jsonb
language plpgsql volatile security invoker set search_path = public as $$
declare v jsonb; v_fn text;
begin
  perform public.agente_exige_admin();
  v_fn := case p_acao
    when 'alterar_os' then 'agente_alterar_os_v50' when 'salvar_cadastro' then 'agente_salvar_cadastro'
    when 'conta_pagar' then 'agente_conta' when 'atualizar_saldos' then 'agente_guardar_saldos'
    when 'transferir' then 'agente_transferencia' when 'cancelar_recibo' then 'agente_recibo'
    when 'movimentar_estoque' then 'agente_movimentar_estoque' when 'produto' then 'agente_produto'
    when 'boleto_preparar' then 'agente_boleto_preparar' when 'boleto_gravar' then 'agente_boleto_gravar' when 'boleto_desfazer' then 'agente_boleto_desfazer'
    when 'entrada_nota' then 'agente_entrada_nfe'
    -- v50
    when 'desconto_os' then 'agente_desconto_os' when 'fornecedor' then 'agente_fornecedor' when 'venda_balcao' then 'agente_venda'
    when 'recibo_avulso' then 'agente_recibo_avulso' when 'funcionario' then 'agente_funcionario' when 'nota_sefaz' then 'agente_nota_sefaz'
    when 'boleto_pago' then 'agente_boleto_pago' when 'boleto_situacao' then 'agente_boleto_situacao' when 'pedido_compra' then 'agente_pedido_compra'
    when 'parcela' then 'agente_parcela' when 'despesa_fixa' then 'agente_despesa_fixa' when 'ajustes' then 'agente_ajustes'
    when 'equipe' then 'agente_equipe' when 'site' then 'agente_site' when 'rh_documento' then 'agente_rh_documento' end;
  if v_fn is null then raise exception 'Ação desconhecida: %', p_acao; end if;
  perform set_config('dtcar.agente_previa', case when coalesce(p_gravar, false) then 'nao' else 'sim' end, true);
  begin
    execute format('select public.%I($1)', v_fn) into v using coalesce(p, '{}'::jsonb);
    if not coalesce(p_gravar, false) then raise exception using errcode = 'DT001', message = 'previa'; end if;
  exception when sqlstate 'DT001' then
    return v || jsonb_build_object('gravado', false, 'previa', true);
  end;
  return v || jsonb_build_object('gravado', true);
end $$;

drop function if exists public.agente_buscar_orcamento(jsonb);
drop function if exists public.agente_orcamentos(jsonb);
drop function if exists public.agente_orcamento(jsonb);
drop function if exists public.agente_orcamento_aprovar(jsonb);
drop function if exists public.agente_orc_item_confere(jsonb, boolean);
drop function if exists public.agente_orc_item_estoque(jsonb, boolean, boolean);

-- 4) exclusões da época do espelho: copia para o arquivo e só então apaga
create schema if not exists arquivo;
revoke all on schema arquivo from public, anon, authenticated;
create table if not exists arquivo.exclusoes_espelho_2026_11 as select * from public.exclusoes with no data;
alter table arquivo.exclusoes_espelho_2026_11 enable row level security;
revoke all on arquivo.exclusoes_espelho_2026_11 from public, anon, authenticated;
insert into arquivo.exclusoes_espelho_2026_11
  select e.* from public.exclusoes e
  where e.em < '2026-11-03'
    and not exists (select 1 from arquivo.exclusoes_espelho_2026_11 a where a.seq = e.seq);
delete from public.exclusoes e
  using arquivo.exclusoes_espelho_2026_11 a
  where a.seq = e.seq and e.em < '2026-11-03';
