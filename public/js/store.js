import { api, attempt, shortDate, toast } from './ui.js';

export const store = {
  today: '', manager: null, lines: [], operators: [], rerender: () => {},
  get activeLines() { return this.lines.filter((l) => l.active); },
  get activeOperators() { return this.operators.filter((o) => o.active); },
  line(id) { return this.lines.find((l) => l.id === id); },
  operator(id) { return this.operators.find((o) => o.id === id); },
};

export async function refresh() {
  Object.assign(store, await api('GET', '/state'));
  await store.rerender();
}

/** Move o operador e oferece desfazer. Datas vazias: de hoje em diante. */
export async function moveOperator(operator, lineId, { from, to } = {}) {
  const { move_id: moveId } = await api('POST', `/operators/${operator.id}/move`, {
    line_id: lineId, from: from || null, to: to || null,
  });
  await refresh();
  const where = lineId === null ? 'sem linha' : `em ${store.line(lineId).name}`;
  const start = from || store.today;
  const when = to === start ? `só em ${shortDate(start)}`
    : `a partir de ${start === store.today ? 'hoje' : shortDate(start)}${to ? ` até ${shortDate(to)}` : ''}`;
  const undo = async () => { await api('POST', `/moves/${moveId}/undo`); await refresh(); };
  const actions = [['Desfazer', undo]];
  if (!from && !to) {
    actions.unshift(['Só hoje', async () => {
      await api('POST', `/moves/${moveId}/undo`);
      await attempt(() => moveOperator(operator, lineId, { from: store.today, to: store.today }));
    }]);
  }
  toast(`${operator.name} ${where} ${when}.`, ...actions);
}
