---
title: 部署与自托管
desc: 把言外服务端放到一台自己的服务器上：启动方式、监听地址、前端静态托管、反向代理转发 WebSocket、数据备份和安全注意事项。
group: 开始
order: 40
---

这一页说明怎样把言外服务端长期跑在一台服务器上，供一个课题组或一次实验使用。服务端是单个 Node 进程，HTTP 和 WebSocket 共用一个端口，数据存在本地文件里，没有外部数据库，所以部署本身很简单；需要注意的主要是反向代理、数据备份和没有鉴权这三件事。

> [!warn] 当前状态
> Web 界面尚在开发，仓库里还没有 `web/` 目录，部署后只有 HTTP 和 WebSocket 接口可用。项目也还没有提供公开的线上服务器，想试用只能自己部署。

## 启动方式

生产环境用 `npm start` [[package.json:16]]，它实际执行的是 `tsx src/index.ts` [[server/package.json:8]]。和 `npm run dev` 的区别只是不带 `watch`，源码变化不会触发重启。

服务端没有编译步骤，由 `tsx` 在启动时直接运行 TypeScript。`tsx` 写在 `devDependencies` 里 [[server/package.json:19-25]]，所以安装依赖时**不能**跳过开发依赖：

```bash
npm install          # 不要用 npm install --omit=dev 或 NODE_ENV=production npm install
```

启动前在仓库根目录准备好 `.env`，至少填模型配置，部署时通常还要改下面几项（详见 [配置项](/start/config)）：

```bash
LLM_API_KEY=sk-...
HOST=127.0.0.1
PORT=8787
DATA_DIR=/var/lib/yanwai
SEED_DEMO=false
```

## 监听地址

服务端用 `HOST` 和 `PORT` 启动监听 [[server/src/index.ts:439]]，默认 `0.0.0.0:8787`，即所有网卡都可访问。放在反向代理后面时，建议设 `HOST=127.0.0.1`，只让代理能连上，外部流量必须经过代理。

WebSocket 挂在同一个 HTTP 服务器的 `/ws` 路径上 [[server/src/index.ts:380-381]]，不需要额外开端口。

## 前端静态托管

服务端启动时检查仓库根目录下有没有 `web/dist`。有的话，做两件事 [[server/src/index.ts:373-377]]：

```code server/src/index.ts:373-377
```

1. 把 `web/dist` 作为静态目录托管，JS、CSS、图片直接返回。
2. 其他所有不以 `api`、`audio`、`ws` 开头的 GET 请求都返回 `index.html`，让前端路由处理刷新和直接访问深层链接。

所以将来 Web 界面完成后，只要在 `web/` 下构建出 `dist`，前后端就由同一个进程、同一个端口提供，不需要单独的静态服务器，也没有跨域问题。目前这个目录不存在，这段逻辑不生效，访问根路径会得到 404。

> [!note] 回退规则是前缀匹配
> 正则 `^\/(?!api|audio|ws)` 只看路径开头，所以 `/apidocs`、`/wsguide` 这类以这几个词开头的前端路由也不会回退到 `index.html`。给前端起路由名时避开这几个前缀。

## 反向代理

对外提供服务时，一般在前面放 Nginx 或 Caddy 处理 HTTPS。有三点要配对：

1. **`/ws` 必须转发协议升级**。WebSocket 握手是一个带 `Upgrade: websocket` 头的 HTTP 请求，Nginx 默认不转发这两个逐跳头，不配就连不上。
2. **请求体上限**。普通 JSON 接口上限 2 MB [[server/src/index.ts:24]]，语音上传和转写接口上限 25 MB [[server/src/voice/index.ts:155]]、[[server/src/voice/index.ts:181]]。Nginx 默认只允许 1 MB，需要调大。
3. **空闲超时**。服务端每 30 秒对每条 WebSocket 发一次 ping [[server/src/index.ts:433-435]]，代理的读超时只要大于 30 秒，空闲连接就不会被掐断。

Nginx 示例：

```nginx
server {
    listen 443 ssl;
    server_name chat.example.edu;
    # ssl_certificate / ssl_certificate_key ...

    client_max_body_size 25m;

    location /ws {
        proxy_pass http://127.0.0.1:8787;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 120s;
    }

    location / {
        proxy_pass http://127.0.0.1:8787;
        proxy_set_header Host $host;
        proxy_read_timeout 120s;
    }
}
```

`proxy_read_timeout` 也影响普通接口：发送前检查是同步等模型返回的，模型超时默认 45 秒，失败还会重试一次 [[server/src/llm.ts:82-94]]，代理超时设得太短会先于服务端断开。

Caddy 的 `reverse_proxy` 默认就能转发 WebSocket 升级，一行 `reverse_proxy 127.0.0.1:8787` 即可。

页面通过 HTTPS 访问时，前端要用 `wss://` 连接 `/ws`，否则浏览器会拦截混合内容。

## 进程管理与停止

服务端只在收到 `SIGINT`（也就是 `Ctrl+C`）时会先把数据立即落盘再退出 [[server/src/index.ts:443-446]]，没有处理 `SIGTERM`。平时的写入是合并的：数据变化后最多延迟 300 毫秒落盘 [[server/src/store.ts:44-50]]。

systemd 和 Docker 停止进程时默认发 `SIGTERM`，最后不到 300 毫秒内的改动可能丢失。窗口很小，但做实验时建议把停止信号改成 `SIGINT`：

- systemd：在 service 文件里加 `KillSignal=SIGINT`。
- Docker：在 Dockerfile 里加 `STOPSIGNAL SIGINT`。

> [!warn] 只能单实例运行
> 数据库整体放在进程内存里 [[server/src/store.ts:22]]，在线连接表也在进程内存里 [[server/src/hub.ts:6]]。同时跑两个进程会各自持有一份数据、互相覆盖 `db.json`，推送也到不了另一个进程上的用户。不要做多实例或负载均衡。

## 数据备份

所有数据都在 `DATA_DIR` 下（默认仓库根目录的 `data/`）：

| 文件 | 内容 | 写入方式 |
|---|---|---|
| `db.json` | 用户、会话、消息、词典、私下提示 | 先写临时文件再改名，整体替换 [[server/src/store.ts:52-57]] |
| `events.jsonl` | 评估事件，实验分析的原始数据 | 逐行追加 [[server/src/store.ts:115]] |
| `audio/` | 原始录音和合成语音 | 每个文件写一次 |

`db.json` 是先写 `.tmp` 再原子改名的，任何时刻复制到的都是一个完整版本，运行中直接复制也安全。最简单的备份是定时把整个目录打包：

```bash
tar czf yanwai-$(date +%F-%H%M).tgz -C /var/lib yanwai
```

恢复时先停服，把备份解压回 `DATA_DIR`，再启动。

> [!tip] 评估事件单独留一份
> `POST /api/demo/reset` 会删除 `events.jsonl` [[server/src/index.ts:359]]。做实验期间，`events.jsonl` 是最不能丢的文件，建议在每轮实验结束后用 `GET /api/events` 导出一份单独保存。

## 安全

服务端没有任何登录和鉴权：HTTP 接口和 WebSocket 都由调用方自报 `userId`，详见 [HTTP 接口](/engineering/api)。部署到能被他人访问的地方时，至少做到下面几点：

- 设 `SEED_DEMO=false`，避免演示用户出现在正式数据里。
- 在反向代理上拦截 `/api/demo/reset`。它不需要任何参数，一个请求就会清空全部数据和评估事件。
- 在反向代理上限制 `/api/events` 的访问。它能导出全部评估事件，CSV 格式里是原始用户 ID。
- 只在受控范围内开放：内网、VPN，或者在代理上加一层 HTTP 基本认证。
- `.env` 里有模型 key，确认它的文件权限只对运行服务的用户可读。

## 许可

言外以 MIT 许可证开源 [[package.json:6]]，版权归 likangxian1007 [[LICENSE:1-3]]。你可以自由使用、修改、再分发，包括商用，只需在副本中保留版权声明和许可声明。软件按"原样"提供，不附带任何担保。

## 设计取舍

- **JSON 文件而不是数据库**。原型阶段数据量小，一个文件易于查看、备份和整体重置，部署也不需要额外服务 [[server/src/store.ts:1]]。代价是只能单实例、每次保存都重写整个文件，用户和消息多起来后需要换成 SQLite 或 Postgres。
- **不编译直接跑 TypeScript**。省掉构建步骤，部署就是 `npm install` 加 `npm start`；代价是启动略慢，运行环境里必须有 `tsx`。
- **前后端同进程**。将来前端构建产物由服务端直接托管，只需要一个端口、一条反向代理规则，WebSocket 和页面同源。
