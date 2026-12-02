#!/usr/bin/env bash
# DealBridge 一键部署（Ubuntu / Debian，root 运行）
# 用法：在项目根目录执行  sudo bash deploy/install.sh
# 密钥写在 /etc/dealbridge.env，不会进入代码仓库。
set -euo pipefail
APP_DIR=/opt/dealbridge
PORT="${PORT:-8080}"

command -v python3 >/dev/null || (apt-get update && apt-get install -y python3)
mkdir -p "$APP_DIR"
cp -r index.html css js server.py "$APP_DIR"/
[ -d research ] && cp -r research "$APP_DIR"/ || true

if [ ! -f /etc/dealbridge.env ]; then
  cat > /etc/dealbridge.env <<CONF
PORT=$PORT
DB_API_BASE=https://api.deepseek.com
DB_API_KEY=
# DB_ASR_BASE=https://api.siliconflow.cn/v1
# DB_ASR_KEY=
# 公开访问时建议设置口令，并禁止使用浏览器传来的 Key
# DB_ACCESS_CODE=
# DB_ALLOW_CLIENT_KEY=0
CONF
  chmod 600 /etc/dealbridge.env
  echo ">>> 请编辑 /etc/dealbridge.env 填入 DB_API_KEY，然后执行：systemctl restart dealbridge"
fi

cat > /etc/systemd/system/dealbridge.service <<UNIT
[Unit]
Description=DealBridge
After=network.target

[Service]
EnvironmentFile=/etc/dealbridge.env
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/python3 $APP_DIR/server.py
Restart=always
User=nobody
AmbientCapabilities=

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now dealbridge
systemctl restart dealbridge
command -v ufw >/dev/null && ufw allow "$PORT"/tcp || true
echo ">>> 已启动：http://$(hostname -I | awk '{print $1}'):$PORT"
