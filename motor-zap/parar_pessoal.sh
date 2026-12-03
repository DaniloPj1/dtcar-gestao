#!/usr/bin/env bash
# Para o motor da LINHA PESSOAL (o motor da oficina continua rodando; são dois processos separados).
PID="$HOME/.dtcar-pessoal.pid"
if [ -f "$PID" ] && kill -0 "$(cat "$PID")" 2>/dev/null; then
  kill "$(cat "$PID")"; sleep 3; echo "Robô do seu número parado. O WhatsApp da oficina continua funcionando."
else
  echo "O robô do seu número não estava rodando."
fi
