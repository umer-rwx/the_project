// Turns the readable notes in seed/raw/*.md into public/seed/{corpus,queries}.json.
//
// Raw format:   persona: <slug> / vocab: <tags> / topic <slug>: <query> | <query>
//               # <title>
//               @ <topics> | <tags> | <known-item query>
//               <body...>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
// The order fixes the note ids and the calibration split: the last persona is
// held out for the final numbers (README 9.4).
const PERSONAS = ['cs-undergrad', 'grad-researcher', 'humanities-student'];
const LAST_DAY = Date.UTC(2026, 11, 15, 18);
const HOUR = 3_600_000;

const list = (text) => text.split(',').map((part) => part.trim()).filter(Boolean);
const pad = (n) => String(n).padStart(3, '0');

function parse(text, file) {
  const persona = { persona: '', vocab: [], topics: [], topicQueries: [], notes: [] };
  let note = null;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    let match;
    if ((match = /^# (.+)$/.exec(line))) {
      note = { title: match[1].trim(), meta: null, body: [] };
      persona.notes.push(note);
    } else if (note && !note.meta) {
      const parts = line.startsWith('@ ') ? line.slice(2).split('|') : [];
      if (parts.length !== 3) throw new Error(`${file}: bad "@" line under "${note.title}"`);
      note.meta = { topics: list(parts[0]), tags: list(parts[1]), query: parts[2].trim() };
    } else if (note) {
      note.body.push(line);
    } else if ((match = /^persona: (.+)$/.exec(line))) {
      persona.persona = match[1].trim();
    } else if ((match = /^vocab: (.+)$/.exec(line))) {
      persona.vocab = list(match[1]);
    } else if ((match = /^topic ([a-z0-9-]+): (.+)$/.exec(line))) {
      persona.topics.push(match[1]);
      for (const query of match[2].split('|')) {
        persona.topicQueries.push({ topic: match[1], text: query.trim() });
      }
    } else if (line.trim()) {
      throw new Error(`${file}: unexpected header line "${line}"`);
    }
  }
  return persona;
}

const parsed = PERSONAS.map((name) =>
  parse(readFileSync(new URL(`seed/raw/${name}.md`, root), 'utf8'), `${name}.md`));
const total = parsed.reduce((sum, persona) => sum + persona.notes.length, 0);

let next = 0;
const known = [];
const topical = [];
const corpus = parsed.map((persona) => {
  const notes = persona.notes.map((raw) => {
    const index = next++;
    const id = `n${pad(index + 1)}`;
    known.push({ id: `q${pad(index + 1)}`, type: 'known', text: raw.meta.query, relevant: [id] });
    return {
      id, title: raw.title, body: raw.body.join('\n').trim(),
      topics: raw.meta.topics, tags: raw.meta.tags,
      // Fixed dates, one every 18 hours, shuffled by a step coprime with the
      // note count so personas and topics are interleaved in the note list.
      createdAt: LAST_DAY - ((index * 37) % total) * 18 * HOUR,
    };
  });
  for (const { topic, text } of persona.topicQueries) {
    topical.push({
      id: `q${pad(201 + topical.length)}`, type: 'topical', text,
      relevant: notes.filter((note) => note.topics.includes(topic)).map((note) => note.id),
    });
  }
  return { persona: persona.persona, vocab: persona.vocab, topics: persona.topics, notes };
});

const out = new URL('public/seed/', root);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('corpus.json', out), `${JSON.stringify(corpus, null, 1)}\n`);
writeFileSync(new URL('queries.json', out), `${JSON.stringify([...known, ...topical], null, 1)}\n`);
console.log(`Wrote ${total} notes, ${known.length} known-item and ${topical.length} topical queries to ${fileURLToPath(out)}`);
