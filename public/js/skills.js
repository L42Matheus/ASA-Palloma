import { api, avatar, closeButton, form, h, openDialog, tag } from './ui.js';
import { refresh, store } from './store.js';

const checks = (options) => h('fieldset', { class: 'chips lines' }, options.map(({ id, checked, content }) => h('label', {},
  h('input', { type: 'checkbox', name: 'chosen', value: id, checked }), content)));
const chosen = (data) => data.getAll('chosen').map(Number);

function editLineSkills(line) {
  const trained = new Set(store.trainedOn(line.id).map((o) => o.id));
  openDialog(`Quem sabe operar ${line.name}`, (close) => [
    h('header', {}, h('div', {}, h('h2', {}, `Quem sabe operar ${line.name}`)), closeButton(close)),
    form('Salvar', [checks(store.activeOperators.map((o) => ({ id: o.id, checked: trained.has(o.id), content: [avatar(o, 'sm'), o.name] })))], async (data) => {
      await api('PUT', `/lines/${line.id}/skills`, { operator_ids: chosen(data) });
      await refresh();
      close();
    }),
  ]);
}

export function editOperatorSkills(operator) {
  const known = new Set(store.skills.filter((s) => s.operator_id === operator.id).map((s) => s.line_id));
  openDialog(`Linhas que ${operator.name} sabe operar`, (close) => [
    h('header', {}, avatar(operator), h('div', {}, h('h2', {}, `Linhas que ${operator.name} sabe operar`)), closeButton(close)),
    form('Salvar', [checks(store.activeLines.map((line) => ({ id: line.id, checked: known.has(line.id), content: tag(line) })))], async (data) => {
      await api('PUT', `/operators/${operator.id}/skills`, { line_ids: chosen(data) });
      await refresh();
      close();
    }),
  ]);
}

export function skillsPage() {
  return [
    h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Quem sabe operar'),
      h('p', { class: 'muted' }, 'Marque quem é treinado em cada linha. Quando alguém faltar, o app mostra quem pode cobrir.'))),
    store.activeLines.length ? h('ul', { class: 'rows' }, store.activeLines.map((line) => {
      const people = store.trainedOn(line.id);
      return h('li', { class: `c${line.color}` }, h('i', { class: 'dot' }), h('div', { class: 'grow' }, h('b', {}, line.name),
        h('p', { class: 'muted small' }, people.length ? people.map((o) => o.name).join(', ') : 'Ninguém marcado')),
      h('button', { class: 'btn', type: 'button', 'aria-label': `Marcar quem sabe operar ${line.name}`, onclick: () => editLineSkills(line) }, 'Marcar'));
    })) : h('p', { class: 'empty' }, 'Cadastre uma linha primeiro.'),
  ];
}
