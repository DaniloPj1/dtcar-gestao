#!/usr/bin/env bash
# Testa o supabase/v101.sql (recusado do sistema antigo fora do faturamento) no banco INTEIRO num Postgres local; roda o SQL e os cenários 2 vezes.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v101.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v101 100 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v101 -v ON_ERROR_STOP=1 -f supabase/v101.sql >/dev/null 2>&1 || psql -q -d dtcar_teste_v101 -v ON_ERROR_STOP=1 -f supabase/v101.sql
psql -q -d dtcar_teste_v101 -v ON_ERROR_STOP=1 -f supabase/v101.sql >/dev/null 2>&1   # pode rodar 2 vezes
psql -q -d dtcar_teste_v101 -v ON_ERROR_STOP=1 -f teste/v101_cenarios.sql >/dev/null 2>&1 || { echo "1a rodada dos cenários falhou"; psql -q -d dtcar_teste_v101 -v ON_ERROR_STOP=1 -f teste/v101_cenarios.sql 2>&1 | grep -v NOTICE | tail -8; exit 1; }
psql -q -d dtcar_teste_v101 -v ON_ERROR_STOP=1 -f teste/v101_cenarios.sql 2>&1 | grep -v NOTICE | grep -E "v101: todos os cenários passaram|ERROR|FALHOU|ERRO" || { echo "cenários do v101 sem resultado"; exit 1; }
