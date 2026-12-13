import { useEffect, useRef, useState } from 'react';
import {
  AMBIENT_CELLS,
  WEB_NODES,
  WORLD_H,
  WORLD_W
} from '../data/webData.js';
import { audioEngine } from '../utils/audioEngine.js';

const MINI_W = 214;
const MINI_H = 132;

export default function HudOverlay({
  nodes,
  activeNodeId,
  visitedIds,
  progressPct,
  isComplete,
  minimapOpen,
  onToggleMinimap,
  onSelectNode,
  onOpenFullDossier,
  onCenterCamera,
  onZoomBy,
  onOpenHotkeys,
  onReboot,
  onPanToWorld,
  cameraRef
}) {
  const [muted, setMuted] = useState(() => audioEngine.isMuted());
  const [bgmVol, setBgmVol] = useState(() => audioEngine.getBgmVolume());
  const [hasAmbient, setHasAmbient] = useState(
    () => typeof __HAS_AMBIENT_AUDIO__ !== 'undefined' && __HAS_AMBIENT_AUDIO__
  );
  const miniCanvasRef = useRef(null);
  const coordsElRef = useRef(null);
  const miniDragRef = useRef(false);

  useEffect(
    () =>
      audioEngine.subscribe(s => {
        setMuted(s.muted);
        setBgmVol(s.bgmVol);
        setHasAmbient(s.hasAmbient);
      }),
    []
  );

  // Draw Mini-Map and live coordinates smoothly at animation cadence without React re-renders
  useEffect(() => {
    let rafId = 0;

    const drawMini = () => {
      const snap = cameraRef.current;
      if (snap) {
        if (coordsElRef.current) {
          coordsElRef.current.textContent = `X:${Math.round(snap.x)} Y:${Math.round(snap.y)} · ${Math.round(snap.zoom * 100)}%`;
        }

        const mini = miniCanvasRef.current;
        if (mini && minimapOpen) {
          const ctx = mini.getContext('2d');
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          if (mini.width !== MINI_W * dpr || mini.height !== MINI_H * dpr) {
            mini.width = MINI_W * dpr;
            mini.height = MINI_H * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          }

          ctx.clearRect(0, 0, MINI_W, MINI_H);

          // Ambient ghost nodes (deep crimson matrix dots just like Prototype minimap)
          for (let i = 0; i < AMBIENT_CELLS.length; i += 1) {
            const c = AMBIENT_CELLS[i];
            ctx.fillStyle = 'rgba(176, 22, 20, 0.55)';
            ctx.beginPath();
            ctx.arc((c.x / WORLD_W) * MINI_W, (c.y / WORLD_H) * MINI_H, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }

          // Interactive story nodes
          for (let i = 0; i < WEB_NODES.length; i += 1) {
            const n = WEB_NODES[i];
            const mx = (n.x / WORLD_W) * MINI_W;
            const my = (n.y / WORLD_H) * MINI_H;
            const isActive = n.id === activeNodeId;
            const isVisited = visitedIds.has(n.id);

            ctx.fillStyle =
              n.kind === 'core'
                ? '#4cc9f0'
                : n.kind === 'threat'
                ? '#ff3b42'
                : n.kind === 'locked'
                ? '#6e4744'
                : isVisited
                ? '#ffd470'
                : '#ff7a1a';

            ctx.beginPath();
            ctx.arc(mx, my, isActive ? 4 : 2.8, 0, Math.PI * 2);
            ctx.fill();

            if (isActive) {
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.arc(mx, my, 6.2, 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // Live camera viewport frame
          const boxW = clampMini((snap.vw / snap.zoom / WORLD_W) * MINI_W, 18, MINI_W);
          const boxH = clampMini((snap.vh / snap.zoom / WORLD_H) * MINI_H, 12, MINI_H);
          const boxX = (snap.x / WORLD_W) * MINI_W - boxW / 2;
          const boxY = (snap.y / WORLD_H) * MINI_H - boxH / 2;

          ctx.strokeStyle = 'rgba(246, 240, 234, 0.88)';
          ctx.lineWidth = 1.25;
          ctx.strokeRect(boxX, boxY, boxW, boxH);
        }
      }

      rafId = requestAnimationFrame(drawMini);
    };

    rafId = requestAnimationFrame(drawMini);
    return () => cancelAnimationFrame(rafId);
  }, [activeNodeId, visitedIds, minimapOpen, cameraRef]);

  const handleMiniPointer = event => {
    const box = event.currentTarget.getBoundingClientRect();
    const rx = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    const ry = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height));
    onPanToWorld(rx * WORLD_W, ry * WORLD_H);
  };

  const filledSegments = Math.round((progressPct / 100) * 8);

  return (
    <>
      {/* TOP SEQUENCE BAR */}
      <header className="hud-top">
        <div className="hud-brand">
          <span className="hud-brand-dot" aria-hidden="true" />
          <div>
            <div className="hud-brand-title">КРАКЕН · БОЛЬШЕВ А.</div>
            <div className="hud-brand-sub">BLACKWATCH // ОГ «ГРИФОН»</div>
          </div>
        </div>

        <nav className="seq-strip" aria-label="Узлы памяти Паутины интриг">
          {nodes.map(node => {
            const isActive = node.id === activeNodeId;
            const isVisited = visitedIds.has(node.id);
            const cls = [
              'seq-tab',
              isActive && 'is-active',
              isVisited && 'is-visited',
              node.kind === 'core' && 'is-core',
              node.kind === 'threat' && 'is-threat',
              node.kind === 'locked' && 'is-locked'
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <button
                key={node.id}
                type="button"
                className={cls}
                onClick={() => onSelectNode(node.id)}
                title={`${node.shortTag} — ${node.shortTitle}`}
              >
                <span className="seq-dot" aria-hidden="true" />
                <span>{node.tabLabel}</span>
              </button>
            );
          })}
        </nav>

        <div className="hud-actions">
          <button
            type="button"
            className="hud-btn is-primary"
            onClick={() => {
              audioEngine.click();
              onOpenFullDossier();
            }}
            title="Открыть всё досье целиком одним текстом"
          >
            <span className="hud-txt-full">ДОСЬЕ ЦЕЛИКОМ</span>
            <span className="hud-txt-short">ДОСЬЕ</span>
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={() => {
              audioEngine.click();
              onCenterCamera();
            }}
            title="Центрировать камеру (R / Home)"
          >
            ЦЕНТР
          </button>
          {hasAmbient && (
            <label className="hud-vol-wrap" title="Громкость фоновой музыки">
              <span className="hud-vol-lbl">МУЗ</span>
              <input
                type="range"
                min="0"
                max="100"
                value={bgmVol}
                onChange={e => audioEngine.setBgmVolume(Number(e.target.value))}
                className="hud-vol-slider"
                aria-label="Громкость фоновой музыки"
              />
              <span className="hud-vol-pct">{bgmVol}%</span>
            </label>
          )}
          <button
            type="button"
            className={`hud-btn${muted ? ' is-muted' : ''}`}
            onClick={() => audioEngine.toggleMute()}
            title="Звук (M)"
          >
            <span className="hud-txt-full">{muted ? 'ЗВУК: ВЫКЛ' : 'ЗВУК: ВКЛ'}</span>
            <span className="hud-txt-short">{muted ? 'ВЫКЛ' : 'ЗВУК'}</span>
          </button>
          <button
            type="button"
            className="hud-btn hud-btn-help"
            onClick={() => {
              audioEngine.click();
              onOpenHotkeys();
            }}
            title="Управление"
          >
            ?
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={() => {
              audioEngine.click();
              onReboot();
            }}
            title="Повторить биометрическую проверку"
          >
            БИОСКАН
          </button>
        </div>
      </header>

      {/* EDGE VERTICAL RULERS (001 .. 006) */}
      <div className="edge-ruler left" aria-hidden="true">
        {['006', '005', '004', '003', '002', '001'].map(n => (
          <span className="ruler-tick" key={n}>
            {n}
          </span>
        ))}
      </div>
      <div className="edge-ruler right" aria-hidden="true">
        {['006', '005', '004', '003', '002', '001'].map(n => (
          <span className="ruler-tick" key={n}>
            {n}
          </span>
        ))}
      </div>

      {/* BOTTOM-LEFT MINI-MAP */}
      <div className="minimap-wrap">
        {minimapOpen && (
          <div
            className="minimap-box"
            role="application"
            aria-label="Мини-карта Паутины интриг"
            onPointerDown={e => {
              miniDragRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              handleMiniPointer(e);
            }}
            onPointerMove={e => {
              if (miniDragRef.current) handleMiniPointer(e);
            }}
            onPointerUp={e => {
              miniDragRef.current = false;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {}
            }}
          >
            <canvas ref={miniCanvasRef} className="minimap-canvas" />
            <span className="minimap-tag">NYZ // ПАУТИНА</span>
          </div>
        )}
        <div className="minimap-controls">
          <button
            type="button"
            className="mini-pill"
            onClick={() => {
              audioEngine.click();
              onToggleMinimap();
            }}
          >
            {minimapOpen ? 'СКРЫТЬ МИНИ-КАРТУ [N]' : 'МИНИ-КАРТА [N]'}
          </button>
        </div>
      </div>

      {/* ZOOM BAR */}
      <div className={`canvas-zoom-bar${activeNodeId ? ' shifted' : ''}`}>
        <span className="zoom-chip">WASD / СТРЕЛКИ · ENTER — ОТКРЫТЬ · ЛКМ — ТАЩИТЬ</span>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => {
            audioEngine.click();
            onZoomBy(0.84);
          }}
          aria-label="Отдалить"
        >
          −
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => {
            audioEngine.click();
            onZoomBy(1.18);
          }}
          aria-label="Приблизить"
        >
          +
        </button>
      </div>

      {/* BOTTOM PROGRESS BAR */}
      <footer className="hud-bottom">
        <div className="hud-telemetry">
          <span>МАНХЭТТЕН · ДЕНЬ 10</span>
          <span className="telemetry-alert">ЗАРАЖЕНИЕ: 68%</span>
          <span>ЦЕЛЬ: ЗЕВС</span>
        </div>

        <div className="progress-wrap">
          <div className="progress-segments" aria-hidden="true">
            {Array.from({ length: 8 }, (_, idx) => (
              <div
                key={idx}
                className={`progress-seg${idx < filledSegments ? ' is-filled' : ''}${
                  isComplete ? ' is-complete' : ''
                }`}
              />
            ))}
          </div>
          <span className={`progress-label${isComplete ? ' is-full' : ''}`}>
            <span className="hud-txt-full">ПАУТИНА ИНТРИГ · </span>
            {progressPct}% ЗАВЕРШЕНО
          </span>
        </div>

        <div className="hud-coords" ref={coordsElRef}>
          X:1300 Y:800 · 72%
        </div>
      </footer>
    </>
  );
}

function clampMini(v, min, max) {
  return Math.max(min, Math.min(max, v));
}
