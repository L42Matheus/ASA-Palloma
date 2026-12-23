import { addDays } from './dates.js';
import { date, InputError } from './validate.js';

/** Período coberto pelas férias; sem dias definidos, vale o mês inteiro. */
function span({ month, start_date: start, end_date: end }) {
  if (start) return [start, end];
  const next = addDays(`${month}-01`, 32).slice(0, 7);
  return [`${month}-01`, addDays(`${next}-01`, -1)];
}

export function createVacations(db) {
  const all = () => db.prepare('SELECT * FROM vacations ORDER BY month, start_date, id').all();

  function read(input, exceptId = 0) {
    const operator = db.prepare('SELECT id, name FROM operators WHERE id = ? AND active = 1').get(Number(input.operator_id) || 0);
    if (!operator) throw new InputError('Escolha um colaborador.');
    const start = input.start_date ? date(input.start_date, 'Data de início') : null;
    const end = input.end_date ? date(input.end_date, 'Data final') : null;
    if (Boolean(start) !== Boolean(end)) throw new InputError('Preencha o primeiro e o último dia, ou deixe os dois vazios.');
    if (start && end < start) throw new InputError('O último dia precisa ser depois do primeiro.');
    const month = start ? start.slice(0, 7) : input.month;
    date(`${month}-01`, 'Mês');
    const entry = { operator_id: operator.id, month, start_date: start, end_date: end };
    const [from, to] = span(entry);
    for (const other of all()) {
      if (other.operator_id !== operator.id || other.id === exceptId) continue;
      const [otherFrom, otherTo] = span(other);
      if (from <= otherTo && otherFrom <= to) throw new InputError(`${operator.name} já tem férias marcadas nesse período.`, 409);
    }
    return entry;
  }

  const find = (id) => {
    const row = db.prepare('SELECT * FROM vacations WHERE id = ?').get(Number(id) || 0);
    if (!row) throw new InputError('Férias não encontradas.', 404);
    return row;
  };

  return {
    list: all,
    create(input) {
      const v = read(input);
      const { lastInsertRowid } = db.prepare('INSERT INTO vacations (operator_id, month, start_date, end_date) VALUES (?, ?, ?, ?)')
        .run(v.operator_id, v.month, v.start_date, v.end_date);
      return { id: Number(lastInsertRowid) };
    },
    update(id, input) {
      const row = find(id);
      const v = read({ ...input, operator_id: row.operator_id }, row.id);
      db.prepare('UPDATE vacations SET month = ?, start_date = ?, end_date = ? WHERE id = ?').run(v.month, v.start_date, v.end_date, row.id);
      return { id: row.id };
    },
    remove(id) {
      db.prepare('DELETE FROM vacations WHERE id = ?').run(find(id).id);
      return { ok: true };
    },
  };
}
