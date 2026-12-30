import { NextResponse, type NextRequest } from 'next/server';
import { getSessionCookie } from 'better-auth/cookies';

// Optimistic check only (cookie present); the dashboard layout and tRPC verify the session itself.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return NextResponse.next();
}

export const config = {
  // API routes answer 401 themselves; login, Next assets and icons stay public.
  matcher: [
    '/((?!api/|_next/static|_next/image|login|manifest.webmanifest|icon.ico|icon.svg|favicon.ico).*)',
  ],
};
