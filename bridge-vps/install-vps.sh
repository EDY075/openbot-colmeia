#!/usr/bin/env bash
# Instalador rápido do Bridge VPS da Colmeia Office (systemd, somente leitura em openbot.db, sem abrir portas)
set -euo pipefail

DEST_DIR="/opt/colmeia-office-bridge-vps"
HIVE_URL="${HIVE_URL:-https://sua-colmeia.workers.dev}"
HIVE_BRIDGE_TOKEN="${HIVE_BRIDGE_TOKEN:-}"
OPENBOT_DATA_DIR="${OPENBOT_DATA_DIR:-/root/.config/OpenBot}"
OPENBOT_DB_PATH="${OPENBOT_DB_PATH:-$OPENBOT_DATA_DIR/openbot.db}"

if [ -z "$HIVE_BRIDGE_TOKEN" ]; then
  echo "Erro: informe HIVE_BRIDGE_TOKEN antes de rodar este script."
  echo "Exemplo: HIVE_BRIDGE_TOKEN='seu-token' bash install-vps.sh"
  exit 1
fi

mkdir -p "$DEST_DIR"
cp -f bridge-vps.mjs "$DEST_DIR/bridge-vps.mjs"

cat > "$DEST_DIR/.env" <<EOF
HIVE_URL=$HIVE_URL
HIVE_BRIDGE_TOKEN=$HIVE_BRIDGE_TOKEN
OPENBOT_DATA_DIR=$OPENBOT_DATA_DIR
OPENBOT_DB_PATH=$OPENBOT_DB_PATH
SYNC_INTERVAL_MS=5000
EOF
chmod 600 "$DEST_DIR/.env"

cat > /etc/systemd/system/colmeia-office-bridge-vps.service <<EOF
[Unit]
Description=Colmeia Office Bridge VPS (OpenBot somente leitura -> Cloudflare)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$DEST_DIR
EnvironmentFile=$DEST_DIR/.env
ExecStart=/usr/bin/env node $DEST_DIR/bridge-vps.mjs
Restart=always
RestartSec=4

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now colmeia-office-bridge-vps.service
systemctl status colmeia-office-bridge-vps.service --no-pager -l
