import { api, attempt, avatar, closeButton, field, form, h, longDate, monthName, openDialog, shortDate, toast } from './ui.js';
import { refresh, store } from './store.js';

export const KINDS = { falta: 'Falta', atestado: 'Atestado' };
const span = (a) => (a.start_date === a.end_date ? shortDate(a.start_date) : `${shortDate(a.start_date)} a ${shortDate(a.end_date)}`);

export function editAbsence({ absence, operatorId } = {}) {
  const operator = store.operator(absence?.operator_id ?? operatorId);
  const title = absence ? `${KINDS[absence.kind]} de ${operator.name}` : 'Registrar falta ou atestado';
  const who = h('select', { name: 'operator' }, store.activeOperators.map((o) => h('option', { value: o.id }, o.name)));
  if (operator) who.value = operator.id;
  openDialog(title, (close) => [
    h('header', {}, operator && avatar(operator), h('div', {}, h('h2', {}, title)), closeButton(close)),
    form('Salvar', [
      absence ? null : field('Colaborador', who),
      h('fieldset', { class: 'chips', 'aria-label': 'Tipo' }, Object.entries(KINDS).map(([value, label]) => h('label', {},
        h('input', { type: 'radio', name: 'kind', value, checked: value === (absence?.kind ?? 'falta') }), label))),
      h('div', { class: 'pair dates' },
        field('Primeiro dia', h('input', { type: 'date', name: 'start', required: true, value: absence?.start_date ?? store.today })),
        field('Último dia', h('input', { type: 'date', name: 'end', value: absence && absence.end_date !== absence.start_date ? absence.end_date : '' }))),
      h('p', { class: 'muted small' }, 'Se foi um dia só, deixe o último dia vazio.'),
    ], async (data) => {
      await api(absence ? 'PATCH' : 'POST', absence ? `/absences/${absence.id}` : '/absences', {
        operator_id: Number(data.get('operator')), kind: data.get('kind'), start_date: data.get('start'), end_date: data.get('end') || null,
      });
      await refresh();
      close();
      toast('Registro salvo.');
    }, absence && h('button', { class: 'btn danger', type: 'button', onclick: () => attempt(async () => {
      await api('DELETE', `/absences/${absence.id}`);
      await refresh();
      close();
      toast('Registro retirado.');
    }) }, 'Retirar')),
  ]);
}

/** Quem está presente hoje e sabe operar a linha da pessoa ausente. */
function cover(operator) {
  if (!operator.line_id) return 'Sem linha definida hoje.';
  const line = store.line(operator.line_id);
  const able = store.trainedOn(line.id).filter((o) => o.id !== operator.id && !store.awayOn(o.id, store.today));
  if (!able.length) return `${line.name}: ninguém mais presente está marcado em Quem sabe operar.`;
  return `Podem cobrir ${line.name}: ${able.map((o) => {
    if (o.line_id === line.id) return `${o.name} (já está nela)`;
    return o.line_id ? `${o.name} (em ${store.line(o.line_id).name})` : o.name;
  }).join(', ')}.`;
}

export function absencesPage() {
  const { today } = store;
  const now = store.activeOperators.map((operator) => ({ operator, away: store.awayOn(operator.id, today) })).filter((x) => x.away);
  const groups = Map.groupBy(store.absences, (a) => a.start_date.slice(0, 7));
  return [
    h('div', { class: 'head' }, h('h1', {}, 'Faltas e atestados'),
      h('button', { class: 'btn primary wide', type: 'button', onclick: () => editAbsence() }, 'Registrar falta ou atestado')),
    h('section', { class: 'panel' }, h('header', {}, h('h2', {}, 'Fora hoje'), h('span', { class: 'muted small' }, longDate(today))),
      now.length ? h('ul', { class: 'away-list' }, now.map(({ operator, away }) => h('li', {}, avatar(operator),
        h('div', {}, h('b', {}, operator.name), ` ${{ vacation: 'de férias', falta: 'com falta', atestado: 'de atestado' }[away.kind]}${away.end_date > today ? ` até ${shortDate(away.end_date)}` : ''}`,
          h('p', { class: 'muted small' }, cover(operator))))))
        : h('p', { class: 'muted' }, 'Todos presentes.')),
    [...groups].map(([month, list]) => h('section', { class: 'group' }, h('h2', {}, monthName(`${month}-01`)),
      h('ul', { class: 'rows' }, list.map((a) => {
        const operator = store.operator(a.operator_id);
        return h('li', {}, avatar(operator), h('div', { class: 'grow' }, h('b', {}, operator.name),
          h('p', { class: 'muted small' }, `${KINDS[a.kind]}, ${span(a)}`)),
        operator.active ? h('button', { class: 'btn', type: 'button', 'aria-label': `Editar ${KINDS[a.kind].toLowerCase()} de ${operator.name}`, onclick: () => editAbsence({ absence: a }) }, 'Editar') : null);
      })))),
    store.absences.length ? null : h('p', { class: 'empty' }, 'Nenhuma falta ou atestado registrado.'),
  ];
}
