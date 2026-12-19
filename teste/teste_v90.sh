#!/usr/bin/env bash
# Testa o supabase/v90.sql (réplica de comissao_itens, limpeza do cron, funções órfãs e exclusões da época do espelho) no banco
# INTEIRO da oficina num Postgres local: monta schema.sql + v3…v89, planta dados de teste, roda o v90 DUAS vezes e confere.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v90.sh
set -euo pipefail
cd "$(dirname "$0")/.."
B=dtcar_teste_v90
export PGOPTIONS="-c client_min_messages=warning"
bash teste/montar_banco.sh $B 89 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
q() { psql -qtA -d $B -v ON_ERROR_STOP=1 -c "$1"; }

# dados de teste: 5 exclusões da época do espelho (31/10 a 02/11), 3 de depois; as funções órfãs como estavam em produção
q "insert into public.exclusoes (tabela, registro, em) values
   ('os_itens','a','2026-10-31 10:00-03'), ('os_itens','b','2026-11-01 10:00-03'), ('ordens','c','2026-11-02 23:59-03'),
   ('clientes','d','2026-11-02 12:00-03'), ('produtos','e','2026-11-01 08:00-03'),
   ('ordens','f','2026-11-03 00:00-03'), ('os_itens','g','2026-12-01 10:00-03'), ('comissao_itens','h','2026-12-18 10:00-03')"
for f in "agente_buscar_orcamento(p jsonb)" "agente_orcamentos(p jsonb)" "agente_orcamento(p jsonb)" "agente_orcamento_aprovar(p jsonb)" \
         "agente_orc_item_confere(p jsonb, x boolean)" "agente_orc_item_estoque(p jsonb, x boolean, y boolean)"; do
  q "create function public.$f returns jsonb language sql as 'select ''{}''::jsonb'"
done
q "select cron.schedule('dtcar-cron-limpar', '0 3 * * *', 'select 1')" >/dev/null   # agendamento antigo com o mesmo nome: é trocado

psql -q -d $B -v ON_ERROR_STOP=1 -f supabase/v90.sql >/dev/null
antes=$(q "select (select count(*) from public.exclusoes)||'/'||(select count(*) from arquivo.exclusoes_espelho_2026_11)")
psql -q -d $B -v ON_ERROR_STOP=1 -f supabase/v90.sql >/dev/null   # pode rodar 2 vezes
depois=$(q "select (select count(*) from public.exclusoes)||'/'||(select count(*) from arquivo.exclusoes_espelho_2026_11)")

falhou=0
confere() { if [ "$2" = "$3" ]; then echo "ok  $1"; else echo "FALHOU $1: esperado [$3], veio [$2]"; falhou=1; fi; }

# 1) comissao_itens
confere "coluna atualizado_em (timestamptz, not null)" "$(q "select data_type||'/'||is_nullable from information_schema.columns where table_name='comissao_itens' and column_name='atualizado_em'")" "timestamp with time zone/NO"
confere "gatilho comissao_itens_toca" "$(q "select count(*) from pg_trigger where tgname='comissao_itens_toca' and tgrelid='public.comissao_itens'::regclass")" "1"
confere "índice comissao_itens_atualizado" "$(q "select count(*) from pg_indexes where indexname='comissao_itens_atualizado'")" "1"
confere "gatilho de exclusão continua" "$(q "select count(*) from pg_trigger where tgname='comissao_itens_exclusao'")" "1"
# o gatilho mexe na data numa alteração de verdade
q "insert into public.funcionarios (id, nome) values ('00000000-0000-0000-0000-0000000000f1', 'MECANICO TESTE')"
q "insert into public.comissoes (id, funcionario_id, inicio, fim) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000f1', '2026-12-01', '2026-12-15')" 2>/dev/null \
  || q "insert into public.comissoes (id, funcionario_id, inicio, fim, competencia) values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000f1', '2026-12-01', '2026-12-15', '2026-12-01')"
q "insert into public.comissao_itens (id, comissao_id, funcionario_id, descricao, atualizado_em) values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000f1', 'TROCA DE OLEO', '2026-01-01')"
q "update public.comissao_itens set cancelado = true where id = '00000000-0000-0000-0000-0000000000a1'"
confere "alterar atualiza atualizado_em" "$(q "select atualizado_em > '2026-06-01' from public.comissao_itens where id = '00000000-0000-0000-0000-0000000000a1'")" "t"
confere "a réplica consegue filtrar por atualizado_em" "$(q "select count(*) from public.comissao_itens where atualizado_em > '2026-06-01'")" "1"

# 2) cron
confere "agendamento dtcar-cron-limpar (um só, 05h UTC)" "$(q "select count(*)||' '||max(schedule) from cron.job where jobname='dtcar-cron-limpar'")" "1 0 5 * * *"
confere "comando apaga histórico com mais de 7 dias" "$(q "select (command like '%delete from cron.job_run_details where end_time < now() - interval ''7 days''%')::text from cron.job where jobname='dtcar-cron-limpar'")" "true"

# 3) funções
confere "funções órfãs apagadas" "$(q "select count(*) from pg_proc where proname in ('agente_buscar_orcamento','agente_orcamentos','agente_orcamento','agente_orcamento_aprovar','agente_orc_item_confere','agente_orc_item_estoque')")" "0"
confere "agente_fazer sem a ação orcamento" "$(q "select (pg_get_functiondef('public.agente_fazer'::regproc) like '%agente_orcamento%')::text")" "false"
confere "agente_fazer com as ações do v50" "$(q "select (pg_get_functiondef('public.agente_fazer'::regproc) like '%agente_rh_documento%' and pg_get_functiondef('public.agente_fazer'::regproc) like '%agente_alterar_os_v50%')::text")" "true"
confere "whatsapp_pessoal_grupo nas duas assinaturas" "$(q "select count(*) from pg_proc where proname='whatsapp_pessoal_grupo'")" "2"

# 4) exclusões
confere "restam só as de 03/11 em diante" "$(q "select string_agg(registro, ',' order by seq) from public.exclusoes")" "f,g,h"
confere "arquivo com as 5 antigas" "$(q "select string_agg(registro, ',' order by seq) from arquivo.exclusoes_espelho_2026_11")" "a,b,c,d,e"
confere "segunda rodada não muda nada" "$depois" "$antes"
confere "contagem final (exclusoes/arquivo)" "$depois" "3/5"
confere "arquivo fechado para o site (anon/authenticated sem acesso ao esquema)" "$(q "select has_schema_privilege('anon','arquivo','usage')::text||has_schema_privilege('authenticated','arquivo','usage')::text")" "falsefalse"
confere "seq continua de onde parou" "$(q "insert into public.exclusoes (tabela, registro) values ('x','i') returning seq > (select max(seq) from arquivo.exclusoes_espelho_2026_11)")" "t"
# restaurar como diz o comentário do SQL
q "insert into public.exclusoes select * from arquivo.exclusoes_espelho_2026_11 on conflict (seq) do nothing"
confere "restauração devolve as 5" "$(q "select count(*) from public.exclusoes where em < '2026-11-03'")" "5"

[ $falhou = 0 ] && echo "v90 OK" || { echo "v90 FALHOU"; exit 1; }
