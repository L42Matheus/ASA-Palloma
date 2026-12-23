import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { STATUS } from './requests.js';

const file = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const FONT = Object.fromEntries([['regular', 400], ['bold', 600]].map(([name, weight]) =>
  [name, file(`node_modules/@fontsource/barlow/files/barlow-latin-${weight}-normal.woff`)]));
const [BLUE, ORANGE, INK, MUTED, RULE] = ['#1d3a8f', '#f7941d', '#172038', '#5b6479', '#dbe0ea'];
const MARGIN = 40;

const number = (value) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value);
const day = (value) => value.split('-').reverse().join('/');
const monthTitle = (month) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${month}-01T00:00:00Z`));
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

export async function summaryPdf(data) {
  const title = `Resumo de ${monthTitle(data.month)}`;
  const doc = new PDFDocument({ size: 'A4', margin: MARGIN, bufferPages: true, font: FONT.regular, lang: 'pt-BR', info: { Title: title } });
  const chunks = [];
  doc.on('data', (chunk) => chunks.push(chunk));
  const finished = new Promise((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });
  const width = doc.page.width - MARGIN * 2;
  const bottom = doc.page.height - MARGIN - 24;

  /** Tabela com quebra de texto; repete o cabeçalho em cada página. `columns`: [título, fração, alinhamento]. */
  function table(columns, rows) {
    const draw = (cells, header) => {
      doc.font(header ? FONT.bold : FONT.regular).fontSize(header ? 9 : 10);
      const sizes = columns.map(([, share]) => share * width);
      const height = Math.max(...cells.map((cell, i) => doc.heightOfString(cell, { width: sizes[i] - 10 }))) + 9;
      if (doc.y + height > bottom) {
        doc.addPage();
        if (!header) { draw(columns.map(([name]) => name), true); doc.font(FONT.regular).fontSize(10); }
      }
      const top = doc.y;
      if (header) doc.rect(MARGIN, top, width, height).fill('#e8edfa');
      let left = MARGIN;
      cells.forEach((cell, i) => {
        doc.fillColor(header ? BLUE : INK).text(cell, left + 5, top + 4, { width: sizes[i] - 10, align: columns[i][2] || 'left' });
        left += sizes[i];
      });
      doc.moveTo(MARGIN, top + height).lineTo(MARGIN + width, top + height).lineWidth(0.6).strokeColor(RULE).stroke();
      doc.x = MARGIN;
      doc.y = top + height;
    };
    draw(columns.map(([name]) => name), true);
    rows.forEach((row) => draw(row, false));
  }
  function section(name, note) {
    if (doc.y + 90 > bottom) doc.addPage(); else doc.y += 20;
    doc.font(FONT.bold).fontSize(13).fillColor(INK).text(name, MARGIN, doc.y, { width });
    if (note) doc.font(FONT.regular).fontSize(9).fillColor(MUTED).text(note, { width });
    doc.y += 5;
  }
  const empty = (message) => doc.font(FONT.regular).fontSize(10).fillColor(MUTED).text(message, MARGIN, doc.y, { width });

  doc.image(file('public/logo.png'), MARGIN, MARGIN, { fit: [84, 36] });
  doc.font(FONT.bold).fontSize(18).fillColor(BLUE).text(title, MARGIN + 104, MARGIN - 2);
  doc.font(FONT.regular).fontSize(10).fillColor(MUTED).text(`Gestão de equipe. Emitido em ${day(data.today)}.`, MARGIN + 104);
  doc.rect(MARGIN, MARGIN + 44, width, 2.5).fill(ORANGE);
  doc.x = MARGIN;
  doc.y = MARGIN + 44;

  const started = data.from <= data.last && data.from <= data.today;
  const countNote = data.count_from > `${data.month}-01` ? ` A contagem começou em ${day(data.count_from)}.` : '';
  section('Equipe', !started ? '' : `Dias corridos em cada linha até ${day(data.today < data.last ? data.today : data.last)}, sem férias, faltas e atestados.${countNote}`);
  if (started) {
    const count = (value) => (value ? String(value) : '-');
    table([['Colaborador', 0.34], ['Dias em cada linha', 0.36], ['Faltas', 0.1, 'right'], ['Atestado', 0.1, 'right'], ['Férias', 0.1, 'right']],
      data.people.map((p) => [p.name, p.lines.map((l) => `${l.name}: ${l.days}`).join('\n') || '-', count(p.falta), count(p.atestado), count(p.vacation)]));
  } else empty(data.count_from ? `A contagem começa em ${day(data.count_from)}.` : 'Este mês ainda não começou.');

  section('Produção', 'Média por dia lançado.');
  if (data.production.length) {
    table([['Linha', 0.28], ['Colaborador', 0.22], ['Total', 0.16, 'right'], ['Dias', 0.08, 'right'], ['Média', 0.13, 'right'], ['Meta', 0.13, 'right']],
      data.production.map((p) => [p.line, p.operator, `${number(p.total)} ${p.unit}`, String(p.days), number(p.average), p.goal ? number(p.goal) : '-']));
  } else empty('Nenhuma produção lançada neste mês.');

  section('Pedidos ao almoxarifado', data.requests.length ? plural(data.requests.length, 'pedido no mês', 'pedidos no mês') : '');
  if (data.requests.length) {
    table([['Pedido', 0.24], ['Itens', 0.38], ['Entregas', 0.22], ['Situação', 0.16]], data.requests.map((r) => [
      `${r.title ? `${r.title}\n` : ''}Nº ${r.id}\n${day(r.date)}\n${r.requested_by}`,
      r.items.map((i) => `${i.quantity === null ? '' : `${number(i.quantity)} `}${i.description}${
        i.quantity !== null && i.received && !i.done ? ` (chegou ${number(i.received)})` : ''}`).join('\n'),
      r.receipts.filter((e) => !e.cancelled_at).map((e) => `${day(e.date)}, ${e.received_by}`).join('\n') || '-',
      STATUS[r.status],
    ]));
  } else empty('Nenhum pedido neste mês.');

  const { count } = doc.bufferedPageRange();
  for (let page = 0; page < count; page += 1) {
    doc.switchToPage(page);
    // Sem margem inferior, senão o rodapé abriria uma página nova.
    doc.page.margins.bottom = 0;
    doc.font(FONT.regular).fontSize(9).fillColor(MUTED)
      .text(`Página ${page + 1} de ${count}`, MARGIN, doc.page.height - MARGIN - 8, { width, align: 'right', lineBreak: false });
  }
  doc.end();
  await finished;
  return Buffer.concat(chunks);
}
