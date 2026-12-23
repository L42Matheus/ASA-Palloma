import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

    CREATE TABLE IF NOT EXISTS lines (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'un',
      daily_goal REAL,
      color INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS operators (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      full_name TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      photo BLOB,
      photo_version INTEGER NOT NULL DEFAULT 0
    );

    -- Gestão da equipe: no máximo uma pessoa, que não ocupa linha.
    CREATE TABLE IF NOT EXISTS manager (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      photo BLOB,
      photo_version INTEGER NOT NULL DEFAULT 0
    );

    -- Períodos em cada linha. Nunca se sobrepõem para o mesmo colaborador.
    CREATE TABLE IF NOT EXISTS assignments (
      id INTEGER PRIMARY KEY,
      operator_id INTEGER NOT NULL REFERENCES operators(id),
      line_id INTEGER NOT NULL REFERENCES lines(id),
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS assignments_operator ON assignments(operator_id, start_date);

    -- Registro de cada movimentação; "before" permite desfazer a última.
    CREATE TABLE IF NOT EXISTS moves (
      id INTEGER PRIMARY KEY,
      operator_id INTEGER NOT NULL REFERENCES operators(id),
      line_id INTEGER REFERENCES lines(id),
      from_date TEXT NOT NULL,
      to_date TEXT NOT NULL,
      before TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Pedidos ao almoxarifado. Nunca são apagados: cada mudança guarda a versão anterior.
    CREATE TABLE IF NOT EXISTS requests (
      id INTEGER PRIMARY KEY,
      date TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      items TEXT NOT NULL,
      created_at TEXT NOT NULL,
      cancelled_at TEXT
    );
    CREATE INDEX IF NOT EXISTS requests_date ON requests(date);
    CREATE TABLE IF NOT EXISTS request_changes (
      id INTEGER PRIMARY KEY,
      request_id INTEGER NOT NULL REFERENCES requests(id),
      kind TEXT NOT NULL CHECK (kind IN ('edit', 'cancel')),
      reason TEXT NOT NULL,
      before TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Férias: o mês é obrigatório; os dias podem ser definidos depois.
    CREATE TABLE IF NOT EXISTS vacations (
      id INTEGER PRIMARY KEY,
      operator_id INTEGER NOT NULL REFERENCES operators(id),
      month TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT
    );

    -- Faltas e atestados: só o tipo e os dias, sem motivo de saúde.
    CREATE TABLE IF NOT EXISTS absences (
      id INTEGER PRIMARY KEY,
      operator_id INTEGER NOT NULL REFERENCES operators(id),
      kind TEXT NOT NULL CHECK (kind IN ('falta', 'atestado')),
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL
    );

    -- Linhas que cada colaborador sabe operar.
    CREATE TABLE IF NOT EXISTS skills (
      operator_id INTEGER NOT NULL REFERENCES operators(id),
      line_id INTEGER NOT NULL REFERENCES lines(id),
      PRIMARY KEY (operator_id, line_id)
    );

    -- Entregas do almoxarifado. Canceladas continuam registradas, com o motivo.
    CREATE TABLE IF NOT EXISTS receipts (
      id INTEGER PRIMARY KEY,
      request_id INTEGER NOT NULL REFERENCES requests(id),
      date TEXT NOT NULL,
      received_by TEXT NOT NULL,
      items TEXT NOT NULL, -- [{ index, quantity }], na ordem dos itens do pedido
      created_at TEXT NOT NULL,
      cancelled_at TEXT,
      cancel_reason TEXT
    );

    CREATE TABLE IF NOT EXISTS production (
      operator_id INTEGER NOT NULL REFERENCES operators(id),
      line_id INTEGER NOT NULL REFERENCES lines(id),
      date TEXT NOT NULL,
      quantity REAL NOT NULL,
      PRIMARY KEY (operator_id, line_id, date)
    );
    CREATE INDEX IF NOT EXISTS production_date ON production(date);
  `);
  if (!db.prepare("SELECT 1 FROM pragma_table_info('requests') WHERE name = 'title'").get()) {
    db.exec("ALTER TABLE requests ADD COLUMN title TEXT NOT NULL DEFAULT ''");
  }
  // Pedido excluído sai das listas, mas continua no banco com o registro de cada exclusão e restauração.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('requests') WHERE name = 'deleted_at'").get()) {
    db.exec(`ALTER TABLE requests ADD COLUMN deleted_at TEXT;
             ALTER TABLE requests ADD COLUMN deletions TEXT NOT NULL DEFAULT '[]';`);
  }
  db.prepare("INSERT OR IGNORE INTO settings VALUES ('session_secret', ?)")
    .run(randomBytes(32).toString('hex'));
  return db;
}

export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
