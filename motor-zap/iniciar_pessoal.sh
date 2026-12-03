#!/usr/bin/env bash
# Mantém ligado o motor da LINHA PESSOAL (o número do Danilo) e religa se ele parar.
# Chamado pelo Termux:Boot (ao ligar o tablet) e pelo instalar_pessoal.sh. Só uma cópia roda por vez.
#
# Quem busca a versão nova do código e instala a biblioteca é o iniciar.sh do motor da oficina: os dois motores usam
# a MESMA pasta do repositório, e dois processos dando "git checkout" nela ao mesmo tempo se atrapalhariam. Aqui só
# esperamos a biblioteca estar instalada e ligamos o motor.
DIR="$(cd "$(dirname "$0")" && pwd)"
PID="$HOME/.dtcar-pessoal.pid"
LOG="$HOME/dtcar-pessoal.log"
if [ -f "$PID" ] && kill -0 "$(cat "$PID")" 2>/dev/null; then echo "$(date '+%d/%m %H:%M') motor da linha pessoal já está rodando (pid $(cat "$PID"))"; exit 0; fi
echo $$ > "$PID"
FILHO=""
trap '[ -n "$FILHO" ] && kill "$FILHO" 2>/dev/null && wait "$FILHO"; rm -f "$PID" "$HOME/.dtcar-pessoal-node.pid"; exit 0' INT TERM
while true; do
  if [ -f "$LOG" ] && [ "$(wc -c < "$LOG")" -gt 2000000 ]; then tail -c 500000 "$LOG" > "$LOG.1"; : > "$LOG"; fi
  # a biblioteca é instalada pelo iniciar.sh da oficina (ou pelo instalar_pessoal.sh): espera ela aparecer
  if [ ! -d "$DIR/node_modules/baileys" ]; then
    echo "$(date '+%d/%m %H:%M') esperando a biblioteca do WhatsApp ser instalada…"
    sleep 30; continue
  fi
  if [ ! -f "$DIR/pessoal.js" ]; then
    echo "$(date '+%d/%m %H:%M') o código do robô da linha pessoal ainda não chegou neste tablet (falta a versão aprovada motor-vX.Y nova); esperando…"
    sleep 300; continue
  fi
  ( cd "$DIR" && exec node pessoal.js ) & FILHO=$!
  echo "$FILHO" > "$HOME/.dtcar-pessoal-node.pid"
  wait "$FILHO"; CODIGO=$?
  [ "$CODIGO" = 130 ] && break
  sleep 10
done
rm -f "$PID" "$HOME/.dtcar-pessoal-node.pid"
