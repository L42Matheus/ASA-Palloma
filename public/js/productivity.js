import { api, avatar, formatNumber, fullDate, h, longDate, parseNumber, periodControls, periodRange, toast } from './ui.js';
import { store } from './store.js';
import { editLine } from './registry.js';

const period = { mode: 'week', anchor: '' };
let entryDay = '';

function entryRow(operator, line, quantity) {
  const status = h('span', { class: 'small', role: 'status' });
  let saved = quantity === undefined ? '' : formatNumber(quantity).replace(/\./g, '');
  const input = h('input', {
    id: `q-${operator.id}-${line.id}`, inputmode: 'decimal', autocomplete: 'off', value: saved,
    onchange: async () => {
      const value = parseNumber(input.value);
      if (Number.isNaN(value) || value < 0) {
        toast('Digite só o número, por exemplo 1250 ou 12,5.');
        input.value = saved;
        return;
      }
      status.textContent = '…';
      try {
        await api('PUT', '/production', { operator_id: operator.id, line_id: line.id, date: entryDay, quantity: value });
        saved = input.value;
        status.textContent = '✓';
        status.setAttribute('aria-label', 'Salvo');
        await drawResults();
      } catch (error) {
        status.textContent = '';
        input.value = saved;
        toast(error.message);
      }
    },
  });
  return h('div', { class: 'entry' }, h('label', { for: input.id }, avatar(operator, 'sm'), operator.name), input, status);
}

/** Antes do início da contagem a tela só mostra as linhas, sem campos para preencher. */
const notStarted = () => Boolean(store.count_from) && entryDay < store.count_from;

async function entryPanels() {
  const data = await api('GET', `/calendar?from=${entryDay}&to=${entryDay}`);
  const panels = store.lines.map((line) => {
    const recorded = new Map(data.production.filter((p) => !notStarted() && p.line_id === line.id).map((p) => [p.operator_id, p.quantity]));
    const ids = new Set([...data.assignments.filter((a) => a.line_id === line.id && !store.vacationOn(a.operator_id, entryDay)).map((a) => a.operator_id), ...recorded.keys()]);
    const people = store.operators.filter((o) => ids.has(o.id));
    return people.length ? h('section', { class: `panel c${line.color}` },
      h('header', {}, h('h2', { class: 'tag' }, h('i', { class: 'dot' }), line.name), h('button', { class: 'link small', type: 'button', disabled: !line.active,
        'aria-label': `Mudar unidade e meta de ${line.name}`, onclick: () => editLine(line) },
      `${line.unit}, ${line.daily_goal ? `meta ${formatNumber(line.daily_goal)}` : 'sem meta'}`)),
      people.map((o) => (notStarted() ? h('div', { class: 'entry' }, h('span', { class: 'person' }, avatar(o, 'sm'), o.name))
        : entryRow(o, line, recorded.get(o.id))))) : null;
  }).filter(Boolean);
  return panels.length ? h('div', { class: 'panels' }, panels) : h('p', { class: 'empty' }, 'Ninguém alocado em uma linha neste dia.');
}

let results = h('div');
async function drawResults() {
  const range = periodRange(period.mode, period.anchor);
  const data = await api('GET', `/calendar?from=${range.from}&to=${range.to}`);
  const production = data.production.filter((p) => p.date >= (store.count_from ?? ''));
  const panels = store.lines.map((line) => {
    const totals = new Map();
    for (const entry of production.filter((p) => p.line_id === line.id)) {
      const total = totals.get(entry.operator_id) || { sum: 0, days: 0 };
      totals.set(entry.operator_id, { sum: total.sum + entry.quantity, days: total.days + 1 });
    }
    if (!totals.size) return null;
    const rows = [...totals].map(([id, t]) => ({ operator: store.operator(id), ...t, average: t.sum / t.days }))
      .sort((a, b) => b.average - a.average);
    const max = Math.max(line.daily_goal || 0, ...rows.map((r) => r.average)) || 1;
    const percent = (value) => `${(value / max) * 100}%`;
    return h('section', { class: `panel c${line.color}` },
      h('header', {}, h('h2', {}, line.name),
        h('span', { class: 'muted small' }, `média por dia, em ${line.unit}`, line.daily_goal ? `. Meta: ${formatNumber(line.daily_goal)}` : '')),
      h('div', { class: 'bars' }, rows.map((row) => {
        const detail = `${formatNumber(row.sum)} ${line.unit} em ${row.days} ${row.days === 1 ? 'dia lançado' : 'dias lançados'}`
          + (line.daily_goal ? `, ${Math.round((row.average / line.daily_goal) * 100)}% da meta` : '');
        return h('div', { title: `${row.operator.name}: ${detail}` },
          h('div', { class: 'bar-top' }, h('span', {}, row.operator.name), h('b', { class: 'num' }, formatNumber(row.average))),
          h('div', { class: 'track' }, h('div', { class: 'bar', style: `width:${percent(row.average)}` }),
            line.daily_goal ? h('div', { class: 'goal', style: `left:${percent(line.daily_goal)}` }) : null),
          h('p', { class: 'muted small num' }, detail));
      })));
  }).filter(Boolean);
  results.replaceChildren(
    h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Resultado por colaborador'), h('p', { class: 'muted' }, range.label)),
      periodControls(period, store.today, () => drawResults().catch((error) => toast(error.message)))),
    panels.length ? h('div', { class: 'panels' }, panels)
      : h('p', { class: 'empty' }, store.count_from > store.today ? `Os resultados aparecem a partir de ${fullDate(store.count_from)}.`
        : 'Nenhuma produção lançada neste período. Preencha as quantidades acima para ver o resultado.'));
}

export async function productivityView() {
  period.anchor ||= store.today;
  entryDay ||= store.today;
  results = h('div', { class: 'section' });
  const [entries] = await Promise.all([entryPanels(), drawResults()]);
  return [
    h('div', { class: 'head' },
      h('div', {}, h('h1', {}, 'Lançar produção'), h('p', { class: 'muted' }, notStarted() ? `Linhas de ${longDate(entryDay)}.`
        : `Quantidade de cada colaborador em ${longDate(entryDay)}. Salva sozinho ao sair do campo.`)),
      h('input', { class: 'picker', type: 'date', 'aria-label': 'Dia do lançamento', value: entryDay, max: store.today,
        onchange: (event) => { if (event.target.value) { entryDay = event.target.value; store.rerender(); } } })),
    notStarted() ? h('div', { class: 'warning notice' }, h('b', {}, `Os lançamentos começam em ${longDate(store.count_from)}.`),
      h('p', {}, 'Ao mover alguém na Equipe, a pessoa passa para a nova linha aqui também.')) : null,
    entries, results,
  ];
}
