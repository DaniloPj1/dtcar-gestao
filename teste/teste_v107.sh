#!/usr/bin/env bash
# Testa o supabase/v107.sql (ajustes da comissão no servidor) no banco INTEIRO da oficina num Postgres local.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v107.sh
set -euo pipefail
cd "$(dirname "$0")/.."
B=dtcar_teste_v107; export PGOPTIONS="-c client_min_messages=warning"
bash teste/montar_banco.sh $B 105 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
q() { psql -qtA -d $B -v ON_ERROR_STOP=1 -c "$1"; }
falhou=0; confere() { if [ "$2" = "$3" ]; then echo "ok  $1"; else echo "FALHOU $1: esperado [$3], veio [$2]"; falhou=1; fi; }
antes=$(q "select md5(string_agg(proname||pg_get_functiondef(oid), '' order by oid)) from pg_proc where pronamespace='public'::regnamespace and proname like 'comissao%'")
for i in 1 2; do psql -q -d $B -v ON_ERROR_STOP=1 -f supabase/v107.sql >/dev/null; done
confere "funções da comissão não mudaram" "$(q "select md5(string_agg(proname||pg_get_functiondef(oid), '' order by oid)) from pg_proc where pronamespace='public'::regnamespace and proname like 'comissao%'")" "$antes"
confere "restaurar_tabela aceita comissao_ajustes" "$(q "select (length(d) - length(replace(d, '''comissao_ajustes''', ''))) / length('''comissao_ajustes''') from (select pg_get_functiondef('public.restaurar_tabela'::regproc) d) x")" "1"
A=11111111-1111-1111-1111-111111111111; M=22222222-2222-2222-2222-222222222222; F=33333333-3333-3333-3333-333333333333; I=44444444-4444-4444-4444-444444444444
q "insert into auth.users (id, email) values ('$A', 'a@x.test'), ('$M', 'm@x.test') on conflict do nothing"
q "set session_replication_role = replica; insert into public.perfis (id, nome, papel) values ('$A', 'ADM', 'admin'), ('$M', 'MEC', 'mecanico') on conflict (id) do update set papel = excluded.papel, ativo = true"
como() { psql -qtA -d $B -v ON_ERROR_STOP=1 -c "select set_config('request.jwt.claim.sub', '$1', false); set role authenticated; $2" 2>&1 | tail -1; }
C="insert into public.comissao_ajustes (inicio, funcionario_id, item_id"
como $A "$C, pct) values ('2026-12-16', '$F', '$I', 33.3333) on conflict (inicio, funcionario_id, item_id) do update set pct = excluded.pct" >/dev/null
como $A "$C, fora) values ('2026-12-16', '$F', '$I', true) on conflict (inicio, funcionario_id, item_id) do update set fora = excluded.fora" >/dev/null
confere "administrador grava; marca não desfaz o percentual" "$(como $A "select count(*)||'/'||max(pct)||'/'||bool_or(fora) from public.comissao_ajustes")" "1/33.3333/true"
confere "mecânico não lê" "$(como $M "select count(*) from public.comissao_ajustes")" "0"
confere "mecânico não grava" "$(como $M "$C) values ('2026-12-16', '$F', '$A')" | grep -c 'row-level security')" "1"
confere "percentual acima de 100 é recusado" "$(como $A "update public.comissao_ajustes set pct = 101" | grep -c 'check constraint\|DETAIL')" "1"
confere "anon sem acesso" "$(q "select has_table_privilege('anon','public.comissao_ajustes','select')::text")" "false"
confere "backup volta pela restauração" "$(como $A "select public.restaurar_tabela('comissao_ajustes', '[{\"id\":\"$F\",\"inicio\":\"2026-12-01\",\"funcionario_id\":\"$F\",\"item_id\":\"$I\",\"pct\":10,\"fora\":false,\"puxado\":true,\"criado_em\":\"2026-12-01\",\"atualizado_em\":\"2026-12-01\"}]')->>'incluidos'")" "1"
q "delete from public.comissao_ajustes where inicio = '2026-12-01'"
confere "exclusão registrada para o banco do PC" "$(q "select count(*) from public.exclusoes where tabela = 'comissao_ajustes'")" "1"
[ $falhou = 0 ] && echo "v107 OK" || { echo "v107 FALHOU"; exit 1; }
