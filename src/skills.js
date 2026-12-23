import { transaction } from './db.js';
import { InputError } from './validate.js';

/** Quem sabe operar cada linha. Pode ser editado pela linha ou pela pessoa. */
export function createSkills(db) {
  function replace(table, column, otherTable, otherColumn, id, others) {
    const exists = (name, key) => db.prepare(`SELECT 1 FROM ${name} WHERE id = ?`).get(Number(key) || 0);
    if (!exists(table, id)) throw new InputError('Cadastro não encontrado.', 404);
    if (!Array.isArray(others) || !others.every((other) => exists(otherTable, other))) throw new InputError('Escolha inválida.');
    transaction(db, () => {
      // Quem está desativado não aparece na tela, então o registro dele é mantido.
      db.prepare(`DELETE FROM skills WHERE ${column} = ? AND ${otherColumn} IN (SELECT id FROM ${otherTable} WHERE active = 1)`).run(Number(id));
      const insert = db.prepare(`INSERT OR IGNORE INTO skills (${column}, ${otherColumn}) VALUES (?, ?)`);
      for (const other of others) insert.run(Number(id), Number(other));
    });
    return { ok: true };
  }
  return {
    setForLine: (id, operatorIds) => replace('lines', 'line_id', 'operators', 'operator_id', id, operatorIds),
    setForOperator: (id, lineIds) => replace('operators', 'operator_id', 'lines', 'line_id', id, lineIds),
  };
}
