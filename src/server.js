import { join } from 'node:path';
import { createApp } from './app.js';
import { createAbsences } from './absences.js';
import { createAuth } from './auth.js';
import { openDatabase } from './db.js';
import { createRequests } from './requests.js';
import { createSkills } from './skills.js';
import { createSummary } from './summary.js';
import { createTeam } from './team.js';
import { createVacations } from './vacations.js';

const password = process.env.APP_PASSWORD;
if (!password) {
  console.error('Defina a variável APP_PASSWORD com a senha de acesso.');
  process.exit(1);
}

const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT_ID);
const dataDir = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || 'data';
if (onRailway && !process.env.RAILWAY_VOLUME_MOUNT_PATH) {
  console.warn('ATENÇÃO: sem volume, os dados serão perdidos a cada publicação.');
}

const db = openDatabase(join(dataDir, 'equipe.db'));
const team = createTeam(db);
if (process.env.SEED_JSON && team.seed(JSON.parse(process.env.SEED_JSON))) {
  console.log('Cadastro inicial criado.');
}

team.fillColors();

const secret = db.prepare("SELECT value FROM settings WHERE key = 'session_secret'").get().value;
const requests = createRequests(db);
const app = createApp({
  team,
  requests,
  absences: createAbsences(db),
  skills: createSkills(db),
  summary: createSummary(db, requests),
  vacations: createVacations(db),
  auth: createAuth({ password, secret, secure: onRailway }),
  clockUrl: process.env.CLOCK_URL || null,
  // Muda a cada publicação; as páginas abertas usam isso para se atualizar.
  version: process.env.RAILWAY_DEPLOYMENT_ID || 'dev',
});
const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  const { lines, operators } = team.state();
  console.log(`No ar na porta ${port}: ${lines.length} linhas, ${operators.length} colaboradores, dados em ${dataDir}`);
});

process.on('SIGTERM', () => {
  app.close(() => { db.close(); process.exit(0); });
  app.closeIdleConnections();
});
