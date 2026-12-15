const element = id => document.getElementById(id);
const downloadButton = element('download-pdf');
const status = element('pdf-download-status');
const mmToPx = 96 / 25.4;
const mmToPt = 72 / 25.4;

function paperSize() {
  const paper = element('paper').value;
  const sizes = { A4: [210, 297], A5: [148, 210], 'A5-on-A4': [210, 297], A3: [297, 420], B4: [250, 353] };
  return sizes[paper] ?? [element('paper-width'), element('paper-height')].map(input =>
    Math.max(5, Math.min(100, Number(input.value) || 21)) * 10);
}

function captureCard() {
  const card = element('result');
  const art = element('card-art');
  const meta = card.querySelector('.card-meta');
  const textBlocks = [];
  function take(node, size, after) {
    if (node.hidden || !node.innerText.trim()) return;
    const style = getComputedStyle(node);
    const text = node.innerText;
    textBlocks.push({
      text, size, after, family: style.fontFamily, weight: style.fontWeight,
      color: style.color, direction: style.direction,
      align: style.textAlign === 'center' || node.id !== 'greeting' && node.id !== 'signature'
        ? 'center' : style.direction === 'rtl' ? 'right' : 'left',
    });
  }
  const [sheetWidth, sheetHeight] = paperSize();
  const trim = element('paper').value === 'A5-on-A4';
  const width = (trim ? 148 : sheetWidth - 18) * mmToPx;
  const height = (trim ? 210 : sheetHeight - 18) * mmToPx;
  const bodySize = Math.max(12, Math.min(19, width * 0.027)) * ({small:.9,regular:1,large:1.12}[element('wording-size').value]||1);
  take(meta, bodySize * 0.72, 7);
  take(element('rabbi-intro'), bodySize, 6);
  const barName = card.querySelector('.bar-recipient-name');
  if (barName) {
    take(card.querySelector('.bar-recipient-title'), bodySize, 4);
    take(barName, bodySize * 1.9, 6);
    const barWish = card.querySelector('.bar-heading-wish');
    if (barWish) take(barWish, bodySize * 1.15, 9);
    if (barName.parentElement.id === 'dear') take(element('heading'), bodySize * 1.65, 10);
  } else {
    take(element('heading'), bodySize * 1.65, 10);
    take(element('rabbi-honorific'), bodySize, 5);
    take(element('dear'), bodySize, 6);
  }
  take(element('greeting'), bodySize, 11);
  take(element('signature'), bodySize, 0);
  if (card.hidden || element('next-step').hidden || !textBlocks.length) throw Error('No blessing to export');
  const look = getComputedStyle(card);
  const sketch = card.querySelector('.print-sketch');
  const sketchImage = card.dataset.print === 'mono' && card.dataset.mono === 'graphic'
    ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(sketch))
    : '';
  return {
    textBlocks, width, height, sheetWidth, sheetHeight, trim, mode: card.dataset.print,
    art: art.hidden ? '' : art.src, sketch: sketchImage, gold: look.getPropertyValue('--gold').trim(),
  };
}

function wrapLine(ctx, line, limit) {
  if (!line) return [''];
  const lines = [];
  let current = '';
  for (const word of line.split(/\s+/u)) {
    const next = current ? current + ' ' + word : word;
    if (ctx.measureText(next).width <= limit) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    current = '';
    if (ctx.measureText(word).width <= limit) {
      current = word;
      continue;
    }
    // Break an unspaced word at grapheme boundaries so letters are never dropped.
    const graphemes = typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(word), item => item.segment)
      : Array.from(word);
    for (const grapheme of graphemes) {
      if (current && ctx.measureText(current + grapheme).width > limit) {
        lines.push(current);
        current = '';
      }
      current += grapheme;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function loadImage(src) {
  if (!src) return null;
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

async function makePages(card) {
  await document.fonts?.ready;
  const [art, sketch] = await Promise.all([loadImage(card.art), loadImage(card.sketch)]);
  const canvas = document.createElement('canvas');
  const sheetW = card.sheetWidth * mmToPx;
  const sheetH = card.sheetHeight * mmToPx;
  const scale = Math.min(2, 2400 / Math.max(sheetW, sheetH));
  canvas.width = Math.round(sheetW * scale);
  canvas.height = Math.round(sheetH * scale);
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.scale(canvas.width / sheetW, canvas.height / sheetH);
  const x = (sheetW - card.width) / 2;
  const y = (sheetH - card.height) / 2;
  const inset = Math.max(12, card.width * 0.09);
  const left = x + inset;
  const right = x + card.width - inset;
  const top = y + 15 + (sketch ? 40 : 0);
  const bottom = y + card.height - (art ? card.height * 0.21 : 15);
  const pages = [];
  let cursor;
  function beginPage() {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, sheetW, sheetH);
    if (card.mode === 'full' && !art) {
      const background = ctx.createLinearGradient(x, y, x + card.width, y + card.height);
      background.addColorStop(0, '#d7e8d9');
      background.addColorStop(0.55, '#fbebd4');
      background.addColorStop(1, '#f3e9f1');
      ctx.fillStyle = background;
      ctx.fillRect(x, y, card.width, card.height);
    }
    if (art) {
      ctx.drawImage(art, x, y, card.width, card.height);
      ctx.fillStyle = 'rgba(255,255,255,0.90)';
      ctx.fillRect(left - 5, top - 4, right - left + 10, bottom - top + 8);
    }
    if (card.mode !== 'preprinted' || card.trim) {
      ctx.strokeStyle = card.mode === 'mono' || card.trim ? '#454545' : card.gold || '#b39155';
      ctx.lineWidth = 1;
      ctx.setLineDash(card.trim ? [4, 3] : []);
      ctx.strokeRect(x + 0.5, y + 0.5, card.width - 1, card.height - 1);
      ctx.setLineDash([]);
    }
    if (sketch) ctx.drawImage(sketch, (sheetW - 160) / 2, y + 12, 160, 32);
    cursor = top;
  }
  async function finishPage() {
    const image = await new Promise((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(Error('Could not encode PDF page')), 'image/jpeg', 0.91));
    pages.push(new Uint8Array(await image.arrayBuffer()));
  }
  beginPage();
  for (const block of card.textBlocks) {
    ctx.font = block.weight + ' ' + block.size + 'px ' + block.family;
    ctx.textAlign = block.align;
    ctx.direction = block.direction;
    ctx.textBaseline = 'alphabetic';
    const anchor = block.align === 'center' ? sheetW / 2 : block.align === 'right' ? right : left;
    const leading = block.size * 1.48;
    for (const paragraphLine of block.text.split('\n')) {
      for (const line of wrapLine(ctx, paragraphLine, right - left)) {
        if (cursor + leading > bottom) {
          await finishPage();
          beginPage();
        }
        ctx.fillStyle = card.mode === 'mono' ? '#151515' : block.color;
        ctx.fillText(line, anchor, cursor + block.size);
        cursor += line ? leading : leading / 2;
      }
    }
    cursor += block.after;
  }
  await finishPage();
  return { pages, pixelWidth: canvas.width, pixelHeight: canvas.height };
}

// Each page contains one JPEG image. Offsets count bytes, including image streams.
function encodePdf(card, { pages, pixelWidth, pixelHeight }) {
  const encoder = new TextEncoder();
  const parts = [];
  const offsets = [0];
  let length = 0;
  function append(value) {
    const data = typeof value === 'string' ? encoder.encode(value) : value;
    parts.push(data);
    length += data.byteLength;
  }
  function object(id, body, stream) {
    offsets[id] = length;
    append(id + ' 0 obj\n' + body);
    if (stream) {
      append('\nstream\n');
      append(stream);
      append('\nendstream');
    }
    append('\nendobj\n');
  }
  const w = (card.sheetWidth * mmToPt).toFixed(3);
  const h = (card.sheetHeight * mmToPt).toFixed(3);
  append('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pages.map((_, i) => (3 + i * 3) + ' 0 R').join(' ') + '] >>');
  pages.forEach((image, index) => {
    const id = 3 + index * 3;
    const commands = 'q ' + w + ' 0 0 ' + h + ' 0 0 cm /Im0 Do Q\n';
    object(id, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h +
      '] /Resources << /XObject << /Im0 ' + (id + 2) + ' 0 R >> >> /Contents ' + (id + 1) + ' 0 R >>');
    object(id + 1, '<< /Length ' + commands.length + ' >>', commands);
    object(id + 2, '<< /Type /XObject /Subtype /Image /Width ' + pixelWidth + ' /Height ' + pixelHeight +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + image.byteLength + ' >>', image);
  });
  const xref = length;
  append('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n');
  append('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}

let savedUrl;
downloadButton.addEventListener('click', async () => {
  downloadButton.disabled = true;
  status.textContent = 'מכינים את קובץ ה־PDF…';
  try {
    const card = captureCard();
    const file = encodePdf(card, await makePages(card));
    if (savedUrl) URL.revokeObjectURL(savedUrl);
    savedUrl = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = savedUrl;
    const bookDedication = element('event').value === 'bar' && element('bar-purpose').value === 'book';
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
    link.download = bookDedication ? `hotam-book-dedication-${stamp}.pdf` : 'hotam-blessing.pdf';
    link.textContent = 'שמירת קובץ PDF מוכן (אם חלון השמירה נסגר)';
    status.replaceChildren(link);
    link.click();
  } catch (error) {
    status.textContent = 'לא ניתן להכין את הקובץ. הברכה נשארה בדף ואפשר לנסות שוב.';
    console.error(error);
  } finally {
    downloadButton.disabled = false;
  }
});
