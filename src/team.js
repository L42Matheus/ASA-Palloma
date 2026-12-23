import { transaction } from './db.js';
import { addDays, OPEN_END, today } from './dates.js';
import { amount, date, InputError, text } from './validate.js';

// Cores definidas no CSS (.c1 a .c20). A cor 0 é cinza, para quando todas estiverem em uso.
const LINE_COLORS = 20;

function jpeg(bytes) {
  if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
    throw new InputError('A foto precisa ser JPEG.');
  }
  return bytes;
}

export function createTeam(db, { now = today } = {}) {
  const getLine = (id) => {
    const line = db.prepare('SELECT * FROM lines WHERE id = ?').get(Number(id) || 0);
    if (!line) throw new InputError('Linha não encontrada.', 404);
    return line;
  };
  const getOperator = (id) => {
    const operator = db.prepare('SELECT * FROM operators WHERE id = ?').get(Number(id) || 0);
    if (!operator) throw new InputError('Colaborador não encontrado.', 404);
    return operator;
  };
  const periods = (operatorId) => db.prepare(
    'SELECT line_id, start_date, end_date FROM assignments WHERE operator_id = ? ORDER BY start_date',
  ).all(operatorId);
  const insertPeriod = (operatorId, period) => db.prepare(
    'INSERT INTO assignments (operator_id, line_id, start_date, end_date) VALUES (?, ?, ?, ?)',
  ).run(operatorId, period.line_id, period.start_date, period.end_date);

  function replacePeriods(operatorId, list) {
    db.prepare('DELETE FROM assignments WHERE operator_id = ?').run(operatorId);
    for (const period of list) insertPeriod(operatorId, period);
  }

  /** Coloca o colaborador na linha entre `from` e `to`, recortando o que já existia nesses dias. */
  function applyMove(operatorId, lineId, from, to) {
    const before = periods(operatorId);
    const next = [];
    for (const period of before) {
      if (period.end_date < from || period.start_date > to) {
        next.push(period);
        continue;
      }
      if (period.start_date < from) next.push({ ...period, end_date: addDays(from, -1) });
      if (period.end_date > to) next.push({ ...period, start_date: addDays(to, 1) });
    }
    if (lineId !== null) next.push({ line_id: lineId, start_date: from, end_date: to });
    next.sort((a, b) => a.start_date.localeCompare(b.start_date));

    const merged = [];
    for (const period of next) {
      const last = merged.at(-1);
      if (last && last.line_id === period.line_id && addDays(last.end_date, 1) === period.start_date) {
        last.end_date = period.end_date;
      } else {
        merged.push({ ...period });
      }
    }
    replacePeriods(operatorId, merged);
    return Number(db.prepare(
      'INSERT INTO moves (operator_id, line_id, from_date, to_date, before, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(operatorId, lineId, from, to, JSON.stringify(before), new Date().toISOString()).lastInsertRowid);
  }

  function freeColor() {
    const used = new Set(db.prepare('SELECT color FROM lines WHERE active = 1').all().map((l) => l.color));
    for (let color = 1; color <= LINE_COLORS; color += 1) if (!used.has(color)) return color;
    return 0;
  }

  function uniqueName(table, name, exceptId = 0) {
    const label = table === 'lines' ? 'uma linha' : 'um colaborador';
    const taken = db.prepare(`SELECT id, name FROM ${table} WHERE active = 1 AND id <> ?`).all(exceptId)
      .some((row) => row.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
    if (taken) throw new InputError(`Já existe ${label} com o nome "${name}".`, 409);
  }

  const team = {
    state() {
      const day = now();
      const operators = db.prepare(`
        SELECT o.id, o.name, o.full_name, o.role, o.active,
               CASE WHEN o.photo IS NULL THEN 0 ELSE o.photo_version END AS photo,
               a.line_id, a.start_date AS since, a.end_date AS until
        FROM operators o
        LEFT JOIN assignments a ON a.operator_id = o.id AND ? BETWEEN a.start_date AND a.end_date
        ORDER BY o.name COLLATE NOCASE`).all(day);
      return {
        today: day,
        count_from: db.prepare("SELECT value FROM settings WHERE key = 'count_from'").get()?.value ?? null,
        vacations: db.prepare('SELECT * FROM vacations ORDER BY month, start_date, id').all(),
        absences: db.prepare('SELECT * FROM absences ORDER BY start_date DESC, id DESC').all(),
        skills: db.prepare('SELECT operator_id, line_id FROM skills').all(),
        manager: db.prepare(`
          SELECT name, role, CASE WHEN photo IS NULL THEN 0 ELSE photo_version END AS photo
          FROM manager`).get() ?? null,
        lines: db.prepare('SELECT * FROM lines ORDER BY id').all(),
        operators: operators.map((o) => ({ ...o, until: o.until === OPEN_END ? null : o.until })),
      };
    },

    createLine(input) {
      const name = text(input.name, 'o nome da linha', { required: true, max: 60 });
      uniqueName('lines', name);
      const id = db.prepare('INSERT INTO lines (name, unit, daily_goal, color) VALUES (?, ?, ?, ?)').run(
        name, text(input.unit, 'A unidade', { max: 12 }) || 'un', amount(input.daily_goal, 'A meta'), freeColor(),
      ).lastInsertRowid;
      return getLine(id);
    },

    updateLine(id, input) {
      const line = getLine(id);
      const active = input.active === undefined ? line.active : Number(Boolean(input.active));
      const name = input.name === undefined ? line.name
        : text(input.name, 'o nome da linha', { required: true, max: 60 });
      if (active) uniqueName('lines', name, line.id);
      if (line.active && !active) {
        const busy = db.prepare('SELECT 1 FROM assignments WHERE line_id = ? AND end_date >= ?').get(line.id, now());
        if (busy) throw new InputError('Mova os colaboradores desta linha antes de desativá-la.', 409);
      }
      db.prepare('UPDATE lines SET name = ?, unit = ?, daily_goal = ?, active = ? WHERE id = ?').run(
        name,
        input.unit === undefined ? line.unit : text(input.unit, 'A unidade', { max: 12 }) || 'un',
        input.daily_goal === undefined ? line.daily_goal : amount(input.daily_goal, 'A meta'),
        active, line.id,
      );
      return getLine(id);
    },

    createOperator(input) {
      const name = text(input.name, 'o nome do colaborador', { required: true, max: 40 });
      uniqueName('operators', name);
      const line = input.line_id ? getLine(input.line_id) : null;
      if (line && !line.active) throw new InputError('Esta linha está desativada.');
      return transaction(db, () => {
        const id = Number(db.prepare('INSERT INTO operators (name, full_name, role) VALUES (?, ?, ?)').run(
          name, text(input.full_name, 'O nome completo'), text(input.role, 'O cargo', { max: 60 }),
        ).lastInsertRowid);
        if (line) applyMove(id, line.id, now(), OPEN_END);
        return { id };
      });
    },

    updateOperator(id, input) {
      const operator = getOperator(id);
      const active = input.active === undefined ? operator.active : Number(Boolean(input.active));
      const name = input.name === undefined ? operator.name
        : text(input.name, 'o nome do colaborador', { required: true, max: 40 });
      if (active) uniqueName('operators', name, operator.id);
      transaction(db, () => {
        db.prepare('UPDATE operators SET name = ?, full_name = ?, role = ?, active = ? WHERE id = ?').run(
          name,
          input.full_name === undefined ? operator.full_name : text(input.full_name, 'O nome completo'),
          input.role === undefined ? operator.role : text(input.role, 'O cargo', { max: 60 }),
          active, operator.id,
        );
        if (operator.active && !active) applyMove(operator.id, null, now(), OPEN_END);
      });
      return { id: operator.id };
    },

    /** Dia em que o histórico começa a valer. Nada é apagado: os dias anteriores só deixam de contar. */
    setCountFrom(input) {
      const day = input.count_from ? date(input.count_from, 'Data') : null;
      if (day) db.prepare("INSERT INTO settings VALUES ('count_from', ?) ON CONFLICT DO UPDATE SET value = excluded.value").run(day);
      else db.prepare("DELETE FROM settings WHERE key = 'count_from'").run();
      return { ok: true };
    },

    saveManager(input) {
      db.prepare(`
        INSERT INTO manager (id, name, role) VALUES (1, ?, ?)
        ON CONFLICT DO UPDATE SET name = excluded.name, role = excluded.role`).run(
        text(input.name, 'o nome', { required: true, max: 40 }), text(input.role, 'O cargo', { max: 60 }),
      );
      return { ok: true };
    },

    managerPhoto() {
      const photo = db.prepare('SELECT photo FROM manager').get()?.photo;
      if (!photo) throw new InputError('Sem foto.', 404);
      return Buffer.from(photo);
    },

    setManagerPhoto(bytes) {
      const { changes } = db.prepare('UPDATE manager SET photo = ?, photo_version = photo_version + 1')
        .run(bytes && jpeg(bytes));
      if (!changes) throw new InputError('Cadastre a gestão antes da foto.', 404);
      return { ok: true };
    },

    photo(id) {
      const { photo } = getOperator(id);
      if (!photo) throw new InputError('Colaborador sem foto.', 404);
      return Buffer.from(photo);
    },

    setPhoto(id, bytes) {
      const operator = getOperator(id);
      db.prepare('UPDATE operators SET photo = ?, photo_version = photo_version + 1 WHERE id = ?')
        .run(bytes && jpeg(bytes), operator.id);
      return { id: operator.id };
    },

    move(id, input) {
      const operator = getOperator(id);
      if (!operator.active) throw new InputError('Este colaborador está desativado.');
      const line = input.line_id === null ? null : getLine(input.line_id);
      if (line && !line.active) throw new InputError('Esta linha está desativada.');
      const from = input.from ? date(input.from, 'Data de início') : now();
      const to = input.to ? date(input.to, 'Data final') : OPEN_END;
      if (to < from) throw new InputError('A data final precisa ser depois da data de início.');
      const moveId = transaction(db, () => applyMove(operator.id, line?.id ?? null, from, to));
      return { move_id: moveId };
    },

    undo(moveId) {
      const move = db.prepare('SELECT * FROM moves WHERE id = ?').get(Number(moveId) || 0);
      if (!move) throw new InputError('Movimentação não encontrada.', 404);
      const latest = db.prepare('SELECT MAX(id) AS id FROM moves WHERE operator_id = ?').get(move.operator_id);
      if (latest.id !== move.id) throw new InputError('Só é possível desfazer a última movimentação.', 409);
      transaction(db, () => {
        replacePeriods(move.operator_id, JSON.parse(move.before));
        db.prepare('DELETE FROM moves WHERE id = ?').run(move.id);
      });
      return { ok: true };
    },

    history(id) {
      const operator = getOperator(id);
      return {
        periods: periods(operator.id).reverse()
          .map((p) => ({ ...p, end_date: p.end_date === OPEN_END ? null : p.end_date })),
        production: db.prepare(
          'SELECT line_id, date, quantity FROM production WHERE operator_id = ? ORDER BY date DESC LIMIT 60',
        ).all(operator.id),
      };
    },

    calendar(from, to) {
      date(from, 'Data de início');
      date(to, 'Data final');
      return {
        assignments: db.prepare(`
          SELECT operator_id, line_id, start_date, end_date FROM assignments
          WHERE start_date <= ? AND end_date >= ?`).all(to, from),
        production: db.prepare(
          'SELECT operator_id, line_id, date, quantity FROM production WHERE date BETWEEN ? AND ?',
        ).all(from, to),
      };
    },

    saveProduction(input) {
      const operator = getOperator(input.operator_id);
      const line = getLine(input.line_id);
      const day = date(input.date, 'Data');
      if (day > now()) throw new InputError('Não é possível lançar produção em data futura.');
      const quantity = amount(input.quantity, 'A quantidade');
      if (quantity === null) {
        db.prepare('DELETE FROM production WHERE operator_id = ? AND line_id = ? AND date = ?')
          .run(operator.id, line.id, day);
      } else {
        db.prepare(`
          INSERT INTO production (operator_id, line_id, date, quantity) VALUES (?, ?, ?, ?)
          ON CONFLICT DO UPDATE SET quantity = excluded.quantity`).run(operator.id, line.id, day, quantity);
      }
      return { ok: true };
    },

    /** Dá cor própria às linhas ativas que ainda estão em cinza. */
    fillColors() {
      for (const { id } of db.prepare('SELECT id FROM lines WHERE active = 1 AND color = 0 ORDER BY id').all()) {
        db.prepare('UPDATE lines SET color = ? WHERE id = ?').run(freeColor(), id);
      }
    },

    /** Cadastro inicial, usado apenas quando o banco está vazio. */
    seed(lines) {
      if (db.prepare('SELECT 1 FROM lines UNION SELECT 1 FROM operators').get()) return false;
      for (const { operators = [], ...line } of lines) {
        const { id } = team.createLine(line);
        for (const operator of operators) team.createOperator({ ...operator, line_id: id });
      }
      return true;
    },
  };
  return team;
}
