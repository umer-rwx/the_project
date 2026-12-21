// Turns docs/results/eval.json (the JSON download from /eval) into the tables
// of docs/evaluation.md and the figures next to it. Run: npm run report
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const DOC = 'docs/evaluation.md';
const FIGURES = 'docs/figures';
const report = JSON.parse(readFileSync('docs/results/eval.json', 'utf8'));
const [heldout] = report.scopes;

/* ----------------------------------------------------------------- tables */

const num = (value, digits = 2) => (value === null ? 'none shown' : value.toFixed(digits));
const table = (head, rows) =>
  [head, head.map((_, i) => (i ? '---:' : '---')), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n');

const retrieval = (scope) => table(
  ['System', 'MRR', 'Hit@1', 'Hit@5', 'Chars to hit@3', 'P@1', 'P@3', 'P@5'],
  scope.retrieval.map((r) => [
    `${r.system} ${r.name}`, num(r.mrr, 3), num(r.hit1), num(r.hit5), num(r.chars, 1), num(r.p1), num(r.p3), num(r.p5),
  ]),
);
const sections = {
  run: `Run of ${report.createdAt.slice(0, 10)}. Held-out scope: ${heldout.notes} notes, ${heldout.queries} queries.`,
  targets: table(['Criterion', 'Target', 'Measured', 'Met'],
    report.targets.map((t) => [t.name, t.target, t.value, t.met === null ? 'not measured' : t.met ? 'yes' : '**no**'])),
  retrieval: retrieval(heldout),
  'retrieval-all': retrieval(report.scopes.find((scope) => scope.key === 'all')),
  tagging: table(['Scope', 'Tagged notes', 'P@3', 'R@3', 'Coverage', 'Confident-band precision', 'Confident suggestions'],
    report.scopes.map(({ label, tagging: t }) => [
      label, t.notes, num(t.p3), num(t.r3), num(t.coverage), num(t.confidentPrecision), t.confident,
    ])),
  clustering: table(['Scope', 'Clusters', 'ARI', 'Purity', 'Proposals', 'Proposal precision'],
    report.scopes.map(({ label, clustering: c }) => [
      label, c.clusters, num(c.ari), num(c.purity), c.proposals, num(c.proposalPrecision),
    ])),
  latency: table(['Operation', 'Median (ms)', 'p95 (ms)', 'Target (ms)'],
    report.latency.map((l) => [l.name, num(l.median, 0), num(l.p95, 0), l.target])),
};

let doc = readFileSync(DOC, 'utf8').replaceAll('\r\n', '\n');
for (const [name, body] of Object.entries(sections)) {
  const block = new RegExp(`(<!-- ${name} -->\n)[\\s\\S]*?(<!-- /${name} -->)`);
  if (!block.test(doc)) throw new Error(`${DOC} has no "${name}" block`);
  doc = doc.replace(block, (_, open, close) => `${open}${body}\n${close}`);
}
writeFileSync(DOC, doc);

/* ---------------------------------------------------------------- figures */

const INK = '#191919', MUTED = '#5f5f66', GRID = '#e4e4e8', MARK = '#257de0', BASE = '#9a9aa2';
const PANEL_H = 170, TOP = 44;
const text = (x, y, value, { size = 12, fill = INK, anchor = 'start', weight = 400 } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" font-weight="${weight}">${value}</text>`;
const svg = (width, height, title, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" font-family="system-ui, sans-serif">
<title>${title}</title>
<rect width="${width}" height="${height}" fill="#ffffff"/>
${body.join('\n')}
</svg>
`;
/** Horizontal grid with values 0, 0.5 and 1 for a panel starting at `left`. */
const grid = (left, width) => [0, 0.5, 1].flatMap((value) => {
  const y = TOP + PANEL_H * (1 - value);
  return [
    `<line x1="${left}" x2="${left + width}" y1="${y}" y2="${y}" stroke="${GRID}"/>`,
    text(left - 8, y + 4, value, { size: 11, fill: MUTED, anchor: 'end' }),
  ];
});

function systemsFigure() {
  const width = 300, gap = 60, body = [];
  [['mrr', 'MRR, known-item queries'], ['p5', 'P@5, topical queries']].forEach(([key, title], panel) => {
    const left = 40 + panel * (width + gap);
    body.push(text(left, 22, title, { size: 14, weight: 600 }), ...grid(left, width));
    heldout.retrieval.forEach((row, i) => {
      const w = 40, x = left + (i + 0.5) * (width / 4) - w / 2, h = PANEL_H * row[key], y = TOP + PANEL_H - h;
      const r = Math.min(4, h);
      body.push(
        `<path d="M${x},${TOP + PANEL_H}V${y + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${TOP + PANEL_H}z" fill="${i ? MARK : BASE}"/>`,
        text(x + w / 2, y - 6, num(row[key]), { anchor: 'middle', weight: 600 }),
        text(x + w / 2, TOP + PANEL_H + 18, row.name, { size: 11, fill: MUTED, anchor: 'middle' }),
      );
    });
  });
  return svg(720, TOP + PANEL_H + 34, 'MRR and P@5 of the four systems on the held-out persona', body);
}

function sweepFigure() {
  const width = 200, gap = 56, body = [];
  const panels = [
    ['suggest', 'tag.suggest', 'P@3 of suggestions', 0.6],
    ['auto', 'tag.auto', 'Confident-band precision', 0.9],
    ['cutDist', 'cluster.cutDist', 'ARI', null],
  ];
  panels.forEach(([key, name, metric, target], panel) => {
    const { points } = report.calibration.sweeps[key];
    const left = 40 + panel * (width + gap), min = points[0].threshold, max = points.at(-1).threshold;
    const x = (t) => left + ((t - min) / (max - min)) * width;
    const y = (value) => TOP + PANEL_H * (1 - Math.max(0, value));
    const used = key === 'cutDist' ? report.config.cluster.cutDist : report.config.tag[key];
    body.push(text(left, 22, metric, { size: 13, weight: 600 }), ...grid(left, width));
    if (target !== null) {
      body.push(`<line x1="${left}" x2="${left + width}" y1="${y(target)}" y2="${y(target)}" stroke="${MUTED}" stroke-dasharray="4 4"/>`,
        text(left + width, y(target) - 5, `target ${target}`, { size: 11, fill: MUTED, anchor: 'end' }));
    }
    body.push(
      `<line x1="${x(used)}" x2="${x(used)}" y1="${TOP}" y2="${TOP + PANEL_H}" stroke="${GRID}" stroke-width="2"/>`,
      `<polyline fill="none" stroke="${MARK}" stroke-width="2" points="${points.map((p) => `${x(p.threshold).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')}"/>`,
      ...points.map((p) => `<circle cx="${x(p.threshold).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="3" fill="${MARK}"/>`),
      text(left, TOP + PANEL_H + 18, min.toFixed(2), { size: 11, fill: MUTED }),
      text(left + width, TOP + PANEL_H + 18, max.toFixed(2), { size: 11, fill: MUTED, anchor: 'end' }),
      text(left + width / 2, TOP + PANEL_H + 34, `${name} (in use: ${used})`, { size: 11, fill: MUTED, anchor: 'middle' }),
    );
  });
  return svg(784, TOP + PANEL_H + 48, 'Threshold sweeps on the two calibration personas', body);
}

mkdirSync(FIGURES, { recursive: true });
writeFileSync(`${FIGURES}/systems.svg`, systemsFigure());
writeFileSync(`${FIGURES}/sweeps.svg`, sweepFigure());
console.log(`Updated ${DOC} and ${FIGURES}/`);
