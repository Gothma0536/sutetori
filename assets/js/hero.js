(function () {
var cv = document.querySelector('.hero-canvas');
if (!cv || !cv.getContext) return;
var ctx = cv.getContext('2d');
var hero = cv.parentNode;
var mqR = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
var PI2 = Math.PI * 2;
var PAL = {
b: ['#BFD6FF', '#3A7BE0', '#0D3A8F', '#06204F'],
w: ['#FFFFFF', '#F1F3F8', '#B9C6DF', '#6E7FA3'],
r: ['#FFC9C4', '#E3424A', '#A3142A', '#50081A']
};
function sphereSprite(col, size, rad) {
var c = document.createElement('canvas'); c.width = c.height = size;
var g = c.getContext('2d'), m = size / 2, r = m * rad;
var gr = g.createRadialGradient(m - r * .38, m - r * .45, r * .04, m, m, r);
gr.addColorStop(0, col[0]); gr.addColorStop(.38, col[1]); gr.addColorStop(.84, col[2]); gr.addColorStop(1, col[3]);
g.fillStyle = gr; g.beginPath(); g.arc(m, m, r, 0, PI2); g.fill();
g.globalCompositeOperation = 'source-atop';
var rl = g.createRadialGradient(m + r * .55, m + r * .6, 0, m + r * .55, m + r * .6, r * .85);
rl.addColorStop(0, 'rgba(190,210,255,.30)'); rl.addColorStop(1, 'rgba(190,210,255,0)');
g.fillStyle = rl; g.fillRect(0, 0, size, size);
var sp = g.createRadialGradient(m - r * .4, m - r * .48, 0, m - r * .4, m - r * .48, r * .34);
sp.addColorStop(0, 'rgba(255,255,255,.9)'); sp.addColorStop(1, 'rgba(255,255,255,0)');
g.fillStyle = sp; g.fillRect(0, 0, size, size);
return c;
}
var SPR = {}, SOFT = {};
['b', 'w', 'r'].forEach(function (k) {
SPR[k] = sphereSprite(PAL[k], 256, .98);
SOFT[k] = sphereSprite(PAL[k], 28, .78);
});
var OBJ = [
{ k: 's', c: 'b', rho: .12, phi: 0, e: .05, s: .27 },
{ k: 's', c: 'r', rho: .78, phi: 1.25, e: -.22, s: .17 },
{ k: 's', c: 'w', rho: .72, phi: 2.7, e: .34, s: .15 },
{ k: 's', c: 'b', rho: .98, phi: 3.8, e: -.08, s: .1 },
{ k: 's', c: 'r', rho: .6, phi: 4.7, e: .5, s: .075 },
{ k: 's', c: 'w', rho: 1.02, phi: 5.5, e: -.42, s: .085 },
{ k: 's', c: 'b', rho: .88, phi: .55, e: .62, s: .055 },
{ k: 's', c: 'r', rho: 1.12, phi: 2.05, e: .06, s: .05 },
{ k: 's', c: 'w', rho: .5, phi: 3.3, e: -.6, s: .045 },
{ k: 'p', c: 'b', rho: .64, phi: .95, e: .1, s: .3, a: .3 },
{ k: 'p', c: 'w', rho: .6, phi: 2.2, e: -.25, s: .25, a: 1.6 },
{ k: 'p', c: 'r', rho: .66, phi: 3.25, e: .22, s: .27, a: 2.4 },
{ k: 'p', c: 'b', rho: .74, phi: 4.25, e: -.32, s: .21, a: 4.1 },
{ k: 'p', c: 'w', rho: .78, phi: 5.15, e: .28, s: .19, a: 5.0 },
{ k: 'p', c: 'r', rho: .84, phi: 6.0, e: -.06, s: .17, a: .8 },
{ k: 'k', c: 'w', rho: 1.45, phi: .3, e: .32, s: .34 },
{ k: 'k', c: 'b', rho: 1.5, phi: 3.4, e: -.36, s: .3 }
];
OBJ.forEach(function (o, i) { o.i = i; o.ph = i * 1.7; o.sp = .8 + (i % 5) * .11; });
var W = 0, H = 0, DPR = 1, cx = 0, cy = 0, R = 0;
var TILT = -.32, ROT = PI2 / 46;
function layout() {
DPR = Math.min(window.devicePixelRatio || 1, 2);
W = hero.clientWidth; H = hero.clientHeight;
cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
if (W >= 900) { cx = W * .71; cy = H * .5; R = Math.min(W * .21, H * .33); }
else { cx = W * .5; cy = H * .62; R = Math.min(W * .43, H * .27); }
}
function proj(o, t) {
var phi = o.phi + t * ROT;
var e = o.e + Math.sin(t * .45 * o.sp + o.ph) * .07;
var x = o.rho * Math.cos(e) * Math.sin(phi);
var z = o.rho * Math.cos(e) * Math.cos(phi);
var y = -o.rho * Math.sin(e);
var y2 = y * Math.cos(TILT) - z * Math.sin(TILT);
var z2 = y * Math.sin(TILT) + z * Math.cos(TILT);
var f = 3.2 / (3.2 - z2);
o.x = cx + x * R * f; o.y = cy + y2 * R * f; o.z = z2; o.f = f;
}
function blob(o, t, r) {
var n = 8, pts = [], rot = o.a + t * .16 * o.sp;
for (var j = 0; j < n; j++) {
var th = j / n * PI2;
var rr = r * (1 + .22 * Math.sin(2 * th + t * .55 * o.sp + o.ph) + .12 * Math.sin(3 * th - t * .4 + o.ph * 2));
var sx = 1.35, sy = .72;
var px = Math.cos(th) * rr * sx, py = Math.sin(th) * rr * sy;
pts.push([o.x + px * Math.cos(rot) - py * Math.sin(rot), o.y + px * Math.sin(rot) + py * Math.cos(rot)]);
}
ctx.beginPath();
for (j = 0; j < n; j++) {
var p0 = pts[(j + n - 1) % n], p1 = pts[j], p2 = pts[(j + 1) % n], p3 = pts[(j + 2) % n];
if (j === 0) ctx.moveTo(p1[0], p1[1]);
ctx.bezierCurveTo(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]);
}
ctx.closePath();
var c = PAL[o.c], gx = Math.cos(rot) * r, gy = Math.sin(rot) * r;
var g = ctx.createLinearGradient(o.x - gx - gy * .5, o.y - gy + gx * .5, o.x + gx, o.y + gy);
g.addColorStop(0, c[0]); g.addColorStop(.45, c[1]); g.addColorStop(1, c[2]);
ctx.fillStyle = g; ctx.fill();
ctx.save(); ctx.clip();
var hx = o.x - r * .45, hy = o.y - r * .5, hl = ctx.createRadialGradient(hx, hy, 0, hx, hy, r * 1.1);
hl.addColorStop(0, 'rgba(255,255,255,.42)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
ctx.fillStyle = hl; ctx.fillRect(o.x - r * 2, o.y - r * 2, r * 4, r * 4);
ctx.restore();
ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(235,242,255,.28)'; ctx.stroke();
}
function ring(t, front) {
ctx.save();
ctx.translate(cx, cy); ctx.rotate(-.12);
ctx.scale(1, .3);
ctx.lineWidth = 1.2 / .3 * .5; ctx.strokeStyle = 'rgba(214,226,255,' + (front ? .3 : .16) + ')';
ctx.beginPath(); ctx.arc(0, 0, R * 1.08, front ? 0 : Math.PI, front ? Math.PI : PI2); ctx.stroke();
ctx.restore();
}
function draw(t) {
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
ctx.clearRect(0, 0, W, H);
for (var i = 0; i < OBJ.length; i++) proj(OBJ[i], t);
var list = OBJ.slice().sort(function (a, b) { return a.z - b.z; });
ring(t, false);
var ringDone = false;
for (i = 0; i < list.length; i++) {
var o = list[i];
if (!ringDone && o.z > 0) { ring(t, true); ringDone = true; }
var d = Math.max(0, Math.min(1, (o.z + 1.1) / 2.2));
var r = o.s * R * o.f;
if (o.k === 'k') {
ctx.globalAlpha = .1 + .22 * d;
ctx.drawImage(SOFT[o.c], o.x - r * 1.6, o.y - r * 1.6, r * 3.2, r * 3.2);
} else if (o.k === 's') {
ctx.globalAlpha = .5 + .5 * d;
var img = d < .3 ? SOFT[o.c] : SPR[o.c], k = d < .3 ? 1.28 : 1.02;
ctx.drawImage(img, o.x - r * k, o.y - r * k, r * 2 * k, r * 2 * k);
} else {
ctx.globalAlpha = .42 + .5 * d;
blob(o, t, r);
}
}
if (!ringDone) ring(t, true);
ctx.globalAlpha = 1;
}
var raf = 0, visible = true, t0 = 0, STATIC_T = 9;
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
