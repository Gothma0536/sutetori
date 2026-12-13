(function () {
var cv = document.querySelector('.hero-canvas');
var hero = cv && cv.parentNode;
var van = hero && hero.querySelector('.hero-van');
var copy = hero && hero.querySelector('.hero-copy');
if (!cv || !cv.getContext || !van || !copy || !window.Path2D) return;
var ctx = cv.getContext('2d');
var mqR = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
var PI2 = Math.PI * 2;
var INK = '#F4F1EA';
var BAND = ['111,138,196', '241,238,231', '95,167,156'];
var TINT = ['244,241,234', '178,194,230', '165,212,203'];
var PARTS = [], WHEELS = [], RIMS = new Path2D();
[].forEach.call(van.querySelectorAll('path'), function (p) { PARTS.push({ k: p.getAttribute('data-k'), p: new Path2D(p.getAttribute('d')) }); });
[].forEach.call(van.querySelectorAll('circle'), function (c) {
var x = +c.getAttribute('cx'), y = +c.getAttribute('cy'), r = +c.getAttribute('r');
if (c.getAttribute('data-k') === 'tire') WHEELS.push({ x: x, y: y, r: r });
else { RIMS.moveTo(x + r, y); RIMS.arc(x, y, r, 0, PI2); }
});
WHEELS.sort(function (a, b) { return a.x - b.x; });
var VB = (van.getAttribute('viewBox') || '0 0 1 1').split(/[\s,]+/).map(Number);
var VB_X = VB[0], VB_Y = VB[1], VB_W = VB[2];
function rnd(seed) { return function () { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function sm(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
var W = 0, H = 0, DPR = 1, L = {}, STARS = [], GRAD = [];
function rel(el) { var a = el.getBoundingClientRect(), h = hero.getBoundingClientRect(); return { l: a.left - h.left, t: a.top - h.top, r: a.right - h.left, b: a.bottom - h.top, w: a.width }; }
function layout() {
W = hero.clientWidth; H = hero.clientHeight;
DPR = Math.min(window.devicePixelRatio || 1, 2);
cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
var v = rel(van), c = rel(copy), s = v.w / VB_W;
var tb = Math.max(4, Math.min(8, 9.5 * s));
L = {
s: s, ox: v.l - VB_X * s, gy: v.t - VB_Y * s,
t0: tb, G: v.t - VB_Y * s + tb * 1.5,
xs: v.l + (WHEELS[1].x + WHEELS[1].r * 1.6 - VB_X) * s, xr: v.l + (WHEELS[0].x - VB_X) * s,
D: Math.max(240, W * .5),
A: Math.max(12, Math.min(32, H * .038)),
lam: Math.max(140, Math.min(300, W * .2)),
van: v, copy: c, cut: c.b + 18, cutR: c.r + 24
};
L.k = PI2 / L.lam; L.w = L.k * L.lam / 6;
GRAD = BAND.map(function (rgb, i) {
var g = ctx.createLinearGradient(0, 0, L.xr, 0);
g.addColorStop(0, 'rgba(' + rgb + ',' + (i === 1 ? .3 : .38) + ')');
g.addColorStop(1, 'rgba(' + rgb + ',' + (i === 1 ? .9 : .95) + ')');
return g;
});
var R = rnd(7), sky = L.G - L.A - tb * 3 - 14, n = Math.max(30, Math.min(84, Math.round(W * sky / 7000)));
STARS = [];
for (var i = 0; i < n + 4; i++) {
var big = i >= n, q = R();
STARS.push({ u: R() * W, y: 10 + R() * Math.max(10, sky - 10), r: big ? 3.8 + R() * 2.6 : .75 + R() * R() * 1.1,
a: big ? .75 + R() * .25 : .45 + R() * .5, per: big ? 5 + R() * 3 : 2.4 + R() * 4, ph: R() * PI2,
v: 1.2 + R() * 3.6, c: big ? 0 : q < .82 ? 0 : q < .91 ? 1 : 2, big: big });
}
}
function outside(x, y, rc, m) {
var dx = Math.max(rc.l - x, 0, x - rc.r), dy = Math.max(rc.t - y, 0, y - rc.b);
return Math.min(1, Math.sqrt(dx * dx + dy * dy) / m);
}
function stars(t) {
for (var i = 0; i < STARS.length; i++) {
var o = STARS[i], x = ((o.u - o.v * t) % (W + 20) + W + 20) % (W + 20) - 10, y = o.y;
var m = outside(x, y, { l: L.copy.l - 14, t: L.copy.t - 14, r: L.copy.r + 14, b: L.copy.b + 14 }, 22) *
outside(x, y, { l: L.van.l - 6, t: L.van.t - 8, r: L.van.r + 6, b: L.van.b }, 14);
if (m <= 0) continue;
var tw = .5 + .5 * Math.sin(PI2 * t / o.per + o.ph), a = o.a * m * (o.big ? .35 + .65 * tw : .3 + .7 * tw * tw);
ctx.fillStyle = 'rgba(' + TINT[o.c] + ',' + a.toFixed(3) + ')';
if (o.big) {
var r = o.r * (.8 + .2 * tw), q = r * .2;
ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + q, y - q); ctx.lineTo(x + r, y); ctx.lineTo(x + q, y + q);
ctx.lineTo(x, y + r); ctx.lineTo(x - q, y + q); ctx.lineTo(x - r, y); ctx.lineTo(x - q, y - q); ctx.closePath(); ctx.fill();
} else {
ctx.beginPath(); ctx.arc(x, y, o.r, 0, PI2); ctx.fill();
}
}
}
function ribbon(t) {
var step = 5, top = [], mid1 = [], mid2 = [], bot = [];
for (var x = L.xs + 2; x >= -step * 2; x -= step) {
var d = Math.max(0, L.xr - x), g = sm(d / L.D);
var y = L.G + d * .03 + L.A * g * (Math.sin(L.k * x + L.w * t) + .32 * Math.sin(L.k * .53 * x + L.w * .61 * t + 1.3));
var f = 1 - .6 * g * (.5 - .5 * Math.cos(L.k * .62 * x - L.w * .45 * t + .7));
var hh = L.t0 * 1.5 * f * (1 + .35 * g) * sm((L.xs - x) / (46 * L.s));
if (x < L.cutR && y - hh < L.cut) y = L.cut + hh;
top.push(x, y - hh); mid1.push(x, y - hh / 3); mid2.push(x, y + hh / 3); bot.push(x, y + hh);
}
var E = [top, mid1, mid2, bot];
for (var b = 0; b < 3; b++) {
var A = E[b], B = E[b + 1];
ctx.beginPath(); ctx.moveTo(A[0], A[1]);
for (var i = 2; i < A.length; i += 2) ctx.lineTo(A[i], A[i + 1]);
for (i = B.length - 2; i >= 0; i -= 2) ctx.lineTo(B[i], B[i + 1]);
ctx.closePath(); ctx.fillStyle = GRAD[b]; ctx.fill();
}
}
function car(t) {
var s = L.s, lw = 1.6 / s;
ctx.save();
ctx.translate(L.ox, L.gy); ctx.scale(s, s);
ctx.lineJoin = ctx.lineCap = 'round';
ctx.lineWidth = lw * .7; ctx.strokeStyle = INK; ctx.stroke(RIMS);
for (var i = 0; i < WHEELS.length; i++) {
var w = WHEELS[i], ang = t * 1.3 + i * .9;
ctx.lineWidth = lw; ctx.strokeStyle = INK;
ctx.beginPath(); ctx.arc(w.x, w.y, w.r, 0, PI2); ctx.stroke();
ctx.strokeStyle = 'rgba(244,241,234,.45)'; ctx.lineWidth = lw * .7; ctx.beginPath();
for (var j = 0; j < 5; j++) {
var a = ang + j * PI2 / 5, ca = Math.cos(a), sa = Math.sin(a);
ctx.moveTo(w.x + ca * w.r * .24, w.y + sa * w.r * .24); ctx.lineTo(w.x + ca * w.r * .56, w.y + sa * w.r * .56);
}
ctx.stroke();
}
ctx.translate(0, -(.5 + .5 * Math.sin(PI2 * t / 3.2)) * 1.6 / s);
for (i = 0; i < PARTS.length; i++) {
var p = PARTS[i];
ctx.lineWidth = lw; ctx.strokeStyle = INK;
if (p.k === 'glass') { ctx.fillStyle = 'rgba(244,241,234,.07)'; ctx.fill(p.p); ctx.lineWidth = lw * .7; }
else if (p.k === 'line') { ctx.strokeStyle = 'rgba(244,241,234,.62)'; ctx.lineWidth = lw * .7; }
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
function draw(t) {
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
ctx.clearRect(0, 0, W, H);
stars(t); ribbon(t); car(t);
}
var raf = 0, visible = true, t0 = 0, STATIC_T = 4;
function frame(now) {
raf = 0;
if (!t0) t0 = now - STATIC_T * 1000;
draw((now - t0) / 1000);
if (running()) raf = requestAnimationFrame(frame);
}
function running() { return visible && !document.hidden && !mqR.matches; }
function kick() {
if (mqR.matches) { cancelAnimationFrame(raf); raf = 0; draw(STATIC_T); hero.classList.add('is-static'); return; }
hero.classList.remove('is-static');
if (running() && !raf) raf = requestAnimationFrame(frame);
}
layout(); draw(STATIC_T); hero.classList.add('is-ready');
var lastW = W, lastH = H;
window.addEventListener('resize', function () {
if (hero.clientWidth === lastW && Math.abs(hero.clientHeight - lastH) < 2) return;
lastW = hero.clientWidth; lastH = hero.clientHeight; layout(); if (!raf) draw(STATIC_T);
});
if ('IntersectionObserver' in window) {
new IntersectionObserver(function (es) { visible = es[0].isIntersecting; kick(); }).observe(hero);
}
document.addEventListener('visibilitychange', kick);
if (mqR.addEventListener) mqR.addEventListener('change', kick); else if (mqR.addListener) mqR.addListener(kick);
kick();
})();
