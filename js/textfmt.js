// Formatted observation text (v3.42): bullets and paragraph numbers, two levels each, kept as plain text so job files,
// CSV exports and older versions of the app still read it. No browser APIs (the report and the tests use it).
//
//   • First-level bullet          1. First-level paragraph
//     ◦ Second-level bullet           1.1 Second-level paragraph
//
// Plain lines are paragraphs. "-" and "*" are read as bullets too, and numbers are renumbered by the editor.
import { esc } from './util.js';

const B1 = '• ', B2 = '    ◦ ';
const RE = {
  b2: /^\s{2,}[-*•◦]\s+(.*)$/, b1: /^[-*•◦]\s+(.*)$/,
  n2: /^\s{2,}\d+\.\d+\.?\s+(.*)$/, n1: /^\d+\.\s+(.*)$/,
};

/** One line → { kind: 'b' | 'n' | 'p', level: 1 | 2, text }. */
export function parseLine(line) {
  let m;
  if ((m = line.match(RE.b2))) return { kind: 'b', level: 2, text: m[1] };
  if ((m = line.match(RE.n2))) return { kind: 'n', level: 2, text: m[1] };
  if ((m = line.match(RE.b1))) return { kind: 'b', level: 1, text: m[1] };
  if ((m = line.match(RE.n1))) return { kind: 'n', level: 1, text: m[1] };
  return { kind: 'p', level: 1, text: line.trim() };
}
export const parseText = (text) => String(text ?? '').split(/\r?\n/).map(parseLine);

/** A line written back with its marker; numbers come from the running count (n1, n2). */
export function lineFor(l, n1 = 1, n2 = 1) {
  if (l.kind === 'b') return (l.level === 2 ? B2 : B1) + l.text;
  if (l.kind === 'n') return l.level === 2 ? `    ${n1}.${n2} ${l.text}` : `${n1}. ${l.text}`;
  return l.text;
}

/** The text with every paragraph number put in order (1., 1.1, 1.2, 2. …); a run of numbers restarts after a
 *  paragraph that is not part of a list. Bullets and plain lines are left as they are. */
export function renumber(text) {
  let n1 = 0, n2 = 0;
  return parseText(text).map((l) => {
    if (l.kind !== 'n') { if (l.kind === 'p' && l.text) { n1 = 0; n2 = 0; } return lineFor(l); }
    if (l.level === 1) { n1++; n2 = 0; return lineFor(l, n1); }
    n2++; return lineFor(l, Math.max(1, n1), n2);
  }).join('\n');
}

/** The words without list markers (for a recommendation made from an observation, or a one-line summary). */
export const plainText = (text) => parseText(text).map((l) => l.text).filter(Boolean).join('; ');

/** True when the text uses any list formatting. */
export const hasFormat = (text) => parseText(text).some((l) => l.kind !== 'p');

/**
 * HTML for the report: bullets as nested lists, paragraph numbers as numbered paragraphs (1., 1.1) that print the
 * same everywhere, plain lines as paragraphs. Text without formatting stays exactly as it was printed before.
 */
export function fmtHTML(text) {
  const s = String(text ?? '');
  if (!hasFormat(s)) return esc(s);
  const lines = parseText(s), out = [];
  let n1 = 0, n2 = 0;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.kind === 'b') { // a run of bullets: first-level items, each with its second-level items
      const items = [];
      for (; i < lines.length && lines[i].kind === 'b'; i++) {
        const b = lines[i];
        if (b.level === 1 || !items.length) items.push({ text: b.level === 1 ? b.text : null, kids: [] });
        if (b.level === 2) items.at(-1).kids.push(b.text);
      }
      i--;
      out.push(`<ul class="tf-ul" style="${UL}">${items.map((it) => `<li${it.text === null ? ' class="tf-empty" style="list-style:none"' : ''}>${esc(it.text ?? '')}${it.kids.length ? `<ul class="tf-ul2" style="${UL}list-style:circle">${it.kids.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`);
    } else if (l.kind === 'n') {
      if (l.level === 1) { n1++; n2 = 0; out.push(`<p class="tf-n1" style="${P}padding-left:20px;text-indent:-20px"><span class="tf-no" style="${NO}">${n1}.</span>${esc(l.text)}</p>`); }
      else { n2++; out.push(`<p class="tf-n2" style="${P}padding-left:48px;text-indent:-28px"><span class="tf-no" style="${NO}min-width:28px">${Math.max(1, n1)}.${n2}</span>${esc(l.text)}</p>`); }
    } else if (l.text) { n1 = 0; n2 = 0; out.push(`<p class="tf-p" style="${P}">${esc(l.text)}</p>`); }
  }
  return `<div class="tf">${out.join('')}</div>`;
}

// inline styles, so formatted text prints the same in the report, the issued report and on screen
const UL = 'margin:0 0 2px;padding-left:16px;', P = 'margin:0 0 2px;', NO = 'display:inline-block;text-indent:0;min-width:20px;font-variant-numeric:tabular-nums;';
