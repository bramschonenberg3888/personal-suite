import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { test as setup, expect, request } from '@playwright/test';
import { getCookies } from 'better-auth/cookies';
import { makeSignature, symmetricEncodeJWT } from 'better-auth/crypto';
import {
  ALLOWED_STATE,
  E2E_ALLOWED_EMAIL,
  E2E_AUTH_ENV,
  E2E_BASE_URL,
  E2E_OTHER_EMAIL,
  OTHER_STATE,
} from './e2e-auth';

// Mirrors what Better Auth's stateless sign-in sets (setSessionCookie + setCookieCache, jwe strategy).
const SESSION_MAX_AGE = 60 * 60 * 24 * 7;
const secret = E2E_AUTH_ENV.BETTER_AUTH_SECRET;
const authCookies = getCookies({ baseURL: E2E_BASE_URL });

async function buildStorageState(email: string) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE * 1000);
  const token = randomUUID();
  const userId = randomUUID();

  const sessionData = {
    session: {
      id: randomUUID(),
      token,
      userId,
      expiresAt,
      createdAt: now,
      updatedAt: now,
      ipAddress: null,
      userAgent: null,
    },
    user: {
      id: userId,
      email,
      name: 'E2E User',
      emailVerified: true,
      image: null,
      createdAt: now,
      updatedAt: now,
    },
    updatedAt: Date.now(),
    version: '1',
  };

  const signedToken = `${token}.${await makeSignature(token, secret)}`;
  const sessionDataJwe = await symmetricEncodeJWT(
    sessionData,
    secret,
    'better-auth-session',
    SESSION_MAX_AGE
  );

  const cookie = (name: string, value: string) => ({
    name,
    value,
    domain: new URL(E2E_BASE_URL).hostname,
    path: '/',
    expires: Math.floor(expiresAt.getTime() / 1000),
    httpOnly: true,
    secure: false,
    sameSite: 'Lax' as const,
  });

  return {
    cookies: [
      cookie(authCookies.sessionToken.name, encodeURIComponent(signedToken)),
      cookie(authCookies.sessionData.name, sessionDataJwe),
    ],
    origins: [],
  };
}

async function writeVerifiedState(path: string, email: string) {
  const state = await buildStorageState(email);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(state, null, 2));

  // Proves the cookies form a valid session, so a refusal later comes from the allowlist.
  const context = await request.newContext({ baseURL: E2E_BASE_URL, storageState: path });
  const response = await context.get('/api/auth/get-session');
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body?.user?.email).toBe(email);
  await context.dispose();
}

setup('create signed-in storage states', async () => {
  await writeVerifiedState(ALLOWED_STATE, E2E_ALLOWED_EMAIL);
  await writeVerifiedState(OTHER_STATE, E2E_OTHER_EMAIL);
});
