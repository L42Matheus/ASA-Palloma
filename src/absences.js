import { date, InputError } from './validate.js';

const KINDS = ['falta', 'atestado'];

/** Faltas e atestados. Guarda só o tipo e os dias. */
export function createAbsences(db) {
  function read(input, exceptId = 0) {
    const operator = db.prepare('SELECT id, name FROM operators WHERE id = ? AND active = 1').get(Number(input.operator_id) || 0);
    if (!operator) throw new InputError('Escolha um colaborador.');
    if (!KINDS.includes(input.kind)) throw new InputError('Escolha falta ou atestado.');
    const from = date(input.start_date, 'Data de início');
    const to = input.end_date ? date(input.end_date, 'Data final') : from;
    if (to < from) throw new InputError('O último dia precisa ser depois do primeiro.');
    const overlaps = (table, id) => db.prepare(
      `SELECT 1 FROM ${table} WHERE operator_id = ? AND id <> ? AND start_date <= ? AND end_date >= ?`).get(operator.id, id, to, from);
    if (overlaps('absences', exceptId)) throw new InputError(`${operator.name} já tem falta ou atestado nesses dias.`, 409);
    if (overlaps('vacations', 0)) throw new InputError(`${operator.name} está de férias nesses dias.`, 409);
    return [operator.id, input.kind, from, to];
  }

  const find = (id) => {
    const row = db.prepare('SELECT * FROM absences WHERE id = ?').get(Number(id) || 0);
    if (!row) throw new InputError('Registro não encontrado.', 404);
    return row;
  };

  return {
    create(input) {
      const { lastInsertRowid } = db.prepare('INSERT INTO absences (operator_id, kind, start_date, end_date) VALUES (?, ?, ?, ?)').run(...read(input));
      return { id: Number(lastInsertRowid) };
    },
    update(id, input) {
      const row = find(id);
      db.prepare('UPDATE absences SET operator_id = ?, kind = ?, start_date = ?, end_date = ? WHERE id = ?')
        .run(...read({ ...input, operator_id: row.operator_id }, row.id), row.id);
      return { id: row.id };
    },
    remove(id) {
      db.prepare('DELETE FROM absences WHERE id = ?').run(find(id).id);
      return { ok: true };
    },
  };
}
