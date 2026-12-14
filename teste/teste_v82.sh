#!/usr/bin/env bash
# Testa o supabase/v82.sql (técnico responsável da O.S. entra sozinho na comissão) no banco INTEIRO da oficina num Postgres local:
# monta schema.sql + v3…v81 (teste/montar_banco.sh), roda o v82 duas vezes e os cenários (teste/v82_cenarios.sql),
# que também rodam duas vezes (nada pode sobrar sujo entre uma rodada e outra).
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v82.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v82 81 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v82 -v ON_ERROR_STOP=1 -f supabase/v82.sql >/dev/null 2>&1 || psql -q -d dtcar_teste_v82 -v ON_ERROR_STOP=1 -f supabase/v82.sql
psql -q -d dtcar_teste_v82 -v ON_ERROR_STOP=1 -f supabase/v82.sql >/dev/null 2>&1   # pode rodar 2 vezes
psql -q -d dtcar_teste_v82 -v ON_ERROR_STOP=1 -f teste/v82_cenarios.sql >/dev/null 2>&1 || { echo "1a rodada dos cenários falhou"; psql -q -d dtcar_teste_v82 -f teste/v82_cenarios.sql; exit 1; }
psql -q -d dtcar_teste_v82 -v ON_ERROR_STOP=1 -f teste/v82_cenarios.sql 2>&1 | grep -v NOTICE | grep -E "v82: todos os cenários passaram|ERROR|FALHOU|ERRO" || { echo "cenários do v82 sem resultado"; exit 1; }
