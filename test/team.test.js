import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createApp } from '../src/app.js';
import { createAuth } from '../src/auth.js';
import { openDatabase } from '../src/db.js';
import { createTeam } from '../src/team.js';

let team;
let day;
beforeEach(() => {
  day = '2026-12-23';
  team = createTeam(openDatabase(':memory:'), { now: () => day });
  team.seed([
    { name: 'Linha A', operators: [{ name: 'Ana' }, { name: 'Bia' }] },
    { name: 'Linha B', unit: 'kg' },
  ]);
});
const periods = (id = 1) => team.history(id).periods.map((p) => [p.line_id, p.start_date, p.end_date]).reverse();

test('mover encerra o período anterior e abre outro', () => {
  day = '2026-12-28';
  team.move(1, { line_id: 2 });
  assert.deepEqual(periods(), [[1, '2026-12-23', '2026-12-27'], [2, '2026-12-28', null]]);
});

test('mover no mesmo dia substitui, sem período vazio', () => {
  team.move(1, { line_id: 2 });
  assert.deepEqual(periods(), [[2, '2026-12-23', null]]);
});

test('troca de um dia devolve o operador à linha original', () => {
  team.move(1, { line_id: 2, from: '2026-12-31', to: '2026-12-31' });
  assert.deepEqual(periods(), [
    [1, '2026-12-23', '2026-12-30'], [2, '2026-12-31', '2026-12-31'], [1, '2027-01-01', null],
  ]);
  team.move(1, { line_id: 1, from: '2026-12-31', to: '2026-12-31' });
  assert.deepEqual(periods(), [[1, '2026-12-23', null]]);
});

test('desfazer restaura o estado, só para a última movimentação', () => {
  const first = team.move(1, { line_id: 2 }).move_id;
  const second = team.move(1, { line_id: null }).move_id;
  assert.throws(() => team.undo(first), /última/);
  team.undo(second);
  assert.deepEqual(periods(), [[2, '2026-12-23', null]]);
  team.undo(first);
  assert.deepEqual(periods(), [[1, '2026-12-23', null]]);
});

test('linha com operadores não pode ser desativada; vazia pode', () => {
  assert.throws(() => team.updateLine(1, { active: false }), /Mova os operadores/);
  assert.equal(team.updateLine(2, { active: false }).active, 0);
});

test('desativar operador preserva o histórico', () => {
  day = '2026-12-30';
  team.updateOperator(1, { active: false });
  assert.deepEqual(periods(), [[1, '2026-12-23', '2026-12-29']]);
});

test('produção grava, atualiza, apaga e recusa data futura', () => {
  const entry = { operator_id: 1, line_id: 1, date: day };
  team.saveProduction({ ...entry, quantity: 10 });
  team.saveProduction({ ...entry, quantity: 12.5 });
  assert.equal(team.calendar(day, day).production[0].quantity, 12.5);
  team.saveProduction({ ...entry, quantity: null });
  assert.equal(team.calendar(day, day).production.length, 0);
  assert.throws(() => team.saveProduction({ ...entry, date: '2026-12-24', quantity: 1 }), /futura/);
});

test('cada linha ativa recebe cor própria, e as cinzas são corrigidas', () => {
  for (let i = 0; i < 20; i += 1) team.createLine({ name: `Extra ${i}` });
  const colors = () => team.state().lines.filter((l) => l.active).map((l) => l.color);
  assert.deepEqual(colors().filter((c) => c === 0).length, 2);
  team.updateLine(2, { active: false });
  team.fillColors();
  assert.equal(colors().filter((c) => c === 0).length, 1);
  const used = colors().filter(Boolean);
  assert.equal(new Set(used).size, used.length);
});

test('gestão da equipe: cadastro, edição e foto', () => {
  assert.equal(team.state().manager, null);
  assert.throws(() => team.setManagerPhoto(null), /antes da foto/);
  team.saveManager({ name: 'Carla', role: 'Gestora' });
  assert.throws(() => team.setManagerPhoto(Buffer.from('png')), /JPEG/);
  team.setManagerPhoto(Buffer.from([0xff, 0xd8, 0xff, 0x00]));
  team.saveManager({ name: 'Carla Dias', role: 'Gestora' });
  assert.deepEqual({ ...team.state().manager }, { name: 'Carla Dias', role: 'Gestora', photo: 1 });
  assert.equal(team.managerPhoto().length, 4);
});

test('nomes repetidos, datas inválidas e carga inicial repetida são recusados', () => {
  assert.throws(() => team.createLine({ name: 'linha a' }), /Já existe/);
  assert.throws(() => team.move(1, { line_id: 2, from: '2026-02-30' }), /inválida/);
  assert.throws(() => team.move(1, { line_id: 2, from: '2026-12-30', to: '2026-12-29' }), /depois/);
  assert.equal(team.seed([{ name: 'Outra' }]), false);
});

test('a API exige senha e bloqueia tentativas repetidas', async (t) => {
  const app = createApp({ team, auth: createAuth({ password: 'certa', secret: 's', secure: false }) });
  await new Promise((resolve) => app.listen(0, resolve));
  t.after(() => { app.closeAllConnections(); app.close(); });
  const base = `http://localhost:${app.address().port}`;
  const login = (password) => fetch(`${base}/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
  });
  for (const path of ['/api/state', '/api/operators/1/history', '/api/operators/1/photo', '/api/manager/photo']) {
    assert.equal((await fetch(base + path)).status, 401);
  }
  assert.equal((await fetch(`${base}/..%2fpackage.json`)).status, 404);

  const cookie = (await login('certa')).headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(`${base}/api/state`, { headers: { cookie } })).status, 200);
  assert.equal((await fetch(`${base}/api/state`, { headers: { cookie: cookie.slice(0, -1) + 'x' } })).status, 401);

  for (let i = 0; i < 10; i += 1) assert.equal((await login('errada')).status, 401);
  assert.equal((await login('certa')).status, 429);
});

test('tentativas de vários endereços também são bloqueadas', () => {
  const auth = createAuth({ password: 'certa', secret: 's', secure: false });
  for (let i = 0; i < 40; i += 1) assert.equal(auth.attempt(`cliente-${i}`, 'errada'), 'wrong');
  assert.equal(auth.attempt('outro', 'certa'), 'blocked');
});
