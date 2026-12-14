#!/usr/bin/env bash
# Testa o supabase/v78.sql (Central do meu número) no banco inteiro da oficina.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v78.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v78 77 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
# duas vezes: o SQL tem de poder rodar de novo sem erro
for f in supabase/v78.sql supabase/v78.sql; do
  psql -q -d dtcar_teste_v78 -v ON_ERROR_STOP=1 -f "$f" >/dev/null 2>&1 || { echo "v78.sql falhou"; psql -q -d dtcar_teste_v78 -v ON_ERROR_STOP=1 -f "$f" 2>&1 | tail -5; exit 1; }
done
# os cenários antigos continuam valendo depois do v78 (o v72 prepara o administrador de teste)
for c in v72 v73 v74 v76 v77; do
  psql -q -d dtcar_teste_v78 -v ON_ERROR_STOP=1 -f teste/${c}_cenarios.sql 2>&1 | grep -E "$c OK|ERROR|FALHOU" || true
done
psql -q -d dtcar_teste_v78 -v ON_ERROR_STOP=1 -f teste/v78_cenarios.sql 2>&1 | grep -E "v78 OK|ERROR|FALHOU" || { echo "cenários do v78 sem resultado"; exit 1; }
# a cópia em JS do motor de regras tem de bater com a do banco (mesmos casos, mesmo relógio)
node teste/teste_regras_js_sql.mjs dtcar_teste_v78
