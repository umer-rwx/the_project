// Checks public/seed against the corpus rules in README 9.1. Exits 1 on any error.
import { readFileSync } from 'node:fs';

const load = (name) =>
  JSON.parse(readFileSync(new URL(`../public/seed/${name}`, import.meta.url), 'utf8'));
const corpus = load('corpus.json');
const queries = load('queries.json');

const errors = [];
const check = (ok, message) => { if (!ok) errors.push(message); };
const STOP = new Set(('a an and are as at be but by do for from had has have how i if in into is it its '
  + 'me my no not of on or our out so that the their them then there they this to up was we were what '
  + 'when where which who why will with you your').split(' '));
const words = (text) => text.trim().split(/\s+/).filter(Boolean);
const content = (text) =>
  new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !STOP.has(w)));
const links = (body) => [...body.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].trim().toLowerCase());

const notes = corpus.flatMap((persona) => persona.notes);
const byId = new Map(notes.map((note) => [note.id, note]));
const byTitle = new Map(notes.map((note) => [note.title.toLowerCase(), note]));
check(corpus.length >= 1 && corpus.length <= 3, `expected 1-3 personas, found ${corpus.length}`);
check(notes.length >= 1 && notes.length <= 40, `expected at most 40 notes, found ${notes.length}`);
check(byId.size === notes.length, 'note ids are not unique');
check(byTitle.size === notes.length, 'note titles are not unique, so wikilinks are ambiguous');

for (const persona of corpus) {
  const name = persona.persona;
  const vocab = new Set(persona.vocab);
  check(persona.notes.length >= 1, `${name}: needs at least one note`);
  check(persona.topics.length >= 4 && persona.topics.length <= 8, `${name}: expected 4-8 topics, found ${persona.topics.length}`);
  check(persona.topics.every((topic) => persona.notes.some((note) => note.topics.includes(topic))), `${name}: topic is never used`);
  check(vocab.size >= 12 && vocab.size <= 15, `${name}: vocabulary has ${vocab.size} tags, expected 12-15`);
  for (const tag of vocab) {
    check(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(tag), `${name}: tag "${tag}" is not a slug`);
    check(persona.notes.some((note) => note.tags.includes(tag)), `${name}: tag "${tag}" is never used`);
  }
  for (const note of persona.notes) {
    const at = `${note.id} "${note.title}"`;
    const length = words(note.body).length;
    check(length >= 60 && length <= 250, `${at}: ${length} words, expected 60-250`);
    check(note.topics.length >= 1 && note.topics.length <= 2, `${at}: needs 1 or 2 topics`);
    check(note.topics.every((t) => persona.topics.includes(t)), `${at}: unknown topic`);
    check(note.tags.length <= 3 && new Set(note.tags).size === note.tags.length, `${at}: bad tag list`);
    check(note.tags.every((t) => vocab.has(t)), `${at}: tag outside the vocabulary`);
    check(Number.isFinite(note.createdAt), `${at}: createdAt is not a number`);
    for (const title of links(note.body)) {
      const target = byTitle.get(title);
      check(target, `${at}: unresolved wikilink [[${title}]]`);
      check(!target || target.id !== note.id, `${at}: links to itself`);
      check(!target || target.topics.some((t) => note.topics.includes(t)), `${at}: [[${title}]] is another topic`);
    }
  }
  const share = (test) => persona.notes.filter(test).length / persona.notes.length;
  const tagged = share((note) => note.tags.length > 0);
  const linked = share((note) => links(note.body).length > 0);
  check(tagged >= 0.6 && tagged <= 0.8, `${name}: ${Math.round(tagged * 100)}% tagged, expected about 70%`);
  check(linked >= 0.15 && linked <= 0.35, `${name}: ${Math.round(linked * 100)}% linked, expected about 25%`);
}

check(new Set(queries.map((q) => q.id)).size === queries.length, 'query ids are not unique');
const known = queries.filter((q) => q.type === 'known');
const topical = queries.filter((q) => q.type === 'topical');
check(known.length + topical.length === queries.length, 'unknown query type');
const topicCount = corpus.reduce((sum, persona) => sum + persona.topics.length, 0);
check(topical.length === topicCount * 2, `expected ${topicCount * 2} topical queries, found ${topical.length}`);
const targets = new Set(known.map((q) => q.relevant[0]));
check(known.length === notes.length && targets.size === notes.length, 'need exactly one known-item query per note');
for (const query of queries) {
  const at = `${query.id} "${query.text}"`;
  check(words(query.text).length > 0, `${at}: empty`);
  check(query.relevant.length > 0 && query.relevant.every((id) => byId.has(id)), `${at}: bad relevant ids`);
}
for (const query of known) {
  const at = `${query.id} "${query.text}"`;
  const count = words(query.text).length;
  check(query.relevant.length === 1, `${at}: needs exactly one relevant note`);
  check(count <= 8, `${at}: ${count} words, at most 8`);
  const title = content(byId.get(query.relevant[0])?.title ?? '');
  const shared = [...content(query.text)].filter((word) => title.has(word));
  check(shared.length <= 1, `${at}: shares ${shared.join(', ')} with the title`);
}

if (errors.length) {
  console.error(errors.map((error) => `  - ${error}`).join('\n'));
  console.error(`seed:validate failed with ${errors.length} problem(s)`);
  process.exit(1);
}
console.log(`seed:validate passed: ${notes.length} notes, ${known.length} known-item and ${topical.length} topical queries`);
