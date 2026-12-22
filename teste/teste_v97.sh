#!/usr/bin/env bash
# Testa o supabase/v97.sql (modo ausente da linha pessoal) no banco INTEIRO da oficina num Postgres local (v3…v96 + v97).
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v97.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v97 96 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v97 -v ON_ERROR_STOP=1 -f supabase/v97.sql >/dev/null 2>&1 || { psql -q -d dtcar_teste_v97 -v ON_ERROR_STOP=1 -f supabase/v97.sql 2>&1 | grep -v NOTICE | tail -5; exit 1; }
psql -q -d dtcar_teste_v97 -v ON_ERROR_STOP=1 -f supabase/v97.sql >/dev/null 2>&1   # pode rodar 2 vezes
psql -q -d dtcar_teste_v97 -v ON_ERROR_STOP=1 -f teste/v97_cenarios.sql >/dev/null 2>&1 || { echo "1a rodada dos cenários falhou"; psql -q -d dtcar_teste_v97 -v ON_ERROR_STOP=1 -f teste/v97_cenarios.sql 2>&1 | grep -v NOTICE | tail -6; exit 1; }
psql -q -d dtcar_teste_v97 -v ON_ERROR_STOP=1 -f teste/v97_cenarios.sql 2>&1 | grep -v NOTICE | grep -E "v97: todos os cenários passaram|ERROR|FALHOU" || { echo "cenários do v97 sem resultado"; exit 1; }
