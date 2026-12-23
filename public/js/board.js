import Sortable from '/vendor/sortable.js';
import { attempt, avatar, h, longDate, shortDate } from './ui.js';
import { moveOperator, refresh, store } from './store.js';
import { openProfile } from './profile.js';

function card(operator) {
  const away = store.awayOn(operator.id, store.today);
  const since = store.count_from > operator.since ? store.count_from : operator.since;
  let detail = operator.role;
  if (away) {
    const until = away.end_date > store.today ? ` até ${shortDate(away.end_date)}` : '';
    detail = { vacation: 'De férias', falta: until ? 'Falta' : 'Faltou', atestado: 'Atestado' }[away.kind] + until;
  } else if (operator.line_id !== null && operator.until) detail = `até ${shortDate(operator.until)}`;
  else if (operator.line_id !== null) detail = `${since > store.today ? 'conta de' : 'desde'} ${shortDate(since)}`;
  const alert = away && away.kind !== 'vacation';
  return h('button', { class: `card ${alert ? 'absent' : away ? 'away' : ''}`, type: 'button', 'data-id': operator.id, onclick: () => openProfile(operator.id) },
    avatar(operator), h('span', {}, h('b', {}, operator.name), detail && h('small', {}, detail)),
    alert && h('i', { class: 'alert', 'aria-hidden': 'true' }, '!'));
}

let showEmpty = false;

export function boardView() {
  const peopleOn = (line) => store.activeOperators.filter((o) => o.line_id === (line?.id ?? null));
  const column = (line) => {
    const people = peopleOn(line);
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
      h('header', {}, h('h2', {}, line?.name ?? 'Sem linha'), h('span', { class: 'muted num' }, people.filter((o) => !store.awayOn(o.id, store.today)).length)), cards);
  };
  const busy = store.activeLines.filter((line) => peopleOn(line).length);
  const empty = store.activeLines.filter((line) => !peopleOn(line).length);
  const count = empty.length === 1 ? '1 linha vazia' : `${empty.length} linhas vazias`;
  // Recolhidas, as linhas vazias reaparecem durante o arrasto (veja .dragging no CSS) para receber o cartão.
  const emptyLines = h('div', { class: `board empty-lines ${showEmpty ? '' : 'closed'}`, id: 'linhas-vazias' }, empty.map(column));
  const label = () => (showEmpty ? 'Ver menos' : `Ver mais: ${count}`);
  const toggle = h('button', { class: 'btn more', type: 'button', 'aria-expanded': String(showEmpty), 'aria-controls': 'linhas-vazias',
    onclick: () => {
      showEmpty = !showEmpty;
      emptyLines.classList.toggle('closed', !showEmpty);
      toggle.setAttribute('aria-expanded', String(showEmpty));
      toggle.textContent = label();
    } }, label());

  const today = longDate(store.today);
  const working = busy.flatMap(peopleOn).filter((o) => !store.awayOn(o.id, store.today)).length;
  const fact = (total, one, many) => h('div', { class: 'fact' }, h('b', { class: 'num' }, total), h('small', {}, total === 1 ? one : many));

  return [
    h('div', { class: 'hero' },
      h('div', {}, h('p', { class: 'day' }, today[0].toUpperCase() + today.slice(1)), h('h1', {}, 'Quem está em cada linha')),
      h('div', { class: 'facts' },
        store.manager && h('div', { class: 'manager' }, avatar(store.manager),
          h('div', {}, h('b', {}, store.manager.name), store.manager.role && h('small', {}, store.manager.role))),
        fact(working, 'pessoa', 'pessoas'), fact(busy.length, 'linha', 'linhas'))),
    h('p', { class: 'muted small hint' }, `${matchMedia('(pointer: coarse)').matches ? 'Segure e arraste' : 'Arraste'} para mudar de linha. Toque para ver o histórico.`),
    h('div', { class: 'board' }, busy.map(column), column(null)),
    empty.length ? [toggle, emptyLines] : null,
  ];
}
