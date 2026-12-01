#!/usr/bin/env bash
# Testa o supabase/v70.sql (orçamento de carro sem placa vira O.S.) no banco INTEIRO da oficina num Postgres local:
# monta schema.sql + v3…v69, roda o v70 duas vezes e os cenários (teste/v70_cenarios.sql).
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v70.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v70 69 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v70 -v ON_ERROR_STOP=1 -f supabase/v70.sql
psql -q -d dtcar_teste_v70 -v ON_ERROR_STOP=1 -f supabase/v70.sql   # pode rodar 2 vezes
psql -q -d dtcar_teste_v70 -v ON_ERROR_STOP=1 -f teste/v70_cenarios.sql 2>&1 | grep -v NOTICE | grep -E "v70 OK|ERROR|FALHOU|ERRO" || { echo "cenários do v70 sem resultado"; exit 1; }
