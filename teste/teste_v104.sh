#!/usr/bin/env bash
# Testa o supabase/v104.sql (o vigia avisa quando a consulta saiu com erro) e repete os cenários do v49, num Postgres local, com o GitHub FALSO (pg_net de mentira).
# Uso: PGHOST=/caminho/do/socket PGPORT=5432 PGUSER=postgres bash teste/teste_v104.sh
set -euo pipefail
cd "$(dirname "$0")/.."
psql -q -c "drop database if exists dtcar_teste_v104" -c "create database dtcar_teste_v104"
psql -q -d dtcar_teste_v104 -v ON_ERROR_STOP=1 -f teste/v49_esquema.sql
psql -q -d dtcar_teste_v104 -v ON_ERROR_STOP=1 -f supabase/v49.sql
for i in 1 2; do psql -q -d dtcar_teste_v104 -v ON_ERROR_STOP=1 -f supabase/v104.sql; done   # pode rodar 2 vezes
psql -q -d dtcar_teste_v104 -v ON_ERROR_STOP=1 -f teste/v49_cenarios.sql
psql -q -d dtcar_teste_v104 -v ON_ERROR_STOP=1 -f teste/v104_cenarios.sql
psql -q -c "drop database dtcar_teste_v104"
echo "teste_v104: tudo certo"
