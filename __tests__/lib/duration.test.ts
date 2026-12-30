import { describe, it, expect } from 'vitest';
import { formatDuration, minutesBetween, parseDuration } from '@/lib/finance/duration';

describe('parseDuration', () => {
  it.each([
    ['1:30', 90],
    ['0:15', 15],
    ['01:05', 65],
    ['1.5', 90],
    ['1,5', 90],
    ['0.25', 15],
    ['2', 120],
    ['2h', 120],
    ['90m', 90],
    ['1h30m', 90],
    [' 1 h 30 m ', 90],
    ['24:00', 1440],
  ])('parses %s as %i minutes', (input, minutes) => {
    expect(parseDuration(input)).toBe(minutes);
  });

  it.each(['', 'abc', '0', '0:00', '1:60', '25', '24:01', '-1', '1:5', '1.555', '1h2h'])(
    'rejects %j',
    (input) => {
      expect(parseDuration(input)).toBeNull();
    }
  );
});

describe('formatDuration', () => {
  it('formats minutes as h:mm', () => {
    expect(formatDuration(90)).toBe('1:30');
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(600)).toBe('10:00');
  });
});

describe('minutesBetween', () => {
  it('subtracts the break', () => {
    expect(minutesBetween('08:30', '15:30', 90)).toBe(330);
  });
  it('treats an end before the start as past midnight', () => {
    expect(minutesBetween('23:00', '01:00')).toBe(120);
  });
  it('rejects bad times and a break longer than the span', () => {
    expect(minutesBetween('8:30', '25:00')).toBeNull();
    expect(minutesBetween('08:00', '09:00', 60)).toBeNull();
  });
});
