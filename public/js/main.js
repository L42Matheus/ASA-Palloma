import { api, attempt, field, form, h, icon, isOutdated, toast } from './ui.js';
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
  explorar: ['Explorar', registryView, 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z'],
};
const CLOCK = 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2';
const root = document.getElementById('app');
// O endereço é #tela ou #tela/área, por exemplo #explorar/linhas.
const route = () => { const [name, area] = location.hash.slice(1).split('/'); return VIEWS[name] ? [name, area] : ['equipe']; };
let loggedIn = false;
let drawing = 0;

async function render() {
  if (!loggedIn) return;
  drawing += 1;
  const turn = drawing;
  const [name, area] = route();
  const content = await VIEWS[name][1](area);
  if (turn !== drawing || !loggedIn) return; // outra tela foi pedida enquanto esta carregava
  const scroll = document.querySelector('.scroll')?.scrollLeft;
  document.title = `${VIEWS[name][0]} | Gestão de equipe`;
  root.replaceChildren(
    h('div', { class: 'top' }, h('div', { class: 'top-in' }, h('span', { class: 'brand' }, 'Gestão de equipe'),
      h('nav', { class: 'tabs', 'aria-label': 'Telas' }, Object.entries(VIEWS).map(([key, [label, , path]]) =>
        h('a', { href: `#${key}`, 'aria-current': key === name ? 'page' : null }, icon(path), label))),
      // Abre o site do ponto em outra aba; a batida é feita lá, por cada pessoa.
      store.clock_url && h('a', { class: 'clock', href: store.clock_url, target: '_blank', rel: 'noopener noreferrer' }, icon(CLOCK), 'Bater ponto'),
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
        h('div', {}, h('h1', {}, 'Gestão de equipe'), h('p', { class: 'muted' }, 'Entre com a senha da equipe.')),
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
