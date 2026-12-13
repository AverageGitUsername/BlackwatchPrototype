import { useEffect } from 'react';
import { audioEngine } from '../utils/audioEngine.js';

const SHORTCUTS = [
  ['↑ ↓ ← → / WASD', 'Навигация по узлам Паутины / прокрутка текста в карточке'],
  ['Enter / Space', 'Открыть выбранный узел (в карточке — переключение)'],
  ['PageUp / PageDown', 'Быстрая прокрутка досье и длинных глав на экран'],
  ['Esc / Backspace', 'Закрыть карточку воспоминания или модальное окно'],
  ['1 — 9', 'Быстрый перелёт камеры к выбранному узлу'],
  ['+ / − · Колесо', 'Приближение и отдаление плоскости'],
  ['R / Home', 'Центрировать камеру на всей Паутине'],
  ['N / M / ? (F1)', 'Мини-карта / вкл-выкл звук / эта справка']
];

export default function HotkeysModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = event => {
      if (event.key === 'Escape' || event.key === 'Backspace') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hotkeys-title"
      onClick={() => {
        audioEngine.click();
        onClose();
      }}
    >
      <div className="modal-card is-sm" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h2 className="modal-title" id="hotkeys-title">
            УПРАВЛЕНИЕ ПАУТИНОЙ ИНТРИГ
          </h2>
          <button
            type="button"
            className="reader-close"
            onClick={() => {
              audioEngine.click();
              onClose();
            }}
          >
            ЗАКРЫТЬ [ESC]
          </button>
        </div>
        <div className="modal-body">
          <div className="hotkeys-table">
            {SHORTCUTS.map(([keys, desc]) => (
              <div className="hotkey-row" key={keys}>
                <span>{desc}</span>
                <kbd className="kbd-badge">{keys}</kbd>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
