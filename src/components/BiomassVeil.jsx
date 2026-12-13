import { useEffect, useRef } from 'react';

const TEAR_DURATION_MS = 1950;
const CONTOUR_POINTS = 72;

function hash01(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export default function BiomassVeil({ phase, onTearComplete }) {
  const canvasRef = useRef(null);
  const doneCbRef = useRef(onTearComplete);
  doneCbRef.current = onTearComplete;

  useEffect(() => {
    if (phase === 'open') return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Organic blood-membrane veins & cellular blotches
    const veins = Array.from({ length: 26 }, (_, i) => ({
      a: hash01(i * 4.3) * Math.PI * 2,
      r0: 0.06 + hash01(i * 9.1) * 0.22,
      r1: 0.5 + hash01(i * 13.7) * 0.48,
      bend: (hash01(i * 7.7) - 0.5) * 0.5,
      w: 1.8 + hash01(i * 3.1) * 4.2
    }));

    const blotches = Array.from({ length: 28 }, (_, i) => ({
      rx: hash01(i * 11.7),
      ry: hash01(i * 19.3),
      rad: 0.08 + hash01(i * 5.3) * 0.14
    }));

    // Sticky curved slime webbing: short rim webs (snap late) + few sagging center bridges (snap early)
    const bridges = Array.from({ length: 24 }, (_, i) => {
      const isCross = i < 6;
      const idxA = Math.floor((i / 24) * CONTOUR_POINTS + hash01(i * 2.9) * 3) % CONTOUR_POINTS;
      const span = isCross
        ? Math.floor(CONTOUR_POINTS * (0.28 + hash01(i * 5.9) * 0.16))
        : 5 + Math.floor(hash01(i * 7.3) * 9);
      const idxB = (idxA + span) % CONTOUR_POINTS;
      return {
        idxA,
        idxB,
        isCross,
        snapAt: isCross
          ? 0.2 + hash01(i * 11.3) * 0.24
          : 0.42 + hash01(i * 13.7) * 0.38,
        rootW: isCross ? 11 + hash01(i * 8.1) * 8 : 13 + hash01(i * 8.1) * 11,
        sag: 32 + hash01(i * 17.5) * 65,
        swayDir: i % 2 === 0 ? 1 : -1
      };
    });

    const droplets = Array.from({ length: 38 }, (_, i) => ({
      angle: hash01(i * 17.1) * Math.PI * 2,
      speed: 0.9 + hash01(i * 23.4) * 0.65,
      delay: hash01(i * 6.2) * 0.32,
      radius: 2.2 + hash01(i * 15.8) * 5.2,
      drip: 18 + hash01(i * 19.3) * 44
    }));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, rect.width < 768 ? 1.5 : 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let tearStart = phase === 'tearing' ? performance.now() : 0;
    let completed = false;

    const renderFrame = ts => {
      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const cx = w * 0.5;
      const cy = h * 0.5;
      const time = ts * 0.001;

      if (phase === 'tearing' && !tearStart) {
        tearStart = ts;
      }

      const rawT =
        phase === 'tearing'
          ? Math.min(1, (ts - tearStart) / (reducedMotion ? 360 : TEAR_DURATION_MS))
          : 0;

      if (phase === 'tearing' && rawT >= 1 && !completed) {
        completed = true;
        doneCbRef.current?.();
        return;
      }

      ctx.clearRect(0, 0, w, h);

      if (reducedMotion && phase === 'tearing') {
        ctx.fillStyle = `rgba(8, 1, 2, ${(1 - rawT) * 0.82})`;
        ctx.fillRect(0, 0, w, h);
        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      const veilFade = rawT > 0.8 ? 1 - (rawT - 0.8) / 0.2 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, veilFade);

      // 1. Dark semi-translucent coagulated-blood alien membrane
      const baseGrad = ctx.createRadialGradient(cx, cy, w * 0.08, cx, cy, Math.hypot(w, h) * 0.65);
      baseGrad.addColorStop(0, 'rgba(16, 2, 4, 0.78)');
      baseGrad.addColorStop(0.55, 'rgba(8, 1, 2, 0.90)');
      baseGrad.addColorStop(1, 'rgba(3, 0, 1, 0.97)');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, w, h);

      // Mottled biological tissue pockets
      const minDim = Math.min(w, h);
      for (let i = 0; i < blotches.length; i += 1) {
        const bl = blotches[i];
        const bx = bl.rx * w;
        const by = bl.ry * h;
        const br = bl.rad * minDim;
        const bg = ctx.createRadialGradient(bx, by, 2, bx, by, br);
        bg.addColorStop(0, 'rgba(68, 4, 8, 0.34)');
        bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }

      // Organic capillaries across membrane
      const maxSpan = Math.hypot(w, h) * 0.56;
      for (let i = 0; i < veins.length; i += 1) {
        const v = veins[i];
        const a = v.a + Math.sin(time * 0.4 + i) * 0.03;
        const x0 = cx + Math.cos(a) * maxSpan * v.r0;
        const y0 = cy + Math.sin(a) * maxSpan * v.r0;
        const x1 = cx + Math.cos(a + v.bend) * maxSpan * v.r1;
        const y1 = cy + Math.sin(a + v.bend) * maxSpan * v.r1;
        const mx = (x0 + x1) * 0.5 + Math.sin(time + i) * 20;
        const my = (y0 + y1) * 0.5 + Math.cos(time + i) * 20;

        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(mx, my, x1, y1);
        ctx.strokeStyle = 'rgba(132, 14, 18, 0.42)';
        ctx.lineWidth = v.w;
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 92, 40, 0.16)';
        ctx.lineWidth = Math.max(0.8, v.w * 0.28);
        ctx.stroke();
      }

      // 2. Jagged visceral tear opening + curved mucus webbing + rolled crimson lip
      if (phase === 'tearing' && rawT > 0.005) {
        const maxR = Math.hypot(w, h) * 0.68;
        const openEase =
          rawT < 0.28
            ? 0.2 * Math.pow(rawT / 0.28, 1.6)
            : 0.2 + 0.8 * Math.pow((rawT - 0.28) / 0.72, 1.15);
        const baseR = openEase * maxR;

        const pts = [];
        for (let i = 0; i < CONTOUR_POINTS; i += 1) {
          const ang = (i / CONTOUR_POINTS) * Math.PI * 2;
          const stretch = 1 + 0.22 * Math.cos(ang * 2 - 0.35);
          const jagged =
            1 +
            0.16 * Math.sin(ang * 3 + 0.7 + rawT * 1.4) +
            0.12 * Math.cos(ang * 5 - 1.2) +
            0.07 * Math.sin(ang * 9 + 2.4) +
            0.045 * Math.cos(ang * 13 - rawT * 3);
          const r = baseR * stretch * jagged;
          pts.push({
            x: cx + Math.cos(ang) * r,
            y: cy + Math.sin(ang) * r
          });
        }

        const traceContour = () => {
          ctx.beginPath();
          for (let i = 0; i < pts.length; i += 1) {
            const cur = pts[i];
            const nxt = pts[(i + 1) % pts.length];
            const mx = (cur.x + nxt.x) * 0.5;
            const my = (cur.y + nxt.y) * 0.5;
            if (i === 0) {
              const prev = pts[pts.length - 1];
              ctx.moveTo((prev.x + cur.x) * 0.5, (prev.y + cur.y) * 0.5);
            }
            ctx.quadraticCurveTo(cur.x, cur.y, mx, my);
          }
          ctx.closePath();
        };

        // Carve transparent hole
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        traceContour();
        ctx.fillStyle = '#000';
        ctx.fill();
        ctx.restore();

        // Rolled dark-crimson biological rim + glowing hot fissure highlight
        ctx.save();
        traceContour();
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(24, 2, 4, 0.96)';
        ctx.lineWidth = 28 * (1 - rawT * 0.35);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(176, 16, 22, 0.86)';
        ctx.lineWidth = 9 * (1 - rawT * 0.3);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 136, 42, 0.78)';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();

        // Curved sagging sticky slime webbing & flared viscous roots
        ctx.save();
        for (let b = 0; b < bridges.length; b += 1) {
          const br = bridges[b];
          const pA = pts[br.idxA];
          const pB = pts[br.idxB];
          const dx = pB.x - pA.x;
          const dy = pB.y - pA.y;
          const dist = Math.hypot(dx, dy) || 1;
          const nx = -dy / dist;
          const ny = dx / dist;

          // Pull control point toward screen center/downward for organic curved web arc
          const chordMidX = (pA.x + pB.x) * 0.5;
          const chordMidY = (pA.y + pB.y) * 0.5;
          const toCenterX = cx - chordMidX;
          const toCenterY = cy - chordMidY;
          const sagX = br.isCross ? br.swayDir * br.sag * 0.65 : toCenterX * 0.16;
          const sagY = br.sag + (br.isCross ? 25 : toCenterY * 0.16);

          if (rawT < br.snapAt) {
            const tension = rawT / br.snapAt;
            const endW = br.rootW * (1 - tension * 0.35);
            const midW = Math.max(0.8, br.rootW * 0.14 * (1 - tension * 0.85));
            const ctrlX = chordMidX + sagX * (1 - tension * 0.4);
            const ctrlY = chordMidY + sagY * (1 - tension * 0.3);

            // Outer dark coagulated mucus silhouette with flared curved roots
            ctx.beginPath();
            ctx.moveTo(pA.x + nx * endW, pA.y + ny * endW);
            ctx.quadraticCurveTo(ctrlX + nx * midW, ctrlY + ny * midW, pB.x + nx * endW, pB.y + ny * endW);
            ctx.lineTo(pB.x - nx * endW, pB.y - ny * endW);
            ctx.quadraticCurveTo(ctrlX - nx * midW, ctrlY - ny * midW, pA.x - nx * endW, pA.y - ny * endW);
            ctx.closePath();

            ctx.fillStyle = 'rgba(48, 4, 7, 0.88)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(218, 38, 32, 0.55)';
            ctx.lineWidth = 1.1;
            ctx.stroke();

            // Thin wet specular highlight down center of mucus strand
            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            ctx.quadraticCurveTo(ctrlX, ctrlY, pB.x, pB.y);
            ctx.strokeStyle = 'rgba(255, 166, 110, 0.28)';
            ctx.lineWidth = Math.max(0.6, midW * 0.9);
            ctx.stroke();
          } else {
            const recoilT = (rawT - br.snapAt) / 0.24;
            if (recoilT < 1) {
              const frac = (1 - recoilT) * 0.42;
              [
                [pA, pB],
                [pB, pA]
              ].forEach(([root, opp]) => {
                const tx = root.x + (opp.x - root.x) * frac;
                const ty = root.y + (opp.y - root.y) * frac + recoilT * 34;
                const mx = (root.x + tx) * 0.5 + sagX * 0.15;
                const my = (root.y + ty) * 0.5 + recoilT * 18;
                ctx.beginPath();
                ctx.moveTo(root.x, root.y);
                ctx.quadraticCurveTo(mx, my, tx, ty);
                ctx.strokeStyle = `rgba(148, 16, 22, ${(1 - recoilT) * 0.88})`;
                ctx.lineWidth = Math.max(1.2, br.rootW * 0.3 * (1 - recoilT));
                ctx.stroke();
              });
            }
          }
        }
        ctx.restore();

        // Glossy flying goo droplets
        ctx.save();
        for (let d = 0; d < droplets.length; d += 1) {
          const dr = droplets[d];
          if (rawT < dr.delay) continue;
          const dt = (rawT - dr.delay) / (1 - dr.delay);
          const rad = baseR * (0.94 + dt * 0.28 * dr.speed);
          const x = cx + Math.cos(dr.angle) * rad;
          const y = cy + Math.sin(dr.angle) * rad + dt * dt * dr.drip;
          const rDrop = dr.radius * (1 - dt * 0.45);
          if (rDrop <= 0.4) continue;

          ctx.fillStyle = `rgba(110, 10, 14, ${0.9 * (1 - dt * 0.65)})`;
          ctx.beginPath();
          ctx.arc(x, y, rDrop, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = `rgba(255, 168, 96, ${0.65 * (1 - dt)})`;
          ctx.beginPath();
          ctx.arc(x - rDrop * 0.3, y - rDrop * 0.3, Math.max(0.7, rDrop * 0.32), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [phase]);

  if (phase === 'open') return null;
  return <canvas ref={canvasRef} className="biomass-veil" aria-hidden="true" />;
}
