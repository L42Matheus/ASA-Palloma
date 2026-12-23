import { api, attempt, field, form, h, toast } from './ui.js';
import { refresh, store } from './store.js';
import { boardView } from './board.js';
import { calendarView } from './calendar.js';
import { productivityView } from './productivity.js';
import { registryView } from './registry.js';

const VIEWS = {
  equipe: ['Equipe', boardView],
  calendario: ['Calendário', calendarView],
  produtividade: ['Produtividade', productivityView],
  cadastros: ['Cadastros', registryView],
};
const root = document.getElementById('app');
const current = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'equipe');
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
      h('nav', { class: 'tabs', 'aria-label': 'Telas' }, Object.entries(VIEWS).map(([key, [label]]) =>
        h('a', { href: `#${key}`, 'aria-current': key === name ? 'page' : null }, label))),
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

window.addEventListener('hashchange', () => { window.scrollTo(0, 0); store.rerender(); });
window.addEventListener('session-ended', showLogin);
// Ao voltar para a aba, busca o que mudou em outro aparelho (e a virada do dia).
document.addEventListener('visibilitychange', () => {
  const busy = document.querySelector('dialog') || document.activeElement?.matches('input');
  if (!document.hidden && loggedIn && !busy) refresh().catch(() => {});
});
start().catch((error) => { if (loggedIn) { showLogin(); toast(error.message); } });
