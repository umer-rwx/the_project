import { CFG } from '../config';
import { hashText, normaliseText } from '../lib/text';

export interface PreparedChunk {
  /** Position within the note. */
  idx: number;
  /** Chunk text on its own (used for snippets). */
  text: string;
  /** `title + "\n" + text`, the string that is actually embedded. */
  embedded: string;
  /** FNV-1a of `embedded`; unchanged chunks are not re-embedded. */
  hash: string;
}

/**
 * Paragraph chunking per README 5.1. Every chunk carries the note title so
 * embeddings keep the note's context.
 */
export function chunkNote(title: string, body: string): PreparedChunk[] {
  const cleanTitle = normaliseText(title);
  const cleanBody = normaliseText(body);

  let pieces = cleanBody
    .split(/\n{2,}/)
    .map((piece) => piece.trim())
    .filter(Boolean);
  if (pieces.length === 0) pieces = [''];

  // Merge forward: short paragraphs absorb the following one.
  const merged: string[] = [];
  for (let i = 0; i < pieces.length; i++) {
    let piece = pieces[i];
    while (piece.length < CFG.chunk.minChars && i + 1 < pieces.length) {
      piece = `${piece}\n${pieces[++i]}`;
    }
    merged.push(piece);
  }

  // Cut long paragraphs at sentence boundaries, packing up to splitTo chars.
  const chunks: string[] = [];
  for (const piece of merged) {
    if (piece.length <= CFG.chunk.maxChars) {
      chunks.push(piece);
      continue;
    }
    const sentences = piece.split(/(?<=[.!?])\s+/);
    let packed = '';
    for (const sentence of sentences) {
      if (sentence.length > CFG.chunk.maxChars) {
        if (packed) {
          chunks.push(packed);
          packed = '';
        }
        for (let at = 0; at < sentence.length; at += CFG.chunk.splitTo) {
          chunks.push(sentence.slice(at, at + CFG.chunk.splitTo));
        }
        continue;
      }
      if (packed && packed.length + 1 + sentence.length > CFG.chunk.splitTo) {
        chunks.push(packed);
        packed = sentence;
      } else {
        packed = packed ? `${packed} ${sentence}` : sentence;
      }
    }
    if (packed) chunks.push(packed);
  }

  return chunks.slice(0, CFG.chunk.maxPerNote).map((text, idx) => {
    const embedded = `${cleanTitle}\n${text}`;
    return { idx, text, embedded, hash: hashText(embedded) };
  });
}

/** Escape user text for the `<mark>` snippets produced by keyword search. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
