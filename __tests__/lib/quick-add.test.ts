import { describe, it, expect } from 'vitest';
import { parseQuickAdd } from '@/lib/tasks/quick-add';

// A Friday
const today = new Date('2027-01-01T00:00:00.000Z');
const labels = [
  { id: 'l1', name: 'Work' },
  { id: 'l2', name: 'Deep focus' },
];
const projects = [
  { id: 'p1', name: 'Acme' },
  { id: 'p2', name: 'Acme Web' },
];
const parse = (text: string) => parseQuickAdd(text, labels, projects, today);

describe('parseQuickAdd dates', () => {
  it('leaves plain text alone', () => {
    const r = parse('Buy milk');
    expect(r).toMatchObject({
      title: 'Buy milk',
      dueDate: null,
      priority: 'none',
      recurrence: null,
    });
    expect(r.tokens).toEqual([]);
  });

  it.each([
    ['Call Jan today', '2027-01-01'],
    ['Call Jan vandaag', '2027-01-01'],
    ['Call Jan tomorrow', '2027-01-02'],
    ['Call Jan morgen', '2027-01-02'],
    ['Call Jan day after tomorrow', '2027-01-03'],
    ['Call Jan overmorgen', '2027-01-03'],
    ['Call Jan monday', '2027-01-04'],
    ['Call Jan maandag', '2027-01-04'],
    ['Call Jan friday', '2027-01-08'],
    ['Call Jan next week', '2027-01-04'],
    ['Call Jan volgende week', '2027-01-04'],
    ['Call Jan in 3 days', '2027-01-04'],
    ['Call Jan over 10 dagen', '2027-01-11'],
    ['Call Jan in 2 weeks', '2027-01-15'],
    ['Call Jan 2027-03-05', '2027-03-05'],
    ['Call Jan 5-3', '2027-03-05'],
    ['Call Jan 1-1', '2027-01-01'],
    ['Call Jan 31-12', '2027-12-31'],
  ])('%s -> %s', (text, due) => {
    const r = parse(text);
    expect(r.dueDate).toBe(due);
    expect(r.title).toBe('Call Jan');
  });

  it('rolls a past d-m date to next year and ignores impossible dates', () => {
    const june = new Date('2027-06-01T00:00:00.000Z');
    expect(parseQuickAdd('x 1-1', [], [], june).dueDate).toBe('2028-01-01');
    const bad = parse('Pay 31-2');
    expect(bad.dueDate).toBeNull();
    expect(bad.title).toBe('Pay 31-2');
  });

  it('uses only the first date and keeps the rest in the title', () => {
    const r = parse('tomorrow meet friday');
    expect(r.dueDate).toBe('2027-01-02');
    expect(r.title).toBe('meet friday');
  });

  it('ignores trailing punctuation on keywords', () => {
    const r = parse('Call Jan tomorrow, please');
    expect(r.dueDate).toBe('2027-01-02');
    expect(r.title).toBe('Call Jan please');
    expect(r.tokens).toEqual([{ kind: 'date', text: 'tomorrow,' }]);
  });
});

describe('parseQuickAdd priority, labels, projects', () => {
  it.each([
    ['!high', 'high'],
    ['!h', 'high'],
    ['!hoog', 'high'],
    ['!medium', 'medium'],
    ['!m', 'medium'],
    ['!low', 'low'],
    ['!l', 'low'],
    ['!laag', 'low'],
  ])('%s', (word, priority) => {
    expect(parse(`Fix it ${word}`)).toMatchObject({ title: 'Fix it', priority });
  });

  it('leaves an unknown priority word in the title', () => {
    expect(parse('Fix it !urgent')).toMatchObject({ title: 'Fix it !urgent', priority: 'none' });
  });

  it('matches labels and projects case-insensitively, including names with spaces', () => {
    const r = parse('Plan #work #DEEP FOCUS +acme web now');
    expect(r.labelIds).toEqual(['l1', 'l2']);
    expect(r.projectId).toBe('p2');
    expect(r.title).toBe('Plan now');
  });

  it('prefers the longest project name and keeps unknown ones in the title', () => {
    expect(parse('x +Acme').projectId).toBe('p1');
    const r = parse('Plan #unknown +nobody');
    expect(r.labelIds).toEqual([]);
    expect(r.projectId).toBeNull();
    expect(r.title).toBe('Plan #unknown +nobody');
  });

  it('does not match a name that is only a prefix of a longer word', () => {
    expect(parse('#working').labelIds).toEqual([]);
  });

  it('does not add a label twice', () => {
    expect(parse('#work #work a').labelIds).toEqual(['l1']);
  });
});

describe('parseQuickAdd repeats', () => {
  it.each([
    ['every day', 'daily'],
    ['elke dag', 'daily'],
    ['every week', 'weekly'],
    ['elke week', 'weekly'],
    ['every month', 'monthly'],
    ['elke maand', 'monthly'],
    ['every year', 'yearly'],
    ['elke jaar', 'yearly'],
  ])('%s', (phrase, freq) => {
    const r = parse(`Water plants ${phrase}`);
    expect(r.recurrence).toEqual({ freq, interval: 1 });
    expect(r.title).toBe('Water plants');
    expect(r.dueDate).toBe('2027-01-01');
  });

  it('keeps an explicit date with a repeat', () => {
    const r = parse('Report every month 2027-02-15');
    expect(r.recurrence).toEqual({ freq: 'monthly', interval: 1 });
    expect(r.dueDate).toBe('2027-02-15');
  });

  it('every weekday is weekly Monday to Friday, starting on the next working day', () => {
    const r = parse('Standup every weekday');
    expect(r.recurrence).toEqual({ freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] });
    expect(r.dueDate).toBe('2027-01-01');
    const saturday = new Date('2027-01-02T00:00:00.000Z');
    expect(parseQuickAdd('Standup elke werkdag', [], [], saturday).dueDate).toBe('2027-01-04');
  });
});

describe('parseQuickAdd escape', () => {
  it('a backslash keeps the word literal and is removed from the title', () => {
    const r = parse('Meet \\monday about \\#work');
    expect(r.title).toBe('Meet monday about #work');
    expect(r.dueDate).toBeNull();
    expect(r.labelIds).toEqual([]);
  });

  it('can escape a priority and a repeat', () => {
    const r = parse('\\!high \\every week');
    expect(r.priority).toBe('none');
    expect(r.title).toBe('!high every week');
    expect(r.recurrence).toBeNull();
  });
});

describe('parseQuickAdd everything at once', () => {
  it('reads the whole line', () => {
    const r = parse('Invoice Acme tomorrow !high #work +Acme every week');
    expect(r).toMatchObject({
      title: 'Invoice Acme',
      dueDate: '2027-01-02',
      priority: 'high',
      labelIds: ['l1'],
      projectId: 'p1',
      recurrence: { freq: 'weekly', interval: 1 },
    });
    expect(r.tokens.map((t) => t.kind)).toEqual([
      'date',
      'priority',
      'label',
      'project',
      'recurrence',
    ]);
  });
});
