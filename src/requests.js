import { transaction } from './db.js';
import { TIME_ZONE, today } from './dates.js';
import { amount, date, InputError, text } from './validate.js';

const MAX_ITEMS = 80;
const plain = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Célula de CSV; o apóstrofo impede que o Excel execute um texto como fórmula. */
function cell(value) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${String(safe).replace(/"/g, '""')}"`;
}

export function createRequests(db, { now = today, clock = () => new Date().toISOString() } = {}) {
  const find = (id) => {
    const row = db.prepare('SELECT * FROM requests WHERE id = ?').get(Number(id) || 0);
    if (!row) throw new InputError('Pedido não encontrado.', 404);
    if (row.cancelled_at) throw new InputError('Este pedido já foi cancelado.', 409);
    return row;
  };

  function read(input) {
    const day = date(input.date, 'Data');
    if (day > now()) throw new InputError('A data do pedido não pode ser futura.');
    if (!Array.isArray(input.items) || !input.items.length) throw new InputError('Escreva pelo menos um item.');
    if (input.items.length > MAX_ITEMS) throw new InputError(`Um pedido pode ter até ${MAX_ITEMS} itens.`);
    return {
      date: day,
      requested_by: text(input.requested_by, 'quem pediu', { required: true, max: 60 }),
      items: input.items.map((item) => ({
        quantity: amount(item?.quantity, 'A quantidade'),
        description: text(item?.description, 'a descrição do item', { required: true, max: 160 }),
      })),
    };
  }

  function record(row, kind, reason) {
    db.prepare('INSERT INTO request_changes (request_id, kind, reason, before, created_at) VALUES (?, ?, ?, ?, ?)').run(
      row.id, kind, reason,
      JSON.stringify({ date: row.date, requested_by: row.requested_by, items: JSON.parse(row.items) }), clock(),
    );
  }

  const requests = {
    list({ from, to, q } = {}) {
      const rows = db.prepare('SELECT * FROM requests WHERE date BETWEEN ? AND ? ORDER BY date DESC, id DESC').all(
        from ? date(from, 'Data de início') : '0000-01-01', to ? date(to, 'Data final') : '9999-12-31',
      );
      const changes = Map.groupBy(db.prepare('SELECT * FROM request_changes ORDER BY id').all(), (c) => c.request_id);
      const words = plain(q || '').split(/\s+/).filter(Boolean);
      return rows.map((row) => ({
        ...row,
        items: JSON.parse(row.items),
        changes: (changes.get(row.id) || []).map(({ kind, reason, before, created_at: at }) =>
          ({ kind, reason, created_at: at, before: JSON.parse(before) })),
      })).filter((row) => row.items.some((item) => words.every((word) => plain(item.description).includes(word)))
        || (words.length > 0 && words.every((word) => plain(row.requested_by).includes(word))));
    },

    create(input) {
      const { date: day, requested_by: by, items } = read(input);
      const { lastInsertRowid } = db.prepare('INSERT INTO requests (date, requested_by, items, created_at) VALUES (?, ?, ?, ?)')
        .run(day, by, JSON.stringify(items), clock());
      return { id: Number(lastInsertRowid) };
    },

    edit(id, input) {
      const row = find(id);
      const { date: day, requested_by: by, items } = read(input);
      const reason = text(input.reason, 'o motivo da alteração', { required: true, max: 200 });
      transaction(db, () => {
        record(row, 'edit', reason);
        db.prepare('UPDATE requests SET date = ?, requested_by = ?, items = ? WHERE id = ?')
          .run(day, by, JSON.stringify(items), row.id);
      });
      return { id: row.id };
    },

    cancel(id, input) {
      const row = find(id);
      const reason = text(input.reason, 'o motivo do cancelamento', { required: true, max: 200 });
      transaction(db, () => {
        record(row, 'cancel', reason);
        db.prepare('UPDATE requests SET cancelled_at = ? WHERE id = ?').run(clock(), row.id);
      });
      return { id: row.id };
    },

    /** Planilha com um item por linha, no formato que o Excel em português abre direto. */
    csv(filters) {
      const stamp = new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE, dateStyle: 'short', timeStyle: 'short' });
      const day = (value) => value.split('-').reverse().join('/');
      const lines = [['Pedido', 'Data', 'Pedido por', 'Quantidade', 'Item', 'Registrado em', 'Situação', 'Alterações']];
      for (const row of requests.list(filters)) {
        const notes = row.changes.map((c) =>
          `${c.kind === 'cancel' ? 'Cancelado' : 'Alterado'} em ${stamp.format(new Date(c.created_at))}: ${c.reason}`).join(' | ');
        for (const item of row.items) {
          lines.push([String(row.id), day(row.date), row.requested_by,
            item.quantity === null ? '' : String(item.quantity).replace('.', ','), item.description,
            stamp.format(new Date(row.created_at)), row.cancelled_at ? 'Cancelado' : 'Válido', notes]);
        }
      }
      return `\uFEFF${lines.map((line) => line.map(cell).join(';')).join('\r\n')}\r\n`;
    },
  };
  return requests;
}
