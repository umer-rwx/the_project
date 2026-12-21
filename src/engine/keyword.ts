import MiniSearch, { type SearchResult as MiniSearchResult } from 'minisearch';
import type { ID, Note } from '../types';
import { escapeHtml } from './chunk';

interface Doc {
  id: ID;
  title: string;
  body: string;
}

export interface KeywordHit {
  noteId: ID;
  score: number;
  snippet: string;
  terms: string[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Window around the first matched word, with single-pass <mark> highlights. */
export function keywordSnippet(text: string, terms: string[], width = 200): string {
  const source = text.trim() || '';
  const uniqueTerms = [...new Set(terms.map((t) => t.toLowerCase()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  const lower = source.toLowerCase();
  let first = -1;
  for (const term of uniqueTerms) {
    const at = lower.indexOf(term);
    if (at >= 0 && (first === -1 || at < first)) first = at;
  }
  const start = first < 0 ? 0 : Math.max(0, first - 80);
  const window = source.slice(start, start + width);
  const escaped = escapeHtml(window);
  // Highlight in a single alternation pass so terms like "mark" cannot match
  // inside <mark> tags inserted by an earlier term.
  const out = uniqueTerms.length
    ? escaped.replace(
        new RegExp(`(${uniqueTerms.map((term) => escapeRegExp(escapeHtml(term))).join('|')})`, 'gi'),
        '<mark>$1</mark>',
      )
    : escaped;
  return `${start > 0 ? '…' : ''}${out}${start + width < source.length ? '…' : ''}`;
}

/** MiniSearch with a title boost, prefix matching and a light fuzzy fallback. */
export class KeywordIndex {
  private mini = new MiniSearch<Doc>({
    fields: ['title', 'body'],
    storeFields: ['title', 'body'],
    idField: 'id',
  });
  private docs = new Map<ID, Doc>();

  get size(): number {
    return this.docs.size;
  }

  clear(): void {
    this.mini.removeAll();
    this.docs.clear();
  }

  add(note: Note): void {
    const doc: Doc = { id: note.id, title: note.title, body: note.body };
    const existing = this.docs.get(note.id);
    if (existing) this.mini.remove(existing);
    this.mini.add(doc);
    this.docs.set(note.id, doc);
  }

  remove(noteId: ID): void {
    const doc = this.docs.get(noteId);
    if (!doc) return;
    this.mini.remove(doc);
    this.docs.delete(noteId);
  }

  getDoc(noteId: ID): Doc | undefined {
    return this.docs.get(noteId);
  }

  search(query: string, limit = 20, allowed?: Set<ID> | null): KeywordHit[] {
    const clean = query.trim();
    if (!clean) return [];
    const results: MiniSearchResult[] = this.mini.search(clean, {
      boost: { title: 2 },
      prefix: true,
      fuzzy: 0.2,
      combineWith: 'OR',
      filter: allowed ? (result) => allowed.has(String(result.id)) : undefined,
    });
    return results.slice(0, limit).map((result) => {
      const doc = this.docs.get(String(result.id)) ?? result;
      return {
        noteId: String(result.id),
        score: result.score,
        snippet: keywordSnippet(doc.body || doc.title, result.terms ?? clean.split(/\s+/)),
        terms: result.terms ?? [],
      };
    });
  }
}

export const keywordIndex = new KeywordIndex();
