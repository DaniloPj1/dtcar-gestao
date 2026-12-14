#!/usr/bin/env bash
# Instala o motor da LINHA PESSOAL (o número do Danilo) no tablet que já roda o motor da oficina — e também serve
# num tablet novo ou num PC Linux com Node 20+.
# Uso no Termux:
#   curl -fsSL https://raw.githubusercontent.com/DaniloPj1/dtcar-gestao/main/motor-zap/instalar_pessoal.sh -o instalar_pessoal.sh && bash instalar_pessoal.sh
# Pode rodar de novo: atualiza o código e mantém a chave já configurada.
set -euo pipefail
REPO="${DTCAR_REPO:-https://github.com/DaniloPj1/dtcar-gestao.git}"
RAMO="${DTCAR_RAMO:-main}"
DIR="${DTCAR_DIR:-$HOME/dtcar-gestao}"
TERMUX=0; [ -d /data/data/com.termux ] && TERMUX=1

echo "== Robô do SEU NÚMERO (linha pessoal do WhatsApp): instalação =="
if [ "$TERMUX" = 1 ] && ! command -v node >/dev/null; then
  echo "-- Instalando Node.js e Git (alguns minutos)…"
  yes | pkg update -y -o Dpkg::Options::=--force-confnew >/dev/null || true
  pkg install -y nodejs-lts git
fi
command -v node >/dev/null || { echo "ERRO: Node.js não encontrado."; exit 1; }
node -e 'process.exit(parseInt(process.versions.node) >= 20 ? 0 : 1)' || { echo "ERRO: precisa do Node 20 ou mais novo (tem $(node -v))."; exit 1; }
command -v git >/dev/null || { echo "ERRO: Git não encontrado."; exit 1; }

if [ -d "$DIR/.git" ]; then
  echo "-- Código do motor já está em $DIR (quem atualiza é o iniciar.sh do motor da oficina)."
else
  echo "-- Baixando o código do motor…"
  git clone -q --depth 1 --filter=blob:none --sparse -b "$RAMO" "$REPO" "$DIR"
  git -C "$DIR" sparse-checkout set motor-zap js
fi

if [ ! -d "$DIR/motor-zap/node_modules/baileys" ]; then
  echo "-- Instalando a biblioteca do WhatsApp (versão travada)…"
  ( cd "$DIR/motor-zap" && npm ci --omit=dev --no-audit --no-fund --loglevel=error )
  sha256sum "$DIR/motor-zap/package-lock.json" | cut -d' ' -f1 > "$DIR/motor-zap/.instalado"
fi

if [ ! -f "$HOME/.dtcar-pessoal.json" ]; then
  bash "$DIR/motor-zap/configurar_pessoal.sh"
else
  echo "-- Chave do robô já configurada (para trocar: bash $DIR/motor-zap/configurar_pessoal.sh)"
fi

if [ "$TERMUX" = 1 ]; then
  echo "-- Ligando o início automático (app Termux:Boot)…"
  mkdir -p "$HOME/.termux/boot"
  cat > "$HOME/.termux/boot/dtcar-pessoal.sh" <<EOF
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
nohup bash "$DIR/motor-zap/iniciar_pessoal.sh" >> "$HOME/dtcar-pessoal.log" 2>&1 &
EOF
  chmod +x "$HOME/.termux/boot/dtcar-pessoal.sh"
  sh "$HOME/.termux/boot/dtcar-pessoal.sh"
else
  nohup bash "$DIR/motor-zap/iniciar_pessoal.sh" >> "$HOME/dtcar-pessoal.log" 2>&1 &
fi
sleep 8
echo
echo "== Pronto. O robô do seu número está ligado. =="
echo "Agora, no sistema: Sistema › WhatsApp › Meu número › \"Vincular meu número\" e leia o QR Code"
echo "no WhatsApp do seu celular (Aparelhos conectados)."
echo
echo "Ver o que ele está fazendo:  tail -f ~/dtcar-pessoal.log   (sair: Ctrl+C — o robô continua)"
echo "Parar o robô:                bash $DIR/motor-zap/parar_pessoal.sh"
echo
tail -n 15 "$HOME/dtcar-pessoal.log" || true
