// Formatting toolbar for observation text boxes (v3.42): bullets (the default), paragraph numbers, two levels each.
// The text stays plain (js/textfmt.js reads it); this module only edits it. Core module: used by the section
// Observations pages and the small tank checklist comments.
import { lineFor, parseLine, renumber } from '../textfmt.js';
import { onAction } from './actions.js';

const BTN = [['bul', '•', 'Bullets'], ['num', '1.', 'Paragraph numbers'], ['out', '⇤', 'Up a level (Shift+Tab)'], ['in', '⇥', 'Down a level (Tab)'], ['plain', '¶', 'Plain text']];
/** The toolbar; put it with a textarea that has data-fmt, inside one element with class "tf-wrap". */
export const fmtBar = () => `<div class="tf-bar" role="toolbar" aria-label="Text format">${BTN.map(([op, l, t]) => `<button type="button" class="tf-b" data-act="tf" data-op="${op}" title="${t}" aria-label="${t}">${l}</button>`).join('')}</div>`;
/** A formatted text box: the toolbar over the textarea. */
export const fmtArea = (textareaHTML) => `<div class="tf-wrap">${fmtBar()}${textareaHTML.replace('<textarea ', '<textarea data-fmt ')}</div>`;

/** The lines the selection touches: [first, last] line indexes. */
function lineSpan(ta) {
  const v = ta.value, a = ta.selectionStart, b = Math.max(a, ta.selectionEnd - (ta.selectionEnd > a && v[ta.selectionEnd - 1] === '\n' ? 1 : 0));
  const first = v.slice(0, a).split('\n').length - 1, last = v.slice(0, b).split('\n').length - 1;
  return [first, last];
}
/** Put new text in, keep the selection on the same lines, renumber, and let the page save it. */
function setText(ta, lines, first, last, caretAtEnd) {
  const v = renumber(lines.join('\n')), L = v.split('\n');
  ta.value = v;
  const start = L.slice(0, first).join('\n').length + (first ? 1 : 0), end = L.slice(0, last + 1).join('\n').length;
  ta.setSelectionRange(caretAtEnd ? end : start, end);
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  ta.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Apply a toolbar action to the lines in the selection. */
export function applyFmt(ta, op) {
  const lines = ta.value.split('\n'), [first, last] = lineSpan(ta), sel = lines.slice(first, last + 1).map(parseLine);
  const allKind = (k) => sel.every((l) => l.kind === k || !l.text);
  const out = sel.map((l) => {
    if (!l.text && l.kind === 'p' && op !== 'bul' && op !== 'num') return l; // a blank line stays blank; an empty list item can still change level
    if (op === 'bul') return allKind('b') ? { ...l, kind: 'p', level: 1 } : { ...l, kind: 'b', level: l.kind === 'p' ? 1 : l.level };
    if (op === 'num') return allKind('n') ? { ...l, kind: 'p', level: 1 } : { ...l, kind: 'n', level: l.kind === 'p' ? 1 : l.level };
    if (op === 'in') return l.kind === 'p' ? { ...l, kind: 'b', level: 2 } : { ...l, level: 2 };
    if (op === 'out') return { ...l, level: 1 };
    return { ...l, kind: 'p', level: 1 };
  });
  lines.splice(first, last - first + 1, ...out.map((l) => lineFor(l)));
  setText(ta, lines, first, last, first === last);
}

// keep the cursor in the text box when a toolbar button is pressed
document.addEventListener('mousedown', (e) => { if (e.target.closest?.('.tf-bar')) e.preventDefault(); });
onAction({ 'tf': async (el) => { const ta = el.closest('.tf-wrap')?.querySelector('textarea[data-fmt]'); if (ta && !ta.disabled) { ta.focus(); applyFmt(ta, el.dataset.op); } } });

document.addEventListener('keydown', (e) => {
  const ta = e.target;
  if (!ta?.matches?.('textarea[data-fmt]') || ta.disabled || ta.readOnly || e.isComposing) return;
  const v = ta.value;
  // bullets are the default: the first thing typed into an empty box starts a bullet
  if (v === '' && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
    e.preventDefault(); ta.value = '• ' + e.key; ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.dispatchEvent(new Event('input', { bubbles: true })); return;
  }
  const lines = v.split('\n'), [i] = lineSpan(ta), cur = parseLine(lines[i] ?? '');
  if (cur.kind === 'p') return;
  if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); applyFmt(ta, e.shiftKey ? 'out' : 'in'); return; }
  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && ta.selectionStart === ta.selectionEnd) {
    e.preventDefault();
    if (!cur.text) { lines[i] = ''; setText(ta, lines, i, i, true); return; } // Enter on an empty item ends the list
    const at = ta.selectionStart, lineStart = lines.slice(0, i).join('\n').length + (i ? 1 : 0);
    const head = lines[i].slice(0, at - lineStart), tail = lines[i].slice(at - lineStart);
    lines.splice(i, 1, head, lineFor({ ...cur, text: tail.trimStart() }, 1, 1));
    setText(ta, lines, i + 1, i + 1, false);
    // the cursor goes after the new line's marker
    const L = ta.value.split('\n'), pos = L.slice(0, i + 1).join('\n').length + 1 + (L[i + 1].length - tail.trimStart().length);
    ta.setSelectionRange(pos, pos);
  }
});
