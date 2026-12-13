import { useEffect, useRef } from 'react';
import { DOSSIER_CARDS, WEB_NODES } from '../data/webData.js';
import { audioEngine } from '../utils/audioEngine.js';
import InlineDecrypt from './InlineDecrypt.jsx';

function renderFullParagraph(paragraph) {
  if (typeof paragraph === 'string') return paragraph;
  return paragraph.map((seg, idx) =>
    typeof seg === 'string' ? (
      <span key={idx}>{seg}</span>
    ) : (
      <InlineDecrypt key={seg.id || idx} masked={seg.masked} revealed={seg.revealed} />
    )
  );
}

export default function FullDossierModal({ open, onClose }) {
  const bodyRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = event => {
      if (event.key === 'Escape' || event.key === 'Backspace') {
        event.preventDefault();
        audioEngine.click();
        onClose();
        return;
      }
      const el = bodyRef.current;
      if (!el) return;
      if (event.key === 'ArrowDown' || event.code === 'KeyS') {
        event.preventDefault();
        el.scrollBy({ top: 150, behavior: 'smooth' });
      } else if (event.key === 'ArrowUp' || event.code === 'KeyW') {
        event.preventDefault();
        el.scrollBy({ top: -150, behavior: 'smooth' });
      } else if (event.key === 'PageDown') {
        event.preventDefault();
        el.scrollBy({ top: el.clientHeight * 0.8, behavior: 'smooth' });
      } else if (event.key === 'PageUp') {
        event.preventDefault();
        el.scrollBy({ top: -el.clientHeight * 0.8, behavior: 'smooth' });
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
      aria-labelledby="full-dossier-title"
      onClick={() => {
        audioEngine.click();
        onClose();
      }}
    >
      <div className="modal-card" onClick={e => e.stopPropagation()}>
        <div className="modal-head">
          <h2 className="modal-title" id="full-dossier-title">
            СВОДНОЕ ДОСЬЕ // АРТЁМ БОЛЬШЕВ «КРАКЕН»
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

        <div className="modal-body" ref={bodyRef}>
          <div className="dossier-grid" style={{ marginBottom: 0 }}>
            {DOSSIER_CARDS.map(card => (
              <div
                key={card.label}
                className={`dossier-cell${card.darpa ? ' is-darpa' : ''}`}
              >
                <span className="dossier-cell-lbl">{card.label}</span>
                <span className="dossier-cell-val">{card.value}</span>
              </div>
            ))}
          </div>

          {WEB_NODES.map(node => (
            <section className="full-chapter" key={node.id}>
              <div className="full-chapter-tag">{node.kicker}</div>
              <h3 className="full-chapter-h">{node.title}</h3>

              {node.psychRows && (
                <div className="psych-list">
                  {node.psychRows.map(row => (
                    <div className="psych-row" key={row.label}>
                      <div className="psych-row-lbl">{row.label}</div>
                      <div className="psych-row-val">{row.value}</div>
                    </div>
                  ))}
                </div>
              )}

              {node.radioTranscript && (
                <div className="radio-lines" style={{ marginBottom: 12 }}>
                  {node.radioTranscript.map((line, idx) => (
                    <div className="radio-line" key={`${line.speaker}-${idx}`}>
                      <span className={`radio-speaker${line.isKraken ? ' is-kraken' : ''}`}>
                        [{line.speaker}]
                      </span>
                      <span className="radio-text">{line.text}</span>
                    </div>
                  ))}
                </div>
              )}

              {node.lockedSlots && (
                <div className="locked-slots" style={{ marginBottom: 12 }}>
                  {node.lockedSlots.map(item => (
                    <div className="locked-slot" key={item.slot}>
                      <span>{item.slot}</span>
                      <span>{item.status}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="reader-prose">
                {node.paragraphs.map((p, idx) => (
                  <p className="reader-p" key={idx}>
                    {renderFullParagraph(p)}
                  </p>
                ))}
                {node.quote && (
                  <blockquote className="reader-quote">
                    {node.quote.text}
                    <span className="reader-quote-cite">{node.quote.cite}</span>
                  </blockquote>
                )}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
