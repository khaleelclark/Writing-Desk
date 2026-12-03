import { createHash, randomBytes } from 'node:crypto'
import { and, asc, eq, gt } from 'drizzle-orm'
import { cookies } from 'next/headers'
import type { DemoUser, SessionResponse } from '../contracts'
import { database } from './db'
import { ApiError } from './http'
import { demoUsers, sessions } from './schema'

const cookieName = 'writing_desk_session'
const lifetimeSeconds = 7 * 24 * 60 * 60
const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
} as const

function hashToken(token: string | undefined) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return undefined
  return createHash('sha256').update(token).digest('hex')
}

async function currentUser(): Promise<DemoUser | null> {
  const hash = hashToken((await cookies()).get(cookieName)?.value)
  if (!hash) return null
  const [user] = await database()
    .select({ id: demoUsers.id, name: demoUsers.name })
    .from(sessions)
    .innerJoin(demoUsers, eq(sessions.userId, demoUsers.id))
    .where(and(eq(sessions.tokenHash, hash), gt(sessions.expiresAt, new Date())))
  return user ?? null
}

export async function requireUser(): Promise<DemoUser> {
  const user = await currentUser()
  if (!user) throw new ApiError(401, 'Sign in to continue.')
  return user
}

async function listDemoUsers() {
  return database().select().from(demoUsers).orderBy(asc(demoUsers.name), asc(demoUsers.id))
}

export async function getSession(): Promise<SessionResponse> {
  const [user, choices] = await Promise.all([currentUser(), listDemoUsers()])
  return { user, demoUsers: choices }
}

export async function signIn(userId: string): Promise<SessionResponse> {
  const choices = await listDemoUsers()
  const user = choices.find(choice => choice.id === userId)
  if (!user) throw new ApiError(400, 'Choose one of the demo accounts.')

  const jar = await cookies()
  const oldHash = hashToken(jar.get(cookieName)?.value)
  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)!
  const expiresAt = new Date(Date.now() + lifetimeSeconds * 1000)

  await database().transaction(async tx => {
    await tx.insert(sessions).values({ tokenHash, userId, expiresAt })
    if (oldHash) await tx.delete(sessions).where(eq(sessions.tokenHash, oldHash))
  })
  jar.set(cookieName, token, { ...cookieOptions, maxAge: lifetimeSeconds })
  return { user, demoUsers: choices }
}

export async function signOut() {
  const jar = await cookies()
  const hash = hashToken(jar.get(cookieName)?.value)
  if (hash) await database().delete(sessions).where(eq(sessions.tokenHash, hash))
  jar.set(cookieName, '', { ...cookieOptions, maxAge: 0 })
}
