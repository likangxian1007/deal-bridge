#!/usr/bin/env bash
# 言外 Subtext：一台全新 Ubuntu/Debian 服务器上的首次安装（只需跑一次，root 身份）。
#   curl -fsSL https://raw.githubusercontent.com/likangxian1007/deal-bridge/main/deploy/setup.sh | sudo bash
# 可选环境变量：
#   DOMAIN=chat.example.com   不给就用 <公网IP>.sslip.io（免费域名，自动 HTTPS）
#   BRANCH=main
#   LLM_API_KEY=sk-...        不给就在终端里问；也可以之后手动写进 /srv/yanwai/app/.env
# 之后每次更新：sudo yanwai-update
set -euo pipefail

BASE=/srv/yanwai
APP=$BASE/app
REPO=${REPO:-https://github.com/likangxian1007/deal-bridge.git}
BRANCH=${BRANCH:-main}

echo "==> 安装 Node.js、Caddy、git"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq nodejs npm caddy git curl >/dev/null
node -v

echo "==> 创建运行用户和目录"
id yanwai >/dev/null 2>&1 || useradd --system --home-dir $BASE --shell /usr/sbin/nologin yanwai
mkdir -p $BASE/data
chown yanwai:yanwai $BASE/data

if [ ! -d $APP/.git ]; then
  echo "==> 克隆仓库"
  git clone --quiet --branch "$BRANCH" "$REPO" $APP
fi

if [ ! -f $BASE/deploy.conf ]; then
  if [ -z "${DOMAIN:-}" ]; then
    IP=$(curl -fsS4 https://api.ipify.org || hostname -I | awk '{print $1}')
    DOMAIN="${IP//./-}.sslip.io"
  fi
  echo "DOMAIN=$DOMAIN" > $BASE/deploy.conf
fi
# shellcheck disable=SC1091
. $BASE/deploy.conf
echo "域名：$DOMAIN（应用在 app.$DOMAIN）"

if [ ! -f $APP/.env ]; then
  echo "==> 写入 .env"
  if [ -z "${LLM_API_KEY:-}" ] && [ -t 0 ]; then read -rsp "DeepSeek / OpenAI 兼容 API key：" LLM_API_KEY; echo; fi
  {
    echo "LLM_BASE_URL=https://api.deepseek.com"
    echo "LLM_API_KEY=${LLM_API_KEY:-}"
    echo "LLM_MODEL=deepseek-chat"
    echo "LLM_REASONING_FLAVOR=deepseek"
    echo "RENDER_EFFORT=low"
    echo "SEED_DEMO=true"
    echo "HOST=127.0.0.1"
    echo "PORT=8787"
    echo "DATA_DIR=$BASE/data"
  } > $APP/.env
  chmod 640 $APP/.env
fi

echo "==> 放行 80/443（仅在 ufw 开启时）"
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
fi

ln -sf $APP/deploy/update.sh /usr/local/bin/yanwai-update
chmod +x $APP/deploy/update.sh

echo "==> 首次构建并启动"
exec $APP/deploy/update.sh "$BRANCH"
