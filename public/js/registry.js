import { api, attempt, avatar, closeButton, field, form, formatNumber, fullDate, h, icon, monthName, openDialog, parseNumber, toast } from './ui.js';
import { refresh, store } from './store.js';
import { cropPhoto } from './photo.js';
import { vacationsPage } from './calendar.js';
import { requestsView } from './requests.js';
import { absencesPage } from './absences.js';
import { skillsPage } from './skills.js';
import { summaryPage } from './summary.js';
import { CLOCK_ICON, clockUrl, editClock } from './clock.js';

const UNITS = ['kg', 'cx', 'pct', 'fardo', 'un'];

export function editLine(line) {
  const unit = h('input', { name: 'unit', maxlength: 12, value: line?.unit ?? '', placeholder: 'un', autocapitalize: 'none' });
  openDialog(line ? 'Editar linha' : 'Nova linha', (close) => [
    h('header', {}, h('div', {}, h('h2', {}, line ? 'Editar linha' : 'Nova linha')), closeButton(close)),
    form('Salvar', [
      field('Nome da linha', h('input', { name: 'name', required: true, maxlength: 60, value: line?.name ?? '' })),
      h('div', {}, field('Unidade de medida', unit),
        h('div', { class: 'units' }, UNITS.map((name) => h('button', { class: 'btn', type: 'button', onclick: () => { unit.value = name; } }, name)))),
      field('Meta por colaborador, por dia', h('input', { name: 'goal', inputmode: 'decimal', placeholder: 'opcional',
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
  openDialog(operator ? 'Editar colaborador' : 'Novo colaborador', (close) => {
    const photo = photoPicker(operator);
    const lineSelect = h('select', { name: 'line' }, h('option', { value: '' }, 'Sem linha'),
      store.activeLines.map((line) => h('option', { value: line.id }, line.name)));
    return [
      h('header', {}, photo.preview, h('div', {}, h('h2', {}, operator ? 'Editar colaborador' : 'Novo colaborador'), photo.buttons),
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

const restore = (path, name) => h('button', { class: 'btn', type: 'button', onclick: () => attempt(async () => {
  await api('PATCH', path, { active: true });
  await refresh();
  toast(`${name}: reativado.`);
}) }, 'Reativar');
const edit = (label, onclick) => h('button', { class: 'btn', type: 'button', 'aria-label': `Editar ${label}`, onclick }, 'Editar');
const byActive = (a, b) => b.active - a.active;

function linesPage() {
  return [h('div', { class: 'head' }, h('h1', {}, 'Linhas de produção'),
    h('button', { class: 'btn primary wide', type: 'button', onclick: () => editLine() }, 'Nova linha')),
  store.lines.length ? h('ul', { class: 'rows' }, [...store.lines].sort(byActive).map((line) => h('li', { class: `c${line.color}` }, h('i', { class: 'dot' }),
    h('div', { class: 'grow' }, h('b', {}, line.name), h('p', { class: 'muted small' },
      line.active ? `Medida em ${line.unit}${line.daily_goal ? `, meta de ${formatNumber(line.daily_goal)} por colaborador/dia` : ', sem meta'}` : 'Desativada')),
    line.active ? edit(line.name, () => editLine(line)) : restore(`/lines/${line.id}`, line.name))))
    : h('p', { class: 'empty' }, 'Cadastre a primeira linha para começar.')];
}

function operatorsPage() {
  return [h('div', { class: 'head' }, h('h1', {}, 'Colaboradores'),
    h('button', { class: 'btn primary wide', type: 'button', onclick: () => editOperator() }, 'Novo colaborador')),
  store.operators.length ? h('ul', { class: 'rows' }, [...store.operators].sort(byActive).map((o) => h('li', {}, avatar(o),
    h('div', { class: 'grow' }, h('b', {}, o.full_name || o.name), h('p', { class: 'muted small' },
      o.active ? [o.role, o.line_id ? store.line(o.line_id).name : 'Sem linha'].filter(Boolean).join(', ') : 'Desativado')),
    o.active ? edit(o.name, () => editOperator(o)) : restore(`/operators/${o.id}`, o.name))))
    : h('p', { class: 'empty' }, 'Nenhum colaborador cadastrado.')];
}

const AREAS = { linhas: linesPage, colaboradores: operatorsPage, ferias: vacationsPage, faltas: absencesPage, treinamentos: skillsPage, pedidos: requestsView, resumo: summaryPage };
const count = (total, one, many) => (total ? `${total} ${total === 1 ? one : many}` : `Nenhuma ${one} ainda`);

/** Quem sai no mês de férias mais próximo. */
function nextVacation() {
  const coming = store.vacations.filter((v) => store.operator(v.operator_id)?.active
    && (v.end_date ? v.end_date >= store.today : v.month >= store.today.slice(0, 7))).sort((a, b) => a.month.localeCompare(b.month));
  if (!coming.length) return 'Nenhuma marcada';
  const names = coming.filter((v) => v.month === coming[0].month).map((v) => store.operator(v.operator_id).name);
  const month = monthName(`${coming[0].month}-01`).split(' ')[0];
  return `${month[0].toUpperCase()}${month.slice(1)}: ${names.length > 2 ? `${names.length} pessoas` : names.join(' e ')}`;
}

async function hub() {
  const requests = await api('GET', '/requests');
  const open = requests.filter((r) => ['pending', 'partial'].includes(r.status)).length;
  const absent = store.activeOperators.filter((o) => store.absences.some((a) => a.operator_id === o.id && a.start_date <= store.today && a.end_date >= store.today));
  const covered = store.activeLines.filter((line) => store.trainedOn(line.id).length).length;
  const month = monthName(`${store.today.slice(0, 7)}-01`).split(' ')[0];
  const tile = (tone, path, title, detail, open) => {
    const content = [h('span', { class: `badge ${tone}` }, icon(path)), h('b', {}, title), h('small', {}, detail)];
    return typeof open === 'string' ? h('a', { class: 'tile', href: `#explorar/${open}` }, content)
      : h('button', { class: 'tile', type: 'button', onclick: open }, content);
  };
  return [h('div', { class: 'head' }, h('h1', {}, 'Explorar')), h('div', { class: 'tiles' },
    tile('blue', 'M3 20V10l6 4v-4l6 4V5h5v15zM7 17h1M11.5 17h1M16 17h1', 'Linhas de produção', count(store.activeLines.length, 'linha', 'linhas'), 'linhas'),
    tile('green', 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20v-1.5a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5V20M16 4.3a3.5 3.5 0 0 1 0 6.4M18 13.8a5 5 0 0 1 3.5 4.7V20', 'Colaboradores', count(store.activeOperators.length, 'pessoa', 'pessoas'), 'colaboradores'),
    tile('amber', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4', 'Férias', nextVacation(), 'ferias'),
    tile('red', 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20v-1.5a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5V20M16.5 6.5l5 5M21.5 6.5l-5 5', 'Faltas e atestados', absent.length > 2 ? `${absent.length} fora hoje` : absent.length ? `Hoje: ${absent.map((o) => o.name).join(' e ')}` : 'Ninguém hoje', 'faltas'),
    tile('teal', 'M12 4L2 9l10 5 10-5zM6 11.5V17c3.5 2.5 8.5 2.5 12 0v-5.5M22 9v6', 'Quem sabe operar', covered ? `${covered} de ${store.activeLines.length} linhas` : 'Nada marcado ainda', 'treinamentos'),
    tile('purple', 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', 'Pedidos ao almoxarifado', open ? `${open} a receber` : requests.length ? 'Tudo recebido' : 'Nenhum pedido ainda', 'pedidos'),
    tile('orange', 'M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h7', 'Resumo do mês', `PDF de ${month}`, 'resumo'),
    tile('pink', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 21v-1.5a5.5 5.5 0 0 1 5.5-5.5h4a5.5 5.5 0 0 1 5.5 5.5V21', 'Gestora', store.manager?.name ?? 'Ninguém cadastrado', editManager),
    tile('gray', 'M4 6h16v14H4zM4 10.5h16M8.5 3.5V8M15.5 3.5V8M9 15.5l2 2 4-4', 'Início da contagem', store.count_from ? fullDate(store.count_from) : 'Desde o primeiro registro', editCountFrom),
    tile('blue', CLOCK_ICON, 'Bater ponto', clockUrl() ? 'Ligado neste aparelho' : 'Desligado neste aparelho', editClock))];
}

/** Explorar abre em cartões; cada um leva à sua área. */
export async function registryView(area) {
  if (!Object.hasOwn(AREAS, area ?? '')) return hub();
  return [h('a', { class: 'back', href: '#explorar' }, icon('M15 5l-7 7 7 7'), 'Explorar'), await AREAS[area]()].flat();
}
