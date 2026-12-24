import { closeButton, field, form, h, icon, openDialog, toast } from './ui.js';
import { store } from './store.js';

export const CLOCK_ICON = 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2';
// O link traz o código do aparelho no site de ponto, por isso fica só neste navegador e não vai ao servidor.
const KEY = 'clock_url';

export function clockUrl() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

function save(url) {
  try {
    if (url) localStorage.setItem(KEY, url); else localStorage.removeItem(KEY);
  } catch {
    throw new Error('Este navegador não deixa guardar o link.');
  }
}

/** Abre o site de ponto em outra aba; a batida é feita lá. */
export const clockButton = () => clockUrl()
  && h('a', { class: 'clock', href: clockUrl(), target: '_blank', rel: 'noopener noreferrer' }, icon(CLOCK_ICON), 'Bater ponto');

export function editClock() {
  const current = clockUrl();
  openDialog('Bater ponto', (close) => {
    const apply = async (url, message) => { save(url); close(); await store.rerender(); toast(message); };
    return [
      h('header', {}, h('div', {}, h('h2', {}, 'Bater ponto')), closeButton(close)),
      h('p', { class: 'muted' }, 'Cole o seu link do site de ponto. O botão aparece no topo só neste aparelho; ninguém mais vê.'),
      form('Salvar', [
        field('Link do ponto', h('input', { name: 'url', type: 'url', required: true, placeholder: 'https://', autocapitalize: 'none', autocomplete: 'off', value: current ?? '' })),
      ], async (data) => {
        const url = data.get('url').trim();
        if (!url.startsWith('https://') || !URL.canParse(url)) throw new Error('O link precisa começar com https://');
        await apply(url, 'Botão ligado neste aparelho.');
      }, current ? h('button', { class: 'btn danger', type: 'button', onclick: () => apply(null, 'Botão desligado neste aparelho.') }, 'Desligar') : null),
    ];
  });
}
