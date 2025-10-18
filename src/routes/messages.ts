import { Hono } from "hono"
import { PrismaClient } from "@prisma/client"
import { pub, channelForRoom } from "../redis.js"

const prisma = new PrismaClient()
export const messages = new Hono()

// POST /messages
// body: { roomId, userId, body }
messages.post("/", async (c) => {
  try {
    const { roomId, userId, body } = await c.req.json<{
      roomId: string
      userId: string
      body: string
    }>()
    if (!roomId || !userId || !body) return c.text("invalid payload", 400)

    // Ensure user exists (create if not)
    await prisma.user.upsert({
      where: { id: userId },
      update: {},
      create: { id: userId, name: userId },
    })

    const msg = await prisma.message.create({
      data: { roomId, userId, body },
      include: { user: true },
    })

    // Redis に publish（WS 側が受けて配信）
    await pub.publish(
      channelForRoom(roomId),
      JSON.stringify({
        type: "message",
        payload: {
          id: msg.id,
          roomId: msg.roomId,
          userId: msg.userId,
          userName: msg.user.name,
          body: msg.body,
          createdAt: msg.createdAt,
        },
      })
    )

    return c.json({ ok: true, id: msg.id })
  } catch (error) {
    console.error("Error posting message:", error)
    return c.text("Failed to post message", 500)
  }
})

// GET /messages?roomId=xxx - 特定ルームのメッセージ履歴を取得
messages.get("/", async (c) => {
  const roomId = c.req.query("roomId")
  if (!roomId) return c.text("roomId required", 400)

  const messageList = await prisma.message.findMany({
    where: { roomId },
    include: { user: true },
    orderBy: { createdAt: "asc" },
    take: 100,
  })

  return c.json(messageList)
})
