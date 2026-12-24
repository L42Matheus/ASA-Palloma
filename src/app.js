import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { summaryPdf } from './pdf.js';
import { InputError } from './validate.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = join(ROOT, 'public');
const VENDOR = {
  '/vendor/sortable.js': 'node_modules/sortablejs/modular/sortable.esm.js',
  ...Object.fromEntries([400, 500, 600, 700].map((weight) => [
    `/vendor/barlow-${weight}.woff2`,
    `node_modules/@fontsource/barlow/files/barlow-latin-${weight}-normal.woff2`,
  ])),
};
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
};
const MAX_BODY = 1024 * 1024;

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new InputError('Arquivo grande demais.', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(request) {
  // Exigir JSON também impede que formulários de outros sites chamem a API.
  if (!(request.headers['content-type'] || '').startsWith('application/json')) {
    throw new InputError('Envie os dados em JSON.', 415);
  }
  let parsed;
  try {
    parsed = JSON.parse((await readBody(request)).toString('utf8'));
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError('JSON inválido.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new InputError('JSON inválido.');
  return parsed;
}

async function readPhoto(request) {
  if (request.headers['content-type'] !== 'image/jpeg') throw new InputError('A foto precisa ser JPEG.', 415);
  return readBody(request);
}

export function createApp({ team, requests, vacations, absences, skills, summary, auth, clockUrl = null, version = 'dev' }) {
  const routes = [
    ['GET', /^\/api\/state$/, () => ({ ...team.state(), clock_url: clockUrl })],
    ['POST', /^\/api\/lines$/, async (r) => team.createLine(await readJson(r))],
    ['PATCH', /^\/api\/lines\/(\d+)$/, async (r, [id]) => team.updateLine(id, await readJson(r))],
    ['POST', /^\/api\/operators$/, async (r) => team.createOperator(await readJson(r))],
    ['PATCH', /^\/api\/operators\/(\d+)$/, async (r, [id]) => team.updateOperator(id, await readJson(r))],
    ['GET', /^\/api\/operators\/(\d+)\/history$/, (r, [id]) => team.history(id)],
    ['POST', /^\/api\/operators\/(\d+)\/move$/, async (r, [id]) => team.move(id, await readJson(r))],
    ['PUT', /^\/api\/operators\/(\d+)\/photo$/, async (r, [id]) => team.setPhoto(id, await readPhoto(r))],
    ['DELETE', /^\/api\/operators\/(\d+)\/photo$/, (r, [id]) => team.setPhoto(id, null)],
    ['PUT', /^\/api\/manager$/, async (r) => team.saveManager(await readJson(r))],
    ['PUT', /^\/api\/manager\/photo$/, async (r) => team.setManagerPhoto(await readPhoto(r))],
    ['DELETE', /^\/api\/manager\/photo$/, () => team.setManagerPhoto(null)],
    ['POST', /^\/api\/moves\/(\d+)\/undo$/, (r, [id]) => team.undo(id)],
    ['GET', /^\/api\/calendar$/, (r, _, query) => team.calendar(query.get('from'), query.get('to'))],
    ['PUT', /^\/api\/count-from$/, async (r) => team.setCountFrom(await readJson(r))],
    ['POST', /^\/api\/vacations$/, async (r) => vacations.create(await readJson(r))],
    ['PATCH', /^\/api\/vacations\/(\d+)$/, async (r, [id]) => vacations.update(id, await readJson(r))],
    ['DELETE', /^\/api\/vacations\/(\d+)$/, (r, [id]) => vacations.remove(id)],
    ['POST', /^\/api\/absences$/, async (r) => absences.create(await readJson(r))],
    ['PATCH', /^\/api\/absences\/(\d+)$/, async (r, [id]) => absences.update(id, await readJson(r))],
    ['DELETE', /^\/api\/absences\/(\d+)$/, (r, [id]) => absences.remove(id)],
    ['PUT', /^\/api\/lines\/(\d+)\/skills$/, async (r, [id]) => skills.setForLine(id, (await readJson(r)).operator_ids)],
    ['PUT', /^\/api\/operators\/(\d+)\/skills$/, async (r, [id]) => skills.setForOperator(id, (await readJson(r)).line_ids)],
    ['DELETE', /^\/api\/requests\/(\d+)$/, (r, [id]) => requests.remove(id)],
    ['PUT', /^\/api\/requests\/(\d+)\/title$/, async (r, [id]) => requests.name(id, await readJson(r))],
    ['POST', /^\/api\/requests\/(\d+)\/restore$/, (r, [id]) => requests.restore(id)],
    ['POST', /^\/api\/requests\/(\d+)\/receipts$/, async (r, [id]) => requests.receive(id, await readJson(r))],
    ['POST', /^\/api\/receipts\/(\d+)\/cancel$/, async (r, [id]) => requests.cancelReceipt(id, await readJson(r))],
    ['GET', /^\/api\/summary$/, (r, _, query) => summary(query.get('month'))],
    ['GET', /^\/api\/requests$/, (r, _, query) => requests.list(Object.fromEntries(query))],
    ['POST', /^\/api\/requests$/, async (r) => requests.create(await readJson(r))],
    ['PATCH', /^\/api\/requests\/(\d+)$/, async (r, [id]) => requests.edit(id, await readJson(r))],
    ['POST', /^\/api\/requests\/(\d+)\/cancel$/, async (r, [id]) => requests.cancel(id, await readJson(r))],
    ['PUT', /^\/api\/production$/, async (r) => team.saveProduction(await readJson(r))],
  ];

  async function api(request, response, url) {
    const send = (status, body, headers = {}) => {
      response.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-App-Version': version, ...headers,
      });
      response.end(JSON.stringify(body));
    };
    try {
      if (url.pathname === '/api/login' && request.method === 'POST') {
        const { password } = await readJson(request);
        const client = request.headers['x-real-ip'] || request.socket.remoteAddress;
        const result = auth.attempt(client, password);
        if (result === 'ok') return send(200, { ok: true }, { 'Set-Cookie': auth.loginCookie() });
        if (result === 'blocked') return send(429, { error: 'Muitas tentativas. Aguarde 15 minutos.' });
        return send(401, { error: 'Senha incorreta.' });
      }
      if (!auth.isLoggedIn(request)) return send(401, { error: 'Entre com a senha.' });
      if (url.pathname === '/api/logout' && request.method === 'POST') {
        return send(200, { ok: true }, { 'Set-Cookie': auth.logoutCookie() });
      }
      const photo = url.pathname.match(/^\/api\/(?:manager|operators\/(\d+))\/photo$/);
      if (photo && request.method === 'GET') {
        const bytes = photo[1] ? team.photo(photo[1]) : team.managerPhoto();
        response.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable' });
        return response.end(bytes);
      }
      if (url.pathname === '/api/requests.csv' && request.method === 'GET') {
        const csv = requests.csv(Object.fromEntries(url.searchParams));
        response.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store',
          'Content-Disposition': 'attachment; filename="pedidos-almoxarifado.csv"',
        });
        return response.end(csv);
      }
      if (url.pathname === '/api/summary.pdf' && request.method === 'GET') {
        const data = summary(url.searchParams.get('month'));
        const pdf = await summaryPdf(data);
        response.writeHead(200, {
          'Content-Type': 'application/pdf', 'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename="resumo-${data.month}.pdf"`,
        });
        return response.end(pdf);
      }
      for (const [method, pattern, handler] of routes) {
        const match = request.method === method && url.pathname.match(pattern);
        if (match) return send(200, await handler(request, match.slice(1), url.searchParams));
      }
      return send(404, { error: 'Não encontrado.' });
    } catch (error) {
      if (error instanceof InputError) return send(error.status, { error: error.message });
      console.error(error);
      return send(500, { error: 'Algo deu errado no servidor. Tente de novo.' });
    }
  }

  async function serveFile(response, pathname) {
    let file = VENDOR[pathname] && join(ROOT, VENDOR[pathname]);
    if (!file) {
      file = normalize(join(PUBLIC, pathname === '/' ? 'index.html' : pathname));
      if (!file.startsWith(PUBLIC + sep)) return response.writeHead(404).end();
    }
    try {
      const content = await readFile(file);
      response.writeHead(200, {
        'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
        'Cache-Control': extname(file) === '.woff2' ? 'public, max-age=31536000' : 'no-cache',
      });
      return response.end(content);
    } catch {
      return response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não encontrado');
    }
  }

  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'same-origin');
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    response.setHeader('Content-Security-Policy',
      "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
    let url;
    let pathname;
    try {
      url = new URL(request.url, 'http://localhost');
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return response.writeHead(400).end();
    }
    if (pathname === '/health') return response.writeHead(200).end('ok');
    if (pathname.startsWith('/api/')) return api(request, response, url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return response.writeHead(405).end();
    return serveFile(response, pathname);
  });
}
