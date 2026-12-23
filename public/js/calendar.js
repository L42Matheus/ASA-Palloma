import { abbreviations, addDays, api, avatar, closeButton, form, formatNumber, h, isWeekend, longDate, openDialog,
  periodControls, periodRange, tag, weekdayName } from './ui.js';
import { moveOperator, store } from './store.js';
import { linePicker, openProfile, pickedLine } from './profile.js';

const period = { mode: 'week', anchor: '' };
let lineFilter = '';

function editDay(operator, day, lineId) {
  openDialog(`${operator.name}, ${longDate(day)}`, (close) => [
    h('header', {}, avatar(operator), h('div', {}, h('h2', {}, operator.name), h('p', { class: 'muted' }, longDate(day))), closeButton(close)),
    form('Salvar', [
      linePicker(lineId),
      h('fieldset', { class: 'chips', 'aria-label': 'Validade' },
        h('label', {}, h('input', { type: 'radio', name: 'span', value: 'day', checked: true }), 'Só neste dia'),
        h('label', {}, h('input', { type: 'radio', name: 'span', value: 'on' }), 'Deste dia em diante')),
    ], async (data) => {
      await moveOperator(operator, pickedLine(data), { from: day, to: data.get('span') === 'day' ? day : null });
      close();
    }),
  ]);
}

export async function calendarView() {
  period.anchor ||= store.today;
  const range = periodRange(period.mode, period.anchor);
  const data = await api('GET', `/calendar?from=${range.from}&to=${range.to}`);
  const days = [];
  for (let day = range.from; day <= range.to; day = addDays(day, 1)) days.push(day);
  const short = abbreviations(store.lines);
  const lineOn = (operatorId, day) => data.assignments.find((a) =>
    a.operator_id === operatorId && a.start_date <= day && a.end_date >= day)?.line_id ?? null;
  const quantities = new Map(data.production.map((p) => [`${p.operator_id}/${p.line_id}/${p.date}`, p.quantity]));

  if (lineFilter && !store.line(Number(lineFilter))) lineFilter = '';
  const present = new Set(data.assignments.filter((a) => !lineFilter || a.line_id === Number(lineFilter)).map((a) => a.operator_id));
  const people = store.operators.filter((o) => present.has(o.id) || (o.active && !lineFilter));
  const shownLines = store.lines.filter((l) => l.active || data.assignments.some((a) => a.line_id === l.id));
  const dayClass = (day) => `${isWeekend(day) ? 'weekend' : ''} ${day === store.today ? 'today' : ''}`;

  const cell = (operator, day) => {
    const lineId = lineOn(operator.id, day);
    const line = lineId && store.line(lineId);
    const quantity = line && quantities.get(`${operator.id}/${line.id}/${day}`);
    const amount = quantity === undefined || !line ? '' : `${formatNumber(quantity)} ${line.unit}`;
    const title = `${operator.name}, ${longDate(day)}: ${line ? line.name : 'sem linha'}${amount && `, ${amount}`}`;
    return h('td', { class: dayClass(day) }, h('button', {
      class: `slot ${line ? `on c${line.color}` : ''}`, type: 'button', title, 'aria-label': title,
      disabled: !operator.active, onclick: () => editDay(operator, day, lineId),
    }, line && [h('span', { class: 'full' }, line.name), h('span', { class: 'abbr' }, short.get(line.id))],
    amount && period.mode === 'week' && h('small', { class: 'num' }, amount)));
  };

  const filter = h('select', { class: 'picker', 'aria-label': 'Filtrar por linha', onchange: (event) => { lineFilter = event.target.value; store.rerender(); } },
    h('option', { value: '' }, 'Todas as linhas'), store.lines.map((l) => h('option', { value: l.id }, l.name)));
  filter.value = lineFilter;

  return [
    h('div', { class: 'head' },
      h('div', {}, h('h1', {}, range.label), h('p', { class: 'muted' }, 'Toque em um dia para trocar a linha do operador.')),
      h('div', { class: 'actions' }, filter, periodControls(period, store.today, () => store.rerender()))),
    h('ul', { class: 'legend' }, shownLines.map((line) => h('li', {}, tag(line), h('span', { class: 'muted small' }, short.get(line.id))))),
    people.length ? h('div', { class: 'scroll' }, h('table', { class: `cal ${period.mode}` },
      h('thead', {}, h('tr', {}, h('th', { class: 'who', scope: 'col' }, 'Operador'), days.map((day) =>
        h('th', { class: dayClass(day), scope: 'col' }, h('small', {}, weekdayName(day)), Number(day.slice(8)))))),
      h('tbody', {}, people.map((operator) => h('tr', {},
        h('th', { class: 'who', scope: 'row' }, h('button', { type: 'button', onclick: () => openProfile(operator.id) }, avatar(operator, 'sm'), operator.name)),
        days.map((day) => cell(operator, day)))))))
      : h('p', { class: 'empty' }, 'Ninguém nesta linha no período.'),
  ];
}
