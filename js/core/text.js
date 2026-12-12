// Text drawn on a canvas and shown on a flat panel in 3D.
// Arabic is drawn with direction "rtl" so letters join and words run right-to-left.
import * as THREE from 'three';

export const FONT_STACK = 'Cairo, Tahoma, "Segoe UI", "Noto Sans Arabic", sans-serif';

const isArabic = (s) => /[؀-ۿ]/.test(s);

// Split text into lines that fit maxWidth (words stay in logical order).
// A "\n" in the text always starts a new line.
function wrap(ctx, text, maxWidth) {
  return String(text).split('\n').flatMap((para) => wrapBalanced(ctx, para, maxWidth));
}

// Same number of lines as a plain wrap, but lines of similar length (no lone last word).
function wrapBalanced(ctx, text, maxWidth) {
  const lines = wrapParagraph(ctx, text, maxWidth);
  if (lines.length < 2) return lines;
  let lo = maxWidth / lines.length, hi = maxWidth;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (wrapParagraph(ctx, text, mid).length > lines.length) lo = mid; else hi = mid;
  }
  return wrapParagraph(ctx, text, hi);
}

function wrapParagraph(ctx, text, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (line && ctx.measureText(test).width > maxWidth) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Create a text panel.
 * opts: widthM, heightM (metres), px (canvas width in pixels),
 *       background (css colour or null), border (css colour or null)
 * Returns a Mesh with mesh.userData.setText(blocks, dir).
 * blocks = [{ text, size, color, weight, gap, dir }]  (size and gap-above = fractions of canvas height;
 *   dir: 'ltr'/'rtl' for this block only, e.g. English names inside Arabic text)
 */
export function createTextPanel({ widthM = 2, heightM = 0.5, px = 2048, background = null, border = null } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = Math.round(px * heightM / widthM);
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  // depthTest off: a text panel is never hidden by a body or a wall in front of it (e.g. seated guests)
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(widthM, heightM), material);
  mesh.renderOrder = 10; // drawn after the 3D shapes, so they never cover the text
  mesh.userData.texture = texture; // so the show can upload it early (no hitch when it first appears)

  mesh.userData.setText = (blocks, dir) => {
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    if (background) {
      ctx.fillStyle = background;
      roundRect(ctx, 0, 0, W, H, H * 0.08);
      ctx.fill();
    }
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = Math.max(4, H * 0.015);
      roundRect(ctx, ctx.lineWidth, ctx.lineWidth, W - 2 * ctx.lineWidth, H - 2 * ctx.lineWidth, H * 0.07);
      ctx.stroke();
    }

    // Lay out every block, then centre the whole group vertically.
    // If the text is too tall for the panel (e.g. a long delegation name), shrink it step by step.
    const layout = (scale) => {
      const laid = [];
      let total = 0;
      for (const b of blocks) {
        if (!b || !b.text) continue;
        const sizePx = Math.round(H * (b.size || 0.2) * scale);
        const d = b.dir || dir || (isArabic(b.text) ? 'rtl' : 'ltr');
        ctx.direction = d;
        ctx.font = `${b.weight || 700} ${sizePx}px ${FONT_STACK}`;
        const lines = wrap(ctx, b.text, W * 0.9);
        const lineH = sizePx * 1.35;
        const gap = Math.round(H * (b.gap || 0) * scale);
        laid.push({ b, sizePx, d, lines, lineH, gap });
        total += gap + lines.length * lineH;
      }
      return { laid, total };
    };
    let fit = layout(1);
    for (let scale = 0.9; fit.total > H * 0.9 && scale > 0.3; scale *= 0.9) fit = layout(scale);
    const { laid, total } = fit;

    let y = (H - total) / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const { b, sizePx, d, lines, lineH, gap } of laid) {
      y += gap;
      ctx.direction = d;
      ctx.font = `${b.weight || 700} ${sizePx}px ${FONT_STACK}`;
      ctx.fillStyle = b.color || '#ffffff';
      for (const line of lines) {
        ctx.fillText(line, W / 2, y + lineH / 2);
        y += lineH;
      }
    }
    texture.needsUpdate = true;
  };

  mesh.userData.dispose = () => {
    texture.dispose();
    material.dispose();
    mesh.geometry.dispose();
  };

  return mesh;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// A css colour from a hex colour (from config.json) plus transparency, e.g. rgba('#0d244e', 0.9).
export function rgba(hex, alpha) {
  const n = parseInt(String(hex).replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

// Draw the logo image on a white rounded card with a gold border.
export function logoCard(image, gold) {
  const pad = Math.round(image.height * 0.05);
  const canvas = document.createElement('canvas');
  canvas.width = image.width + pad * 2;
  canvas.height = image.height + pad * 2;
  const ctx = canvas.getContext('2d');
  const r = pad * 1.2, line = Math.max(6, pad * 0.3);
  ctx.beginPath();
  ctx.roundRect(line / 2, line / 2, canvas.width - line, canvas.height - line, r);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = line;
  ctx.strokeStyle = gold;
  ctx.stroke();
  ctx.drawImage(image, pad, pad);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, width: canvas.width, height: canvas.height };
}

// The text for a language from a { ar, en } object, or a fallback if it is missing.
export function textOf(obj, lang, fallback = '') {
  return (obj && typeof obj[lang] === 'string') ? obj[lang] : fallback;
}

// Replace {delegationName} (and any other {key}) in a text.
export function fill(text, values) {
  return String(text || '').replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));
}
