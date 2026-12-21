import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseRealNotes } from './real';

const file = (notes: unknown, queries: unknown) => JSON.stringify({ notes, queries });

describe('parseRealNotes', () => {
  it('accepts the example file', () => {
    const data = parseRealNotes(readFileSync('seed/real-notes.example.json', 'utf8'));
    expect(data.queries.length).toBeGreaterThan(0);
  });
  it('rejects a query for a note that is not there', () => {
    expect(() => parseRealNotes(file([{ title: 'A', body: 'b' }], [{ text: 'q', title: 'B' }])))
      .toThrow('query 1 names no note: "B"');
  });
  it('rejects duplicate titles and malformed notes', () => {
    expect(() => parseRealNotes(file([{ title: 'A', body: 'b' }, { title: 'A', body: 'c' }, null], [{ text: 'q', title: 'A' }])))
      .toThrow(/two notes are called "A"; note 3 needs a title/);
  });
  it('rejects files of the wrong shape', () => {
    expect(() => parseRealNotes('nope')).toThrow('not valid JSON');
    expect(() => parseRealNotes('null')).toThrow('"notes" list');
  });
});
