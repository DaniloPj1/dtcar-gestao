#!/usr/bin/env bash
# Grava a chave do motor da LINHA PESSOAL (gerada em Sistema › WhatsApp › Meu número) em ~/.dtcar-pessoal.json
# e confere com o banco. A chave fica só neste aparelho. Ela NÃO serve para o motor da oficina, e a de lá não serve aqui.
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
echo
echo "No DTCar Gestão: Sistema › WhatsApp › Meu número › Gerar chave do robô › Copiar."
while true; do
  read -r -p "Cole aqui a chave do robô do seu número (começa com dtp_): " CHAVE
  CHAVE="$(printf '%s' "$CHAVE" | tr -d '[:space:]')"
  [[ "$CHAVE" =~ ^dtp_[0-9a-f]{64}$ ]] && break
  echo "Chave com formato errado. Copie de novo pela tela do sistema (a do motor da oficina começa com dtm_ e não serve aqui)."
done
read -r -p "Nome deste aparelho [Tablet da oficina]: " NOME
NOME="${NOME:-Tablet da oficina}"
umask 077
node -e 'const [c, n, a] = process.argv.slice(1); require("fs").writeFileSync(a, JSON.stringify({ chave_pessoal: c, aparelho: n }, null, 2));' "$CHAVE" "$NOME" "$HOME/.dtcar-pessoal.json"
chmod 600 "$HOME/.dtcar-pessoal.json"
if [ ! -f "$DIR/pessoal.js" ]; then
  echo "-- O código do robô da linha pessoal ainda não chegou neste tablet."
  echo "   Ele só desce quando sai uma versão aprovada nova do motor (etiqueta motor-vX.Y no GitHub, a mesma do motor da oficina)."
  echo "   A chave já ficou guardada. Quando a versão nova chegar (o motor da oficina busca a cada reinício, de 12 em 12 h),"
  echo "   rode de novo: bash $DIR/instalar_pessoal.sh"
  exit 0
fi
echo "-- Conferindo a chave com o banco…"
( cd "$DIR" && node pessoal.js --teste ) || { echo "A chave não foi aceita. Gere outra na tela e rode de novo: bash $DIR/configurar_pessoal.sh"; exit 1; }
NODE_PID="$HOME/.dtcar-pessoal-node.pid"
if [ -f "$NODE_PID" ] && kill -0 "$(cat "$NODE_PID")" 2>/dev/null; then
  kill "$(cat "$NODE_PID")" && echo "-- Motor da linha pessoal reiniciado com a chave nova (volta em uns 10 segundos)."
fi
