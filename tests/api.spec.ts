import { test, expect } from '@playwright/test';

const query = (path: string, input?: unknown) =>
  input === undefined
    ? `/api/trpc/${path}`
    : `/api/trpc/${path}?input=${encodeURIComponent(JSON.stringify(input))}`;

test.describe('tRPC API', () => {
  test('a read-only query returns JSON', async ({ request }) => {
    const response = await request.get(query('drawing.folder.getAll'));

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');
    const data = await response.json();
    expect(Array.isArray(data.result.data.json)).toBe(true);
  });

  test('returns an error for a non-existent procedure', async ({ request }) => {
    const response = await request.get(query('nonExistentProcedure'));

    const data = await response.json();
    expect(data.error).toBeDefined();
    expect(data.error.json.message).toBeDefined();
  });

  test('rejects invalid input without crashing', async ({ request }) => {
    const response = await request.get(query('drawing.getById', 12345));

    expect(response.status()).toBe(400);
  });

  test('handles malformed JSON input gracefully', async ({ request }) => {
    const response = await request.get('/api/trpc/drawing.getById?input=not-valid-json');

    expect(response.status()).toBeLessThan(500);
  });

  test('handles a batch request', async ({ request }) => {
    const response = await request.get(
      `/api/trpc/drawing.folder.getAll,drawing.library.getAll?batch=1&input=${encodeURIComponent(
        JSON.stringify({})
      )}`
    );

    expect(response.status()).toBe(200);
    const data = await response.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBe(2);
  });
});
