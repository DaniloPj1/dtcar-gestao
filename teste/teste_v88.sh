#!/usr/bin/env bash
# Testa o supabase/v88.sql (arquivo de orçamentos: situação "arquivado", orcamento_arquivar/desarquivar) no banco INTEIRO da oficina num Postgres local:
# monta schema.sql + v3…v87, roda o v88 duas vezes e os cenários (teste/v88_cenarios.sql). Regressão: v52, v53 e v87 já rodam em teste_v52/53/87.sh.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v88.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v88 87 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v88 -v ON_ERROR_STOP=1 -f supabase/v88.sql
psql -q -d dtcar_teste_v88 -v ON_ERROR_STOP=1 -f supabase/v88.sql   # pode rodar 2 vezes
psql -q -d dtcar_teste_v88 -v ON_ERROR_STOP=1 -f teste/v88_cenarios.sql 2>&1 | grep -v NOTICE | grep -E "v88 OK|ERROR|FALHOU|ERRO" || { echo "cenários do v88 sem resultado"; exit 1; }
