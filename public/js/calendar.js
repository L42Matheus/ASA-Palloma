import { addDays, api, avatar, closeButton, form, fullDate, h, isWeekend, longDate, openDialog,
  periodControls, periodRange, shortDate, tag, weekdayName } from './ui.js';
import { moveOperator, store } from './store.js';
import { linePicker, openProfile, pickedLine } from './profile.js';
import { vacationsView } from './vacations.js';

const period = { mode: 'week', anchor: '' };
let view = 'chart'; // 'chart' (dias por linha), 'schedule' (escala por dia) ou 'vacations' (férias do ano)
let year = 0;
let selectedId = 0;
let lineFilter = '';

const plural = (count) => `${count} ${count === 1 ? 'dia' : 'dias'}`;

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

/** Gráfico de colunas: uma coluna por linha, altura em dias. */
function columns(totals) {
  const highest = Math.max(5, ...totals.map((t) => t.days));
  const step = highest <= 5 ? 1 : highest <= 10 ? 2 : 5;
  const top = Math.ceil(highest / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const percent = (value) => `${(value / top) * 100}%`;
  return h('div', { class: 'chart' },
    h('div', { class: 'plot' },
      ticks.map((value) => h('div', { class: 'tick', style: `bottom:${percent(value)}`, 'aria-hidden': 'true' }, h('span', { class: 'num' }, value))),
      h('div', { class: 'cols' }, totals.map(({ line, days }) => h('div', {
        class: `col c${line.color}`, title: `${line.name}: ${plural(days)}`,
      }, h('b', { class: 'num' }, days), h('i', { style: `height:${percent(days)}` }))))),
    h('div', { class: 'names' }, totals.map(({ line }) => h('span', {}, line.name))));
}

function chartView(data, range) {
  const people = store.operators.filter((o) => o.active || data.assignments.some((a) => a.operator_id === o.id));
  if (!people.length) return h('p', { class: 'empty' }, 'Cadastre um colaborador para ver o gráfico.');
  const operator = people.find((o) => o.id === selectedId) ?? people[0];
  selectedId = operator.id;

  // Trechos do período em ordem, já cortados nas bordas da semana ou do mês.
  const stretches = data.assignments.filter((a) => a.operator_id === operator.id).map((a) => ({
    line: store.line(a.line_id),
    from: a.start_date < range.from ? range.from : a.start_date,
    to: a.end_date > range.to ? range.to : a.end_date,
  })).filter(({ from, to }) => from <= to).sort((a, b) => a.from.localeCompare(b.from));
  const days = new Map();
  for (const { line, from, to } of stretches) {
    const count = store.workedDays(operator.id, from, to);
    if (count) days.set(line, (days.get(line) || 0) + count);
  }
  const totals = [...days].map(([line, count]) => ({ line, days: count }));

  const strip = h('div', { class: 'people', role: 'group', 'aria-label': 'Colaborador' }, people.map((o) => h('button', {
    type: 'button', 'aria-pressed': String(o.id === operator.id), onclick: () => { selectedId = o.id; store.rerender(); },
  }, avatar(o), h('span', {}, o.name))));
  requestAnimationFrame(() => {
    const chosen = strip.querySelector('[aria-pressed=true]');
    strip.scrollLeft = chosen.offsetLeft - strip.offsetLeft - (strip.clientWidth - chosen.offsetWidth) / 2;
  });

  return [strip, h('section', { class: 'panel' },
    h('header', {}, h('h2', {}, `Dias de ${operator.name} em cada linha`),
      operator.active && h('button', { class: 'btn', type: 'button', onclick: () => openProfile(operator.id) }, 'Mover')),
    totals.length ? columns(totals) : h('p', { class: 'empty' }, store.count_from > store.today ? `A contagem começa em ${fullDate(store.count_from)}.` : 'Nenhum dia trabalhado em linha neste período.'),
    totals.length ? h('p', { class: 'muted small' }, 'Dias corridos até hoje, com fim de semana e sem férias, faltas e atestados.') : null,
    stretches.length ? h('div', { class: 'box' }, h('h2', {}, 'Por onde passou'), h('ol', { class: 'history' }, stretches.map(({ line, from, to }) =>
      h('li', {}, tag(line), h('span', { class: 'muted num' }, from === to ? shortDate(from) : `${shortDate(from)} a ${shortDate(to)}`,
        from > store.today ? ' (programado)' : ''))))) : null)];
}

// Na escala, a ausência ocupa o lugar da linha.
const AWAY = { vacation: { id: 'vacation', name: 'Férias', color: 0 }, falta: { id: 'falta', name: 'Falta', color: 'absent' }, atestado: { id: 'atestado', name: 'Atestado', color: 'absent' } };

function scheduleView(data, range) {
  const days = [];
  for (let day = range.from; day <= range.to; day = addDays(day, 1)) days.push(day);
  const lineOn = (operatorId, day) => data.assignments.find((a) =>
    a.operator_id === operatorId && a.start_date <= day && a.end_date >= day)?.line_id ?? null;
  if (lineFilter && !store.line(Number(lineFilter))) lineFilter = '';
  const present = new Set(data.assignments.filter((a) => !lineFilter || a.line_id === Number(lineFilter)).map((a) => a.operator_id));
  const people = store.operators.filter((o) => present.has(o.id) || (o.active && !lineFilter));
  const dayClass = (day) => `${isWeekend(day) ? 'weekend' : ''} ${day === store.today ? 'today' : ''}`;

  const row = (operator) => {
    const lines = days.map((day) => store.awayOn(operator.id, day)?.kind ?? lineOn(operator.id, day));
    return days.map((day, index) => {
      const line = AWAY[lines[index]] ?? (lines[index] && store.line(lines[index]));
      const starts = line && lines[index - 1] !== line.id;
      const ends = line && lines[index + 1] !== line.id;
      let length = 1;
      while (starts && lines[index + length] === line.id) length += 1;
      const title = `${operator.name}, ${longDate(day)}: ${line ? line.name : 'sem linha'}`;
      return h('td', { class: dayClass(day) }, h('button', {
        class: `slot ${line ? `on c${line.color}` : ''} ${starts ? 'starts' : ''} ${ends ? 'ends' : ''}`, type: 'button',
        title, 'aria-label': title, disabled: !operator.active || day < store.count_from, onclick: () => editDay(operator, day, lineOn(operator.id, day)),
      }), starts && h('span', { class: 'run', style: `width:${length * 100}%`, 'aria-hidden': 'true' }, h('span', {}, line.name)));
    });
  };

  const filter = h('select', { class: 'picker', 'aria-label': 'Filtrar por linha', onchange: (event) => { lineFilter = event.target.value; store.rerender(); } },
    h('option', { value: '' }, 'Todas as linhas'), store.lines.map((l) => h('option', { value: l.id }, l.name)));
  filter.value = lineFilter;

  return [
    h('div', { class: 'actions filters' }, filter, h('span', { class: 'muted small' }, 'Toque em um dia para trocar a linha.')),
    people.length ? h('div', { class: 'scroll' }, h('table', { class: `cal ${period.mode}` },
      h('thead', {}, h('tr', {}, h('th', { class: 'who', scope: 'col' }, 'Colaborador'), days.map((day) =>
        h('th', { class: dayClass(day), scope: 'col' }, h('small', {}, weekdayName(day)), Number(day.slice(8)))))),
      h('tbody', {}, people.map((operator) => h('tr', {},
        h('th', { class: 'who', scope: 'row' }, h('button', { type: 'button', onclick: () => openProfile(operator.id) }, avatar(operator, 'sm'), operator.name)),
        row(operator))))))
      : h('p', { class: 'empty' }, 'Ninguém nesta linha no período.'),
  ];
}

function yearControls() {
  const go = (next) => { year = next; store.rerender(); };
  return h('div', { class: 'actions period' }, h('div', { class: 'seg step', role: 'group', 'aria-label': 'Ano' },
    h('button', { type: 'button', 'aria-label': 'Ano anterior', onclick: () => go(year - 1) }, '‹'),
    h('button', { type: 'button', onclick: () => go(Number(store.today.slice(0, 4))) }, 'Ano atual'),
    h('button', { type: 'button', 'aria-label': 'Próximo ano', onclick: () => go(year + 1) }, '›')));
}

// Em dezembro, o que interessa já é o ano seguinte.
const startYear = () => { year ||= Number(store.today.slice(0, 4)) + (store.today.slice(5, 7) === '12' ? 1 : 0); };

/** Férias do ano como tela própria, aberta por Explorar. */
export function vacationsPage() {
  startYear();
  return [h('div', { class: 'head' }, h('h1', {}, `Férias de ${year}`), h('div', { class: 'actions controls' }, yearControls())), vacationsView(year)];
}

export async function calendarView() {
  period.anchor ||= store.today;
  startYear();
  const range = periodRange(period.mode, period.anchor);
  const vacations = view === 'vacations';
  const data = vacations ? null : await api('GET', `/calendar?from=${range.from}&to=${range.to}`);
  if (data) data.assignments = store.counted(data.assignments);
  const views = [['chart', 'Gráfico'], ['schedule', 'Escala'], ['vacations', 'Férias']];
  return [
    h('div', { class: 'head' }, h('h1', {}, vacations ? `Férias de ${year}` : range.label),
      h('div', { class: 'actions controls' },
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Visualização' }, views.map(([key, label]) => h('button', {
          type: 'button', 'aria-pressed': String(view === key), onclick: () => { view = key; store.rerender(); },
        }, label))),
        vacations ? yearControls() : periodControls(period, store.today, () => store.rerender()))),
    { chart: () => chartView(data, range), schedule: () => scheduleView(data, range), vacations: () => vacationsView(year) }[view](),
  ];
}
