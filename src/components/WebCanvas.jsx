import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  AMBIENT_CELLS,
  AMBIENT_LINKS,
  WEB_EDGES,
  WEB_NODES,
  WORLD_H,
  WORLD_W
} from '../data/webData.js';
import { audioEngine } from '../utils/audioEngine.js';

const MIN_ZOOM = 0.44;
const MAX_ZOOM = 1.85;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function hash01(seed) {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function getFitZoom(width, height) {
  if (width < 640) {
    return clamp(Math.min(width / 1150, height / 1380), 0.48, 0.68);
  }
  const usableW = Math.max(320, width - 80);
  const usableH = Math.max(240, height - 130);
  return clamp(Math.min(usableW / 2150, usableH / 1220), 0.48, 0.96);
}

function cubicPoint(p0, cp1, cp2, p1, t) {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * cp1.x + 3 * u * tt * cp2.x + ttt * p1.x,
    y: uuu * p0.y + 3 * uu * t * cp1.y + 3 * u * tt * cp2.y + ttt * p1.y
  };
}

// Pre-render rich cellular plasma reticulum textures once on offscreen canvases
function buildPlasmaTextures() {
  const themes = {
    core: { c0: '#ffdb8a', c1: '#ff7d1c', c2: '#8a140e', vein: 'rgba(255, 224, 150, 0.45)' },
    visited: { c0: '#ffe49c', c1: '#ff9024', c2: '#9a200d', vein: 'rgba(255, 228, 156, 0.48)' },
    unvisited: { c0: '#ffb154', c1: '#e64d14', c2: '#6b0a0c', vein: 'rgba(255, 168, 84, 0.4)' },
    threat: { c0: '#ff6648', c1: '#c4101a', c2: '#2e0205', vein: 'rgba(255, 86, 86, 0.5)' },
    locked: { c0: '#7e524e', c1: '#3b1918', c2: '#140808', vein: 'rgba(130, 82, 78, 0.28)' }
  };

  const out = {};
  const size = 160;
  const half = size / 2;

  Object.entries(themes).forEach(([key, pal]) => {
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const g = off.getContext('2d');

    const base = g.createRadialGradient(half, half, 4, half, half, half);
    base.addColorStop(0, pal.c0);
    base.addColorStop(0.45, pal.c1);
    base.addColorStop(0.85, pal.c2);
    base.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = base;
    g.fillRect(0, 0, size, size);

    // Cellular reticulum network filaments inside cytoplasm
    g.strokeStyle = pal.vein;
    for (let i = 0; i < 18; i += 1) {
      const a1 = hash01(i * 3.1 + key.length) * Math.PI * 2;
      const r1 = 10 + hash01(i * 7.4) * 30;
      const a2 = a1 + (hash01(i * 5.2) - 0.5) * 1.9;
      const r2 = 34 + hash01(i * 9.8) * 38;
      g.lineWidth = 0.8 + hash01(i * 2.3) * 1.4;
      g.beginPath();
      g.moveTo(half + Math.cos(a1) * r1, half + Math.sin(a1) * r1);
      g.quadraticCurveTo(
        half + (hash01(i * 11.1) - 0.5) * 56,
        half + (hash01(i * 13.7) - 0.5) * 56,
        half + Math.cos(a2) * r2,
        half + Math.sin(a2) * r2
      );
      g.stroke();
    }

    // Sub-cellular bioluminescent hotspots
    for (let i = 0; i < 8; i += 1) {
      const a = hash01(i * 17.3) * Math.PI * 2;
      const d = 12 + hash01(i * 21.7) * 40;
      const hr = 8 + hash01(i * 29.1) * 14;
      const hx = half + Math.cos(a) * d;
      const hy = half + Math.sin(a) * d;
      const hg = g.createRadialGradient(hx, hy, 0, hx, hy, hr);
      hg.addColorStop(0, pal.c0);
      hg.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.35;
      g.fillStyle = hg;
      g.beginPath();
      g.arc(hx, hy, hr, 0, Math.PI * 2);
      g.fill();
    }

    out[key] = off;
  });

  return out;
}

function buildOrganicMembranePath(ctx, radius, time, seed, jitter) {
  const steps = 52;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * Math.PI * 2;
    const h1 = Math.sin(a * 2 + seed * 1.7 + time * 0.65) * 0.085;
    const h2 = Math.cos(a * 3 - seed * 2.3 - time * 0.45) * 0.065;
    const h3 = Math.sin(a * 5 + seed * 0.9 + time * 1.1) * 0.04;
    const err = jitter ? Math.sin(a * 9 + time * 11) * jitter : 0;
    const r = radius * (0.94 + h1 + h2 + h3 + err);
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawOrganicCell(ctx, node, time, seed, sprites, state) {
  const { hovered, selected, visited, surgeFlash } = state;
  const r = node.radius;
  const isLocked = node.kind === 'locked';
  const isThreat = node.kind === 'threat';
  const isCore = node.kind === 'core';

  const spriteKey = isCore
    ? 'core'
    : isThreat
    ? 'threat'
    : isLocked
    ? 'locked'
    : visited
    ? 'visited'
    : 'unvisited';

  const ringColor = isCore
    ? '#4cc9f0'
    : isThreat
    ? '#ff3842'
    : isLocked
    ? '#6c4542'
    : visited
    ? '#ffd46e'
    : '#ff8c28';

  const spikeFill = isThreat
    ? 'rgba(218, 22, 28, 0.88)'
    : isLocked
    ? 'rgba(84, 34, 34, 0.55)'
    : isCore
    ? 'rgba(255, 134, 34, 0.86)'
    : visited
    ? 'rgba(255, 162, 52, 0.88)'
    : 'rgba(226, 78, 20, 0.84)';

  ctx.save();
  ctx.translate(node.x, node.y);

  // Outer viral corona + signal arrival flash
  const flashBoost = surgeFlash * 0.35;
  const auraR = r * (hovered || selected ? 2.65 : 2.15 + flashBoost);
  const aura = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, auraR);
  if (isThreat) {
    aura.addColorStop(0, 'rgba(255, 36, 44, 0.52)');
    aura.addColorStop(0.5, 'rgba(130, 8, 12, 0.24)');
  } else if (isLocked) {
    aura.addColorStop(0, 'rgba(92, 32, 32, 0.26)');
    aura.addColorStop(0.55, 'rgba(40, 12, 12, 0.12)');
  } else {
    aura.addColorStop(0, isCore ? 'rgba(255, 152, 46, 0.48)' : 'rgba(255, 132, 28, 0.44)');
    aura.addColorStop(0.55, 'rgba(160, 28, 14, 0.2)');
  }
  aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = clamp((hovered || selected ? 1.15 : 0.88) + flashBoost, 0, 1);
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(0, 0, auraR, 0, Math.PI * 2);
  ctx.fill();

  // ZEUS exclusive writhing black-crimson biomass tendrils
  if (isThreat) {
    const tendrilCount = 7;
    for (let t = 0; t < tendrilCount; t += 1) {
      const baseA = (t / tendrilCount) * Math.PI * 2 + seed * 0.6;
      const sway = Math.sin(time * 1.45 + t * 1.9) * 0.28;
      const len = r * (1.75 + hash01(t * 9.2 + seed) * 0.72);
      const midA = baseA + sway * 0.6;
      const endA = baseA + sway;

      ctx.beginPath();
      ctx.moveTo(Math.cos(baseA - 0.14) * r * 0.78, Math.sin(baseA - 0.14) * r * 0.78);
      ctx.quadraticCurveTo(
        Math.cos(midA) * len * 0.56,
        Math.sin(midA) * len * 0.56,
        Math.cos(endA) * len,
        Math.sin(endA) * len
      );
      ctx.quadraticCurveTo(
        Math.cos(midA + 0.08) * len * 0.52,
        Math.sin(midA + 0.08) * len * 0.52,
        Math.cos(baseA + 0.14) * r * 0.78,
        Math.sin(baseA + 0.14) * r * 0.78
      );
      ctx.closePath();
      ctx.fillStyle = '#0f0203';
      ctx.fill();
      ctx.strokeStyle = 'rgba(235, 34, 42, 0.82)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
  }

  // Irregular asymmetric branching dendrite spines around membrane
  const dendriteCount = isLocked ? 14 : 20;
  for (let d = 0; d < dendriteCount; d += 1) {
    const u1 = hash01(seed * 19 + d * 4.7);
    const u2 = hash01(seed * 23 + d * 8.3);
    // Natural clustering gaps instead of mechanical uniform spacing
    const angle = (d / dendriteCount) * Math.PI * 2 + (u1 - 0.5) * 0.34;
    const baseLen = r * (isLocked ? 0.22 + u2 * 0.18 : 0.28 + u2 * 0.44);
    const breath = 1 + Math.sin(time * 2.1 + d * 1.6 + seed) * 0.08;
    const tipR = r * 0.92 + baseLen * breath;
    const bend = (u1 - 0.5) * 0.22 + Math.sin(time * 1.3 + d) * 0.07;

    const tipX = Math.cos(angle + bend) * tipR;
    const tipY = Math.sin(angle + bend) * tipR;
    const rootSpread = isLocked ? 0.07 : 0.095 + u2 * 0.04;

    ctx.beginPath();
    ctx.moveTo(Math.cos(angle - rootSpread) * r * 0.86, Math.sin(angle - rootSpread) * r * 0.86);
    ctx.quadraticCurveTo(
      Math.cos(angle + bend * 0.35) * (r + baseLen * 0.45),
      Math.sin(angle + bend * 0.35) * (r + baseLen * 0.45),
      tipX,
      tipY
    );
    ctx.quadraticCurveTo(
      Math.cos(angle + bend * 0.55) * (r + baseLen * 0.42),
      Math.sin(angle + bend * 0.55) * (r + baseLen * 0.42),
      Math.cos(angle + rootSpread) * r * 0.86,
      Math.sin(angle + rootSpread) * r * 0.86
    );
    ctx.closePath();
    ctx.fillStyle = spikeFill;
    ctx.fill();

    // Occasional delicate forked micro-dendrite tip
    if (!isLocked && d % 3 === 0) {
      const forkAngle = angle + bend + (d % 2 === 0 ? 0.36 : -0.36);
      const midR = r * 0.92 + baseLen * 0.58 * breath;
      const mx = Math.cos(angle + bend * 0.5) * midR;
      const my = Math.sin(angle + bend * 0.5) * midR;
      const fx = mx + Math.cos(forkAngle) * r * 0.28;
      const fy = my + Math.sin(forkAngle) * r * 0.28;
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(fx, fy);
      ctx.strokeStyle = spikeFill;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }
  }

  // Asymmetric organic cytoplasm body + pre-rendered plasma reticulum
  ctx.save();
  buildOrganicMembranePath(ctx, r, time, seed, isThreat ? 0.032 : 0);
  ctx.fillStyle = isThreat ? '#200305' : isLocked ? '#140808' : '#2c0705';
  ctx.fill();
  ctx.clip();

  const sprite = sprites[spriteKey];
  if (sprite) {
    ctx.save();
    ctx.rotate(time * (isThreat ? -0.14 : 0.09) + seed);
    ctx.globalAlpha = isLocked ? 0.52 : 0.96;
    ctx.drawImage(sprite, -r * 1.15, -r * 1.15, r * 2.3, r * 2.3);
    ctx.restore();
  }

  // 3 unequal orbiting glowing organelle nuclei bubbles inside membrane
  const nucleiSpecs = [
    { dist: 0.24, rx: 0.42, ry: 0.34, spd: 0.28 },
    { dist: 0.3, rx: 0.3, ry: 0.25, spd: -0.35 },
    { dist: 0.26, rx: 0.21, ry: 0.18, spd: 0.44 }
  ];
  nucleiSpecs.forEach((n, idx) => {
    const orbitA = time * n.spd + seed + (idx * Math.PI * 2) / 3;
    const nx = Math.cos(orbitA) * r * n.dist;
    const ny = Math.sin(orbitA) * r * n.dist;
    ctx.beginPath();
    ctx.ellipse(nx, ny, r * n.rx, r * n.ry, orbitA * 0.7, 0, Math.PI * 2);
    ctx.fillStyle = isLocked
      ? 'rgba(90, 50, 48, 0.14)'
      : isThreat
      ? 'rgba(255, 62, 54, 0.14)'
      : 'rgba(255, 200, 96, 0.13)';
    ctx.fill();
    ctx.lineWidth = selected ? 1.55 : 1.15;
    ctx.strokeStyle = isCore ? 'rgba(255, 208, 112, 0.72)' : ringColor;
    ctx.globalAlpha = isLocked ? 0.34 : 0.78;
    ctx.stroke();
  });

  // Additive flash burst when synaptic pulse arrives
  if (surgeFlash > 0.05 && !isLocked) {
    ctx.globalAlpha = surgeFlash * 0.32;
    ctx.fillStyle = isThreat ? '#ff5c62' : '#ffe194';
    ctx.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
  }
  ctx.restore();

  // Outer glowing rim stroke on membrane
  buildOrganicMembranePath(ctx, r, time, seed, isThreat ? 0.032 : 0);
  ctx.lineWidth = selected ? 2.4 : hovered ? 1.9 : 1.35;
  ctx.strokeStyle = isCore ? '#ffb84d' : ringColor;
  ctx.globalAlpha = isLocked ? 0.55 : 0.94;
  ctx.stroke();

  // Kraken exclusive DARPA icy-blue dual-arc tracking reticle
  if (isCore) {
    ctx.save();
    ctx.rotate(-time * 0.24);
    ctx.strokeStyle = '#4cc9f0';
    ctx.lineWidth = selected || hovered ? 2.1 : 1.55;
    ctx.globalAlpha = 0.82;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.44, -0.85, 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.44, Math.PI - 0.85, Math.PI + 0.85);
    ctx.stroke();

    ctx.setLineDash([4, 7]);
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Active / hover rotating lock ring
  if (selected || hovered) {
    ctx.save();
    ctx.rotate(time * (selected ? 0.42 : -0.25));
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = selected ? 1.8 : 1.2;
    ctx.globalAlpha = selected ? 0.92 : 0.62;
    ctx.setLineDash([14, 9]);
    ctx.beginPath();
    ctx.arc(0, 0, r * (isCore ? 1.78 : 1.58), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawPadlockIcon(ctx, x, y, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, -4, 5.2, Math.PI, 0);
  ctx.stroke();
  ctx.fillRect(-7, -3, 14, 10);
  ctx.fillStyle = '#090202';
  ctx.beginPath();
  ctx.arc(0, 2, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const WebCanvas = forwardRef(function WebCanvas(
  { activeNodeId, focusedNodeId, visitedIds, onSelectNode, onCameraTick },
  ref
) {
  const canvasRef = useRef(null);
  const activeIdRef = useRef(activeNodeId);
  const focusedIdRef = useRef(focusedNodeId);
  const visitedRef = useRef(visitedIds);
  const selectCbRef = useRef(onSelectNode);
  const cameraTickRef = useRef(onCameraTick);

  activeIdRef.current = activeNodeId;
  focusedIdRef.current = focusedNodeId;
  visitedRef.current = visitedIds;
  selectCbRef.current = onSelectNode;
  cameraTickRef.current = onCameraTick;

  const camRef = useRef({
    x: WORLD_W * 0.5,
    y: WORLD_H * 0.5,
    zoom: 0.72,
    targetX: WORLD_W * 0.5,
    targetY: WORLD_H * 0.5,
    targetZoom: 0.72,
    vx: 0,
    vy: 0,
    initialized: false
  });

  const hoveredIdRef = useRef(null);
  const dragRef = useRef({
    down: false,
    moved: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0
  });

  useImperativeHandle(ref, () => ({
    flyTo(nodeId, drawerOpen = true) {
      const node = WEB_NODES.find(n => n.id === nodeId);
      const canvas = canvasRef.current;
      if (!node || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cam = camRef.current;
      const isMobile = rect.width <= 768;
      const targetZoom = isMobile
        ? clamp(Math.max(cam.targetZoom, 0.72), 0.64, 1.15)
        : clamp(Math.max(cam.targetZoom, 0.92), 0.78, 1.35);

      if (isMobile) {
        cam.targetZoom = targetZoom;
        cam.targetX = node.x;
        // Place node + label cleanly in upper exposed sky band above the 68dvh bottom-sheet drawer
        cam.targetY = node.y + (drawerOpen ? (0.338 * rect.height) / targetZoom : 0);
      } else {
        const screenCenterBias = drawerOpen && rect.width > 820 ? 0.16 * rect.width : 0;
        cam.targetZoom = targetZoom;
        cam.targetX = node.x + screenCenterBias / targetZoom;
        cam.targetY = node.y;
      }
      cam.vx = 0;
      cam.vy = 0;
    },
    focusNode(nodeId) {
      const node = WEB_NODES.find(n => n.id === nodeId);
      if (!node) return;
      const cam = camRef.current;
      cam.targetX = node.x;
      cam.targetY = node.y;
      cam.vx = 0;
      cam.vy = 0;
    },
    centerAll() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cam = camRef.current;
      cam.targetX = WORLD_W * 0.5;
      cam.targetY = WORLD_H * 0.49;
      cam.targetZoom = getFitZoom(rect.width, rect.height);
      cam.vx = 0;
      cam.vy = 0;
    },
    zoomBy(factor) {
      const cam = camRef.current;
      cam.targetZoom = clamp(cam.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
    },
    panToWorld(wx, wy) {
      const cam = camRef.current;
      cam.targetX = clamp(wx, 180, WORLD_W - 180);
      cam.targetY = clamp(wy, 140, WORLD_H - 140);
      cam.vx = 0;
      cam.vy = 0;
    },
    getCameraSnapshot() {
      const canvas = canvasRef.current;
      const rect = canvas ? canvas.getBoundingClientRect() : { width: 1280, height: 720 };
      const c = camRef.current;
      return { x: c.x, y: c.y, zoom: c.zoom, vw: rect.width, vh: rect.height };
    }
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const plasmaSprites = buildPlasmaTextures();

    // Middle-depth spores & embers
    const spores = Array.from({ length: 76 }, (_, i) => ({
      x: (i * 397) % WORLD_W,
      y: (i * 613) % WORLD_H,
      r: 0.9 + ((i * 19) % 24) / 10,
      speed: 7 + (i % 13),
      alpha: 0.16 + ((i * 13) % 45) / 100,
      amber: i % 3 !== 0
    }));

    // Foreground out-of-focus microscope bokeh orbs & loose fibers (1.28x parallax)
    const foregroundBokeh = Array.from({ length: 12 }, (_, i) => ({
      x: 160 + hash01(i * 14.3) * (WORLD_W - 320),
      y: 120 + hash01(i * 27.9) * (WORLD_H - 240),
      r: 26 + hash01(i * 9.7) * 44,
      alpha: 0.045 + hash01(i * 5.5) * 0.055,
      crimson: i % 2 === 0
    }));

    const nodeMap = new Map(WEB_NODES.map(n => [n.id, n]));

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, rect.width < 768 ? 1.5 : 2);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (!camRef.current.initialized) {
        const fit = getFitZoom(rect.width, rect.height);
        const startY = rect.width < 640 ? 730 : WORLD_H * 0.49;
        camRef.current.zoom = fit;
        camRef.current.targetZoom = fit;
        camRef.current.x = WORLD_W * 0.5;
        camRef.current.y = startY;
        camRef.current.targetX = WORLD_W * 0.5;
        camRef.current.targetY = startY;
        camRef.current.initialized = true;
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const screenToWorld = (sx, sy) => {
      const rect = canvas.getBoundingClientRect();
      const cam = camRef.current;
      return {
        x: (sx - rect.width / 2) / cam.zoom + cam.x,
        y: (sy - rect.height / 2) / cam.zoom + cam.y
      };
    };

    const hitTestNode = (sx, sy, isTouch = false) => {
      const w = screenToWorld(sx, sy);
      for (let i = WEB_NODES.length - 1; i >= 0; i -= 1) {
        const node = WEB_NODES[i];
        const dx = w.x - node.x;
        const dy = w.y - node.y;
        const hitR = node.radius + (isTouch ? 40 : 26);
        if (dx * dx + dy * dy <= hitR * hitR) {
          return node;
        }
      }
      return null;
    };

    const activePointers = new Map();
    const pinchRef = {
      active: false,
      prevDist: 0,
      prevMidX: 0,
      prevMidY: 0,
      wasPinched: false
    };

    const onPointerDown = event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {}
      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;

      activePointers.set(event.pointerId, { x: sx, y: sy, pointerType: event.pointerType });

      if (activePointers.size === 1) {
        pinchRef.active = false;
        pinchRef.wasPinched = false;
        dragRef.current = {
          down: true,
          moved: false,
          startX: sx,
          startY: sy,
          lastX: sx,
          lastY: sy,
          lastTime: performance.now()
        };
        camRef.current.vx = 0;
        camRef.current.vy = 0;
      } else if (activePointers.size >= 2) {
        const pts = Array.from(activePointers.values());
        const p0 = pts[0];
        const p1 = pts[1];
        dragRef.current.down = false;
        dragRef.current.moved = true;
        pinchRef.active = true;
        pinchRef.wasPinched = true;
        pinchRef.prevDist = Math.max(10, Math.hypot(p1.x - p0.x, p1.y - p0.y));
        pinchRef.prevMidX = (p0.x + p1.x) * 0.5;
        pinchRef.prevMidY = (p0.y + p1.y) * 0.5;
        camRef.current.vx = 0;
        camRef.current.vy = 0;
      }
    };

    const onPointerMove = event => {
      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;

      if (activePointers.has(event.pointerId)) {
        activePointers.set(event.pointerId, { x: sx, y: sy, pointerType: event.pointerType });
      }

      if (pinchRef.active && activePointers.size >= 2) {
        const pts = Array.from(activePointers.values());
        const p0 = pts[0];
        const p1 = pts[1];
        const dist = Math.max(10, Math.hypot(p1.x - p0.x, p1.y - p0.y));
        const midX = (p0.x + p1.x) * 0.5;
        const midY = (p0.y + p1.y) * 0.5;

        const cam = camRef.current;
        const beforeW = {
          x: (pinchRef.prevMidX - rect.width / 2) / cam.targetZoom + cam.targetX,
          y: (pinchRef.prevMidY - rect.height / 2) / cam.targetZoom + cam.targetY
        };

        const scaleFactor = dist / pinchRef.prevDist;
        const nextZoom = clamp(cam.targetZoom * scaleFactor, MIN_ZOOM, MAX_ZOOM);
        cam.targetZoom = nextZoom;
        cam.targetX = clamp(beforeW.x - (midX - rect.width / 2) / nextZoom, 120, WORLD_W - 120);
        cam.targetY = clamp(beforeW.y - (midY - rect.height / 2) / nextZoom, 100, WORLD_H - 100);
        cam.zoom = cam.targetZoom;
        cam.x = cam.targetX;
        cam.y = cam.targetY;

        pinchRef.prevDist = dist;
        pinchRef.prevMidX = midX;
        pinchRef.prevMidY = midY;
        return;
      }

      const drag = dragRef.current;
      if (drag.down && activePointers.size <= 1) {
        const dx = sx - drag.lastX;
        const dy = sy - drag.lastY;
        if (Math.hypot(sx - drag.startX, sy - drag.startY) > 6) drag.moved = true;

        const cam = camRef.current;
        const wxDelta = dx / cam.zoom;
        const wyDelta = dy / cam.zoom;
        cam.targetX = clamp(cam.targetX - wxDelta, 120, WORLD_W - 120);
        cam.targetY = clamp(cam.targetY - wyDelta, 100, WORLD_H - 100);
        cam.x = cam.targetX;
        cam.y = cam.targetY;

        const now = performance.now();
        const dt = Math.max(8, now - drag.lastTime);
        cam.vx = (-wxDelta / dt) * 16;
        cam.vy = (-wyDelta / dt) * 16;

        drag.lastX = sx;
        drag.lastY = sy;
        drag.lastTime = now;
        canvas.style.cursor = 'grabbing';
        return;
      }

      if (event.pointerType === 'mouse') {
        const hit = hitTestNode(sx, sy, false);
        const nextHover = hit ? hit.id : null;
        if (nextHover !== hoveredIdRef.current) {
          hoveredIdRef.current = nextHover;
          if (nextHover) audioEngine.synapseHover();
        }
        canvas.style.cursor = hit ? 'pointer' : 'grab';
      }
    };

    const onPointerUp = event => {
      activePointers.delete(event.pointerId);
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch {}

      if (activePointers.size < 2) {
        pinchRef.active = false;
      }

      const drag = dragRef.current;
      if (drag.down && !drag.moved && !pinchRef.wasPinched && activePointers.size === 0) {
        const rect = canvas.getBoundingClientRect();
        const sx = event.clientX - rect.left;
        const sy = event.clientY - rect.top;
        const hit = hitTestNode(sx, sy, event.pointerType !== 'mouse');
        if (hit && selectCbRef.current) {
          selectCbRef.current(hit.id);
        }
      }

      if (activePointers.size === 0) {
        drag.down = false;
      }
      canvas.style.cursor = hoveredIdRef.current ? 'pointer' : 'grab';
    };

    const onWheel = event => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const cam = camRef.current;

      const beforeW = {
        x: (sx - rect.width / 2) / cam.targetZoom + cam.targetX,
        y: (sy - rect.height / 2) / cam.targetZoom + cam.targetY
      };

      const factor = event.deltaY < 0 ? 1.12 : 0.89;
      const nextZoom = clamp(cam.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
      cam.targetZoom = nextZoom;
      cam.targetX = clamp(beforeW.x - (sx - rect.width / 2) / nextZoom, 120, WORLD_W - 120);
      cam.targetY = clamp(beforeW.y - (sy - rect.height / 2) / nextZoom, 100, WORLD_H - 100);
      cam.vx = 0;
      cam.vy = 0;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    let rafId = 0;
    let prevTs = performance.now();

    const renderFrame = ts => {
      if (document.hidden) {
        prevTs = ts;
        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      const dt = Math.min(0.05, (ts - prevTs) / 1000);
      prevTs = ts;
      const time = reducedMotion ? 0 : ts * 0.001;

      const rect = canvas.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      const cam = camRef.current;

      if (!dragRef.current.down && (Math.abs(cam.vx) > 0.05 || Math.abs(cam.vy) > 0.05)) {
        cam.targetX = clamp(cam.targetX + cam.vx, 120, WORLD_W - 120);
        cam.targetY = clamp(cam.targetY + cam.vy, 100, WORLD_H - 100);
        cam.vx *= 0.91;
        cam.vy *= 0.91;
      }

      const smooth = 1 - Math.exp(-9.2 * dt);
      cam.x += (cam.targetX - cam.x) * smooth;
      cam.y += (cam.targetY - cam.y) * smooth;
      cam.zoom += (cam.targetZoom - cam.zoom) * smooth;

      // Clear transparently so BlackwatchEmblemBg 3D hologram renders cleanly behind
      ctx.clearRect(0, 0, w, h);

      // ── LAYER 1: DEEP OUT-OF-FOCUS NEURAL MATRIX (0.68x PARALLAX) ──
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x * 0.68 - WORLD_W * 0.16, -cam.y * 0.68 - WORLD_H * 0.16);

      ctx.lineWidth = 1.15;
      for (let i = 0; i < AMBIENT_LINKS.length; i += 1) {
        const [aIdx, bIdx] = AMBIENT_LINKS[i];
        const a = AMBIENT_CELLS[aIdx];
        const b = AMBIENT_CELLS[bIdx];
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        ctx.strokeStyle = 'rgba(155, 24, 18, 0.16)';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.bezierCurveTo(
          mx + Math.sin(i + time * 0.3) * 38,
          my - Math.cos(i + time * 0.25) * 32,
          mx - Math.sin(i + time * 0.3) * 38,
          my + Math.cos(i + time * 0.25) * 32,
          b.x,
          b.y
        );
        ctx.stroke();
      }

      for (let i = 0; i < AMBIENT_CELLS.length; i += 1) {
        const c = AMBIENT_CELLS[i];
        const g = ctx.createRadialGradient(c.x, c.y, 1, c.x, c.y, c.r * 2.8);
        g.addColorStop(0, 'rgba(220, 68, 22, 0.26)');
        g.addColorStop(0.5, 'rgba(128, 16, 14, 0.11)');
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r * 2.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(225, 86, 28, 0.3)';
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r * 0.38, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // ── LAYER 2: MAIN ORGANIC WEB OF INTRIGUE (1.0x) ──
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      // Subtle tactical sector crosshairs
      ctx.strokeStyle = 'rgba(130, 22, 18, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = 200; gx < WORLD_W; gx += 400) {
        ctx.beginPath();
        ctx.moveTo(gx, 80);
        ctx.lineTo(gx, WORLD_H - 80);
        ctx.stroke();
      }
      for (let gy = 200; gy < WORLD_H; gy += 400) {
        ctx.beginPath();
        ctx.moveTo(80, gy);
        ctx.lineTo(WORLD_W - 80, gy);
        ctx.stroke();
      }

      // Drifting floating amber/crimson spores
      for (let i = 0; i < spores.length; i += 1) {
        const sp = spores[i];
        const sy = (sp.y - time * sp.speed + WORLD_H * 4) % WORLD_H;
        const sx = sp.x + Math.sin(time * 0.6 + i) * 14;
        ctx.fillStyle = sp.amber
          ? `rgba(255, 168, 56, ${sp.alpha})`
          : `rgba(217, 30, 38, ${sp.alpha})`;
        ctx.beginPath();
        ctx.arc(sx, sy, sp.r, 0, Math.PI * 2);
        ctx.fill();
      }

      const activeId = activeIdRef.current;
      const focusedId = focusedIdRef.current;
      const hoverId = hoveredIdRef.current;
      const visitedSet = visitedRef.current;
      const surgeMap = new Map();

      // ── TWISTED S-CURVE AXONS, ROOT FUNNELS, VARICOSITY BEADS & COMET SURGES ──
      for (let eIdx = 0; eIdx < WEB_EDGES.length; eIdx += 1) {
        const edge = WEB_EDGES[eIdx];
        const a = nodeMap.get(edge.from);
        const b = nodeMap.get(edge.to);
        if (!a || !b) continue;

        const isHighlighted =
          activeId === a.id ||
          activeId === b.id ||
          hoverId === a.id ||
          hoverId === b.id;
        const isThreatEdge = edge.threat || a.kind === 'threat' || b.kind === 'threat';
        const isLockedEdge = a.kind === 'locked' || b.kind === 'locked';

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const ux = dx / dist;
        const uy = dy / dist;
        const nx = -uy;
        const ny = ux;

        // Edge start/end anchored inside soma perimeter for seamless root merge
        const p0 = { x: a.x + ux * a.radius * 0.72, y: a.y + uy * a.radius * 0.72 };
        const p1 = { x: b.x - ux * b.radius * 0.72, y: b.y - uy * b.radius * 0.72 };

        // Flared synaptic root funnels at both somas
        const drawRootFunnel = (node, dirX, dirY) => {
          const base = { x: node.x + dirX * node.radius * 0.65, y: node.y + dirY * node.radius * 0.65 };
          const tip = { x: node.x + dirX * (node.radius + 34), y: node.y + dirY * (node.radius + 34) };
          const spread = isLockedEdge ? 7 : 12;
          ctx.beginPath();
          ctx.moveTo(base.x + nx * spread, base.y + ny * spread);
          ctx.quadraticCurveTo(
            node.x + dirX * (node.radius + 8) + nx * 3.5,
            node.y + dirY * (node.radius + 8) + ny * 3.5,
            tip.x,
            tip.y
          );
          ctx.quadraticCurveTo(
            node.x + dirX * (node.radius + 8) - nx * 3.5,
            node.y + dirY * (node.radius + 8) - ny * 3.5,
            base.x - nx * spread,
            base.y - ny * spread
          );
          ctx.closePath();
          ctx.fillStyle = isLockedEdge
            ? 'rgba(80, 32, 30, 0.3)'
            : isThreatEdge
            ? 'rgba(180, 22, 28, 0.48)'
            : 'rgba(218, 86, 20, 0.44)';
          ctx.fill();
        };

        drawRootFunnel(a, ux, uy);
        drawRootFunnel(b, -ux, -uy);

        const strands = edge.strands || 3;
        for (let s = 0; s < strands; s += 1) {
          const isPrimary = s === Math.floor(strands / 2);
          const ratio = strands === 1 ? 0 : (s / (strands - 1) - 0.5) * 2;
          const sWave = Math.sin(time * (1.05 + s * 0.22) + eIdx * 1.9 + s) * 14;
          const amp1 = ratio * 46 + (s % 2 === 0 ? 18 : -18) + sWave;
          const amp2 = ratio * 38 - (s % 2 === 0 ? 22 : -22) - sWave * 0.85;

          const cp1 = {
            x: p0.x + (p1.x - p0.x) * 0.34 + nx * amp1,
            y: p0.y + (p1.y - p0.y) * 0.34 + ny * amp1
          };
          const cp2 = {
            x: p0.x + (p1.x - p0.x) * 0.67 + nx * amp2,
            y: p0.y + (p1.y - p0.y) * 0.67 + ny * amp2
          };

          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, p1.x, p1.y);

          if (isLockedEdge) {
            ctx.strokeStyle = isHighlighted
              ? 'rgba(176, 66, 56, 0.54)'
              : 'rgba(92, 34, 30, 0.32)';
          } else if (isThreatEdge) {
            ctx.strokeStyle = isHighlighted
              ? 'rgba(255, 62, 68, 0.92)'
              : 'rgba(196, 24, 32, 0.56)';
          } else {
            ctx.strokeStyle = isHighlighted
              ? 'rgba(255, 182, 74, 0.92)'
              : isPrimary
              ? 'rgba(236, 102, 26, 0.56)'
              : 'rgba(192, 54, 18, 0.38)';
          }

          ctx.lineWidth = isPrimary ? (isHighlighted ? 3.2 : 2.35) : 1.05;
          ctx.stroke();

          // Primary trunk extras: synaptic varicosity beads, side micro-twigs & comet surges
          if (isPrimary && !isLockedEdge) {
            // Glowing varicosity beads along the nerve fiber
            [0.29, 0.56, 0.77].forEach((bt, bIdx) => {
              const bp = cubicPoint(p0, cp1, cp2, p1, bt);
              const beadR = isHighlighted ? 3.6 : 2.6;
              const bg = ctx.createRadialGradient(bp.x, bp.y, 0.4, bp.x, bp.y, beadR * 2.8);
              bg.addColorStop(
                0,
                isThreatEdge ? 'rgba(255, 118, 122, 0.9)' : 'rgba(255, 206, 108, 0.88)'
              );
              bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
              ctx.fillStyle = bg;
              ctx.beginPath();
              ctx.arc(bp.x, bp.y, beadR * 2.8, 0, Math.PI * 2);
              ctx.fill();

              // Short forked capillary side-twig from bead
              if (bIdx !== 1) {
                const twigDir = bIdx === 0 ? 1 : -1;
                const twLen = 16 + (eIdx % 3) * 6;
                ctx.beginPath();
                ctx.moveTo(bp.x, bp.y);
                ctx.quadraticCurveTo(
                  bp.x + nx * twigDir * twLen * 0.5 + ux * 6,
                  bp.y + ny * twigDir * twLen * 0.5 + uy * 6,
                  bp.x + nx * twigDir * twLen + ux * 12,
                  bp.y + ny * twigDir * twLen + uy * 12
                );
                ctx.strokeStyle = isThreatEdge
                  ? 'rgba(218, 32, 38, 0.45)'
                  : 'rgba(232, 98, 28, 0.4)';
                ctx.lineWidth = 0.9;
                ctx.stroke();
              }
            });

            // Comet-tail synaptic surge traveling toward target node
            const speed = isThreatEdge ? 0.34 : 0.23;
            const pulseT = (time * speed + eIdx * 0.29) % 1;
            if (pulseT > 0.92) {
              surgeMap.set(b.id, Math.max(surgeMap.get(b.id) || 0, (pulseT - 0.92) / 0.08));
            } else if (pulseT < 0.08) {
              surgeMap.set(b.id, Math.max(surgeMap.get(b.id) || 0, 1 - pulseT / 0.08));
            }

            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            for (let k = 4; k >= 0; k -= 1) {
              const kt = clamp(pulseT - k * 0.018, 0, 1);
              const pt = cubicPoint(p0, cp1, cp2, p1, kt);
              const fade = 1 - k / 5;
              const orbR = (isHighlighted ? 5.2 : 3.8) * fade;
              const og = ctx.createRadialGradient(pt.x, pt.y, 0.4, pt.x, pt.y, orbR * 2.8);
              og.addColorStop(
                0,
                isThreatEdge
                  ? `rgba(255, 110, 115, ${0.95 * fade})`
                  : `rgba(255, 232, 148, ${0.95 * fade})`
              );
              og.addColorStop(1, 'rgba(0, 0, 0, 0)');
              ctx.fillStyle = og;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, orbR * 2.8, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        }
      }

      // ── ORGANIC ASYMMETRIC BIOMASS NODES ──
      const invLabelScale = clamp(1 / Math.max(0.68, cam.zoom), 0.92, 1.32);

      for (let i = 0; i < WEB_NODES.length; i += 1) {
        const node = WEB_NODES[i];
        const isSelected = activeId === node.id;
        const isKeyFocused = !activeId && focusedId === node.id;
        const isHovered = hoverId === node.id;
        const isVisited = visitedSet.has(node.id);
        const surgeFlash = surgeMap.get(node.id) || 0;

        drawOrganicCell(ctx, node, time, i * 1.9 + 0.7, plasmaSprites, {
          hovered: isHovered || isKeyFocused,
          selected: isSelected,
          visited: isVisited,
          surgeFlash
        });

        // Keyboard focus tactical corner-bracket reticle (Castiel-style cursor feedback)
        if (isKeyFocused) {
          const br = node.radius * (node.kind === 'core' ? 1.72 : 1.54) + Math.sin(time * 4.5) * 2.5;
          const arm = 12;
          const bColor =
            node.kind === 'core' ? '#4cc9f0' : node.kind === 'threat' ? '#ff4a52' : '#ffd98a';
          ctx.save();
          ctx.translate(node.x, node.y);
          ctx.strokeStyle = bColor;
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.9;
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1]
          ].forEach(([sx, sy]) => {
            ctx.beginPath();
            ctx.moveTo(sx * br, sy * (br - arm));
            ctx.lineTo(sx * br, sy * br);
            ctx.lineTo(sx * (br - arm), sy * br);
            ctx.stroke();
          });
          ctx.restore();
        }

        // Inner center badge / padlock
        if (node.kind === 'locked') {
          drawPadlockIcon(ctx, node.x, node.y, '#c99993');
        } else {
          ctx.save();
          ctx.font = `700 ${node.kind === 'core' ? 16 : 13}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = node.kind === 'core' ? '#e8faff' : '#fff6eb';
          ctx.shadowColor = 'rgba(0,0,0,0.95)';
          ctx.shadowBlur = 7;
          ctx.fillText(node.badge, node.x, node.y + 0.5);
          ctx.restore();
        }

        // Clean Tactical HUD Label (feather gradient scrim + accent bracket, zero clunky box)
        const labelY = node.y + node.radius + 26;
        ctx.save();
        ctx.translate(node.x, labelY);
        ctx.scale(invLabelScale, invLabelScale);

        ctx.font = '700 13px "Oswald", sans-serif';
        const titleW = ctx.measureText(node.shortTitle).width;
        ctx.font = '600 10.5px "JetBrains Mono", monospace';
        const subW = ctx.measureText(node.shortTag).width;
        const boxW = Math.max(titleW, subW) + 28;
        const boxH = 38;

        const scrim = ctx.createLinearGradient(-boxW / 2, 0, boxW / 2, 0);
        scrim.addColorStop(0, isSelected ? 'rgba(34, 8, 8, 0.9)' : 'rgba(10, 3, 3, 0.84)');
        scrim.addColorStop(0.75, 'rgba(10, 3, 3, 0.65)');
        scrim.addColorStop(1, 'rgba(10, 3, 3, 0)');
        ctx.fillStyle = scrim;
        ctx.fillRect(-boxW / 2, -6, boxW, boxH);

        // Left vertical accent bar
        const accentColor =
          node.kind === 'core'
            ? '#4cc9f0'
            : node.kind === 'threat'
            ? '#ff3b42'
            : node.kind === 'locked'
            ? '#704945'
            : isSelected || isHovered
            ? '#ffd066'
            : '#ff8c1a';
        ctx.fillStyle = accentColor;
        ctx.fillRect(-boxW / 2, -6, isSelected ? 3 : 2, boxH);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillStyle = accentColor;
        ctx.fillText(node.shortTag, -boxW / 2 + 10, -2);

        ctx.font = '700 13px "Oswald", sans-serif';
        ctx.fillStyle = node.kind === 'locked' ? '#9e8480' : '#f6efe8';
        ctx.fillText(node.shortTitle, -boxW / 2 + 10, 12);
        ctx.restore();
      }

      ctx.restore();

      // ── LAYER 3: FOREGROUND OUT-OF-FOCUS BOKEH & FILAMENTS (1.28x PARALLAX) ──
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x * 1.28 + WORLD_W * 0.14, -cam.y * 1.28 + WORLD_H * 0.14);

      for (let i = 0; i < foregroundBokeh.length; i += 1) {
        const b = foregroundBokeh[i];
        const bx = b.x + Math.sin(time * 0.25 + i) * 18;
        const by = b.y + Math.cos(time * 0.2 + i) * 14;
        const bg = ctx.createRadialGradient(bx, by, 2, bx, by, b.r);
        bg.addColorStop(
          0,
          b.crimson ? `rgba(217, 26, 34, ${b.alpha})` : `rgba(255, 132, 34, ${b.alpha})`
        );
        bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(bx, by, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (cameraTickRef.current) {
        cameraTickRef.current({ x: cam.x, y: cam.y, zoom: cam.zoom, vw: w, vh: h });
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="woi-canvas"
      aria-label="Интерактивная плоскость Паутины интриг Артёма Большева"
    />
  );
});

export default WebCanvas;
