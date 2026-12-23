import { api, attempt, field, form, h, isOutdated, toast } from './ui.js';
import { refresh, store } from './store.js';
import { boardView } from './board.js';
import { calendarView } from './calendar.js';
import { productivityView } from './productivity.js';
import { registryView } from './registry.js';
import { requestsView } from './requests.js';

// Nome, tela e desenho do ícone (caminho SVG de 24x24) usado no menu do celular.
const VIEWS = {
  equipe: ['Equipe', boardView, 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v12h-4z'],
  calendario: ['Calendário', calendarView, 'M4 6h16v14H4zM4 10.5h16M8.5 3.5V8M15.5 3.5V8'],
  produtividade: ['Produtividade', productivityView, 'M4 20h16M7 20v-6M12 20V9M17 20V4'],
  pedidos: ['Pedidos', requestsView, 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8'],
  cadastros: ['Cadastros', registryView, 'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1'],
};
const root = document.getElementById('app');
const current = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'equipe');
function icon(path) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
  svg.firstChild.setAttribute('d', path);
  return svg;
}
let loggedIn = false;
let drawing = 0;

async function render() {
  if (!loggedIn) return;
  drawing += 1;
  const turn = drawing;
  const name = current();
  const content = await VIEWS[name][1]();
  if (turn !== drawing || !loggedIn) return; // outra tela foi pedida enquanto esta carregava
  const scroll = document.querySelector('.scroll')?.scrollLeft;
  document.title = `${VIEWS[name][0]} | Equipe por linha`;
  root.replaceChildren(
    h('div', { class: 'top' }, h('div', { class: 'top-in' }, h('span', { class: 'brand' }, 'Equipe por linha'),
      h('nav', { class: 'tabs', 'aria-label': 'Telas' }, Object.entries(VIEWS).map(([key, [label, , path]]) =>
        h('a', { href: `#${key}`, 'aria-current': key === name ? 'page' : null }, icon(path), label))),
      h('button', { class: 'link', type: 'button', onclick: () => attempt(async () => { await api('POST', '/logout'); showLogin(); }) }, 'Sair'))),
    h('main', {}, content));
  const table = document.querySelector('.scroll');
  if (table && scroll !== undefined) table.scrollLeft = scroll;
  else if (table) {
    const today = table.querySelector('th.today');
    if (today) table.scrollLeft = today.offsetLeft - table.clientWidth / 2;
  }
}
store.rerender = () => render().catch((error) => toast(error.message));

function showLogin() {
  loggedIn = false;
  document.querySelectorAll('dialog').forEach((dialog) => dialog.close());
  root.replaceChildren(h('div', { class: 'login' }, h('div', {},
    (() => {
      const login = form('Entrar', [
        h('img', { class: 'logo', src: '/logo.png', alt: 'ASA' }),
        h('div', {}, h('h1', {}, 'Equipe por linha'), h('p', { class: 'muted' }, 'Entre com a senha da equipe.')),
        field('Senha', h('input', { type: 'password', name: 'password', required: true, autocomplete: 'current-password', autofocus: true })),
      ], async (data) => { await api('POST', '/login', { password: data.get('password') }); await start(); });
      login.removeAttribute('style');
      login.removeAttribute('class');
      return login;
    })())));
}

async function start() {
  loggedIn = true;
  await refresh();
}

window.addEventListener('hashchange', () => {
  if (isOutdated()) { window.location.reload(); return; }
  window.scrollTo(0, 0);
  store.rerender();
});
window.addEventListener('session-ended', showLogin);
// Ao voltar para a aba, busca o que mudou em outro aparelho (e a virada do dia).
document.addEventListener('visibilitychange', () => {
  const busy = document.querySelector('dialog') || document.activeElement?.matches('input');
  if (!document.hidden && loggedIn && !busy) refresh().then(() => { if (isOutdated()) window.location.reload(); }).catch(() => {});
});
start().catch((error) => { if (loggedIn) { showLogin(); toast(error.message); } });
