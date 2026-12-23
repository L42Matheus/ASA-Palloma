import { addDays, api, downloadIcon, formatNumber, fullDate, h, monthName } from './ui.js';
import { store } from './store.js';

let month = '';

export async function summaryPage() {
  const current = store.today.slice(0, 7);
  month ||= current;
  const data = await api('GET', `/summary?month=${month}`);
  const go = (next) => { month = next; store.rerender(); };
  const title = monthName(`${month}-01`);
  const total = (key) => data.people.reduce((sum, p) => sum + p[key], 0);
  const row = (label, value) => h('li', {}, h('span', {}, label), h('b', { class: 'num' }, value));
  const open = data.requests.filter((r) => ['pending', 'partial'].includes(r.status)).length;
  return [
    h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Resumo do mês'), h('p', { class: 'muted' }, title[0].toUpperCase() + title.slice(1))),
      h('div', { class: 'actions controls' }, h('div', { class: 'seg step', role: 'group', 'aria-label': 'Mês' },
        h('button', { type: 'button', 'aria-label': 'Mês anterior', onclick: () => go(addDays(`${month}-01`, -1).slice(0, 7)) }, '‹'),
        h('button', { type: 'button', onclick: () => go(current) }, 'Mês atual'),
        h('button', { type: 'button', 'aria-label': 'Próximo mês', disabled: month >= current, onclick: () => go(addDays(`${month}-01`, 32).slice(0, 7)) }, '›')))),
    h('a', { class: 'btn primary wide download', href: `/api/summary.pdf?month=${month}`, download: `resumo-${month}.pdf` }, downloadIcon(), 'Baixar PDF'),
    data.count_from > data.last || data.count_from > store.today
      ? h('div', { class: 'warning notice' }, `Os dias, as faltas e a produção contam a partir de ${fullDate(data.count_from)}.`) : null,
    h('div', { class: 'panels' },
      h('section', { class: 'panel' }, h('header', {}, h('h2', {}, 'No mês')), h('ul', { class: 'history' },
        row('Dias de falta', total('falta')), row('Dias de atestado', total('atestado')), row('Dias de férias', total('vacation')),
        row('Pedidos ao almoxarifado', data.requests.length), row('Pedidos a receber', open))),
      h('section', { class: 'panel' }, h('header', {}, h('h2', {}, 'Dias em cada linha')), h('ul', { class: 'history' }, data.people.map((p) =>
        h('li', {}, h('span', {}, p.name), h('span', { class: 'muted right' }, p.lines.map((l) => `${l.name}: ${l.days}`).join(', ') || '-'))))),
      data.production.length ? h('section', { class: 'panel' }, h('header', {}, h('h2', {}, 'Produção')), h('ul', { class: 'history' }, data.production.map((p) =>
        h('li', {}, h('span', {}, p.operator, ' ', h('span', { class: 'muted' }, p.line)), h('b', { class: 'num' }, `${formatNumber(p.total)} ${p.unit}`))))) : null),
  ];
}
