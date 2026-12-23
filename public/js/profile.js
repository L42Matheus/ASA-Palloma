import { api, attempt, avatar, closeButton, field, form, formatNumber, fullDate, h, openDialog, tag } from './ui.js';
import { moveOperator, store } from './store.js';
import { editOperator } from './registry.js';
import { editAbsence } from './absences.js';
import { editOperatorSkills } from './skills.js';

/** Campos para escolher a linha; `selected` é o id atual ou null. */
export function linePicker(selected) {
  const option = (value, checked, content) => h('label', {},
    h('input', { type: 'radio', name: 'line', value, checked }), content);
  return h('fieldset', { class: 'chips lines', 'aria-label': 'Linha' },
    store.activeLines.map((line) => option(line.id, line.id === selected, tag(line))),
    option('', selected === null, 'Sem linha'));
}
export const pickedLine = (data) => (data.get('line') ? Number(data.get('line')) : null);

export async function openProfile(id) {
  const operator = store.operator(id);
  const history = await attempt(() => api('GET', `/operators/${id}/history`));
  if (!history) return;
  const { today } = store;
  const periods = store.counted(history.periods);
  const production = history.production.filter((entry) => entry.date >= (store.count_from ?? ''));
  const known = store.activeLines.filter((line) => store.skills.some((s) => s.operator_id === id && s.line_id === line.id));
  const days = new Map();
  for (const period of periods) {
    const count = store.workedDays(id, period.start_date, period.end_date ?? today);
    if (count) days.set(period.line_id, (days.get(period.line_id) || 0) + count);
  }
  const plural = (count) => `${count} ${count === 1 ? 'dia' : 'dias'}`;
  const describe = (period) => {
    if (period.start_date === period.end_date) return fullDate(period.start_date);
    return period.end_date ? `${fullDate(period.start_date)} a ${fullDate(period.end_date)}`
      : `desde ${fullDate(period.start_date)}`;
  };

  openDialog(operator.name, (close) => [
    h('header', {}, avatar(operator, 'lg'),
      h('div', {}, h('h1', {}, operator.name),
        operator.full_name && h('p', {}, operator.full_name),
        operator.role && h('p', { class: 'muted small' }, operator.role),
        h('button', { class: 'link', type: 'button', onclick: () => { close(); editOperator(operator); } }, 'Editar perfil e foto')),
      closeButton(close)),
    operator.active ? h('section', { class: 'box' }, h('h2', {}, 'Mover para'),
      form('Mover', [
        h('div', { class: 'pair dates' },
          field('A partir de', h('input', { type: 'date', name: 'from', value: today, required: true })),
          field('Até (opcional)', h('input', { type: 'date', name: 'to' }))),
        linePicker(operator.line_id),
      ], async (data) => {
        await moveOperator(operator, pickedLine(data), { from: data.get('from'), to: data.get('to') });
        close();
      })) : null,
    operator.active ? h('section', { class: 'box' }, h('h2', {}, 'Sabe operar'),
      known.length ? h('div', { class: 'tags' }, known.map(tag)) : h('p', { class: 'muted' }, 'Nenhuma linha marcada.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => { close(); editOperatorSkills(operator); } }, 'Marcar linhas'),
        h('button', { class: 'btn', type: 'button', onclick: () => { close(); editAbsence({ operatorId: operator.id }); } }, 'Registrar falta'))) : null,
    h('section', { class: 'box' }, h('h2', {}, 'Dias em cada linha'),
      days.size ? h('ul', { class: 'history' }, [...days].sort((a, b) => b[1] - a[1]).map(([lineId, count]) =>
        h('li', {}, tag(store.line(lineId)), h('span', { class: 'num' }, plural(count)))))
        : h('p', { class: 'muted' }, store.count_from > today ? `A contagem começa em ${fullDate(store.count_from)}.` : 'Ainda não passou por nenhuma linha.')),
    periods.length ? h('section', { class: 'box' }, h('h2', {}, 'Histórico'),
      h('ul', { class: 'history' }, periods.map((period) => h('li', {}, tag(store.line(period.line_id)),
        h('span', { class: 'num muted' }, describe(period), period.start_date > today ? ' (programado)' : ''))))) : null,
    production.length ? h('section', { class: 'box' }, h('h2', {}, 'Produção lançada'),
      h('ul', { class: 'history' }, production.map((entry) => {
        const line = store.line(entry.line_id);
        return h('li', {}, h('span', {}, fullDate(entry.date), ' ', h('span', { class: 'muted' }, line.name)),
          h('b', { class: 'num' }, `${formatNumber(entry.quantity)} ${line.unit}`));
      }))) : null,
  ]);
}
