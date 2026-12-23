import { api, attempt, avatar, closeButton, field, form, formatNumber, fullDate, h, openDialog, parseNumber, toast } from './ui.js';
import { refresh, store } from './store.js';
import { cropPhoto } from './photo.js';

const UNITS = ['kg', 'cx', 'pct', 'fardo', 'un'];

export function editLine(line) {
  const unit = h('input', { name: 'unit', maxlength: 12, value: line?.unit ?? '', placeholder: 'un', autocapitalize: 'none' });
  openDialog(line ? 'Editar linha' : 'Nova linha', (close) => [
    h('header', {}, h('div', {}, h('h2', {}, line ? 'Editar linha' : 'Nova linha')), closeButton(close)),
    form('Salvar', [
      field('Nome da linha', h('input', { name: 'name', required: true, maxlength: 60, value: line?.name ?? '' })),
      h('div', {}, field('Unidade de medida', unit),
        h('div', { class: 'units' }, UNITS.map((name) => h('button', { class: 'btn', type: 'button', onclick: () => { unit.value = name; } }, name)))),
      field('Meta por operador, por dia', h('input', { name: 'goal', inputmode: 'decimal', placeholder: 'opcional',
        value: line?.daily_goal ? formatNumber(line.daily_goal) : '' })),
    ], async (data) => {
      const goal = parseNumber(data.get('goal'));
      if (Number.isNaN(goal)) throw new Error('A meta deve ser um número, por exemplo 1250.');
      const body = { name: data.get('name'), unit: data.get('unit'), daily_goal: goal || null };
      await api(line ? 'PATCH' : 'POST', line ? `/lines/${line.id}` : '/lines', body);
      await refresh();
      close();
    }, line && h('button', { class: 'btn danger', type: 'button', onclick: () => attempt(async () => {
      await api('PATCH', `/lines/${line.id}`, { active: false });
      await refresh();
      close();
      toast(`${line.name} desativada. O histórico foi mantido.`);
    }) }, 'Desativar')),
  ]);
}

/** Foto com escolha, recorte e remoção. `save` envia a mudança para o caminho da API indicado. */
function photoPicker(person) {
  let photo; // undefined: não mudou; null: remover; Blob: nova foto
  let preview = avatar(person ?? { name: '+' }, 'lg');
  const show = (next) => { preview.replaceWith(next); preview = next; };
  const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    const blob = picker.files[0] && await cropPhoto(picker.files[0]);
    picker.value = '';
    if (!blob) return;
    photo = blob;
    show(h('img', { class: 'avatar lg', alt: 'Nova foto', src: URL.createObjectURL(blob) }));
  } });
  return {
    preview,
    buttons: h('div', { class: 'actions' },
      h('button', { class: 'link', type: 'button', onclick: () => picker.click() }, 'Escolher foto'), picker,
      person?.photo ? h('button', { class: 'link', type: 'button', onclick: () => { photo = null; show(avatar({ ...person, photo: 0 }, 'lg')); } }, 'Remover foto') : null),
    async save(path) {
      if (photo) await attempt(() => api('PUT', path, photo));
      if (photo === null) await attempt(() => api('DELETE', path));
    },
  };
}

export function editManager() {
  const { manager } = store;
  openDialog('Gestão da equipe', (close) => {
    const photo = photoPicker(manager);
    return [
      h('header', {}, photo.preview, h('div', {}, h('h2', {}, 'Gestão da equipe'), photo.buttons), closeButton(close)),
      form('Salvar', [
        field('Nome', h('input', { name: 'name', required: true, maxlength: 40, value: manager?.name ?? '' })),
        field('Cargo (opcional)', h('input', { name: 'role', maxlength: 60, value: manager?.role ?? '' })),
      ], async (data) => {
        await api('PUT', '/manager', { name: data.get('name'), role: data.get('role') });
        close();
        await photo.save('/manager/photo');
        await refresh();
      }),
    ];
  });
}

function editCountFrom() {
  openDialog('Início da contagem', (close) => [
    h('header', {}, h('div', {}, h('h2', {}, 'Início da contagem'),
      h('p', { class: 'muted' }, 'Os dias anteriores não são apagados, só deixam de contar. Deixe vazio para contar tudo.')), closeButton(close)),
    form('Salvar', [field('Contar a partir de', h('input', { type: 'date', name: 'day', value: store.count_from ?? '' }))], async (data) => {
      await api('PUT', '/count-from', { count_from: data.get('day') || null });
      await refresh();
      close();
    }),
  ]);
}

export function editOperator(operator) {
  openDialog(operator ? 'Editar operador' : 'Novo operador', (close) => {
    const photo = photoPicker(operator);
    const lineSelect = h('select', { name: 'line' }, h('option', { value: '' }, 'Sem linha'),
      store.activeLines.map((line) => h('option', { value: line.id }, line.name)));
    return [
      h('header', {}, photo.preview, h('div', {}, h('h2', {}, operator ? 'Editar operador' : 'Novo operador'), photo.buttons),
      closeButton(close)),
      form('Salvar', [
        field('Nome no cartão', h('input', { name: 'name', required: true, maxlength: 40, value: operator?.name ?? '' })),
        field('Nome completo (opcional)', h('input', { name: 'full_name', maxlength: 80, value: operator?.full_name ?? '' })),
        field('Cargo (opcional)', h('input', { name: 'role', maxlength: 60, list: 'roles', value: operator?.role ?? '' })),
        h('datalist', { id: 'roles' }, [...new Set(store.operators.map((o) => o.role).filter(Boolean))].map((role) => h('option', { value: role }))),
        operator ? null : field('Linha', lineSelect),
      ], async (data) => {
        const body = { name: data.get('name'), full_name: data.get('full_name'), role: data.get('role') };
        if (!operator) body.line_id = Number(data.get('line')) || null;
        const { id } = await api(operator ? 'PATCH' : 'POST', operator ? `/operators/${operator.id}` : '/operators', body);
        close();
        await photo.save(`/operators/${id}/photo`);
        await refresh();
      }, operator?.active ? h('button', { class: 'btn danger', type: 'button', onclick: () => attempt(async () => {
        await api('PATCH', `/operators/${operator.id}`, { active: false });
        await refresh();
        close();
        toast(`${operator.name} desativado(a). O histórico foi mantido.`);
      }) }, 'Desativar') : null),
    ];
  });
}

export function registryView() {
  const restore = (path, name) => h('button', { class: 'btn', type: 'button', onclick: () => attempt(async () => {
    await api('PATCH', path, { active: true });
    await refresh();
    toast(`${name}: reativado.`);
  }) }, 'Reativar');
  const edit = (label, onclick) => h('button', { class: 'btn', type: 'button', 'aria-label': `Editar ${label}`, onclick }, 'Editar');
  const byActive = (a, b) => b.active - a.active;

  return h('div', { class: 'two' },
    h('section', {}, h('div', { class: 'head' }, h('h1', {}, 'Linhas de produção'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => editLine() }, 'Nova linha')),
    store.lines.length ? h('ul', { class: 'rows' }, [...store.lines].sort(byActive).map((line) => h('li', { class: `c${line.color}` }, h('i', { class: 'dot' }),
      h('div', { class: 'grow' }, h('b', {}, line.name), h('p', { class: 'muted small' },
        line.active ? `Medida em ${line.unit}${line.daily_goal ? `, meta de ${formatNumber(line.daily_goal)} por operador/dia` : ', sem meta'}` : 'Desativada')),
      line.active ? edit(line.name, () => editLine(line)) : restore(`/lines/${line.id}`, line.name))))
      : h('p', { class: 'empty' }, 'Cadastre a primeira linha para começar.'),
    h('div', { class: 'head section' }, h('h1', {}, 'Gestão da equipe')),
    h('ul', { class: 'rows' }, h('li', {}, avatar(store.manager ?? { name: '+' }),
      h('div', { class: 'grow' }, h('b', {}, store.manager?.name ?? 'Ninguém cadastrado'),
        store.manager?.role && h('p', { class: 'muted small' }, store.manager.role)),
      edit('a gestão da equipe', editManager))),
    h('div', { class: 'head section' }, h('h1', {}, 'Início da contagem')),
    h('ul', { class: 'rows' }, h('li', {}, h('div', { class: 'grow' },
      h('b', {}, store.count_from ? fullDate(store.count_from) : 'Desde o primeiro registro'),
      h('p', { class: 'muted small' }, 'O histórico e o gráfico contam a partir deste dia.')),
    edit('o início da contagem', editCountFrom)))),
    h('section', {}, h('div', { class: 'head' }, h('h1', {}, 'Operadores e auxiliares'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => editOperator() }, 'Novo operador')),
    store.operators.length ? h('ul', { class: 'rows' }, [...store.operators].sort(byActive).map((o) => h('li', {}, avatar(o),
      h('div', { class: 'grow' }, h('b', {}, o.full_name || o.name), h('p', { class: 'muted small' },
        o.active ? [o.role, o.line_id ? store.line(o.line_id).name : 'Sem linha'].filter(Boolean).join(', ') : 'Desativado')),
      o.active ? edit(o.name, () => editOperator(o)) : restore(`/operators/${o.id}`, o.name))))
      : h('p', { class: 'empty' }, 'Nenhum operador cadastrado.')));
}
