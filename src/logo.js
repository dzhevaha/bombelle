// Maison mark, 32 x 32: a bath bomb with a V pressed into it, sitting in its own foam. [x, y, r, ring width or 0 for a solid bubble with a glint]
const BALL = [15.2, 13.6, 12.4], V = [[9.2, 6.6], [15.2, 18.4], [21.2, 6.6]], VW = 3.7, GAP = 1.15;
const FOAM = [[27.6, 21.6, 3.6, 0], [4.6, 23.2, 4.2, 0], [20.6, 25.4, 5.6, 0], [11.6, 26.6, 4.6, 0], [27.6, 28.6, 2.6, 0], [28.4, 6.6, 2.9, 1.3], [29.6, 13.2, 1.3, 0]];
const vPath = `M${V.map((p) => p.join(' ')).join('L')}`, spark = ([x, y, r]) => `M${x - r * 0.52} ${y}A${r * 0.52} ${r * 0.52} 0 0 1 ${x} ${y - r * 0.52}`;
let n = 0;
export function markSVG() {
  const id = `mk${n++}`, c = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
  return `<svg viewBox="0 0 32 32" aria-hidden="true"><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">${c(...BALL, '#fff')}<path d="${vPath}" fill="none" stroke="#000" stroke-width="${VW}" stroke-linecap="round" stroke-linejoin="round"/>${FOAM.map((b) => c(b[0], b[1], b[2] + GAP, '#000') + c(b[0], b[1], b[2], '#fff') + (b[3] ? c(b[0], b[1], b[2] - b[3], '#000') : '') + (b[2] > 3.5 ? `<path d="${spark(b)}" fill="none" stroke="#000" stroke-width="1.25" stroke-linecap="round"/>` : '')).join('')}</mask><path d="M0 0h32v32H0z" mask="url(#${id})"/></svg>`;
}
// the same mark on a transparent canvas, for the foil on the lid
export function drawMark(x, s, color) {
  const dot = (a, b, r, cut) => { x.globalCompositeOperation = cut ? 'destination-out' : 'source-over'; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
  x.save(); x.scale(s, s); x.fillStyle = x.strokeStyle = color; x.lineCap = x.lineJoin = 'round'; dot(...BALL); x.globalCompositeOperation = 'destination-out'; x.lineWidth = VW; x.stroke(new Path2D(vPath));
  for (const b of FOAM) { dot(b[0], b[1], b[2] + GAP, 1); dot(b[0], b[1], b[2]); if (b[3]) dot(b[0], b[1], b[2] - b[3], 1); if (b[2] > 3.5) { x.globalCompositeOperation = 'destination-out'; x.lineWidth = 1.25; x.stroke(new Path2D(spark(b))); } } x.restore();
}
