#!/usr/bin/env bash
# Testa o supabase/v83.sql (aviso de contas a pagar só de segunda a sexta) num Postgres local.
# Uso: PGHOST=/caminho/do/socket PGPORT=5432 PGUSER=postgres bash teste/teste_v83.sh
set -euo pipefail
cd "$(dirname "$0")/.."
psql -q -c "drop database if exists dtcar_teste_v83" -c "create database dtcar_teste_v83"
psql -q -d dtcar_teste_v83 -v ON_ERROR_STOP=1 -f teste/v45_esquema.sql
psql -q -d dtcar_teste_v83 -v ON_ERROR_STOP=1 -f supabase/v45.sql
psql -q -d dtcar_teste_v83 -v ON_ERROR_STOP=1 -f supabase/v83.sql
psql -q -d dtcar_teste_v83 -v ON_ERROR_STOP=1 -f supabase/v83.sql   # pode rodar 2 vezes
psql -q -d dtcar_teste_v83 -v ON_ERROR_STOP=1 -f teste/v83_cenarios.sql
psql -q -c "drop database dtcar_teste_v83"
echo "teste_v83: tudo certo"
