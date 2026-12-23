import { api, attempt, closeButton, downloadIcon, field, form, formatNumber, fullDate, h, icon, longDate, openDialog, parseNumber, toast } from './ui.js';
import { parseItems } from './items.js';
import { store } from './store.js';

const filters = { q: '', from: '', to: '', status: '' };
const STATUS = { pending: 'A receber', partial: 'Recebido em parte', received: 'Recebido', cancelled: 'Cancelado' };
const stamp = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', dateStyle: 'short', timeStyle: 'short' });
const when = (iso) => stamp.format(new Date(iso));
const query = () => new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
const asText = (items) => items.map((i) => (i.quantity === null ? i.description : `${formatNumber(i.quantity)} ${i.description}`)).join('\n');

const itemList = (items) => h('ul', { class: 'items' }, items.map((item) => h('li', {},
  h('b', { class: 'num' }, item.quantity === null ? '' : formatNumber(item.quantity)), h('span', {}, item.description))));

/** Janela de pedido. `request` edita um existente; `items` começa um novo já preenchido. */
const nameOf = (request) => request.title || `Pedido ${request.id}`;
const titleInput = (value = '') => h('input', { name: 'title', required: true, maxlength: 30, placeholder: 'Material do colorífico', value });

function editRequest({ request, items = [], name = '' } = {}) {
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
      field('Título do pedido (curto, até 30 letras)', titleInput(request?.title ?? name)),
      h('div', { class: 'pair' },
        field('Dia do pedido', h('input', { type: 'date', name: 'date', required: true, max: store.today, value: request?.date ?? store.today })),
        field('Pedido por', h('input', { name: 'by', required: true, maxlength: 60, value: request?.requested_by ?? store.manager?.name ?? '' }))),
      field('Itens, um por linha', area), preview,
      request ? field('Motivo da alteração', h('input', { name: 'reason', required: true, maxlength: 200 })) : null,
    ], async (data) => {
      await api(request ? 'PATCH' : 'POST', request ? `/requests/${request.id}` : '/requests', {
        title: data.get('title'), date: data.get('date'), requested_by: data.get('by'), items: parseItems(data.get('items')), reason: data.get('reason'),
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

function nameRequest(request) {
  openDialog('Dar título', (close) => [
    h('header', {}, h('div', {}, h('h2', {}, `Título do pedido ${request.id}`)), closeButton(close)),
    form('Salvar', [field('Título do pedido (curto, até 30 letras)', titleInput())], async (data) => {
      await api('PUT', `/requests/${request.id}/title`, { title: data.get('title') });
      close();
      await store.rerender();
    }),
  ]);
}

function receiveRequest(request) {
  openDialog('Registrar entrega', (close) => [
    h('header', {}, h('div', {}, h('h2', {}, `Entrega do pedido ${request.id}`),
      h('p', { class: 'muted' }, 'Ajuste a quantidade que chegou. Deixe vazio o que não veio.')), closeButton(close)),
    form('Salvar entrega', [
      h('div', { class: 'pair' },
        field('Dia da entrega', h('input', { type: 'date', name: 'date', required: true, min: request.date, max: store.today, value: store.today })),
        field('Recebido por', h('input', { name: 'by', required: true, maxlength: 60, value: store.manager?.name ?? '' }))),
      h('div', { class: 'arrivals' }, request.items.map((item, index) => (item.done ? null : h('label', {},
        h('span', {}, item.description, item.quantity === null ? null : h('small', { class: 'muted' },
          `Pedido: ${formatNumber(item.quantity)}${item.received ? `, já chegou ${formatNumber(item.received)}` : ''}`)),
        item.quantity === null ? h('input', { type: 'checkbox', name: `i${index}`, checked: true })
          : h('input', { name: `i${index}`, inputmode: 'decimal', autocomplete: 'off', value: formatNumber(item.quantity - item.received).replace(/\./g, '') }))))),
    ], async (data) => {
      const items = request.items.flatMap((item, index) => {
        const value = data.get(`i${index}`);
        if (!value) return [];
        if (item.quantity === null) return [{ index, quantity: null }];
        const quantity = parseNumber(value);
        if (Number.isNaN(quantity) || quantity < 0) throw new Error(`Confira a quantidade de "${item.description}".`);
        return quantity ? [{ index, quantity }] : [];
      });
      await api('POST', `/requests/${request.id}/receipts`, { date: data.get('date'), received_by: data.get('by'), items });
      close();
      await store.rerender();
      toast('Entrega registrada.');
    }),
  ]);
}

function cancelReceipt(receipt) {
  openDialog('Cancelar entrega', (close) => [
    h('header', {}, h('div', {}, h('h2', {}, `Cancelar entrega de ${fullDate(receipt.date)}`),
      h('p', { class: 'muted' }, 'Ela continua no histórico, marcada como cancelada.')), closeButton(close)),
    form('Cancelar entrega', [field('Motivo', h('input', { name: 'reason', required: true, maxlength: 200 }))], async (data) => {
      await api('POST', `/receipts/${receipt.id}/cancel`, { reason: data.get('reason') });
      close();
      await store.rerender();
      toast('Entrega cancelada.');
    }),
  ]);
}

function receiptList(request) {
  return h('details', {}, h('summary', {}, `Entregas (${request.receipts.length})`), request.receipts.map((receipt) => h('div', { class: `change ${receipt.cancelled_at ? 'cancelled' : 'arrived'}` },
    h('p', { class: 'small' }, h('b', {}, fullDate(receipt.date)), `, recebido por ${receipt.received_by}. Registrado em ${when(receipt.created_at)}`),
    itemList(receipt.items.map(({ index, quantity }) => ({ quantity, description: request.items[index].description }))),
    receipt.cancelled_at ? h('p', { class: 'error small' }, `Cancelada em ${when(receipt.cancelled_at)}. Motivo: ${receipt.cancel_reason}`)
      : request.cancelled_at || request.deleted_at ? null : h('button', { class: 'link', type: 'button', onclick: () => cancelReceipt(receipt) }, 'Cancelar entrega'))));
}

function deleteRequest(request) {
  openDialog('Excluir pedido', (close) => [
    h('header', {}, h('div', {}, h('h2', {}, `Excluir pedido ${request.id}?`),
      h('p', { class: 'muted' }, 'Ele sai da lista, da planilha e do resumo do mês. Para ver ou restaurar, escolha "Excluídos" em Situação.')), closeButton(close)),
    h('div', { class: 'actions' },
      h('button', { class: 'btn delete', type: 'button', onclick: () => attempt(async () => {
        await api('DELETE', `/requests/${request.id}`);
        close();
        await store.rerender();
        toast('Pedido excluído.', ['Desfazer', () => restoreRequest(request)]);
      }) }, 'Excluir'),
      h('button', { class: 'btn', type: 'button', onclick: close }, 'Voltar')),
  ]);
}

async function restoreRequest(request) {
  await api('POST', `/requests/${request.id}/restore`);
  await store.rerender();
  toast('Pedido restaurado.');
}

// Pedidos que a pessoa abriu ou minimizou nesta visita. Sem escolha, só os que ainda têm algo a receber ficam abertos.
const opened = new Map();

function requestCard(request) {
  const received = request.receipts.some((r) => !r.cancelled_at);
  const action = (label, onclick) => h('button', { class: 'link', type: 'button', onclick }, label);
  const isOpen = () => opened.get(request.id) ?? (!request.deleted_at && ['pending', 'partial'].includes(request.status));
  const arrow = h('button', { class: 'arrow', type: 'button' }, icon('M6 9l6 6 6-6'));
  const show = () => {
    card.classList.toggle('closed', !isOpen());
    arrow.setAttribute('aria-expanded', String(isOpen()));
    arrow.setAttribute('aria-label', `${isOpen() ? 'Minimizar' : 'Abrir'} pedido ${request.id}`);
  };
  const card = h('article', { class: `panel request ${request.cancelled_at ? 'cancelled' : ''}` },
    h('header', { onclick: () => { opened.set(request.id, !isOpen()); show(); } }, h('div', {}, h('h2', {}, nameOf(request)),
      h('p', { class: 'small day' }, longDate(request.date)),
      h('p', { class: 'muted small' }, `${request.title ? `Pedido ${request.id}, ` : ''}${request.items.length} ${request.items.length === 1 ? 'item' : 'itens'}, por ${request.requested_by}.`),
      h('p', { class: 'muted small when' }, `Registrado em ${when(request.created_at)}`)),
    h('b', { class: `status ${request.deleted_at ? 'cancelled' : request.status}` }, request.deleted_at ? 'Excluído' : STATUS[request.status]), arrow),
    h('ul', { class: 'items' }, request.items.map((item) => h('li', {},
      h('b', { class: 'num' }, item.quantity === null ? '' : formatNumber(item.quantity)),
      h('span', {}, item.description, !received ? null : h('small', { class: item.done ? 'ok' : 'muted' },
        item.done ? '✓ chegou' : item.received ? `chegou ${formatNumber(item.received)}, falta ${formatNumber(item.quantity - item.received)}` : 'não chegou'))))),
    request.receipts.length ? receiptList(request) : null,
    request.changes.length ? h('details', {}, h('summary', {}, `Alterações (${request.changes.length})`),
      request.changes.map((change) => h('div', { class: 'change' },
        h('p', { class: 'small' }, h('b', {}, change.kind === 'cancel' ? 'Cancelado' : 'Alterado'), ` em ${when(change.created_at)}. Motivo: ${change.reason}`),
        change.kind === 'edit' ? [h('p', { class: 'muted small' }, `Antes: ${change.before.title ? `${change.before.title}, ` : ''}${fullDate(change.before.date)}, por ${change.before.requested_by}`), itemList(change.before.items)] : null))) : null,
    request.deletions.length ? h('p', { class: 'muted small log' }, request.deletions.map(({ kind, at }) => `${kind === 'delete' ? 'Excluído' : 'Restaurado'} em ${when(at)}.`).join(' ')) : null,
    request.deleted_at ? h('div', { class: 'actions' }, action('Restaurar', () => attempt(() => restoreRequest(request)))) : null,
    !request.deleted_at && ['pending', 'partial'].includes(request.status) ? h('button', { class: 'btn primary wide receive', type: 'button', onclick: () => receiveRequest(request) }, 'Registrar entrega') : null,
    request.deleted_at ? null : h('div', { class: 'actions' }, action('Repetir', () => editRequest({ items: request.items, name: request.title })),
      request.title ? null : action('Dar título', () => nameRequest(request)),
      request.cancelled_at ? null : [received ? null : action('Alterar', () => editRequest({ request })), action('Cancelar', () => cancelRequest(request))],
      h('button', { class: 'link remove', type: 'button', onclick: () => deleteRequest(request) }, 'Excluir')));
  show();
  return card;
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
  const situation = h('select', { onchange: (event) => { filters.status = event.target.value; search(); } },
    [['', 'Todos'], ['open', 'A receber'], ['received', 'Recebidos'], ['cancelled', 'Cancelados'], ['deleted', 'Excluídos']].map(([value, label]) => h('option', { value }, label)));
  situation.value = filters.status;
  draw(await api('GET', `/requests?${query()}`));
  return [
    h('div', { class: 'head' },
      h('div', {}, h('h1', {}, 'Pedidos ao almoxarifado'), h('p', { class: 'muted' }, 'Tudo o que foi pedido, com o dia. Os excluídos continuam guardados.')),
      h('button', { class: 'btn primary wide', type: 'button', onclick: () => editRequest() }, 'Novo pedido')),
    h('div', { class: 'search' },
      field('Buscar título ou item', filter('q', { type: 'search', placeholder: 'sal, extrato, saco' })),
      field('Situação', situation),
      h('div', { class: 'pair' }, field('De', filter('from', { type: 'date' })), field('Até', filter('to', { type: 'date' })))),
    results,
    h('button', { class: 'btn primary wide download', type: 'button', onclick: () => { window.location.href = `/api/requests.csv?${query()}`; } }, downloadIcon(), 'Baixar em planilha'),
  ];
}
