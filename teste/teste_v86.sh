#!/usr/bin/env bash
# Testa o supabase/v86.sql (trava do serviço com comissão já paga, conferida item a item) no banco INTEIRO da oficina num Postgres local:
# monta schema.sql + v3…v85 (teste/montar_banco.sh), roda o v86 duas vezes e os cenários (teste/v86_cenarios.sql), que também rodam duas vezes.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v86.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v86 85 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v86 -v ON_ERROR_STOP=1 -f supabase/v86.sql >/dev/null 2>&1 || psql -q -d dtcar_teste_v86 -v ON_ERROR_STOP=1 -f supabase/v86.sql
psql -q -d dtcar_teste_v86 -v ON_ERROR_STOP=1 -f supabase/v86.sql >/dev/null 2>&1   # pode rodar 2 vezes
psql -q -d dtcar_teste_v86 -v ON_ERROR_STOP=1 -f teste/v86_cenarios.sql >/dev/null 2>&1 || { echo "1a rodada dos cenários falhou"; psql -q -d dtcar_teste_v86 -v ON_ERROR_STOP=1 -f teste/v86_cenarios.sql 2>&1 | grep -v NOTICE | tail -8; exit 1; }
psql -q -d dtcar_teste_v86 -v ON_ERROR_STOP=1 -f teste/v86_cenarios.sql 2>&1 | grep -v NOTICE | grep -E "v86: todos os cenários passaram|ERROR|FALHOU|ERRO" || { echo "cenários do v86 sem resultado"; exit 1; }
