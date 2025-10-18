import { WebSocketServer, WebSocket } from "ws"
import { PrismaClient } from "@prisma/client"
import { sub, channelForRoom } from "./redis.js"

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
