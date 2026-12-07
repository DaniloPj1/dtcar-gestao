#!/usr/bin/env bash
# Testa o supabase/v76.sql (contatos do "Meu número") no banco inteiro da oficina.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v76.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v76 75 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
# duas vezes: o SQL tem de poder rodar de novo sem erro
for f in supabase/v76.sql supabase/v76.sql; do
  psql -q -d dtcar_teste_v76 -v ON_ERROR_STOP=1 -f "$f" >/dev/null 2>&1 || { echo "v76.sql falhou"; psql -q -d dtcar_teste_v76 -v ON_ERROR_STOP=1 -f "$f" 2>&1 | tail -5; exit 1; }
done
for c in v72 v73 v74; do
  psql -q -d dtcar_teste_v76 -v ON_ERROR_STOP=1 -f teste/${c}_cenarios.sql 2>&1 | grep -E "$c OK|ERROR|FALHOU"
done
psql -q -d dtcar_teste_v76 -v ON_ERROR_STOP=1 -f teste/v76_cenarios.sql 2>&1 | grep -E "v76 OK|ERROR|FALHOU" || { echo "cenários do v76 sem resultado"; exit 1; }
