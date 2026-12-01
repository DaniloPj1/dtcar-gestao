#!/usr/bin/env bash
# Testa o supabase/v68.sql (mensagens do grupo "Orçamentos e serviços", guardadas 30 dias) no banco INTEIRO da oficina num
# Postgres local: monta schema.sql + v3…v67 (teste/montar_banco.sh), roda o v68 duas vezes e os cenários (teste/v68_cenarios.sql).
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v68.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v68 67 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v68 -v ON_ERROR_STOP=1 -f supabase/v68.sql
psql -q -d dtcar_teste_v68 -v ON_ERROR_STOP=1 -f supabase/v68.sql   # pode rodar 2 vezes
psql -q -d dtcar_teste_v68 -v ON_ERROR_STOP=1 -f teste/v68_cenarios.sql 2>&1 | grep -v NOTICE | grep -E "v68 OK|ERROR|FALHOU|ERRO" || { echo "cenários do v68 sem resultado"; exit 1; }
