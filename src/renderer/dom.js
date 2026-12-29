// Small helpers for building the page. Text is always added as text, never as HTML, so names of
// files and projects can not inject anything.

/** el('button.primary', { onclick: save }, 'Save') */
export function el(selector, props = {}, ...children) {
  const [tag, ...classes] = selector.split('.');
  const node = document.createElement(tag || 'div');
  if (classes.length) node.className = classes.join(' ');
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('aria-') || key === 'role' || key === 'for') node.setAttribute(key, value);
    else node[key] = value;
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

/** A labelled input. 'hint' is shown below it. */
export function field(label, input, hint) {
  return el('label.field', {}, el('span.label', {}, label), input, hint && el('span.hint', {}, hint));
}

export function checkbox(label, props = {}) {
  const input = el('input', { type: 'checkbox', ...props });
  return { input, node: el('label.check', {}, input, el('span', {}, label)) };
}

export function message(kind, text) {
  return el(`p.message.${kind}`, { role: kind === 'error' ? 'alert' : 'status' }, text);
}

export const loading = (text) => el('p.loading', { role: 'status' }, el('span.spinner'), text);

export function formatSize(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let value = Number(bytes) || 0;
  let unit = 0;
  while (value >= 999.5 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${unit && value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
