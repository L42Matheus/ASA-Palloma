/** Cria um elemento. Texto entra sempre como texto, nunca como HTML. */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (key === 'class') element.className = value;
    else if (key === 'value') element.value = value;
    else element.setAttribute(key, value === true ? '' : value);
  }
  element.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return element;
}

export async function api(method, path, body) {
  const isBlob = body instanceof Blob;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? {} : { 'Content-Type': isBlob ? body.type : 'application/json' },
      body: body === undefined || isBlob ? body : JSON.stringify(body),
    });
  } catch {
    throw new Error('Sem conexão. Verifique a internet e tente de novo.');
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== '/login') window.dispatchEvent(new Event('session-ended'));
  if (!response.ok) throw new Error(data.error || 'Algo deu errado. Tente de novo.');
  return data;
}

let toastTimer;
export function toast(message, ...actions) {
  const root = document.getElementById('toast');
  clearTimeout(toastTimer);
  root.replaceChildren(h('div', {}, h('span', {}, message), actions.map(([label, run]) =>
    h('button', { class: 'link', type: 'button', onclick: () => { root.replaceChildren(); attempt(run); } }, label))));
  toastTimer = setTimeout(() => root.replaceChildren(), actions.length ? 9000 : 4000);
}

/** Executa uma ação e mostra o erro, se houver. */
export async function attempt(run) {
  try { return await run(); } catch (error) { toast(error.message); return undefined; }
}

export function openDialog(label, build) {
  const dialog = h('dialog', { 'aria-label': label });
  const close = () => dialog.close();
  dialog.append(h('div', { class: 'sheet' }, build(close)));
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('mousedown', (event) => { if (event.target === dialog) close(); });
  document.body.append(dialog);
  dialog.showModal();
  return close;
}

export const closeButton = (close) =>
  h('button', { class: 'close', type: 'button', 'aria-label': 'Fechar', onclick: close }, '×');

/** Foto ou iniciais. Quem não tem `id` é a gestão. */
export function avatar(operator, size = '') {
  if (operator.photo) {
    return h('img', { class: `avatar ${size}`, alt: '', draggable: 'false', src: `/api/${operator.id ? `operators/${operator.id}` : 'manager'}/photo?v=${operator.photo}` });
  }
  const words = operator.name.split(' ');
  const initials = words.length > 1 ? words[0][0] + words.at(-1)[0] : operator.name.slice(0, 2);
  return h('span', { class: `avatar ${size}`, 'aria-hidden': 'true' }, initials.toUpperCase());
}

export const tag = (line) => h('span', { class: `tag c${line.color}` }, h('i', { class: 'dot' }), line.name);

/** Siglas de três letras, usadas onde o nome da linha não cabe. */
export function abbreviations(lines) {
  const result = new Map();
  const used = new Set();
  for (const line of lines) {
    const plain = line.name.normalize('NFD').replace(/[^\p{L}\p{N} ]/gu, '').toUpperCase();
    const words = plain.split(' ').filter(Boolean);
    const options = [plain.replace(/ /g, '').slice(0, 3), words.map((w) => w[0]).join('').slice(0, 3),
      ...Array.from({ length: 99 }, (_, i) => plain.slice(0, 2) + (i + 2))];
    const pick = options.find((option) => option && !used.has(option)) || '?';
    used.add(pick);
    result.set(line.id, pick);
  }
  return result;
}

// Datas são sempre texto AAAA-MM-DD; o cálculo é feito em UTC para não mudar de dia.
const utc = (date) => new Date(`${date}T00:00:00Z`);
const format = (options) => {
  const formatter = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', ...options });
  return (date) => formatter.format(utc(date));
};
export const shortDate = format({ day: '2-digit', month: '2-digit' });
export const fullDate = format({ day: '2-digit', month: '2-digit', year: 'numeric' });
export const longDate = format({ weekday: 'long', day: 'numeric', month: 'long' });
export const monthName = format({ month: 'long', year: 'numeric' });
export const weekdayName = (date) => format({ weekday: 'short' })(date).replace('.', '');
export const isWeekend = (date) => [0, 6].includes(utc(date).getUTCDay());
export function addDays(date, amount) {
  const parsed = utc(date);
  parsed.setUTCDate(parsed.getUTCDate() + amount);
  return parsed.toISOString().slice(0, 10);
}
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 86400000) + 1;

export function periodRange(mode, anchor) {
  if (mode === 'week') {
    const from = addDays(anchor, -((utc(anchor).getUTCDay() + 6) % 7));
    return { from, to: addDays(from, 6), label: `${shortDate(from)} a ${fullDate(addDays(from, 6))}` };
  }
  const from = `${anchor.slice(0, 7)}-01`;
  const next = addDays(from, 32).slice(0, 7);
  const label = monthName(from);
  return { from, to: addDays(`${next}-01`, -1), label: label[0].toUpperCase() + label.slice(1) };
}

/** Controles de semana/mês e navegação, compartilhados entre as telas. */
export function periodControls(period, today, onchange) {
  const range = periodRange(period.mode, period.anchor);
  const go = (changes) => { Object.assign(period, changes); onchange(); };
  return h('div', { class: 'actions' },
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Período' },
      [['week', 'Semana'], ['month', 'Mês']].map(([mode, label]) => h('button', {
        type: 'button', 'aria-pressed': String(period.mode === mode), onclick: () => go({ mode }),
      }, label))),
    h('button', { class: 'btn', type: 'button', 'aria-label': 'Período anterior', onclick: () => go({ anchor: addDays(range.from, -1) }) }, '‹'),
    h('button', { class: 'btn', type: 'button', onclick: () => go({ anchor: today }) }, 'Hoje'),
    h('button', { class: 'btn', type: 'button', 'aria-label': 'Próximo período', onclick: () => go({ anchor: addDays(range.to, 1) }) }, '›'));
}

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
export const formatNumber = (value) => number.format(value);
/** Lê "1.250,5" ou "1250.5". Vazio vira null; texto inválido vira NaN. */
export function parseNumber(value) {
  const clean = value.trim();
  if (!clean) return null;
  return Number(clean.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.'));
}

export function field(label, input) {
  return h('label', { class: 'field' }, h('span', {}, label), input);
}

/** Formulário que mostra o erro no próprio lugar e trava o botão enquanto salva. */
export function form(submitLabel, fields, onsubmit, ...extra) {
  const error = h('p', { class: 'error', role: 'alert' });
  const button = h('button', { class: 'btn primary', type: 'submit' }, submitLabel);
  return h('form', {
    class: 'sheet', style: 'padding:0',
    onsubmit: async (event) => {
      event.preventDefault();
      error.textContent = '';
      button.disabled = true;
      try { await onsubmit(new FormData(event.target)); } catch (problem) { error.textContent = problem.message; }
      button.disabled = false;
    },
  }, fields, error, h('div', { class: 'actions' }, button, extra));
}
