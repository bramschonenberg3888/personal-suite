import { describe, it, expect } from 'vitest';
import { extractRefs, textToBlocks } from '@/lib/notes/extract-refs';

const text = (t: string) => ({ type: 'text', text: t, styles: {} });

describe('extractRefs', () => {
  it('returns empty results for empty or invalid content', () => {
    expect(extractRefs([])).toEqual({ text: '', mentions: [], taskIds: [] });
    expect(extractRefs(null)).toEqual({ text: '', mentions: [], taskIds: [] });
    expect(extractRefs({ nope: true })).toEqual({ text: '', mentions: [], taskIds: [] });
  });

  it('joins block text line by line, including links', () => {
    const result = extractRefs([
      { id: '1', type: 'heading', props: { level: 3 }, content: [text('Title')], children: [] },
      {
        id: '2',
        type: 'paragraph',
        props: {},
        content: [text('See '), { type: 'link', href: 'https://x', content: [text('this')] }],
        children: [],
      },
    ]);
    expect(result.text).toBe('Title\nSee this');
  });

  it('collects mentions (deduplicated) and adds their label to the text', () => {
    const mention = (targetType: string, targetId: string, label: string) => ({
      type: 'mention',
      props: { targetType, targetId, label },
    });
    const result = extractRefs([
      {
        type: 'paragraph',
        content: [
          text('Ask '),
          mention('client', 'c1', 'Acme'),
          text(' about '),
          mention('note', 'n2', 'Plan'),
        ],
        children: [{ type: 'paragraph', content: [mention('client', 'c1', 'Acme')], children: [] }],
      },
    ]);
    expect(result.mentions).toEqual([
      { targetType: 'client', targetId: 'c1' },
      { targetType: 'note', targetId: 'n2' },
    ]);
    expect(result.text).toBe('Ask @Acme about @Plan\n@Acme');
  });

  it('ignores mentions with an unknown type or no id', () => {
    const result = extractRefs([
      {
        type: 'paragraph',
        content: [
          { type: 'mention', props: { targetType: 'user', targetId: 'x' } },
          { type: 'mention', props: { targetType: 'task', targetId: '' } },
        ],
      },
    ]);
    expect(result.mentions).toEqual([]);
  });

  it('finds task blocks and page blocks in nested children', () => {
    const result = extractRefs([
      {
        type: 'bulletListItem',
        content: [text('parent')],
        children: [
          { type: 'task', props: { taskId: 't1' }, children: [] },
          {
            type: 'paragraph',
            content: [],
            children: [
              { type: 'task', props: { taskId: 't2' } },
              { type: 'task', props: { taskId: 't1' } },
              { type: 'page', props: { noteId: 'n9' } },
            ],
          },
        ],
      },
      { type: 'task', props: { taskId: '' } },
    ]);
    expect(result.taskIds).toEqual(['t1', 't2']);
    expect(result.mentions).toEqual([{ targetType: 'note', targetId: 'n9' }]);
  });

  it('reads table cells in both cell formats', () => {
    const result = extractRefs([
      {
        type: 'table',
        content: {
          type: 'tableContent',
          rows: [
            { cells: [[text('a')], [text('b')]] },
            { cells: [{ type: 'tableCell', content: [text('c')], props: {} }, []] },
          ],
        },
      },
    ]);
    expect(result.text).toBe('a | b\nc');
  });

  it('stops at absurd nesting depth instead of overflowing the stack', () => {
    let block: Record<string, unknown> = { type: 'task', props: { taskId: 'deep' } };
    for (let i = 0; i < 200; i++) block = { type: 'paragraph', content: [], children: [block] };
    expect(extractRefs([block]).taskIds).toEqual([]);
  });
});

describe('textToBlocks', () => {
  it('makes one paragraph per non-empty line and round-trips through extractRefs', () => {
    const blocks = textToBlocks('First line\r\n\n  second line  \n');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ type: 'paragraph' });
    expect(extractRefs(blocks).text).toBe('First line\nsecond line');
    expect(textToBlocks('   ')).toEqual([]);
  });
});
