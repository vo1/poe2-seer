'use strict';
// Optional manual adjustment of the stash area (the default fits standard 16:9 screens).
const box = document.getElementById('box');
let rect = { x: 20, y: 160, width: 560, height: 560 };

function draw() {
  Object.assign(box.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  const c = document.getElementById('grid');
  const dpr = window.devicePixelRatio || 1;
  c.width = rect.width * dpr; c.height = rect.height * dpr;
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  // light 12×12 hint: in a regular tab the lines should fall on the cell borders
  g.strokeStyle = 'rgba(255, 210, 120, 0.35)';
  for (let i = 1; i < 12; i++) {
    const x = Math.round(rect.width * i / 12) + 0.5, y = Math.round(rect.height * i / 12) + 0.5;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, rect.height); g.stroke();
    g.beginPath(); g.moveTo(0, y); g.lineTo(rect.width, y); g.stroke();
  }
}

let drag = null;
box.addEventListener('mousedown', e => {
  drag = { mode: e.target.dataset.h || 'move', sx: e.clientX, sy: e.clientY, start: { ...rect } };
  e.preventDefault();
});
window.addEventListener('mousemove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy, s = drag.start;
  const r = { ...s };
  if (drag.mode === 'move') { r.x = s.x + dx; r.y = s.y + dy; }
  else {
    const d = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (drag.mode === 'se') { r.width = r.height = Math.max(60, s.width + d); }
    if (drag.mode === 'nw') { const w = Math.max(60, s.width - d); r.x = s.x + s.width - w; r.y = s.y + s.height - w; r.width = r.height = w; }
    if (drag.mode === 'ne') { const w = Math.max(60, s.width + dx); r.y = s.y + s.height - w; r.width = r.height = w; }
    if (drag.mode === 'sw') { const w = Math.max(60, s.width - dx); r.x = s.x + s.width - w; r.width = r.height = w; }
  }
  rect = r; draw();
});
window.addEventListener('mouseup', () => { drag = null; });

const save = () => window.stash.saveCalibration({ rect: { ...rect } });
document.getElementById('save').onclick = save;
document.getElementById('reset').onclick = () => window.stash.saveCalibration({ reset: true });
document.getElementById('cancel').onclick = () => window.stash.cancelCalibration();
window.addEventListener('keydown', e => {
  const step = e.shiftKey ? 10 : 1;
  if (e.key === 'Escape') window.stash.cancelCalibration();
  else if (e.key === 'Enter') save();
  else if (e.key === 'ArrowLeft') rect.x -= step;
  else if (e.key === 'ArrowRight') rect.x += step;
  else if (e.key === 'ArrowUp') rect.y -= step;
  else if (e.key === 'ArrowDown') rect.y += step;
  else if (e.key === '+' || e.key === '=') { rect.width += step; rect.height += step; }
  else if (e.key === '-') { rect.width -= step; rect.height -= step; }
  else return;
  draw();
});

window.stash.onCalibrate(data => { I18n.setLanguage(data.language); I18n.translatePage(document); rect = { ...data.rect }; draw(); });
