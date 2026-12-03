#!/usr/bin/env bash
# Testa o supabase/v72.sql (linha pessoal do WhatsApp: monitorar o número do Danilo, filtrar trabalho × pessoal e
# responder fora de hora) no banco INTEIRO da oficina num Postgres local: monta schema.sql + v3…v71
# (teste/montar_banco.sh), roda o v72 duas vezes e os cenários (teste/v72_cenarios.sql).
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v72.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v72 71 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v72 -v ON_ERROR_STOP=1 -f supabase/v72.sql >/dev/null 2>&1
psql -q -d dtcar_teste_v72 -v ON_ERROR_STOP=1 -f supabase/v72.sql >/dev/null 2>&1   # pode rodar 2 vezes
psql -q -d dtcar_teste_v72 -v ON_ERROR_STOP=1 -f teste/v72_cenarios.sql 2>&1 \
  | grep -v "^NOTICE:  policy\|already exists" | grep -E "v72 OK|ERROR|FALHOU|ERRO" \
  || { echo "cenários do v72 sem resultado"; exit 1; }
