import { CFG } from '../config';
import { hashText, tokenize } from '../lib/text';
import { normalise } from './vectors';

/**
 * Offline stand-in for MiniLM. It is deterministic and keeps word overlap
 * (including a few common synonyms), so keyword/hybrid wiring can be exercised
 * before the real model has downloaded. It is never used when the worker has a
 * real extractor.
 */
const CONCEPTS: Record<string, string> = {
  thread: 'thread', threads: 'thread', threading: 'thread',
  wait: 'wait', waiting: 'wait', waits: 'wait', blocked: 'wait',
  deadlock: 'deadlock', deadlocks: 'deadlock', cycle: 'cycle', circular: 'cycle',
  resource: 'resource', resources: 'resource', lock: 'lock', locks: 'lock',
  algorithm: 'algorithm', scheduling: 'schedule', scheduler: 'schedule',
  japan: 'japan', trip: 'trip', travel: 'travel', kyoto: 'kyoto', osaka: 'osaka',
  course: 'course', lecture: 'lecture', assignment: 'assignment',
  tableau: 'tableau', covid: 'covid', story: 'story',
  machine: 'machine', learning: 'learning',
};

export function fallbackEmbedding(text: string): Float32Array {
  const out = new Float32Array(CFG.dim);
  const add = (token: string, weight: number) => {
    const h = parseInt(hashText(token), 16);
    const slot = h % CFG.dim;
    out[slot] += (h & 0x10000 ? -1 : 1) * weight;
    const slot2 = Math.floor(h / CFG.dim) % CFG.dim;
    out[slot2] += (h & 0x20000 ? -1 : 1) * weight * 0.5;
  };

  const words = tokenize(text);
  for (const word of words) {
    add(word, 1);
    const concept = CONCEPTS[word];
    if (concept) add(`concept:${concept}`, 1.5);
  }
  const compact = text.toLowerCase().replace(/\s+/g, ' ');
  for (let i = 0; i + 2 < compact.length; i++) {
    const gram = compact.slice(i, i + 3);
    if (/[a-z]/.test(gram)) add(`tri:${gram}`, 0.12);
  }
  return normalise(out);
}
