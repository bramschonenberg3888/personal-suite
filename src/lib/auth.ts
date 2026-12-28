import 'server-only';
import { betterAuth } from 'better-auth';
import { env } from '@/env';

interface AuthUserFields {
  email: string;
  emailVerified: boolean;
}

export function isAllowedUser(
  user: AuthUserFields | null | undefined,
  allowedEmail: string | undefined
): boolean {
  if (!user || !allowedEmail) return false;
  return user.emailVerified === true && user.email.toLowerCase() === allowedEmail.toLowerCase();
}

interface AuthConfig {
  secret: string;
  baseURL: string;
  googleClientId: string;
  googleClientSecret: string;
}

// No database: Better Auth runs stateless and keeps the session in a signed, encrypted cookie.
function createAuth(config: AuthConfig) {
  return betterAuth({
    secret: config.secret,
    baseURL: config.baseURL,
    onAPIError: { errorURL: '/login' },
    socialProviders: {
      google: {
        clientId: config.googleClientId,
        clientSecret: config.googleClientSecret,
        prompt: 'select_account',
      },
    },
  });
}

type Auth = ReturnType<typeof createAuth>;
export type AuthSession = NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>;

function readAuthConfig(): AuthConfig | null {
  const { BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET } = env;
  if (!BETTER_AUTH_SECRET || !BETTER_AUTH_URL || !AUTH_GOOGLE_ID || !AUTH_GOOGLE_SECRET) {
    return null;
  }
  return {
    secret: BETTER_AUTH_SECRET,
    baseURL: BETTER_AUTH_URL,
    googleClientId: AUTH_GOOGLE_ID,
    googleClientSecret: AUTH_GOOGLE_SECRET,
  };
}

export function isAuthConfigured(): boolean {
  return readAuthConfig() !== null && !!env.AUTH_ALLOWED_EMAIL;
}

let authInstance: Auth | undefined;

// Returns null when the auth env vars are missing (only possible outside production).
export function getAuth(): Auth | null {
  if (authInstance) return authInstance;
  const config = readAuthConfig();
  if (!config) return null;
  authInstance = createAuth(config);
  return authInstance;
}

// Any valid session, allowed or not. Used to tell "signed out" apart from "wrong account".
export async function getSession(headers: Headers): Promise<AuthSession | null> {
  const auth = getAuth();
  if (!auth) return null;
  return auth.api.getSession({ headers });
}

// The session only when it belongs to AUTH_ALLOWED_EMAIL with a verified email; otherwise null.
export async function getAllowedSession(headers: Headers): Promise<AuthSession | null> {
  if (!env.AUTH_ALLOWED_EMAIL) return null;
  const session = await getSession(headers);
  return session && isAllowedUser(session.user, env.AUTH_ALLOWED_EMAIL) ? session : null;
}
