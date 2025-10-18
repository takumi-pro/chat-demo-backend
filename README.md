# Hono WebSocket Chat Demo

Honoフレームワークを使用したWebSocketチャットアプリケーションのバックエンドです。

※追記
- claude codeによるデモアプリケーションです
- ほとんどのコードをclaude codeが生成しています

## 技術スタック

- **言語**: TypeScript
- **フレームワーク**: Hono
- **データベース**: PostgreSQL (Prisma ORM)
- **リアルタイム通信**: WebSocket (`ws` ライブラリ)
- **サーバー間同期**: Redis Pub/Sub (`ioredis`)
- **実行環境**: Docker / Docker Compose

## アーキテクチャ

- **REST API (ポート 3000)**: Honoによる書き込み専用API
- **WebSocket (ポート 3001)**: `ws` ライブラリによる読み取り専用接続
- **同期**: Redis Pub/Subで複数サーバー間のメッセージ配信
- **永続化**: PostgreSQL + Prismaでメッセージ保存

## セットアップ

### 必要な環境

- Docker / Docker Compose V2
- Node.js 20+ (ローカル開発の場合)

### 1. 依存関係のインストール (ローカル開発の場合)

```bash
npm install
```

### 2. Dockerコンテナの起動

```bash
docker compose up -d --build
```

### 3. データベースのセットアップ

```bash
# Prisma Clientの生成とデータベースへの反映
docker compose exec app npx prisma generate
docker compose exec app npx prisma db push

# 初期データの投入 (任意)
docker compose exec app npm run prisma:seed
```

### 4. 動作確認

```bash
# ヘルスチェック
curl http://localhost:3000/healthz
# => ok
```

## API仕様

### REST API (ポート 3000)

#### ヘルスチェック
- `GET /healthz` - サーバーの状態確認

#### ルーム管理
- `GET /rooms` - ルーム一覧を取得
- `POST /rooms` - 新規ルームを作成
  - Body: `{ "name": "ルーム名", "userId": "作成者ID" }`
- `GET /rooms/:id` - 特定ルームの詳細を取得
- `POST /rooms/:id/members` - ルームにメンバーを追加
  - Body: `{ "userId": "ユーザーID" }`

#### メッセージ
- `POST /messages` - メッセージを投稿
  - Body: `{ "roomId": "ルームID", "userId": "ユーザーID", "body": "メッセージ本文" }`
- `GET /messages?roomId=xxx` - 特定ルームのメッセージ履歴を取得 (最大100件)

### WebSocket (ポート 3001)

#### 接続
```
ws://localhost:3001/?roomId={ルームID}&userId={ユーザーID}
```

#### 受信メッセージ形式

**初期接続時 (履歴の取得)**
```json
{
  "type": "init",
  "payload": [
    {
      "id": "メッセージID",
      "roomId": "ルームID",
      "userId": "ユーザーID",
      "body": "メッセージ本文",
      "createdAt": "2025-01-01T00:00:00.000Z",
      "user": {
        "id": "ユーザーID",
        "name": "ユーザー名"
      }
    }
  ]
}
```

**新規メッセージ受信時**
```json
{
  "type": "message",
  "payload": {
    "id": "メッセージID",
    "roomId": "ルームID",
    "userId": "ユーザーID",
    "userName": "ユーザー名",
    "body": "メッセージ本文",
    "createdAt": "2025-01-01T00:00:00.000Z"
  }
}
```

**注意**: WebSocketは読み取り専用です。メッセージの送信には REST API (`POST /messages`) を使用してください。

## 使用例

### 1. ルームの作成

```bash
curl -X POST http://localhost:3000/rooms \
  -H 'Content-Type: application/json' \
  -d '{"name":"general","userId":"alice"}'
# => {"ok":true,"id":"clxxx...","name":"general"}
```

### 2. メッセージの投稿

```bash
ROOM_ID="clxxx..."
curl -X POST http://localhost:3000/messages \
  -H 'Content-Type: application/json' \
  -d "{\"roomId\":\"$ROOM_ID\",\"userId\":\"alice\",\"body\":\"Hello, World!\"}"
# => {"ok":true,"id":"clyyy..."}
```

### 3. WebSocket接続 (wscatを使用)

```bash
# wscatのインストール
npm i -g wscat

# 接続
wscat -c "ws://localhost:3001/?roomId=$ROOM_ID&userId=bob"
# 接続後、まず履歴(init)が送信されます
# その後、他のクライアントからメッセージが投稿されるとリアルタイムで受信します
```

## ローカル開発

### 開発サーバーの起動

```bash
npm run dev
```

### ビルド

```bash
npm run build
```

### 本番モード起動

```bash
npm start
```

## データベース操作

### Prisma Studio (GUI)

```bash
npx prisma studio
# http://localhost:5555 でGUIが開きます
```

### マイグレーション

```bash
npm run prisma:migrate
```

### スキーマの同期 (開発用)

```bash
npm run prisma:push
```

## トラブルシューティング

### ポートが既に使用されている場合

`.env` ファイルで `PORT` と `WS_PORT` を変更してください。

### データベース接続エラー

1. PostgreSQLコンテナが起動しているか確認: `docker compose ps`
2. データベースURLが正しいか確認: `.env` の `DATABASE_URL`
3. Prisma Clientを再生成: `npx prisma generate`

### Redisへの接続エラー

Redisコンテナが起動しているか確認してください:
```bash
docker compose ps redis
```

## プロジェクト構成

```
.
├── src/
│   ├── server.ts           # メインサーバー (Hono + WebSocket起動)
│   ├── ws-server.ts        # WebSocketサーバー実装
│   ├── redis.ts            # Redis Pub/Sub クライアント
│   └── routes/
│       ├── rooms.ts        # ルーム管理API
│       └── messages.ts     # メッセージ投稿API
├── prisma/
│   ├── schema.prisma       # データベーススキーマ
│   └── seed.ts             # 初期データ投入スクリプト
├── docker-compose.yml      # Docker構成
├── Dockerfile              # アプリケーションコンテナ
├── package.json
└── tsconfig.json
```

## ライセンス

ISC
