# 部署

一台 Linux 服务器（Ubuntu / Debian，2 核 2 GB 起）即可跑起：落地页 + 站内文档、聊天后端和 Web 界面。语音 sidecar（`voice-service/`）需要 GPU，不在这里部署；没有它时前端自动退回浏览器自带的语音识别和合成。

```
浏览器 ──HTTPS──► Caddy（自动申请 Let's Encrypt 证书）
                   ├─ /  /docs/                    → /srv/yanwai/site   落地页 + 文档站（静态）
                   └─ /app/ /api /ws /audio /join  → 127.0.0.1:8787     Node 后端：聊天界面和接口
                                         systemd 服务 yanwai，以 yanwai 用户运行
```

| 路径 | 内容 |
|---|---|
| `/srv/yanwai/app` | 仓库检出（只读部署，不在服务器上改代码） |
| `/srv/yanwai/app/.env` | 模型 key 等配置，不进 git |
| `/srv/yanwai/data` | 聊天数据、录音、评估事件（`DATA_DIR`），更新不会动它 |
| `/srv/yanwai/site` | 落地页和文档站的构建产物 |
| `/srv/yanwai/deploy.conf` | `DOMAIN="..."`（一个或多个地址，空格分隔，域名或公网 IP；第一个是主地址） |

## 首次安装

仓库是私有的，服务器用一把只读 deploy key 拉代码（仓库 Settings → Deploy keys 里能看到）：

```bash
ssh-keygen -t ed25519 -N "" -f /root/.ssh/yanwai_deploy   # 公钥加到仓库 Deploy keys（只读）
printf 'Host github-yanwai\n  HostName github.com\n  User git\n  IdentityFile /root/.ssh/yanwai_deploy\n  IdentitiesOnly yes\n' >> /root/.ssh/config
git clone git@github-yanwai:likangxian1007/deal-bridge.git /srv/yanwai/app
REPO=git@github-yanwai:likangxian1007/deal-bridge.git bash /srv/yanwai/app/deploy/setup.sh
```

仓库公开后也可以一条命令：`curl -fsSL https://raw.githubusercontent.com/likangxian1007/deal-bridge/main/deploy/setup.sh | sudo bash`。

一个地址提供全部内容：`https://<地址>/` 落地页，`/docs/` 文档，`/app/` 聊天应用。不设 `DOMAIN` 时直接用服务器公网 IP：Caddy 向 Let's Encrypt 申请 IP 证书（短期证书，自动续期），所以纯 IP 也是 HTTPS，麦克风能用。加域名：把域名解析到服务器（Cloudflare 上用灰云、仅 DNS，让 Caddy 自己签证书），在 `/srv/yanwai/deploy.conf` 写 `DOMAIN="chat.example.com 203.0.113.5"`（域名和 IP 都能访问），再跑一次 `sudo yanwai-update`。Web 界面还没构建出来时，`/app/` 显示一个说明页。

## 更新

```bash
sudo yanwai-update          # 部署 GitHub 上最新的 main
sudo yanwai-update feat/x   # 临时部署某个分支
```

脚本依次：拉代码 → `npm ci` → 构建 `web/`（有的话）→ 构建文档站 → 更新落地页 → 更新 systemd / Caddy 配置 → 重启后端 → 健康检查。失败时打印最近日志并以非零退出。

## 常用命令

```bash
systemctl status yanwai            # 后端状态
journalctl -u yanwai -f            # 后端日志
journalctl -u caddy -f             # 反代 / 证书日志
sudo -u yanwai rm /srv/yanwai/data/db.json && systemctl restart yanwai   # 重置演示数据
```
