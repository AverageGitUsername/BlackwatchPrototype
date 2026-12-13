import { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine } from '../utils/audioEngine.js';

const BOOT_STEPS = [
  { delay: 0, pct: 15, line: '> ПОДКЛЮЧЕНИЕ К НЕЙРОАРХИВУ BLACKWATCH // NYZ-DAY10...', status: '[ КАНАЛ ]', tone: 'amber' },
  { delay: 680, pct: 36, line: '> ПРОВЕРКА ДНК-СЛЕПКА: БОЛЬШЕВ А. («КРАКЕН»)...', status: '[ СОВПАДЕНИЕ ]', tone: 'clean' },
  { delay: 1420, pct: 61, line: '> СКРИНИНГ МИМИКРИИ ЦЕЛИ «ЗЕВС» · БИОМЕТРИЯ ОГ «ГРИФОН»...', status: '[ 0.00% CLEAN ]', tone: 'clean' },
  { delay: 2180, pct: 84, line: '> ЗАРАЖЕНИЕ МАНХЭТТЕНА: 68% · ДИРЕКТИВА: ПЕРЕХВАТ ZEUS...', status: '[ ПРИОРИТЕТ ОМЕГА ]', tone: 'warn' },
  { delay: 2960, pct: 100, line: '> ПАУТИНА ИНТРИГ СИНХРОНИЗИРОВАНА. РАЗРЕШЁН ВХОД.', status: '[ ДОСТУП ОТКРЫТ ]', tone: 'clean' }
];

export default function BootScreen({ open, onUnlock }) {
  const [visibleCount, setVisibleCount] = useState(1);
  const [progress, setProgress] = useState(15);
  const [ready, setReady] = useState(false);
  const [exiting, setExiting] = useState(false);
  const guardRef = useRef(false);

  const handleEnter = useCallback(() => {
    if (!ready || guardRef.current) return;
    guardRef.current = true;
    audioEngine.ensureCtx();
    audioEngine.playGooTear();
    setExiting(true);
    setTimeout(() => {
      onUnlock();
    }, 140);
  }, [ready, onUnlock]);

  useEffect(() => {
    if (!open) return undefined;
    guardRef.current = false;
    setExiting(false);
    setVisibleCount(1);
    setProgress(15);
    setReady(false);

    // Warm browser HTTP cache for goo.mp3 so Web Audio plays immediately on Space/click
    fetch('./media/sfx/goo.mp3').catch(() => {});

    const timers = BOOT_STEPS.slice(1).map((step, idx) =>
      setTimeout(() => {
        setVisibleCount(idx + 2);
        setProgress(step.pct);
        audioEngine.bootPulse(idx + 1);
        if (idx + 1 === BOOT_STEPS.length - 1) {
          setReady(true);
        }
      }, step.delay)
    );

    return () => timers.forEach(clearTimeout);
  }, [open]);

  // Only Space activates entry, and only after 100% scan completion
  useEffect(() => {
    if (!open || !ready) return undefined;
    const onKey = event => {
      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        handleEnter();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, ready, handleEnter]);

  if (!open) return null;

  return (
    <div
      className={`boot-gate${exiting ? ' is-exiting' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="boot-title"
    >
      <div className="boot-panel">
        <div className="boot-kicker">
          <span>BLACKWATCH // КОНТУР БИО-ИДЕНТИФИКАЦИИ</span>
          <span className="boot-darpa-pill">USA DARPA · CLEARANCE E-4</span>
        </div>

        <h1 className="boot-title" id="boot-title">
          БОЛЬШЕВ АРТЁМ · «КРАКЕН»
        </h1>
        <p className="boot-sub">
          ОГ «ГРИФОН» // МАНХЭТТЕН, 2008 · ДЕНЬ 10 · ПРОВЕРКА ПРОТОКОЛА АНТИ-МИМИКРИИ
        </p>

        <div className="boot-logs" aria-live="polite">
          {BOOT_STEPS.slice(0, visibleCount).map(step => (
            <div className="boot-log-line" key={step.line}>
              <span>{step.line}</span>
              <span className={`boot-status is-${step.tone}`}>{step.status}</span>
            </div>
          ))}
        </div>

        <div className="boot-bar-track" aria-hidden="true">
          <div className="boot-bar-fill" style={{ width: `${progress}%` }} />
        </div>

        <div className="boot-footer">
          <span className="boot-hint">
            {ready
              ? 'Нажмите ПРОБЕЛ или кнопку «ВОЙТИ» для разрыва мембраны'
              : `Идёт проверка биометрической подписи... ${progress}%`}
          </span>
          <button
            type="button"
            className="boot-enter-btn"
            disabled={!ready}
            onClick={handleEnter}
          >
            {ready ? 'ВОЙТИ [SPACE]' : `ЗАГРУЗКА ${progress}%`}
          </button>
        </div>
      </div>
    </div>
  );
}
