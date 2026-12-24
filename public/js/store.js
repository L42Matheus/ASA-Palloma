import { addDays, api, attempt, shortDate, toast } from './ui.js';

export const store = {
  today: '', count_from: null, clock_url: null, manager: null, lines: [], operators: [], vacations: [], absences: [], skills: [], rerender: () => {},
  get activeLines() { return this.lines.filter((l) => l.active); },
  get activeOperators() { return this.operators.filter((o) => o.active); },
  line(id) { return this.lines.find((l) => l.id === id); },
  /** Férias com dias definidos que incluem este dia. */
  vacationOn(operatorId, day) {
    return this.vacations.find((v) => v.operator_id === operatorId && v.start_date && v.start_date <= day && v.end_date >= day);
  },
  /** Férias, falta ou atestado neste dia, com o nome para mostrar. */
  awayOn(operatorId, day) {
    const vacation = this.vacationOn(operatorId, day);
    if (vacation) return { ...vacation, kind: 'vacation', label: 'Férias' };
    const absence = this.absences.find((a) => a.operator_id === operatorId && a.start_date <= day && a.end_date >= day);
    return absence && { ...absence, label: absence.kind === 'falta' ? 'Falta' : 'Atestado' };
  },
  trainedOn(lineId) { return this.activeOperators.filter((o) => this.skills.some((s) => s.operator_id === o.id && s.line_id === lineId)); },
  /** Períodos que valem para o histórico: a partir do início da contagem. */
  counted(periods) {
    const start = this.count_from ?? '';
    return periods.filter((p) => !p.end_date || p.end_date >= start)
      .map((p) => (p.start_date < start ? { ...p, start_date: start } : p));
  },
  /** Dias trabalhados de um período até hoje, sem contar férias, faltas e atestados. */
  workedDays(operatorId, from, to) {
    let count = 0;
    for (let day = from; day <= to && day <= this.today; day = addDays(day, 1)) if (!this.awayOn(operatorId, day)) count += 1;
    return count;
  },
  operator(id) { return this.operators.find((o) => o.id === id); },
};

export async function refresh() {
  Object.assign(store, await api('GET', '/state'));
  await store.rerender();
}

/** Move o colaborador e oferece desfazer. Datas vazias: de hoje em diante. */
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
