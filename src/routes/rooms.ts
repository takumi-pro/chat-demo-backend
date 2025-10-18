import { Hono } from "hono"
import { PrismaClient } from "@prisma/client"

const prisma = new PrismaClient()
export const rooms = new Hono()

// GET /rooms - ルーム一覧を取得
rooms.get("/", async (c) => {
  const roomList = await prisma.room.findMany({
    include: {
      members: {
        include: {
          user: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  })
  return c.json(roomList)
})

// POST /rooms - 新規ルームを作成
// body: { name, userId }
rooms.post("/", async (c) => {
  const { name, userId } = await c.req.json<{ name: string; userId?: string }>()
  if (!name) return c.text("name required", 400)

  const room = await prisma.room.create({
    data: { name },
  })

  // 作成者をownerとして追加
  if (userId) {
    await prisma.roomMember.create({
      data: {
        roomId: room.id,
        userId,
        role: "owner",
      },
    })
  }

  return c.json({ ok: true, id: room.id, name: room.name })
})

// GET /rooms/:id - 特定ルームの詳細を取得
rooms.get("/:id", async (c) => {
  const id = c.req.param("id")
  const room = await prisma.room.findUnique({
    where: { id },
    include: {
      members: {
        include: {
          user: true,
        },
      },
    },
  })

  if (!room) return c.text("room not found", 404)
  return c.json(room)
})

// POST /rooms/:id/members - ルームにメンバーを追加
// body: { userId }
rooms.post("/:id/members", async (c) => {
  const roomId = c.req.param("id")
  const { userId } = await c.req.json<{ userId: string }>()
  if (!userId) return c.text("userId required", 400)

  // ルーム存在チェック
  const room = await prisma.room.findUnique({ where: { id: roomId } })
  if (!room) return c.text("room not found", 404)

  // メンバー追加
  const member = await prisma.roomMember.create({
    data: {
      roomId,
      userId,
      role: "member",
    },
  })

  return c.json({ ok: true, memberId: member.id })
})
