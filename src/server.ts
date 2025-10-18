import { Hono } from "hono"
import { cors } from "hono/cors"
import { logger } from "hono/logger"
import { serve } from "@hono/node-server"
import { rooms } from "./routes/rooms.js"
import { messages } from "./routes/messages.js"
import { startWsServer } from "./ws-server.js"

const app = new Hono().use(cors()).use(logger())

app.get("/healthz", (c) => c.text("ok"))
app.route("/rooms", rooms)
app.route("/messages", messages)

const port = Number(process.env.PORT) || 3000
const wsPort = Number(process.env.WS_PORT) || 3001

console.log(`[http] listening on :${port}`)
serve({ fetch: app.fetch, port })

// 別ポートで ws 起動（開発環境簡易構成）
startWsServer(wsPort)
