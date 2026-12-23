import { addDays, api, attempt, avatar, closeButton, field, form, h, monthName, openDialog, shortDate, toast } from './ui.js';
import { refresh, store } from './store.js';

const months = (year) => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
const nameOf = (month) => { const name = monthName(`${month}-01`).split(' ')[0]; return name[0].toUpperCase() + name.slice(1); };
const span = (v) => (v.start_date ? [v.start_date, v.end_date]
  : [`${v.month}-01`, addDays(`${addDays(`${v.month}-01`, 32).slice(0, 7)}-01`, -1)]);

function editVacation({ vacation, operatorId = null, month }) {
  const operator = store.operator(vacation?.operator_id ?? operatorId);
  const title = vacation ? `Férias de ${operator.name}` : 'Marcar férias';
  const who = h('select', { name: 'operator' }, store.activeOperators.map((o) => h('option', { value: o.id }, o.name)));
  if (operator) who.value = operator.id;
  const initial = vacation?.month ?? month;
  const monthSelect = h('select', { name: 'month' }, months(initial.slice(0, 4)).map((m) => h('option', { value: m.slice(5) }, nameOf(m))));
  monthSelect.value = initial.slice(5);
  openDialog(title, (close) => [
    h('header', {}, operator && avatar(operator), h('div', {}, h('h2', {}, title)), closeButton(close)),
    form('Salvar', [
      vacation ? null : field('Colaborador', who),
      h('div', { class: 'pair' }, field('Mês', monthSelect),
        field('Ano', h('input', { type: 'number', name: 'year', required: true, min: 2020, max: 2100, value: initial.slice(0, 4) }))),
      h('div', { class: 'pair' },
        field('Primeiro dia', h('input', { type: 'date', name: 'start', value: vacation?.start_date ?? '' })),
        field('Último dia', h('input', { type: 'date', name: 'end', value: vacation?.end_date ?? '' }))),
      h('p', { class: 'muted small' }, 'Os dias são opcionais. Com eles, o app mostra quem está de férias e não conta esses dias na linha.'),
    ], async (data) => {
      await api(vacation ? 'PATCH' : 'POST', vacation ? `/vacations/${vacation.id}` : '/vacations', {
        operator_id: Number(data.get('operator')), month: `${data.get('year')}-${data.get('month')}`, start_date: data.get('start') || null, end_date: data.get('end') || null,
      });
      await refresh();
      close();
    }, vacation && h('button', { class: 'btn danger', type: 'button', onclick: () => attempt(async () => {
      await api('DELETE', `/vacations/${vacation.id}`);
      await refresh();
      close();
      toast(`Férias de ${operator.name} retiradas.`);
    }) }, 'Retirar')),
  ]);
}

/** Avisos de pessoas da mesma linha fora ao mesmo tempo, considerando a linha em que estão hoje. */
function clashes(vacations) {
  const result = [];
  vacations.forEach((a, index) => vacations.slice(index + 1).forEach((b) => {
    const [first, second] = [store.operator(a.operator_id), store.operator(b.operator_id)];
    const [[aFrom, aTo], [bFrom, bTo]] = [span(a), span(b)];
    if (first.id !== second.id && first.line_id && first.line_id === second.line_id && aFrom <= bTo && bFrom <= aTo) {
      result.push({ month: aFrom > bFrom ? a.month : b.month, text: `${first.name} e ${second.name} são da mesma linha (${store.line(first.line_id).name}).` });
    }
  }));
  return result;
}

export function vacationsView(year) {
  const active = store.vacations.filter((v) => store.operator(v.operator_id)?.active);
  const ofYear = active.filter((v) => v.month.startsWith(String(year)));
  // Antes do início da contagem as linhas ainda são provisórias, então não há o que avisar.
  const warnings = store.count_from > store.today ? [] : clashes(active);
  const missing = store.activeOperators.filter((o) => !ofYear.some((v) => v.operator_id === o.id));
  const thisMonth = store.today.slice(0, 7);
  const firstMonth = thisMonth.startsWith(String(year)) ? thisMonth : `${year}-01`;

  const person = (operator, detail, onclick) => h('button', { class: 'card', type: 'button', onclick }, avatar(operator),
    h('span', {}, h('b', {}, operator.name), h('small', {}, detail)));
  return [
    h('button', { class: 'btn primary wide', type: 'button', onclick: () => editVacation({ month: firstMonth }) }, 'Marcar férias'),
    h('div', { class: 'months' }, months(year).map((month) => {
      const list = ofYear.filter((v) => v.month === month);
      return h('section', { class: `panel month-card ${month === thisMonth ? 'now' : ''} ${list.length ? '' : 'free'}` },
        h('header', {}, h('h2', {}, nameOf(month)), list.length ? h('span', { class: 'muted num' }, list.length) : h('span', { class: 'muted small' }, 'Ninguém')),
        list.length ? h('div', { class: 'duo' }, list.map((v) => person(store.operator(v.operator_id),
          v.start_date ? `${shortDate(v.start_date)} a ${shortDate(v.end_date)}` : 'dias a definir', () => editVacation({ vacation: v })))) : null,
        warnings.filter((w) => w.month === month).map((w) => h('p', { class: 'warning small' }, `Atenção: ${w.text}`)));
    })),
    missing.length ? h('section', { class: 'panel' }, h('header', {}, h('h2', {}, `Sem férias marcadas em ${year}`)),
      h('div', { class: 'duo' }, missing.map((o) => person(o, 'marcar', () => editVacation({ operatorId: o.id, month: firstMonth }))))) : null,
  ];
}
