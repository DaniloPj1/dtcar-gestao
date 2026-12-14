#!/usr/bin/env bash
# Testa o supabase/v69.sql (IA do grupo "Orçamentos e serviços": agenda, cadastra contato, resumo no número do Danilo) no banco
# INTEIRO da oficina num Postgres local: monta schema.sql + v3…v68, roda o v69 duas vezes e os cenários (teste/v69_cenarios.sql).
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v69.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v69 68 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v69 -v ON_ERROR_STOP=1 -f supabase/v69.sql
psql -q -d dtcar_teste_v69 -v ON_ERROR_STOP=1 -f supabase/v69.sql   # pode rodar 2 vezes
psql -q -d dtcar_teste_v69 -v ON_ERROR_STOP=1 -f teste/v69_cenarios.sql 2>&1 | grep -v NOTICE | grep -E "v69 OK|ERROR|FALHOU|ERRO" || { echo "cenários do v69 sem resultado"; exit 1; }
