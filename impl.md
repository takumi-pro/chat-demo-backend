# 概要

Hono（TypeScript）で**開発環境**に限定したチャット・デモの初期セットアップ手順です。読み取りは **WebSocket（`ws` ライブラリ）専用**、書き込みは **REST API** という役割分担を前提にします。

* 言語: TypeScript
* フレームワーク: Hono
* RDB: PostgreSQL（Prisma）
* 読み取り: WebSocket（`ws`）
* 書き込み: REST API（Hono）
* サーバ間同期: Redis Pub/Sub（`ioredis`）
* 実行環境: Docker（ローカル開発のみをカバー）

**アーキテクチャ（開発環境）**

* HTTP(API): `http://localhost:3000`（Hono）
* WS: `ws://localhost:3001`（独立した `ws` サーバ）

  * Cloud Run 統合は本手順では扱いません（開発環境に限定）。

---

## 0. 前提・インストール

* Node.js 20+（ローカルでビルドする場合）
* Docker / Docker Compose V2
* gcloud CLI（Cloud Run へデプロイする場合）

---

## 1. プロジェクト作成

```bash
mkdir hono-chat-demo && cd hono-chat-demo
npm init -y
npm pkg set type="module"
```

### 依存関係

```bash
# 本体
npm i hono ioredis @hono/node-server
npm i ws # wsはhono/wsの内部で使うケースに備えて

# DB（Prisma + PostgreSQL）
npm i @prisma/client
npm i -D prisma

# TypeScript/開発系
npm i -D typescript tsx @types/node nodemon

# ビルド
npm i -D rimraf
```

### TypeScript 設定

```bash
npx tsc --init --rootDir src --outDir dist --moduleResolution node --module es2022 --target es2022 --esModuleInterop --resolveJsonModule --strict
```

`tsconfig.json` の主要項目だけ確認：

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "node",
    "rootDir": "src",
    "outDir": "dist",
    "strict": true,
    "esModuleInterop": true,
    "resolveJsonModule": true
  },
  "include": ["src"]
}
```

### npm scripts

```json
{
  "scripts": {
    "dev": "nodemon -e ts --watch src --exec tsx src/server.ts",
    "build": "rimraf dist && tsc",
    "start": "node dist/server.js",
    "prisma:generate": "prisma generate",
    "prisma:push": "prisma db push",
    "prisma:migrate": "prisma migrate dev --name init",
    "prisma:seed": "tsx prisma/seed.ts"
  }
}
```

---

## 2. Docker / Compose

### `.dockerignore`

```
node_modules
npm-debug.log
Dockerfile
.git
.dist
.env
.prisma
```

### `Dockerfile`

```Dockerfile
# ---- build stage ----
FROM node:20-slim AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY prisma ./prisma
COPY src ./src
RUN npm run prisma:generate && npm run build

# ---- runtime stage ----
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
# REST は 3000、WS は 3001 を使用
ENV PORT=3000 WS_PORT=3001
CMD ["node", "dist/server.js"]
```

### `docker-compose.yml`

```yaml
services:
  app:
    build: .
    container_name: chat-app
    ports:
      - "3000:3000"   # REST (Hono)
      - "3001:3001"   # WebSocket (ws)
    environment:
      - PORT=3000
      - WS_PORT=3001
      - DATABASE_URL=postgresql://postgres:postgres@db:5432/app?schema=public
      - REDIS_URL=redis://redis:6379/0
    depends_on:
      - db
      - redis

  db:
    image: postgres:16
    container_name: chat-db
    ports:
      - "5432:5432"
    environment:
      - POSTGRES_USER=postgres
      - POSTGRES_PASSWORD=postgres
      - POSTGRES_DB=app
    volumes:
      - db-data:/var/lib/postgresql/data

  redis:
    image: redis:7
    container_name: chat-redis
    ports:
      - "6379:6379"
    command: ["redis-server", "--appendonly", "no"]

volumes:
  db-data:
```

### `.env`（ローカル用・任意）

```
PORT=3000
WS_PORT=3001
DATABASE_URL=postgresql://postgres:postgres@db:5432/app?schema=public
REDIS_URL=redis://redis:6379/0
```

> **Note:** Compose の `environment` と二重定義にしないよう、どちらかに寄せてOK。```

### `.env`（ローカル用・任意）

```
PORT=3000
DATABASE_URL=postgresql://postgres:postgres@db:5432/app?schema=public
REDIS_URL=redis://redis:6379/0
```

> **Note:** Compose の `environment` と二重定義にしないよう、どちらかに寄せてOK。

---

## 3. Prisma（DBスキーマ）

### `prisma/schema.prisma`

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id        String   @id @default(cuid())
  name      String
  createdAt DateTime @default(now())
  messages  Message[]
  members   RoomMember[]
}

model Room {
  id        String       @id @default(cuid())
  name      String
  createdAt DateTime     @default(now())
  messages  Message[]
  members   RoomMember[]
}

model RoomMember {
  id        String   @id @default(cuid())
  roomId    String
  userId    String
  role      String   @default("member")
  createdAt DateTime @default(now())

  room Room @relation(fields: [roomId], references: [id])
  user User @relation(fields: [userId], references: [id])

  @@unique([roomId, userId])
}

model Message {
  id        String   @id @default(cuid())
  roomId    String
  userId    String
  body      String
  createdAt DateTime @default(now())

  room Room @relation(fields: [roomId], references: [id])
  user User @relation(fields: [userId], references: [id])

  @@index([roomId, createdAt])
}
```

### 初期化

```bash
# コンテナ起動
docker compose up -d --build

# Prisma Client 生成 & 反映
docker compose exec app npx prisma generate
docker compose exec app npx prisma db push
```

（任意）初期データ `prisma/seed.ts`

```ts
import { PrismaClient } from "@prisma/client"
const prisma = new PrismaClient()

async function main() {
  const alice = await prisma.user.upsert({
    where: { id: "alice" },
    update: {},
    create: { id: "alice", name: "Alice" },
  })
  const room = await prisma.room.create({ data: { name: "general" } })
  await prisma.roomMember.create({ data: { roomId: room.id, userId: alice.id, role: "owner" } })
  console.log({ alice, room })
}

main().finally(() => prisma.$disconnect())
```

```bash
docker compose exec app npm run prisma:seed
```

---

## 4. アプリ実装（Hono = REST 書き込み／ws = 読み取り）

### ディレクトリ

```
src/
  server.ts         # Hono(REST) + WS サーバ起動
  ws-server.ts      # ws ライブラリのサーバ実装（購読・配信）
  redis.ts
  routes/
    rooms.ts
    messages.ts     # POST /messages （DB保存 + Redis publish）
```

### `src/redis.ts`

```ts
import Redis from "ioredis"

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379/0"

export const pub = new Redis(REDIS_URL)
export const sub = new Redis(REDIS_URL)

export const channelForRoom = (roomId: string) => `room:${roomId}`
```

### `src/ws-server.ts`（読み取り専用 WebSocket）

```ts
import { WebSocketServer, WebSocket } from "ws"
import { PrismaClient } from "@prisma/client"
import { sub, channelForRoom } from "./redis"

const prisma = new PrismaClient()

export function startWsServer(port: number) {
  const wss = new WebSocketServer({ port })
  console.log(`[ws] listening on :${port}`)

  // roomId ごとの接続管理
  const roomSockets = new Map<string, Set<WebSocket>>()

  // Redis -> WS 配信
  sub.on("message", (channel, message) => {
    const [, roomId] = channel.split(":")
    const set = roomSockets.get(roomId)
    if (!set) return
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) ws.send(message)
    }
  })

  wss.on("connection", async (ws, req) => {
    const url = new URL(req.url || "", `http://${req.headers.host}`)
    const roomId = url.searchParams.get("roomId") || ""
    const userId = url.searchParams.get("userId") || ""
    if (!roomId || !userId) {
      ws.close(1008, "roomId and userId required")
      return
    }

    // Redis 購読を部屋単位で開始
    const ch = channelForRoom(roomId)
    sub.subscribe(ch)

    // 部屋の接続集合に追加
    if (!roomSockets.has(roomId)) roomSockets.set(roomId, new Set())
    roomSockets.get(roomId)!.add(ws)

    // バックフィル（直近100件など）
    const history = await prisma.message.findMany({
      where: { roomId },
      orderBy: { createdAt: "asc" },
      take: 100,
      include: { user: true },
    })
    ws.send(JSON.stringify({ type: "init", payload: history }))

    ws.on("close", () => {
      roomSockets.get(roomId)?.delete(ws)
      if (roomSockets.get(roomId)?.size === 0) {
        // 誰もいなければ購読解除（任意）
        sub.unsubscribe(ch)
        roomSockets.delete(roomId)
      }
    })

    // 読み取り専用のため message は受け付けない
    ws.on("message", () => {
      ws.send(JSON.stringify({ type: "error", message: "read-only websocket" }))
    })
  })
}
```

### `src/routes/messages.ts`（REST 書き込み）

```ts
import { Hono } from "hono"
import { PrismaClient } from "@prisma/client"
import { pub, channelForRoom } from "../redis"

const prisma = new PrismaClient()
export const messages = new Hono()

// POST /messages
// body: { roomId, userId, body }
messages.post("/", async (c) => {
  const { roomId, userId, body } = await c.req.json<{
    roomId: string; userId: string; body: string
  }>()
  if (!roomId || !userId || !body) return c.text("invalid payload", 400)

  const msg = await prisma.message.create({
    data: { roomId, userId, body },
    include: { user: true },
  })

  // Redis に publish（WS 側が受けて配信）
  await pub.publish(channelForRoom(roomId), JSON.stringify({
    type: "message",
    payload: {
      id: msg.id,
      roomId: msg.roomId,
      userId: msg.userId,
      userName: msg.user.name,
      body: msg.body,
      createdAt: msg.createdAt,
    },
  }))

  return c.json({ ok: true, id: msg.id })
})
```

### `src/server.ts`（Hono 起動 + ws サーバ起動）

```ts
import { Hono } from "hono"
import { cors } from "hono/cors"
import { logger } from "hono/logger"
import { serve } from "@hono/node-server"
import { rooms } from "./routes/rooms"
import { messages } from "./routes/messages"
import { startWsServer } from "./ws-server"

const app = new Hono()
  .use(cors())
  .use(logger())

app.get("/healthz", (c) => c.text("ok"))
app.route("/rooms", rooms)
app.route("/messages", messages)

const port = Number(process.env.PORT) || 3000
const wsPort = Number(process.env.WS_PORT) || 3001

console.log(`[http] listening on :${port}`)
serve({ fetch: app.fetch, port })

// 別ポートで ws 起動（開発環境簡易構成）
startWsServer(wsPort)
```

---

## 5. 起動・動作確認（ローカル）

```bash
# ビルド & 起動
docker compose up -d --build

# Prisma 反映（未実施なら）
docker compose exec app npx prisma db push

# ヘルスチェック
curl http://localhost:3000/healthz   # => ok
```

### 書き込み（REST）

```bash
# ルーム生成
aROOM=$(curl -s -X POST http://localhost:3000/rooms -H 'content-type: application/json' -d '{"name":"general"}' | jq -r .id)

# メッセージ投稿（REST）
curl -X POST http://localhost:3000/messages \
  -H 'content-type: application/json' \
  -d '{"roomId":"'"$aROOM"'","userId":"alice","body":"hello from REST"}'
```

### 読み取り（WebSocket = `ws`）

```bash
npm i -g wscat
wscat -c "ws://localhost:3001/?roomId=$aROOM&userId=bob"
# 接続すると、まず init（履歴100件）が届く
# その後、REST から投稿すると type: "message" が push される
```

---

## 6. Cloud Run デプロイ

### コンテナビルド & プッシュ（Artifact Registry 例）

```bash
gcloud auth login
PROJECT_ID="your-gcp-project"
REGION="asia-northeast1"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/chat-demo/chat-demo:latest"

gcloud artifacts repositories create chat-demo \
  --repository-format=docker \
  --location=${REGION} \
  --description="chat demo repo"

gcloud builds submit --tag "$IMAGE"
```

### デプロイ

**本番では Cloud SQL / Memorystore を使うのがベスト**ですが、デモでは下記のように外部接続のURLを使います（VPC コネクタ設定等は実環境に合わせて）。

```bash
gcloud run deploy chat-demo \
  --image "$IMAGE" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  --port 3000 \
  --set-env-vars PORT=3000,DATABASE_URL="<CloudSQLの接続文字列>",REDIS_URL="redis://<memorystore-ip>:6379/0"
```

> **Cloud SQL**: Cloud SQL Auth Proxy or Private IP + VPC Connector で接続。<br>
> **Redis (Memorystore)**: Private IP + VPC Connector を推奨。

デプロイ後、`/healthz` で応答を確認します。

---

## 7. よくあるハマりどころ

* **WS Upgrade**: Cloud RunはHTTP/1のUpgradeに対応。`@hono/node-server` の `serve` を使うと簡単。`hono/ws` を使う場合はバージョン互換に注意。
* **Prismaの接続プール**: Cloud Runの同時起動/スケールで接続過多になりやすい。`pool_max=5` など接続数制御（Cloud SQLならpgbouncer or Prisma Data Proxy検討）。
* **Redisクライアント**: Pub/Subで**sub用とpub用に別コネクション**を使う（`ioredis`は分けるのが定石）。
* **時刻**: DBはUTC、クライアントでJST表示を推奨。
* **CORS**: フロント別Originなら `hono/cors` で許可（オリジン限定推奨）。

---

## 8. 次の拡張

* 認証（JWT or セッション）→ `/ws` クエリではなく、`Authorization` ヘッダ検証へ。
* ルーム権限（owner/member）での入室制御。
* 既読・既視機能（メッセージID基準で既読ポインタを保持）。
* メッセージ検索のためのインデックス最適化、アーカイブ分割。
* Observability（OpenTelemetry + Cloud Logging/Trace）。

---

## 9. 最小フロント（任意）

簡易テスト用の静的HTML：

```html
<!doctype html>
<meta charset="utf-8" />
<input id="msg" placeholder="message" />
<button id="send">Send</button>
<pre id="log"></pre>
<script>
const roomId = new URLSearchParams(location.search).get('roomId')
const userId = new URLSearchParams(location.search).get('userId') || 'alice'
const ws = new WebSocket(`ws://${location.host}/ws?roomId=${roomId}&userId=${userId}`)
const log = (v)=>document.getElementById('log').textContent += `\n${v}`
ws.onmessage = (e)=>log('recv: '+e.data)
document.getElementById('send').onclick = ()=>{
  const v = document.getElementById('msg').value
  ws.send(v)
}
</script>
```

---

これで、**Dockerローカル → Cloud Run**まで一気通貫で動かせる最小セットアップが整います。必要に応じて、PrismaのマイグレーションやCloud SQL/ Memorystoreへの接続方式を本番構成に合わせて強化してください。
