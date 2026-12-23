import { closeButton, h, openDialog, toast } from './ui.js';

const VIEW = 260;
const OUTPUT = 400;

/** Abre o recorte da foto e devolve um JPEG quadrado, ou null se a pessoa desistir. */
export async function cropPhoto(file) {
  const url = URL.createObjectURL(file);
  const image = h('img', { alt: '', src: url });
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    toast('Não foi possível abrir esta imagem. Use JPG ou PNG.');
    return null;
  }
  const { naturalWidth: width, naturalHeight: height } = image;
  const minScale = VIEW / Math.min(width, height);
  let scale = minScale;
  let x = (VIEW - width * scale) / 2;
  let y = height > width ? Math.max(VIEW - height * scale, -height * scale * 0.12) : 0;
  const draw = () => {
    x = Math.min(0, Math.max(VIEW - width * scale, x));
    y = Math.min(0, Math.max(VIEW - height * scale, y));
    image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  };

  return new Promise((resolve) => {
    let result = null;
    const stage = h('div', { class: 'crop' }, image);
    let last = null;
    stage.addEventListener('pointerdown', (event) => { stage.setPointerCapture(event.pointerId); last = event; });
    stage.addEventListener('pointermove', (event) => {
      if (!last) return;
      x += event.clientX - last.clientX;
      y += event.clientY - last.clientY;
      last = event;
      draw();
    });
    for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, () => { last = null; });
    const zoom = h('input', { type: 'range', min: 1, max: 4, step: 0.01, value: 1, 'aria-label': 'Aproximar', oninput: () => {
      const next = minScale * Number(zoom.value);
      x = VIEW / 2 - ((VIEW / 2 - x) / scale) * next;
      y = VIEW / 2 - ((VIEW / 2 - y) / scale) * next;
      scale = next;
      draw();
    } });
    openDialog('Ajustar foto', (close) => {
      queueMicrotask(() => stage.closest('dialog').addEventListener('close', () => { URL.revokeObjectURL(url); resolve(result); }));
      return [
        h('header', {}, h('div', {}, h('h2', {}, 'Ajustar foto'), h('p', { class: 'muted' }, 'Arraste para centralizar o rosto.')), closeButton(close)),
        stage, zoom,
        h('button', { class: 'btn primary', type: 'button', onclick: () => {
          const canvas = h('canvas', { width: OUTPUT, height: OUTPUT });
          canvas.getContext('2d').drawImage(image, -x / scale, -y / scale, VIEW / scale, VIEW / scale, 0, 0, OUTPUT, OUTPUT);
          canvas.toBlob((blob) => { result = blob; close(); }, 'image/jpeg', 0.85);
        } }, 'Usar esta foto'),
      ];
    });
    draw();
  });
}
