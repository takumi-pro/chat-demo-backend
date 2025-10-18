import { PrismaClient } from "@prisma/client"
const prisma = new PrismaClient()

async function main() {
  // Create users
  const alice = await prisma.user.upsert({
    where: { id: "alice" },
    update: {},
    create: { id: "alice", name: "Alice" },
  })

  const bob = await prisma.user.upsert({
    where: { id: "bob" },
    update: {},
    create: { id: "bob", name: "Bob" },
  })

  // Create room
  const room = await prisma.room.upsert({
    where: { id: "general" },
    update: {},
    create: { id: "general", name: "General" },
  })

  // Create room members
  await prisma.roomMember.upsert({
    where: { roomId_userId: { roomId: room.id, userId: alice.id } },
    update: {},
    create: { roomId: room.id, userId: alice.id, role: "owner" },
  })

  await prisma.roomMember.upsert({
    where: { roomId_userId: { roomId: room.id, userId: bob.id } },
    update: {},
    create: { roomId: room.id, userId: bob.id, role: "member" },
  })

  console.log("Seeded:", { alice, bob, room })
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
