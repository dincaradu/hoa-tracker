import { eq } from 'drizzle-orm';
import { Elysia, t } from 'elysia';
import { db } from '../db';
import { users } from '../db/schema';
import { HttpError, requireAuth } from '../auth/guards';
import { verifyPassword } from '../auth/password';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  createSession,
  deleteSession,
  extractSessionToken,
} from '../auth/session';

export const authRoutes = new Elysia({ prefix: '/auth' })
  .post(
    '/login',
    async ({ body, set }) => {
      const email = body.email.trim().toLowerCase();
      const password = body.password;

      if (!email || !password) {
        throw new HttpError(400, 'Email and password are required');
      }

      const rows = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      const user = rows[0];
      if (!user) {
        throw new HttpError(401, 'Invalid email or password');
      }

      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        throw new HttpError(401, 'Invalid email or password');
      }

      const token = await createSession(user.id);
      set.headers['set-cookie'] = buildSessionCookie(token);

      return {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          isAdmin: user.isAdmin,
          createdAt: user.createdAt.toISOString(),
        },
      };
    },
    {
      body: t.Object({
        email: t.String(),
        password: t.String(),
      }),
    },
  )
  .post('/logout', async ({ request, set }) => {
    const token = extractSessionToken(request);
    if (token) {
      await deleteSession(token);
    }
    set.headers['set-cookie'] = buildClearSessionCookie();
    return { ok: true };
  })
  .get('/me', async ({ request }) => {
    const user = await requireAuth(request);
    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        isAdmin: user.isAdmin,
        createdAt: user.createdAt.toISOString(),
      },
    };
  });
