#!/usr/bin/env bash
# Testa o supabase/v92.sql (fim do espelho do OS Oficina) no banco INTEIRO da oficina num Postgres local:
# monta schema.sql + v3…v90, confere que as duas funções existem, roda o v92 DUAS vezes e confere que saíram
# sem levar dado nem a função de envio das alterações feitas sem internet (v15).
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v92.sh
set -euo pipefail
cd "$(dirname "$0")/.."
B=dtcar_teste_v92
export PGOPTIONS="-c client_min_messages=warning"
bash teste/montar_banco.sh $B 90 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
q() { psql -qtA -d $B -v ON_ERROR_STOP=1 -c "$1"; }
falhou=0
confere() { if [ "$2" = "$3" ]; then echo "ok  $1"; else echo "FALHOU $1: esperado [$3], veio [$2]"; falhou=1; fi; }
existe() { q "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = '$1'"; }

# dados: config com as marcas do espelho e uma O.S. herdada do sistema antigo
q "insert into public.config (id, dados) values (1, '{\"espelhoLegado\": false, \"ultimoEspelho\": {\"em\": \"2026-11-01T15:57:32.161Z\", \"por\": \"TESTE\", \"ordens\": 1902}}')
   on conflict (id) do update set dados = excluded.dados"
q "insert into public.ordens (id, numero, status, reclamacao, checkin) values ('00000000-0000-0000-0000-0000000000a1', 101, 'execucao', 'RUIDO', '{\"legado\": {\"sistema\": \"OS Oficina 3.0\", \"numero\": \"55\"}}')"

confere "antes: espelho_legado_zerar existe" "$(existe espelho_legado_zerar)" "1"
confere "antes: importar_legado existe" "$(existe importar_legado)" "1"
psql -q -d $B -v ON_ERROR_STOP=1 -f supabase/v92.sql >/dev/null
psql -q -d $B -v ON_ERROR_STOP=1 -f supabase/v92.sql >/dev/null   # pode rodar 2 vezes
confere "espelho_legado_zerar saiu" "$(existe espelho_legado_zerar)" "0"
confere "importar_legado saiu" "$(existe importar_legado)" "0"
confere "nenhuma função restante cita as duas" "$(q "select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' and (pg_get_functiondef(p.oid) ilike '%espelho_legado_zerar%' or pg_get_functiondef(p.oid) ilike '%importar_legado%')")" "0"
confere "config preservada (marcas do espelho)" "$(q "select (dados->>'espelhoLegado')||'/'||(dados->'ultimoEspelho'->>'ordens') from public.config where id = 1")" "false/1902"
confere "O.S. herdada preservada" "$(q "select checkin->'legado'->>'numero' from public.ordens where numero = 101")" "55"
confere "sincronizar_alteracao_os continua" "$(existe sincronizar_alteracao_os)" "1"
# alteração nova (sem o campo espelho) aplica; antiga da fila do PC (com o campo da última carga) também
r1=$(q "select public.sincronizar_alteracao_os('{\"tipo\":\"alterar_os\",\"ordem_id\":\"00000000-0000-0000-0000-0000000000a1\",\"status_base\":\"execucao\",\"patch\":{\"reclamacao\":\"BARULHO\"},\"antes\":{\"reclamacao\":\"RUIDO\"}}'::jsonb, false)::text")
confere "alteração sem o campo espelho aplica" "$(echo "$r1" | grep -c conflito)" "0"
r2=$(q "select public.sincronizar_alteracao_os('{\"tipo\":\"alterar_os\",\"ordem_id\":\"00000000-0000-0000-0000-0000000000a1\",\"espelho\":\"2026-11-01T15:57:32.161Z\",\"status_base\":\"execucao\",\"patch\":{\"reclamacao\":\"BARULHO NA RODA\"},\"antes\":{\"reclamacao\":\"BARULHO\"}}'::jsonb, false)::text")
confere "alteração antiga com o campo espelho aplica" "$(echo "$r2" | grep -c conflito)" "0"
confere "reclamação gravada" "$(q "select reclamacao from public.ordens where numero = 101")" "BARULHO NA RODA"

[ $falhou = 0 ] && psql -q -c "drop database if exists $B" >/dev/null || echo "respostas: $r1 / $r2"
[ $falhou = 0 ] && echo "v92: tudo certo" || { echo "v92: FALHOU"; exit 1; }
