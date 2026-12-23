import { transaction } from './db.js';
import { TIME_ZONE, today } from './dates.js';
import { amount, date, InputError, text } from './validate.js';

const MAX_ITEMS = 80;
export const STATUS = { pending: 'A receber', partial: 'Recebido em parte', received: 'Recebido', cancelled: 'Cancelado' };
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
    if (row.deleted_at) throw new InputError('Este pedido está excluído. Restaure antes de mexer nele.', 409);
    if (row.cancelled_at) throw new InputError('Este pedido já foi cancelado.', 409);
    return row;
  };

  /** Exclui ou restaura, guardando quando cada coisa aconteceu. */
  function setDeleted(id, deleted) {
    const row = db.prepare('SELECT * FROM requests WHERE id = ?').get(Number(id) || 0);
    if (!row) throw new InputError('Pedido não encontrado.', 404);
    if (Boolean(row.deleted_at) === deleted) throw new InputError(deleted ? 'Este pedido já foi excluído.' : 'Este pedido não está excluído.', 409);
    const at = clock();
    const log = [...JSON.parse(row.deletions), { kind: deleted ? 'delete' : 'restore', at }];
    db.prepare('UPDATE requests SET deleted_at = ?, deletions = ? WHERE id = ?').run(deleted ? at : null, JSON.stringify(log), row.id);
    return { id: row.id };
  }

  function read(input) {
    const day = date(input.date, 'Data');
    if (day > now()) throw new InputError('A data do pedido não pode ser futura.');
    if (!Array.isArray(input.items) || !input.items.length) throw new InputError('Escreva pelo menos um item.');
    if (input.items.length > MAX_ITEMS) throw new InputError(`Um pedido pode ter até ${MAX_ITEMS} itens.`);
    return {
      title: text(input.title, 'o título do pedido', { required: true, max: 30 }),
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
      JSON.stringify({ title: row.title, date: row.date, requested_by: row.requested_by, items: JSON.parse(row.items) }), clock(),
    );
  }

  const activeReceipts = (id) => db.prepare('SELECT * FROM receipts WHERE request_id = ? AND cancelled_at IS NULL').all(id);

  /** Quanto já chegou de cada item. Item sem quantidade conta como recebido na primeira entrega. */
  function delivery(items, receipts) {
    const valid = receipts.filter((r) => !r.cancelled_at).flatMap((r) => r.items);
    return items.map((item, index) => {
      const entries = valid.filter((entry) => entry.index === index);
      const received = entries.reduce((sum, entry) => sum + (entry.quantity ?? 0), 0);
      return { ...item, received, done: item.quantity === null ? entries.length > 0 : received >= item.quantity - 1e-9 };
    });
  }

  function statusOf(row, items, receipts) {
    if (row.cancelled_at) return 'cancelled';
    if (items.every((item) => item.done)) return 'received';
    return receipts.some((r) => !r.cancelled_at) ? 'partial' : 'pending';
  }

  const requests = {
    /** `status`: 'open' (falta chegar algo), 'received', 'cancelled' ou 'deleted'. Excluídos só aparecem no último. */
    list({ from, to, q, status } = {}) {
      const rows = db.prepare(`SELECT * FROM requests WHERE date BETWEEN ? AND ?
        AND deleted_at IS ${status === 'deleted' ? 'NOT ' : ''}NULL ORDER BY date DESC, id DESC`).all(
        from ? date(from, 'Data de início') : '0000-01-01', to ? date(to, 'Data final') : '9999-12-31',
      );
      const changes = Map.groupBy(db.prepare('SELECT * FROM request_changes ORDER BY id').all(), (c) => c.request_id);
      const words = plain(q || '').split(/\s+/).filter(Boolean);
      const deliveries = Map.groupBy(db.prepare('SELECT * FROM receipts ORDER BY date, id').all(), (r) => r.request_id);
      return rows.map((row) => {
        const receipts = (deliveries.get(row.id) || []).map(({ request_id: _, ...r }) => ({ ...r, items: JSON.parse(r.items) }));
        const items = delivery(JSON.parse(row.items), receipts);
        return { ...row, deletions: JSON.parse(row.deletions), items, receipts, status: statusOf(row, items, receipts) };
      }).map((row) => ({
        ...row,
        changes: (changes.get(row.id) || []).map(({ kind, reason, before, created_at: at }) =>
          ({ kind, reason, created_at: at, before: JSON.parse(before) })),
      })).filter((row) => !status || status === 'deleted' || (status === 'open' ? ['pending', 'partial'].includes(row.status) : row.status === status)).filter((row) => row.items.some((item) => words.every((word) => plain(item.description).includes(word)))
        || (words.length > 0 && [row.title, row.requested_by].some((value) => words.every((word) => plain(value).includes(word)))));
    },

    create(input) {
      const { title, date: day, requested_by: by, items } = read(input);
      const { lastInsertRowid } = db.prepare('INSERT INTO requests (title, date, requested_by, items, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(title, day, by, JSON.stringify(items), clock());
      return { id: Number(lastInsertRowid) };
    },

    edit(id, input) {
      const row = find(id);
      if (activeReceipts(row.id).length) throw new InputError('Este pedido já tem entrega registrada. Cancele a entrega antes de alterar.', 409);
      const { title, date: day, requested_by: by, items } = read(input);
      const reason = text(input.reason, 'o motivo da alteração', { required: true, max: 200 });
      transaction(db, () => {
        record(row, 'edit', reason);
        db.prepare('UPDATE requests SET title = ?, date = ?, requested_by = ?, items = ? WHERE id = ?')
          .run(title, day, by, JSON.stringify(items), row.id);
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

    /** Dá título a um pedido antigo que ficou sem, mesmo já recebido ou cancelado. */
    name(id, input) {
      const title = text(input.title, 'o título do pedido', { required: true, max: 30 });
      const { changes } = db.prepare("UPDATE requests SET title = ? WHERE id = ? AND title = ''").run(title, Number(id) || 0);
      if (!changes) throw new InputError('Este pedido já tem título. Use Alterar.', 409);
      return { ok: true };
    },

    remove: (id) => setDeleted(id, true),
    restore: (id) => setDeleted(id, false),

    receive(id, input) {
      const row = find(id);
      const day = date(input.date, 'Data');
      if (day > now()) throw new InputError('A data da entrega não pode ser futura.');
      if (day < row.date) throw new InputError('A entrega não pode ser antes do dia do pedido.');
      const by = text(input.received_by, 'quem recebeu', { required: true, max: 60 });
      const ordered = JSON.parse(row.items);
      const seen = new Set();
      const items = (Array.isArray(input.items) ? input.items : []).map((entry) => {
        const item = Number.isInteger(entry?.index) ? ordered[entry.index] : undefined;
        if (!item || seen.has(entry.index)) throw new InputError('Item inválido na entrega.');
        seen.add(entry.index);
        const quantity = item.quantity === null ? null : amount(entry.quantity, 'A quantidade');
        if (item.quantity !== null && !quantity) throw new InputError('A quantidade recebida deve ser maior que zero.');
        return { index: entry.index, quantity };
      });
      if (!items.length) throw new InputError('Informe pelo menos um item que chegou.');
      const { lastInsertRowid } = db.prepare('INSERT INTO receipts (request_id, date, received_by, items, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(row.id, day, by, JSON.stringify(items), clock());
      return { id: Number(lastInsertRowid) };
    },

    cancelReceipt(id, input) {
      const row = db.prepare('SELECT * FROM receipts WHERE id = ?').get(Number(id) || 0);
      if (!row) throw new InputError('Entrega não encontrada.', 404);
      if (row.cancelled_at) throw new InputError('Esta entrega já foi cancelada.', 409);
      find(row.request_id);
      const reason = text(input.reason, 'o motivo do cancelamento', { required: true, max: 200 });
      db.prepare('UPDATE receipts SET cancelled_at = ?, cancel_reason = ? WHERE id = ?').run(clock(), reason, row.id);
      return { id: row.id };
    },

    /** Planilha com um item por linha, no formato que o Excel em português abre direto. */
    csv(filters) {
      const stamp = new Intl.DateTimeFormat('pt-BR', { timeZone: TIME_ZONE, dateStyle: 'short', timeStyle: 'short' });
      const day = (value) => value.split('-').reverse().join('/');
      const lines = [['Pedido', 'Título', 'Data', 'Pedido por', 'Quantidade', 'Item', 'Recebido', 'Entregas', 'Registrado em', 'Situação', 'Alterações']];
      for (const row of requests.list(filters)) {
        const notes = row.changes.map((c) =>
          `${c.kind === 'cancel' ? 'Cancelado' : 'Alterado'} em ${stamp.format(new Date(c.created_at))}: ${c.reason}`).join(' | ');
        row.items.forEach((item, index) => {
          const arrivals = row.receipts.filter((r) => r.items.some((entry) => entry.index === index)).map((r) =>
            `${day(r.date)}, por ${r.received_by}${r.cancelled_at ? ` (cancelada: ${r.cancel_reason})` : ''}`).join(' | ');
          lines.push([String(row.id), row.title, day(row.date), row.requested_by,
            item.quantity === null ? '' : String(item.quantity).replace('.', ','), item.description,
            item.quantity === null ? (item.done ? 'Sim' : 'Não') : String(item.received).replace('.', ','), arrivals,
            stamp.format(new Date(row.created_at)), row.deleted_at ? 'Excluído' : STATUS[row.status], notes]);
        });
      }
      return `\uFEFF${lines.map((line) => line.map(cell).join(';')).join('\r\n')}\r\n`;
    },
  };
  return requests;
}
