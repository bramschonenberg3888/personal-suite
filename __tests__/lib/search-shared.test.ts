import { describe, it, expect } from 'vitest';
import {
  makeSnippet,
  matchTokens,
  rankItems,
  scoreItem,
  tokenize,
} from '@/lib/search/search-shared';

describe('tokenize', () => {
  it('lower-cases, splits on whitespace and drops empties', () => {
    expect(tokenize('  Foo   BAR\tbaz ')).toEqual(['foo', 'bar', 'baz']);
    expect(tokenize('   ')).toEqual([]);
  });

  it('caps the number of words', () => {
    expect(tokenize('a b c d e f g h')).toHaveLength(6);
  });
});

describe('matchTokens', () => {
  it('needs every word, in any order', () => {
    expect(matchTokens('Quarterly invoice for Acme', tokenize('acme invoice'))).toBe(true);
    expect(matchTokens('Quarterly invoice for Acme', tokenize('acme receipt'))).toBe(false);
    expect(matchTokens('anything', [])).toBe(false);
  });
});

describe('scoreItem', () => {
  const tokens = tokenize('acme plan');
  it('ranks title prefix > title contains > body only', () => {
    const prefix = scoreItem({ title: 'Acme plan 2027' }, tokens)!;
    const contains = scoreItem({ title: 'The plan for Acme' }, tokens)!;
    const partial = scoreItem({ title: 'Acme', body: 'the plan' }, tokens)!;
    const body = scoreItem({ title: 'Notes', body: 'acme and the plan' }, tokens)!;
    expect(prefix).toBeGreaterThan(contains);
    expect(contains).toBeGreaterThan(partial);
    expect(partial).toBeGreaterThan(body);
  });

  it('is null when a word is missing from title and body', () => {
    expect(scoreItem({ title: 'Acme', body: 'nothing' }, tokens)).toBeNull();
    expect(scoreItem({ title: 'Acme' }, [])).toBeNull();
  });
});

describe('rankItems', () => {
  it('orders by score and breaks ties by recency', () => {
    const tokens = tokenize('plan');
    const items = [
      { id: 'body', title: 'Notes', body: 'a plan', updatedAt: new Date('2027-01-05') },
      { id: 'old', title: 'Plan A', updatedAt: new Date('2026-01-01') },
      { id: 'new', title: 'Plan B', updatedAt: new Date('2027-01-01') },
      { id: 'none', title: 'Other', body: 'x' },
    ];
    expect(rankItems(items, tokens).map((i) => i.id)).toEqual(['new', 'old', 'body']);
  });
});

describe('makeSnippet', () => {
  it('splits around the first match and keeps the original casing', () => {
    expect(makeSnippet('Call about the Invoice soon', ['invoice'])).toEqual({
      before: 'Call about the ',
      match: 'Invoice',
      after: ' soon',
    });
  });

  it('adds ellipses when the text is cut', () => {
    const text = `${'a'.repeat(100)} needle ${'b'.repeat(100)}`;
    const parts = makeSnippet(text, ['needle'], 10)!;
    expect(parts.before.startsWith('…')).toBe(true);
    expect(parts.after.endsWith('…')).toBe(true);
    expect(parts.match).toBe('needle');
    expect(parts.before.length).toBe(11);
  });

  it('does not add ellipses at the text boundaries and treats regex characters as text', () => {
    expect(makeSnippet('cost (draft) v2', ['(draft)'])).toEqual({
      before: 'cost ',
      match: '(draft)',
      after: ' v2',
    });
  });

  it('is null without a match', () => {
    expect(makeSnippet('hello', ['zzz'])).toBeNull();
    expect(makeSnippet('hello', [])).toBeNull();
  });
});
