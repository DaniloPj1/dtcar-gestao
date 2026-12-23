#!/usr/bin/env bash
# Testa o supabase/v98.sql (baixa de O.S. e desfazer pelo Jarvis) no banco INTEIRO da oficina num Postgres local: monta schema.sql + v3…v97
# (teste/montar_banco.sh), roda o v98 duas vezes e os cenários (teste/v98_cenarios.sql), que também rodam duas vezes.
# Uso: PGHOST=/caminho/do/socket PGUSER=postgres bash teste/teste_v98.sh
set -euo pipefail
cd "$(dirname "$0")/.."
bash teste/montar_banco.sh dtcar_teste_v98 97 >/dev/null 2>&1 || { echo "montar_banco falhou"; exit 1; }
psql -q -d dtcar_teste_v98 -v ON_ERROR_STOP=1 -f supabase/v98.sql >/dev/null 2>&1 || psql -q -d dtcar_teste_v98 -v ON_ERROR_STOP=1 -f supabase/v98.sql
psql -q -d dtcar_teste_v98 -v ON_ERROR_STOP=1 -f supabase/v98.sql >/dev/null 2>&1   # pode rodar 2 vezes
for rodada in 1 2; do
  psql -q -d dtcar_teste_v98 -v ON_ERROR_STOP=1 -f teste/v98_cenarios.sql >/tmp/v98_saida.txt 2>&1 || { echo "${rodada}a rodada dos cenários falhou"; grep -v NOTICE /tmp/v98_saida.txt | tail -8; exit 1; }
done
grep -E "v98: todos os cenários passaram" /tmp/v98_saida.txt || { echo "cenários do v98 sem resultado"; tail -5 /tmp/v98_saida.txt; exit 1; }
