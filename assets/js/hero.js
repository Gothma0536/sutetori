(function () {
var cv = document.querySelector('.hero-canvas');
var hero = cv && cv.parentNode;
var van = hero && hero.querySelector('.hero-van');
var copy = hero && hero.querySelector('.hero-copy');
if (!cv || !cv.getContext || !van || !copy || !window.Path2D) return;
var ctx = cv.getContext('2d');
var mqR = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
var PI2 = Math.PI * 2, RAD = Math.PI / 180;
var INK = '#F4F1EA', CEL = '95,167,156', PAPER = '244,241,234';
var HUB = { ro: .68, ri: .485, h: .273, s: .218 };
var ARCS = [[304, 416], [64, 176], [184, 296]];
var T = { road0: .15, road1: 1.45, in0: .55, in1: 3.05, glint: 3.15, end: 4.6, period: 7 };
var PARTS = [], WHEELS = [];
[].forEach.call(van.querySelectorAll('path'), function (p) {
var k = p.getAttribute('data-k');
if (k !== 'arc' && k !== 'hub') PARTS.push({ k: k, p: new Path2D(p.getAttribute('d')) });
});
[].forEach.call(van.querySelectorAll('circle[data-k=tire]'), function (c) {
WHEELS.push({ x: +c.getAttribute('cx'), y: +c.getAttribute('cy'), r: +c.getAttribute('r') });
});
if (WHEELS.length < 2) return;
WHEELS.sort(function (a, b) { return a.x - b.x; });
var VB = (van.getAttribute('viewBox') || '0 0 1 1').split(/[\s,]+/).map(Number);
var VB_X = VB[0], VB_Y = VB[1], VB_W = VB[2];
function cl(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function span(t, a, b) { return cl((t - a) / (b - a)); }
function eo3(x) { return 1 - Math.pow(1 - x, 3); }
function eo4(x) { return 1 - Math.pow(1 - x, 4); }
function bell(x) { return x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x) * Math.sin(Math.PI * x); }
var W = 0, H = 0, DPR = 1, L = {};
function rel(el) { var a = el.getBoundingClientRect(), h = hero.getBoundingClientRect(); return { l: a.left - h.left, t: a.top - h.top, r: a.right - h.left, b: a.bottom - h.top, w: a.width }; }
function layout() {
W = hero.clientWidth; H = hero.clientHeight;
DPR = Math.min(window.devicePixelRatio || 1, 2);
cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
var v = rel(van), c = rel(copy), s = v.w / VB_W, R = WHEELS[0].r * s;
var th = Math.max(3, Math.min(7, R * .15));
var ox = v.l - VB_X * s, gy = v.t - VB_Y * s;
var y = gy + R * .1 + th / 2;
var below = v.t > c.b;
L = {
s: s, R: R, th: th, ox: ox, gy: gy, y: y, van: v,
x0: (!below && y - th < c.b + 18) ? c.r + 24 : 0,
x1: ox + (WHEELS[1].x + WHEELS[1].r * 1.25) * s,
xr: ox + WHEELS[0].x * s,
dx0: below ? -(v.r + 24) : -Math.min(W * .2, 240),
fade: !below
};
}
function road(t, stat) {
var p = stat ? 1 : eo3(span(t, T.road0, T.road1));
if (p <= 0) return;
var x0 = L.x0, x1 = x0 + (L.x1 - x0) * p, r = L.th / 2, y = L.y;
if (x1 - x0 < r * 2) return;
var g = ctx.createLinearGradient(x0, 0, Math.max(x0 + 1, L.xr), 0);
g.addColorStop(0, 'rgba(' + CEL + ',.1)'); g.addColorStop(1, 'rgba(' + CEL + ',1)');
ctx.fillStyle = g;
ctx.beginPath(); ctx.moveTo(x0, y - r); ctx.lineTo(x1 - r, y - r); ctx.arc(x1 - r, y, r, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x0, y + r); ctx.closePath(); ctx.fill();
if (!stat && p < 1) {
var hg = ctx.createRadialGradient(x1 - r, y, 0, x1 - r, y, L.th * 4);
hg.addColorStop(0, 'rgba(' + PAPER + ',.55)'); hg.addColorStop(1, 'rgba(' + PAPER + ',0)');
ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(x1 - r, y, L.th * 4, 0, PI2); ctx.fill();
}
var k = stat ? -1 : (t - T.end) / T.period;
if (k > 0) {
var u = (k - Math.floor(k)) * T.period / 2.6;
if (u < 1) {
var fx = L.ox + WHEELS[1].x * L.s, cx = x0 + (fx - x0) * eo3(u), w = Math.max(60, (fx - x0) * .22), a = .7 * bell(Math.min(1, u * 1.15));
var lg = ctx.createLinearGradient(cx - w, 0, cx, 0);
lg.addColorStop(0, 'rgba(' + PAPER + ',0)'); lg.addColorStop(1, 'rgba(' + PAPER + ',' + a.toFixed(3) + ')');
ctx.save(); ctx.beginPath(); ctx.rect(Math.max(x0, cx - w), y - r, Math.min(w, cx - x0), L.th); ctx.clip();
ctx.fillStyle = lg; ctx.fillRect(cx - w, y - r, w, L.th); ctx.restore();
}
}
}
function star(x, y, o, k) {
var q = o * (k || .2);
ctx.beginPath(); ctx.moveTo(x, y - o); ctx.lineTo(x + q, y - q); ctx.lineTo(x + o, y); ctx.lineTo(x + q, y + q);
ctx.lineTo(x, y + o); ctx.lineTo(x - q, y + q); ctx.lineTo(x - o, y); ctx.lineTo(x - q, y - q); ctx.closePath();
}
function wheel(w, ang, lw, glow) {
var R = w.r, ro = R * HUB.ro, ri = R * HUB.ri;
if (glow > 0) {
var hg = ctx.createRadialGradient(w.x, w.y, R * .6, w.x, w.y, R * 1.9);
hg.addColorStop(0, 'rgba(' + CEL + ',' + (.3 * glow).toFixed(3) + ')'); hg.addColorStop(1, 'rgba(' + CEL + ',0)');
ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(w.x, w.y, R * 1.9, 0, PI2); ctx.fill();
}
ctx.lineWidth = lw; ctx.strokeStyle = INK;
ctx.beginPath(); ctx.arc(w.x, w.y, R, 0, PI2); ctx.stroke();
ctx.fillStyle = INK; ctx.beginPath();
for (var i = 0; i < 3; i++) {
var a0 = ARCS[i][0] * RAD + ang, a1 = ARCS[i][1] * RAD + ang;
ctx.moveTo(w.x + ro * Math.cos(a0), w.y + ro * Math.sin(a0));
ctx.arc(w.x, w.y, ro, a0, a1); ctx.arc(w.x, w.y, ri, a1, a0, true); ctx.closePath();
}
ctx.fill();
ctx.beginPath(); ctx.arc(w.x, w.y, R * HUB.h, 0, PI2); ctx.fill();
ctx.save(); ctx.translate(w.x, w.y); ctx.rotate(ang);
var so = R * HUB.s * (1 + .2 * glow);
ctx.globalCompositeOperation = 'destination-out'; star(0, 0, so); ctx.fill();
ctx.globalCompositeOperation = 'source-over';
if (glow > 0) { ctx.fillStyle = 'rgba(' + CEL + ',' + glow.toFixed(3) + ')'; star(0, 0, so); ctx.fill(); }
ctx.restore();
}
function car(t, stat) {
var s = L.s, lw = 1.6 / s;
var u = stat ? 1 : span(t, T.in0, T.in1), e = eo4(u), dx = L.dx0 * (1 - e);
var alpha = (L.fade && !stat) ? cl(u / .45) : (stat ? 1 : cl(u / .08));
if (alpha <= 0) return;
var ang = dx / L.R;
var st = stat ? 0 : (t - T.in1 + .35), bob = st > 0 && st < 1.4 ? Math.sin(st * 9) * Math.exp(-st * 3.2) * 1.4 : 0;
var g1 = 0, g0 = 0;
if (!stat) {
g1 = bell(span(t, T.glint, T.glint + 1.25)); g0 = .7 * bell(span(t, T.glint + .22, T.glint + 1.4));
var k = (t - T.end) / T.period;
if (k > 0) { var q = (k - Math.floor(k)) * T.period; g1 = Math.max(g1, .55 * bell(span(q, 2.15, 3.4))); }
}
ctx.save();
ctx.globalAlpha = alpha;
ctx.translate(L.ox + dx, L.gy); ctx.scale(s, s);
ctx.lineJoin = ctx.lineCap = 'round';
wheel(WHEELS[0], ang * WHEELS[1].r / WHEELS[0].r, lw, g0);
wheel(WHEELS[1], ang, lw, g1);
ctx.translate(0, bob / s);
for (var i = 0; i < PARTS.length; i++) {
var p = PARTS[i];
ctx.lineWidth = lw; ctx.strokeStyle = INK;
if (p.k === 'glass') { ctx.fillStyle = 'rgba(' + PAPER + ',.07)'; ctx.fill(p.p); ctx.lineWidth = lw * .7; }
else if (p.k === 'line') { ctx.strokeStyle = 'rgba(' + PAPER + ',.62)'; ctx.lineWidth = lw * .7; }
else if (p.k === 'mirror') {
ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; ctx.fill(p.p);
ctx.globalCompositeOperation = 'source-over';
}
else if (p.k === 'tail') { ctx.strokeStyle = '#5FA79C'; ctx.lineWidth = lw * 1.9; }
else if (p.k === 'head') { ctx.lineWidth = lw * 1.5; }
ctx.stroke(p.p);
}
ctx.restore();
}
function draw(t, stat) {
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
ctx.clearRect(0, 0, W, H);
road(t, stat); car(t, stat);
}
var raf = 0, visible = true, el = 0, last = 0;
function frame(now) {
raf = 0;
if (last) el += Math.min(.1, (now - last) / 1000);
last = now;
draw(el, false);
if (running()) raf = requestAnimationFrame(frame); else last = 0;
}
function running() { return visible && !document.hidden && !mqR.matches; }
function kick() {
if (mqR.matches) { cancelAnimationFrame(raf); raf = 0; last = 0; draw(0, true); hero.classList.add('is-static'); return; }
hero.classList.remove('is-static');
if (running() && !raf) raf = requestAnimationFrame(frame);
if (!running()) last = 0;
}
layout(); draw(0, mqR.matches); hero.classList.add('is-ready');
var lastW = W, lastH = H;
window.addEventListener('resize', function () {
if (hero.clientWidth === lastW && Math.abs(hero.clientHeight - lastH) < 2) return;
lastW = hero.clientWidth; lastH = hero.clientHeight; layout(); if (!raf) draw(el, mqR.matches);
});
if ('IntersectionObserver' in window) {
new IntersectionObserver(function (es) { visible = es[0].isIntersecting; kick(); }).observe(hero);
}
document.addEventListener('visibilitychange', kick);
if (mqR.addEventListener) mqR.addEventListener('change', kick); else if (mqR.addListener) mqR.addListener(kick);
kick();
})();
