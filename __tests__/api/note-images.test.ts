import { describe, it, expect, vi, beforeEach } from 'vitest';

const getAllowedSession = vi.fn();
const findFirst = vi.fn();
vi.mock('@/lib/auth', () => ({ getAllowedSession: (h: Headers) => getAllowedSession(h) }));
vi.mock('@/lib/db', () => ({ db: { noteImage: { findFirst: (a: unknown) => findFirst(a) } } }));

const { GET } = await import('@/app/api/notes/images/[id]/route');

const call = (id: string) =>
  GET(new Request(`http://localhost/api/notes/images/${id}`), { params: Promise.resolve({ id }) });

describe('GET /api/notes/images/[id]', () => {
  beforeEach(() => {
    getAllowedSession.mockReset();
    findFirst.mockReset();
  });

  it('rejects requests without the allowed session', async () => {
    getAllowedSession.mockResolvedValue(null);
    const response = await call('img1');
    expect(response.status).toBe(401);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("only serves the app user's images", async () => {
    getAllowedSession.mockResolvedValue({ user: {} });
    findFirst.mockResolvedValue(null);
    expect((await call('img1')).status).toBe(404);
    expect(findFirst.mock.calls[0][0].where).toEqual({ id: 'img1', userId: 'default-user' });
  });

  it('streams the bytes with their type and safe headers', async () => {
    getAllowedSession.mockResolvedValue({ user: {} });
    findFirst.mockResolvedValue({ mimeType: 'image/png', data: Buffer.from('png') });
    const response = await call('img1');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe('png');
  });
});
