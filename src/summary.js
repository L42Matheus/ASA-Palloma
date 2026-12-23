import { addDays, today } from './dates.js';
import { date } from './validate.js';

/** Resumo do mês: dias por linha, faltas, férias, produção e pedidos. */
export function createSummary(db, requests, { now = today } = {}) {
  return (month) => {
    const first = date(`${month}-01`, 'Mês');
    const last = addDays(`${addDays(first, 32).slice(0, 7)}-01`, -1);
    const countFrom = db.prepare("SELECT value FROM settings WHERE key = 'count_from'").get()?.value ?? null;
    const from = countFrom > first ? countFrom : first;
    const lines = new Map(db.prepare('SELECT * FROM lines').all().map((line) => [line.id, line]));
    const during = (table) => db.prepare(
      `SELECT * FROM ${table} WHERE start_date <= ? AND end_date >= ? ORDER BY start_date`).all(last, from);
    const [assignments, vacations, absences] = ['assignments', 'vacations', 'absences'].map(during);
    const production = db.prepare('SELECT * FROM production WHERE date BETWEEN ? AND ?').all(from, last);

    const days = [];
    for (let day = from; day <= last; day = addDays(day, 1)) days.push(day);
    const covers = (day) => (period) => period.start_date <= day && period.end_date >= day;

    const people = db.prepare('SELECT id, name, full_name, active FROM operators ORDER BY name COLLATE NOCASE').all().map((operator) => {
      const own = (rows) => rows.filter((row) => row.operator_id === operator.id);
      const [mine, off, out] = [own(assignments), own(vacations), own(absences)];
      const worked = new Map();
      const totals = { vacation: 0, falta: 0, atestado: 0 };
      for (const day of days) {
        const absence = out.find(covers(day));
        if (off.some(covers(day))) totals.vacation += 1;
        else if (absence) totals[absence.kind] += 1;
        else if (day <= now()) {
          const line = mine.find(covers(day))?.line_id;
          if (line) worked.set(line, (worked.get(line) || 0) + 1);
        }
      }
      return {
        id: operator.id, name: operator.full_name || operator.name, active: operator.active, ...totals,
        lines: [...worked].map(([id, count]) => ({ name: lines.get(id).name, days: count })).sort((a, b) => b.days - a.days),
      };
    }).filter((p) => p.active || p.lines.length || p.vacation || p.falta || p.atestado);

    const output = [...Map.groupBy(production, (p) => `${p.line_id}-${p.operator_id}`).values()].map((entries) => {
      const line = lines.get(entries[0].line_id);
      const total = entries.reduce((sum, p) => sum + p.quantity, 0);
      const operator = db.prepare('SELECT name FROM operators WHERE id = ?').get(entries[0].operator_id).name;
      return { line: line.name, unit: line.unit, goal: line.daily_goal, operator, total, days: entries.length, average: total / entries.length };
    }).sort((a, b) => a.line.localeCompare(b.line, 'pt') || b.average - a.average);

    return { month, from, last, count_from: countFrom, today: now(), people, production: output, requests: requests.list({ from: first, to: last }).reverse() };
  };
}
