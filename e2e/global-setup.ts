import { PrismaClient } from '@prisma/client';
import { encode } from 'next-auth/jwt';
import fs from 'node:fs';
import path from 'node:path';

// Creates (or reuses) a dedicated smoke-test user and writes a signed
// NextAuth session cookie for it, so tests can see the signed-in screen
// without a real Google login. The cookie is only valid against a server
// using the same NEXTAUTH_SECRET.
export const SMOKE_USER_EMAIL = 'smoke-test@orby.invalid';
export const AUTH_STATE_PATH = path.join(__dirname, '.auth', 'state.json');

export default async function globalSetup() {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('NEXTAUTH_SECRET is not set — the e2e smoke tests need the app .env');

  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.upsert({
      where: { email: SMOKE_USER_EMAIL },
      update: {},
      create: { email: SMOKE_USER_EMAIL, name: 'Smoke Test' },
    });
    const token = await encode({
      token: { sub: user.id, email: user.email, name: user.name },
      secret,
    });
    fs.mkdirSync(path.dirname(AUTH_STATE_PATH), { recursive: true });
    fs.writeFileSync(
      AUTH_STATE_PATH,
      JSON.stringify({
        cookies: [
          {
            name: 'next-auth.session-token',
            value: token,
            domain: 'localhost',
            path: '/',
            expires: -1,
            httpOnly: true,
            secure: false,
            sameSite: 'Lax',
          },
        ],
        origins: [],
      }),
    );
  } finally {
    await prisma.$disconnect();
  }
}
