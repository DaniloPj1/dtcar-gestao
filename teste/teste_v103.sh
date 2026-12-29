#!/usr/bin/env bash
# Testa o v102 + v103 (mecânico sem ver valores e sem alterar) no banco INTEIRO num Postgres local; roda o SQL e os cenários 2 vezes.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v103.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v103 102 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v103 -v ON_ERROR_STOP=1 -f supabase/v103.sql >/dev/null 2>&1 || psql -q -d dtcar_teste_v103 -v ON_ERROR_STOP=1 -f supabase/v103.sql
psql -q -d dtcar_teste_v103 -v ON_ERROR_STOP=1 -f supabase/v102.sql -f supabase/v103.sql >/dev/null 2>&1   # pode rodar 2 vezes
psql -q -d dtcar_teste_v103 -v ON_ERROR_STOP=1 -f teste/v103_cenarios.sql >/dev/null 2>&1 || { echo "1a rodada dos cenários falhou"; psql -q -d dtcar_teste_v103 -v ON_ERROR_STOP=1 -f teste/v103_cenarios.sql 2>&1 | grep -v NOTICE | tail -8; exit 1; }
psql -q -d dtcar_teste_v103 -v ON_ERROR_STOP=1 -f teste/v103_cenarios.sql 2>&1 | grep -v NOTICE | grep -E "v103: todos os cenários passaram|ERROR|FALHOU|ERRO" || { echo "cenários do v103 sem resultado"; exit 1; }
