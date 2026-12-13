#!/usr/bin/env bash
# Testa o supabase/v84.sql (fim de semana sem aviso ao Danilo, resposta automática ao cliente e resumo de segunda)
# no banco INTEIRO da oficina num Postgres local: monta schema.sql + v3…v83, roda o v84 duas vezes e os cenários.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v84.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v84 83 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v84 -v ON_ERROR_STOP=1 -f supabase/v84.sql >/dev/null
psql -q -d dtcar_teste_v84 -v ON_ERROR_STOP=1 -f supabase/v84.sql >/dev/null   # pode rodar 2 vezes
psql -q -d dtcar_teste_v84 -v ON_ERROR_STOP=1 -f teste/v84_cenarios.sql 2>&1 | grep -v NOTICE | grep -E "v84 OK|ERROR|FALHOU|ERRO" || { echo "cenários do v84 sem resultado"; exit 1; }
psql -q -c "drop database dtcar_teste_v84" >/dev/null
