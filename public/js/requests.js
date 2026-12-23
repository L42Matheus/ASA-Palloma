import { api, attempt, closeButton, field, form, formatNumber, fullDate, h, longDate, openDialog, toast } from './ui.js';
import { parseItems } from './items.js';
import { store } from './store.js';

const filters = { q: '', from: '', to: '' };
const stamp = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', dateStyle: 'short', timeStyle: 'short' });
const when = (iso) => stamp.format(new Date(iso));
const query = () => new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
const asText = (items) => items.map((i) => (i.quantity === null ? i.description : `${formatNumber(i.quantity)} ${i.description}`)).join('\n');

const itemList = (items) => h('ul', { class: 'items' }, items.map((item) => h('li', {},
  h('b', { class: 'num' }, item.quantity === null ? '' : formatNumber(item.quantity)), h('span', {}, item.description))));

/** Janela de pedido. `request` edita um existente; `items` começa um novo já preenchido. */
function editRequest({ request, items = [] } = {}) {
  const title = request ? `Alterar pedido ${request.id}` : 'Novo pedido';
  const area = h('textarea', { name: 'items', rows: 7, required: true, placeholder: '1 tambor de extrato\n5 cx de saco interno',
    value: asText(request?.items ?? items) });
  const preview = h('div', { class: 'preview', 'aria-live': 'polite' });
  const update = () => {
    const parsed = parseItems(area.value);
    preview.replaceChildren(...(parsed.length ? [h('p', { class: 'muted small' }, `${parsed.length} ${parsed.length === 1 ? 'item' : 'itens'}. Confira antes de salvar:`), itemList(parsed)] : []));
  };
  area.addEventListener('input', update);
  update();
  openDialog(title, (close) => [
    h('header', {}, h('div', {}, h('h2', {}, title)), closeButton(close)),
    form('Salvar pedido', [
      h('div', { class: 'pair' },
        field('Dia do pedido', h('input', { type: 'date', name: 'date', required: true, max: store.today, value: request?.date ?? store.today })),
        field('Pedido por', h('input', { name: 'by', required: true, maxlength: 60, value: request?.requested_by ?? store.manager?.name ?? '' }))),
      field('Itens, um por linha', area), preview,
      request ? field('Motivo da alteração', h('input', { name: 'reason', required: true, maxlength: 200 })) : null,
    ], async (data) => {
      await api(request ? 'PATCH' : 'POST', request ? `/requests/${request.id}` : '/requests', {
        date: data.get('date'), requested_by: data.get('by'), items: parseItems(data.get('items')), reason: data.get('reason'),
      });
      close();
      await store.rerender();
      toast(request ? 'Pedido alterado. A versão anterior ficou guardada.' : 'Pedido salvo.');
    }),
  ]);
}

function cancelRequest(request) {
  openDialog('Cancelar pedido', (close) => [
    h('header', {}, h('div', {}, h('h2', {}, `Cancelar pedido ${request.id}`),
      h('p', { class: 'muted' }, 'Ele continua no histórico, marcado como cancelado.')), closeButton(close)),
    form('Cancelar pedido', [field('Motivo', h('input', { name: 'reason', required: true, maxlength: 200 }))], async (data) => {
      await api('POST', `/requests/${request.id}/cancel`, { reason: data.get('reason') });
      close();
      await store.rerender();
      toast('Pedido cancelado.');
    }),
  ]);
}

function requestCard(request) {
  const action = (label, onclick) => h('button', { class: 'link', type: 'button', onclick }, label);
  return h('article', { class: `panel request ${request.cancelled_at ? 'cancelled' : ''}` },
    h('header', {}, h('div', {}, h('h2', {}, longDate(request.date)),
      h('p', { class: 'muted small' }, `Pedido ${request.id}, por ${request.requested_by}. Registrado em ${when(request.created_at)}`)),
    request.cancelled_at && h('b', { class: 'error small' }, 'Cancelado')),
    itemList(request.items),
    request.changes.length ? h('details', {}, h('summary', {}, `Alterações (${request.changes.length})`),
      request.changes.map((change) => h('div', { class: 'change' },
        h('p', { class: 'small' }, h('b', {}, change.kind === 'cancel' ? 'Cancelado' : 'Alterado'), ` em ${when(change.created_at)}. Motivo: ${change.reason}`),
        change.kind === 'edit' ? [h('p', { class: 'muted small' }, `Antes: ${fullDate(change.before.date)}, por ${change.before.requested_by}`), itemList(change.before.items)] : null))) : null,
    h('div', { class: 'actions' }, action('Repetir', () => editRequest({ items: request.items })),
      request.cancelled_at ? null : [action('Alterar', () => editRequest({ request })), action('Cancelar', () => cancelRequest(request))]));
}

export async function requestsView() {
  const results = h('div', { class: 'requests' });
  const draw = (list) => results.replaceChildren(...(list.length ? list.map(requestCard)
    : [h('p', { class: 'empty' }, query() ? 'Nenhum pedido encontrado com esses filtros.' : 'Nenhum pedido registrado. Toque em Novo pedido e cole a lista.')]));
  let latest = 0;
  const search = () => attempt(async () => {
    latest += 1;
    const turn = latest;
    const list = await api('GET', `/requests?${query()}`);
    if (turn === latest) draw(list);
  });
  const filter = (key, props) => h('input', { ...props, value: filters[key], oninput: (event) => { filters[key] = event.target.value; search(); } });
  draw(await api('GET', `/requests?${query()}`));
  return [
    h('div', { class: 'head' },
      h('div', {}, h('h1', {}, 'Pedidos ao almoxarifado'), h('p', { class: 'muted' }, 'Tudo o que foi pedido, com o dia. Nada é apagado.')),
      h('button', { class: 'btn primary wide', type: 'button', onclick: () => editRequest() }, 'Novo pedido')),
    h('div', { class: 'search' },
      field('Buscar item', filter('q', { type: 'search', placeholder: 'sal, extrato, saco' })),
      h('div', { class: 'pair' }, field('De', filter('from', { type: 'date' })), field('Até', filter('to', { type: 'date' })))),
    results,
    h('button', { class: 'btn', type: 'button', onclick: () => { window.location.href = `/api/requests.csv?${query()}`; } }, 'Baixar em planilha'),
  ];
}
