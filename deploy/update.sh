#!/usr/bin/env bash
# 言外 Subtext：把服务器更新到 GitHub 上的最新 main（或指定分支）。
#   sudo yanwai-update            # 部署 main
#   sudo yanwai-update some-branch
# 做的事：拉代码 → 装依赖 → 构建 Web 界面 / 文档站 → 更新落地页 → 重启后端 → 健康检查。
# .env 和 data/ 不在 git 里，更新不会碰它们。
set -euo pipefail

main() {

BASE=/srv/yanwai
APP=$BASE/app
SITE=$BASE/site
DATA=$BASE/data
BRANCH=${1:-main}
# shellcheck disable=SC1091
[ -f $BASE/deploy.conf ] && . $BASE/deploy.conf
DOMAIN=${DOMAIN:?deploy.conf 里要有 DOMAIN=...}
# DOMAIN 可以是多个地址（空格分隔），第一个是主地址
read -ra ADDRS <<< "$DOMAIN"
PRIMARY=${ADDRS[0]}

log() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

cd $APP
if [ "${SKIP_FETCH:-}" != 1 ]; then
  log "拉取 $BRANCH"
  git fetch --quiet origin "$BRANCH"
  git checkout --quiet --force -B "$BRANCH" "origin/$BRANCH"
  git reset --quiet --hard "origin/$BRANCH"
  # 用刚拉下来的新版本脚本跑剩下的步骤
  SKIP_FETCH=1 exec bash "$APP/deploy/update.sh" "$BRANCH"
fi
echo "当前版本：$(git log -1 --format='%h %s')"

log "安装依赖"
npm ci --no-audit --no-fund --loglevel=error

if [ -f web/package.json ]; then
  log "构建 Web 界面"
  if grep -q '"web"' package.json; then npm run build -w web; else (cd web && npm ci --no-audit --no-fund --loglevel=error && npm run build); fi
fi

if [ -f landing/docs/_src/build.mjs ]; then
  log "构建文档站"
  node landing/docs/_src/build.mjs
fi

log "更新落地页"
STAGE=$(mktemp -d)
if [ -f landing/package.json ] && grep -q '"build"' landing/package.json; then
  (cd landing && npm ci --no-audit --no-fund --loglevel=error && npm run build)
  cp -a landing/dist/. "$STAGE/"
  [ -d landing/docs ] && [ ! -d "$STAGE/docs" ] && cp -a landing/docs "$STAGE/docs"
elif [ -d landing ]; then
  cp -a landing/. "$STAGE/"
fi
rm -rf "$STAGE/docs/_src" "$STAGE/node_modules"
if [ ! -f "$STAGE/index.html" ]; then
  sed "s/__DOMAIN__/$PRIMARY/g" deploy/placeholder.html > "$STAGE/index.html"
fi
sed "s/__DOMAIN__/$PRIMARY/g" deploy/app-pending.html > "$STAGE/app-pending.html"
  chmod -R a+rX "$STAGE"
rm -rf "$SITE.old"; [ -d "$SITE" ] && mv "$SITE" "$SITE.old"; mv "$STAGE" "$SITE"; rm -rf "$SITE.old"

log "更新服务配置"
install -m 644 deploy/yanwai.service /etc/systemd/system/yanwai.service
{
  cat deploy/Caddyfile
  for a in "${ADDRS[@]}"; do
    if [[ $a =~ ^[0-9]+(\.[0-9]+){3}$ ]]; then tls=ip; else tls=domain; fi
    printf '%s {\n\timport tls_%s\n\timport yanwai_site\n}\n\n' "$a" "$tls"
  done
} > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || { echo "Caddyfile 校验失败"; caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile; exit 1; }
systemctl daemon-reload
systemctl enable --quiet yanwai caddy
mkdir -p $DATA && chown -R yanwai:yanwai $DATA
chown root:yanwai $APP/.env && chmod 640 $APP/.env

log "重启"
systemctl restart yanwai
systemctl reload caddy

log "健康检查"
for i in $(seq 1 30); do
  if out=$(curl -fsS http://127.0.0.1:8787/api/health 2>/dev/null); then
    echo "后端：$out"
    echo
    echo "落地页：  https://$PRIMARY/"
    echo "文档：    https://$PRIMARY/docs/"
    echo "聊天应用：https://$PRIMARY/app/"
    exit 0
  fi
  sleep 1
done
echo "后端 30 秒内没有起来，最近日志："
journalctl -u yanwai -n 40 --no-pager
exit 1

}

main "$@"
exit
