import { getAuth } from '@/lib/auth';

const notConfigured = () =>
  Response.json(
    {
      error:
        'Sign-in is not configured. Set BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET.',
    },
    { status: 503 }
  );

const handler = (request: Request) => {
  const auth = getAuth();
  if (!auth) return notConfigured();
  return auth.handler(request);
};

export { handler as GET, handler as POST };
