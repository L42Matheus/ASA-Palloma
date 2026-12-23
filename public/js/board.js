import Sortable from '/vendor/sortable.js';
import { attempt, avatar, h, longDate, shortDate } from './ui.js';
import { moveOperator, refresh, store } from './store.js';
import { openProfile } from './profile.js';
import { editOperator } from './registry.js';

function card(operator) {
  const detail = operator.line_id === null ? operator.role
    : operator.until ? `até ${shortDate(operator.until)}` : `desde ${shortDate(operator.since)}`;
  return h('button', { class: 'card', type: 'button', 'data-id': operator.id, onclick: () => openProfile(operator.id) },
    avatar(operator), h('span', {}, h('b', {}, operator.name), detail && h('small', {}, detail)));
}

export function boardView() {
  const column = (line) => {
    const people = store.activeOperators.filter((o) => o.line_id === (line?.id ?? null));
    const cards = h('div', { class: 'cards', 'data-line': line?.id ?? '' }, people.map(card));
    Sortable.create(cards, {
      group: 'equipe', sort: false, animation: 120, delay: 180, delayOnTouchOnly: true, touchStartThreshold: 6,
      forceFallback: true, fallbackOnBody: true, fallbackTolerance: 5, scrollSensitivity: 90,
      ghostClass: 'ghost', fallbackClass: 'drag',
      onStart: () => document.body.classList.add('dragging'),
      onEnd: async ({ item, from, to }) => {
        document.body.classList.remove('dragging');
        if (from === to) return;
        const moved = await attempt(async () => {
          await moveOperator(store.operator(Number(item.dataset.id)), to.dataset.line ? Number(to.dataset.line) : null);
          return true;
        });
        if (!moved) await attempt(refresh);
      },
    });
    return h('section', { class: `line ${line ? `c${line.color}` : 'none'}`, 'aria-label': line?.name ?? 'Sem linha' },
      h('header', {}, h('h2', {}, line?.name ?? 'Sem linha'), h('span', { class: 'muted num' }, people.length)), cards);
  };
  return [
    h('div', { class: 'head team-head' },
      h('div', {}, h('h1', {}, 'Quem está em cada linha'),
        h('p', { class: 'muted' }, `Hoje, ${longDate(store.today)}.`),
        h('p', { class: 'muted small' }, `${matchMedia('(pointer: coarse)').matches ? 'Segure e arraste' : 'Arraste'} para mudar de linha. Toque para ver o histórico.`)),
      h('div', { class: 'actions' },
        store.manager && h('div', { class: 'manager' }, avatar(store.manager),
          h('div', {}, h('b', {}, store.manager.name), store.manager.role && h('p', { class: 'muted small' }, store.manager.role))),
        h('button', { class: 'btn', type: 'button', onclick: () => editOperator() }, 'Novo operador'))),
    h('div', { class: 'board' }, store.activeLines.map(column), column(null)),
  ];
}
