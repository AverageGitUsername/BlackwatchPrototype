import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SEQUENCE_ORDER,
  UNLOCKABLE_NODE_IDS,
  WEB_NODES
} from './data/webData.js';
import { audioEngine } from './utils/audioEngine.js';
import { preloadAllAssets } from './utils/preloadAssets.js';
import BiomassVeil from './components/BiomassVeil.jsx';
import BlackwatchEmblemBg from './components/BlackwatchEmblemBg.jsx';
import BootScreen from './components/BootScreen.jsx';
import FullDossierModal from './components/FullDossierModal.jsx';
import HotkeysModal from './components/HotkeysModal.jsx';
import HudOverlay from './components/HudOverlay.jsx';
import MemoryDrawer from './components/MemoryDrawer.jsx';
import MemoryFlash from './components/MemoryFlash.jsx';
import WebCanvas from './components/WebCanvas.jsx';

const BOOT_SESSION_KEY = 'bw_kraken_boot_done';

function getDirection(event) {
  if (event.key === 'ArrowUp' || event.code === 'KeyW') return 'up';
  if (event.key === 'ArrowDown' || event.code === 'KeyS') return 'down';
  if (event.key === 'ArrowLeft' || event.code === 'KeyA') return 'left';
  if (event.key === 'ArrowRight' || event.code === 'KeyD') return 'right';
  return null;
}

function findNodeInDirection(currentId, dir) {
  const cur = WEB_NODES.find(n => n.id === currentId) || WEB_NODES[0];
  let best = null;
  let bestScore = Infinity;

  for (let i = 0; i < WEB_NODES.length; i += 1) {
    const cand = WEB_NODES[i];
    if (cand.id === cur.id) continue;
    const dx = cand.x - cur.x;
    const dy = cand.y - cur.y;

    let valid = false;
    let primary = 0;
    let perp = 0;

    if (dir === 'up') {
      valid = dy < -20;
      primary = -dy;
      perp = Math.abs(dx);
    } else if (dir === 'down') {
      valid = dy > 20;
      primary = dy;
      perp = Math.abs(dx);
    } else if (dir === 'left') {
      valid = dx < -20;
      primary = -dx;
      perp = Math.abs(dy);
    } else if (dir === 'right') {
      valid = dx > 20;
      primary = dx;
      perp = Math.abs(dy);
    }

    if (!valid) continue;
    const score = primary + perp * 1.75;
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  return best ? best.id : null;
}

export default function App() {
  const [bootOpen, setBootOpen] = useState(() => {
    try {
      return sessionStorage.getItem(BOOT_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [veilPhase, setVeilPhase] = useState(() => (bootOpen ? 'sealed' : 'open'));
  const [activeNodeId, setActiveNodeId] = useState(null);
  const [focusedNodeId, setFocusedNodeId] = useState('node-00');
  const [visitedIds, setVisitedIds] = useState(() => new Set(['node-00']));
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [fullDossierOpen, setFullDossierOpen] = useState(false);
  const [hotkeysOpen, setHotkeysOpen] = useState(false);
  const [flashKey, setFlashKey] = useState(0);

  const webCanvasRef = useRef(null);
  const cameraSnapRef = useRef(null);

  const activeNode = useMemo(
    () => WEB_NODES.find(n => n.id === activeNodeId) || null,
    [activeNodeId]
  );

  const visitedCount = useMemo(
    () => UNLOCKABLE_NODE_IDS.filter(id => visitedIds.has(id)).length,
    [visitedIds]
  );

  const progressPct = Math.round((visitedCount / UNLOCKABLE_NODE_IDS.length) * 100);
  const isComplete = visitedCount === UNLOCKABLE_NODE_IDS.length;

  const handleSelectNode = useCallback(nodeId => {
    const node = WEB_NODES.find(n => n.id === nodeId);
    if (!node) return;

    if (node.kind === 'locked') {
      audioEngine.lockedDenied();
    } else {
      audioEngine.nodeOpen(node.kind === 'threat');
    }

    setFlashKey(k => k + 1);
    setFocusedNodeId(nodeId);
    setActiveNodeId(nodeId);
    if (UNLOCKABLE_NODE_IDS.includes(nodeId)) {
      setVisitedIds(prev => {
        if (prev.has(nodeId)) return prev;
        const next = new Set(prev);
        next.add(nodeId);
        return next;
      });
    }

    if (webCanvasRef.current) {
      webCanvasRef.current.flyTo(nodeId, true);
    }
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setActiveNodeId(null);
  }, []);

  const handleUnlockBoot = useCallback(() => {
    try {
      sessionStorage.setItem(BOOT_SESSION_KEY, '1');
    } catch {}
    setBootOpen(false);
    setVeilPhase('tearing');
    setTimeout(() => {
      if (webCanvasRef.current) {
        webCanvasRef.current.centerAll();
      }
    }, 60);
    setTimeout(() => {
      audioEngine.startAmbientIfPresent();
    }, 700);
  }, []);

  const handleReboot = useCallback(() => {
    try {
      sessionStorage.removeItem(BOOT_SESSION_KEY);
    } catch {}
    setActiveNodeId(null);
    setFullDossierOpen(false);
    setHotkeysOpen(false);
    setVeilPhase('sealed');
    setBootOpen(true);
  }, []);

  const handleCameraTick = useCallback(snapshot => {
    cameraSnapRef.current = snapshot;
  }, []);

  // Preload and decode all chapter images & SFX/radio buffers silently on mount (during BootScreen)
  useEffect(() => {
    preloadAllAssets();
  }, []);

  // Start BGM on first user gesture if BootScreen was already skipped in session
  useEffect(() => {
    if (bootOpen) return undefined;
    const kickAudio = () => {
      audioEngine.ensureCtx();
      audioEngine.startAmbientIfPresent();
    };
    window.addEventListener('pointerdown', kickAudio, { once: true });
    window.addEventListener('keydown', kickAudio, { once: true });
    return () => {
      window.removeEventListener('pointerdown', kickAudio);
      window.removeEventListener('keydown', kickAudio);
    };
  }, [bootOpen]);

  // Castiel_v2-style spatial Arrow/WASD, Enter/Space, PageUp/PageDown & Backspace navigation
  useEffect(() => {
    const onKeyDown = event => {
      if (bootOpen || fullDossierOpen || hotkeysOpen) return;
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      // Global ? / F1 / M / N / 1-9
      if (event.key === '?' || event.key === 'F1') {
        event.preventDefault();
        audioEngine.click();
        setHotkeysOpen(true);
        return;
      }

      if (event.code === 'KeyM') {
        event.preventDefault();
        audioEngine.toggleMute();
        return;
      }

      if (event.code === 'KeyN') {
        event.preventDefault();
        audioEngine.click();
        setMinimapOpen(o => !o);
        return;
      }

      if (event.key >= '1' && event.key <= '9' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const targetId = SEQUENCE_ORDER[Number(event.key) - 1];
        if (targetId) {
          event.preventDefault();
          handleSelectNode(targetId);
        }
        return;
      }

      const dir = getDirection(event);

      // Context A: Reader drawer is OPEN
      if (activeNodeId) {
        if (event.key === 'Escape' || event.key === 'Backspace') {
          event.preventDefault();
          audioEngine.click();
          handleCloseDrawer();
          return;
        }

        const readerScroll = document.querySelector('.reader-scroll');
        if ((dir === 'up' || dir === 'down') && readerScroll) {
          event.preventDefault();
          readerScroll.scrollBy({ top: dir === 'down' ? 140 : -140, behavior: 'smooth' });
          return;
        }

        if ((event.key === 'PageDown' || event.key === 'PageUp') && readerScroll) {
          event.preventDefault();
          const delta = readerScroll.clientHeight * 0.8 * (event.key === 'PageDown' ? 1 : -1);
          readerScroll.scrollBy({ top: delta, behavior: 'smooth' });
          return;
        }

        if (dir === 'right') {
          event.preventDefault();
          const curIdx = SEQUENCE_ORDER.indexOf(activeNodeId);
          handleSelectNode(SEQUENCE_ORDER[(curIdx + 1) % SEQUENCE_ORDER.length]);
          return;
        }

        if (dir === 'left') {
          event.preventDefault();
          const curIdx = SEQUENCE_ORDER.indexOf(activeNodeId);
          handleSelectNode(
            SEQUENCE_ORDER[(curIdx - 1 + SEQUENCE_ORDER.length) % SEQUENCE_ORDER.length]
          );
          return;
        }
        return;
      }

      // Context B: 2D Web Plane active (drawer closed)
      if (dir) {
        event.preventDefault();
        if (document.activeElement && document.activeElement.tagName === 'BUTTON') {
          document.activeElement.blur();
        }
        const nextId = findNodeInDirection(focusedNodeId, dir);
        if (nextId) {
          setFocusedNodeId(nextId);
          webCanvasRef.current?.focusNode(nextId);
          audioEngine.synapseHover();
        }
        return;
      }

      if (event.key === 'Enter' || event.code === 'Space') {
        if (
          event.code === 'Space' ||
          !document.activeElement ||
          document.activeElement === document.body ||
          document.activeElement.tagName === 'CANVAS'
        ) {
          event.preventDefault();
          handleSelectNode(focusedNodeId);
        }
        return;
      }

      if (event.code === 'KeyR' || event.key === 'Home') {
        event.preventDefault();
        audioEngine.click();
        webCanvasRef.current?.centerAll();
        return;
      }

      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        webCanvasRef.current?.zoomBy(1.16);
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        webCanvasRef.current?.zoomBy(0.86);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    bootOpen,
    fullDossierOpen,
    hotkeysOpen,
    activeNodeId,
    focusedNodeId,
    handleSelectNode,
    handleCloseDrawer
  ]);

  return (
    <div className="woi-root">
      <div className={`woi-scene is-${veilPhase}`}>
        <BlackwatchEmblemBg cameraRef={cameraSnapRef} />

        <WebCanvas
          ref={webCanvasRef}
          activeNodeId={activeNodeId}
          focusedNodeId={focusedNodeId}
          visitedIds={visitedIds}
          onSelectNode={handleSelectNode}
          onCameraTick={handleCameraTick}
        />
      </div>

      <BiomassVeil phase={veilPhase} onTearComplete={() => setVeilPhase('open')} />

      <BootScreen open={bootOpen} onUnlock={handleUnlockBoot} />

      <div className="woi-vignette" aria-hidden="true" />
      <div className="woi-scanlines" aria-hidden="true" />

      <MemoryFlash flashKey={flashKey} />

      <HudOverlay
        nodes={WEB_NODES}
        activeNodeId={activeNodeId}
        visitedIds={visitedIds}
        progressPct={progressPct}
        isComplete={isComplete}
        minimapOpen={minimapOpen}
        onToggleMinimap={() => setMinimapOpen(o => !o)}
        onSelectNode={handleSelectNode}
        onOpenFullDossier={() => setFullDossierOpen(true)}
        onCenterCamera={() => {
          handleCloseDrawer();
          webCanvasRef.current?.centerAll();
        }}
        onZoomBy={factor => webCanvasRef.current?.zoomBy(factor)}
        onOpenHotkeys={() => setHotkeysOpen(true)}
        onReboot={handleReboot}
        onPanToWorld={(wx, wy) => webCanvasRef.current?.panToWorld(wx, wy)}
        cameraRef={cameraSnapRef}
      />

      <MemoryDrawer
        node={activeNode}
        onClose={handleCloseDrawer}
        onNavigate={handleSelectNode}
      />

      <FullDossierModal
        open={fullDossierOpen}
        onClose={() => setFullDossierOpen(false)}
      />

      <HotkeysModal open={hotkeysOpen} onClose={() => setHotkeysOpen(false)} />
    </div>
  );
}
