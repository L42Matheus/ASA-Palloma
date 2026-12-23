import { api, attempt, avatar, closeButton, field, form, formatNumber, h, openDialog, parseNumber, toast } from './ui.js';
import { refresh, store } from './store.js';
import { cropPhoto } from './photo.js';

export function editLine(line) {
  openDialog(line ? 'Editar linha' : 'Nova linha', (close) => [
    h('header', {}, h('div', {}, h('h2', {}, line ? 'Editar linha' : 'Nova linha')), closeButton(close)),
    form('Salvar', [
      field('Nome da linha', h('input', { name: 'name', required: true, maxlength: 60, value: line?.name ?? '' })),
      h('div', { class: 'pair' },
        field('Unidade (kg, cx, pct)', h('input', { name: 'unit', maxlength: 12, value: line?.unit ?? '', placeholder: 'un' })),
        field('Meta por operador/dia', h('input', { name: 'goal', inputmode: 'decimal', placeholder: 'opcional',
          value: line?.daily_goal ? formatNumber(line.daily_goal) : '' }))),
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

export function editOperator(operator) {
  let photo; // undefined: não mudou; null: remover; Blob: nova foto
  openDialog(operator ? 'Editar operador' : 'Novo operador', (close) => {
    let preview = operator ? avatar(operator, 'lg') : avatar({ name: '+' }, 'lg');
    const show = (next) => { preview.replaceWith(next); preview = next; };
    const picker = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
      const blob = picker.files[0] && await cropPhoto(picker.files[0]);
      picker.value = '';
      if (!blob) return;
      photo = blob;
      show(h('img', { class: 'avatar lg', alt: 'Nova foto', src: URL.createObjectURL(blob) }));
    } });
    const lineSelect = h('select', { name: 'line' }, h('option', { value: '' }, 'Sem linha'),
      store.activeLines.map((line) => h('option', { value: line.id }, line.name)));
    return [
      h('header', {}, preview, h('div', {}, h('h2', {}, operator ? 'Editar operador' : 'Novo operador'),
        h('div', { class: 'actions' },
          h('button', { class: 'link', type: 'button', onclick: () => picker.click() }, 'Escolher foto'), picker,
          operator?.photo ? h('button', { class: 'link', type: 'button', onclick: () => { photo = null; show(avatar({ ...operator, photo: 0 }, 'lg')); } }, 'Remover foto') : null)),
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
        if (photo) await attempt(() => api('PUT', `/operators/${id}/photo`, photo));
        if (photo === null) await attempt(() => api('DELETE', `/operators/${id}/photo`));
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
      : h('p', { class: 'empty' }, 'Cadastre a primeira linha para começar.')),
    h('section', {}, h('div', { class: 'head' }, h('h1', {}, 'Operadores e auxiliares'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => editOperator() }, 'Novo operador')),
    store.operators.length ? h('ul', { class: 'rows' }, [...store.operators].sort(byActive).map((o) => h('li', {}, avatar(o),
      h('div', { class: 'grow' }, h('b', {}, o.full_name || o.name), h('p', { class: 'muted small' },
        o.active ? [o.role, o.line_id ? store.line(o.line_id).name : 'Sem linha'].filter(Boolean).join(', ') : 'Desativado')),
      o.active ? edit(o.name, () => editOperator(o)) : restore(`/operators/${o.id}`, o.name))))
      : h('p', { class: 'empty' }, 'Nenhum operador cadastrado.')));
}
