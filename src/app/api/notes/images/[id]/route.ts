import { getAllowedSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { DEFAULT_USER_ID } from '@/trpc/init';

// Serves an image embedded in a note. Same guard as tRPC: the allowed session, and the image must
// belong to the app's user. Images never change (a new upload gets a new id), so they cache forever.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAllowedSession(request.headers);
  if (!session) return new Response('Unauthorized', { status: 401 });

  const { id } = await params;
  const image = await db.noteImage.findFirst({
    where: { id, userId: DEFAULT_USER_ID },
    select: { mimeType: true, data: true },
  });
  if (!image) return new Response('Not found', { status: 404 });

  return new Response(new Uint8Array(image.data), {
    headers: {
      'Content-Type': image.mimeType,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}
