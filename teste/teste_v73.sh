#!/usr/bin/env bash
# Testa o supabase/v73.sql (pausa do almoço no expediente da linha pessoal) no banco inteiro da oficina.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v73.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v73 71 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
for f in supabase/v72.sql supabase/v73.sql supabase/v73.sql; do
  psql -q -d dtcar_teste_v73 -v ON_ERROR_STOP=1 -f "$f" >/dev/null 2>&1
done
psql -q -d dtcar_teste_v73 -v ON_ERROR_STOP=1 -f teste/v73_cenarios.sql 2>&1 | grep -E "v73 OK|ERROR|FALHOU" || { echo "cenários do v73 sem resultado"; exit 1; }
psql -q -d dtcar_teste_v73 -v ON_ERROR_STOP=1 -f teste/v72_cenarios.sql 2>&1 | grep -E "v72 OK|ERROR|FALHOU"
