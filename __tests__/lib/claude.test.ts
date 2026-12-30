import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('@/env', () => ({ env: { ANTHROPIC_API_KEY: 'test-key' } }));

const { parseInvoice, parsedInvoiceSchema } = await import('@/lib/api/claude');

const invoice = {
  name: 'Acme Hosting',
  amountExclVat: 100,
  vat: 21,
  invoiceDate: '2026-03-31',
  vatSection: '5b',
  confidence: 0.9,
};

describe('parseInvoice', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks Claude for structured output and returns the parsed invoice', async () => {
    const requests: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        requests.push(body);
        const jsonTool = (body.tools as Array<{ name: string }> | undefined)?.[0];
        const content = jsonTool
          ? [{ type: 'tool_use', id: 't1', name: jsonTool.name, input: invoice }]
          : [{ type: 'text', text: JSON.stringify(invoice) }];
        return new Response(
          JSON.stringify({
            id: 'msg_1',
            type: 'message',
            role: 'assistant',
            model: body.model,
            content,
            stop_reason: jsonTool ? 'tool_use' : 'end_turn',
            usage: { input_tokens: 10, output_tokens: 10 },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      })
    );

    const result = await parseInvoice('JVBERi0=', 'application/pdf');

    expect(result).toEqual(invoice);
    expect(requests).toHaveLength(1);
    expect(requests[0].model).toBe('claude-sonnet-5-6');
    expect(JSON.stringify(requests[0])).toContain('amountExclVat');
    expect(JSON.stringify(requests[0].system)).toContain('expert invoice data extractor');
  });

  it('only accepts the VAT values a cost can have, or none', () => {
    const vatSection = (value?: string) =>
      parsedInvoiceSchema.safeParse({ ...invoice, vatSection: value }).success;
    expect(vatSection('5b')).toBe(true);
    expect(vatSection('4a')).toBe(true);
    expect(vatSection(undefined)).toBe(true);
    expect(vatSection('5b Voorbelasting')).toBe(false);
    expect(vatSection('4b')).toBe(false);
  });

  it('rejects unsupported mime types before calling the API', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    await expect(parseInvoice('AA==', 'image/gif')).rejects.toThrow('Unsupported mime type');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
