import Redis from "ioredis"

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379/0"

export const pub = new Redis(REDIS_URL)
export const sub = new Redis(REDIS_URL)

export const channelForRoom = (roomId: string) => `room:${roomId}`
