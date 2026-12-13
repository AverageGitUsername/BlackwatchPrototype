import { useEffect, useRef, useState } from 'react';
import { SEQUENCE_ORDER, WEB_NODES } from '../data/webData.js';
import { audioEngine } from '../utils/audioEngine.js';
import InlineDecrypt from './InlineDecrypt.jsx';

function renderParagraphContent(paragraph) {
  if (typeof paragraph === 'string') {
    return paragraph;
  }
  return paragraph.map((seg, idx) =>
    typeof seg === 'string' ? (
      <span key={idx}>{seg}</span>
    ) : (
      <InlineDecrypt key={seg.id || idx} masked={seg.masked} revealed={seg.revealed} />
    )
  );
}

export default function MemoryDrawer({ node, onClose, onNavigate }) {
  const [opticalMode, setOpticalMode] = useState('normal'); // 'normal' | 'noir' | 'flir'
  const [radioPlaying, setRadioPlaying] = useState(false);
  const [activeLineIdx, setActiveLineIdx] = useState(-1);
  const scrollRef = useRef(null);

  useEffect(() => {
    setOpticalMode('normal');
    setRadioPlaying(false);
    setActiveLineIdx(-1);
    audioEngine.stopRadioIntercept();
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    return () => {
      audioEngine.stopRadioIntercept();
    };
  }, [node?.id]);

  if (!node) {
    return <aside className="reader-drawer" aria-hidden="true" />;
  }

  const currentIdx = SEQUENCE_ORDER.indexOf(node.id);
  const prevId =
    SEQUENCE_ORDER[(currentIdx - 1 + SEQUENCE_ORDER.length) % SEQUENCE_ORDER.length];
  const nextId = SEQUENCE_ORDER[(currentIdx + 1) % SEQUENCE_ORDER.length];
  const prevNode = WEB_NODES.find(n => n.id === prevId);
  const nextNode = WEB_NODES.find(n => n.id === nextId);

  const startRadioPlayback = () => {
    if (!node.radioTranscript) return;

    if (radioPlaying) {
      audioEngine.stopRadioIntercept();
      setRadioPlaying(false);
      setActiveLineIdx(-1);
      return;
    }

    setRadioPlaying(true);
    setActiveLineIdx(0);
    audioEngine.playRadioIntercept(
      lineIdx => setActiveLineIdx(lineIdx),
      () => {
        setRadioPlaying(false);
        setActiveLineIdx(-1);
      }
    );
  };

  const drawerCls = [
    'reader-drawer',
    'is-open',
    node.kind === 'threat' && 'is-threat',
    node.kind === 'core' && 'is-core'
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <aside className={drawerCls} aria-label={node.title}>
      <div className="reader-topbar">
        <div className="reader-kicker">
          <span>{node.kicker}</span>
        </div>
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

      <div className="reader-scroll" ref={scrollRef}>
        {node.image && (
          <div
            className={`reader-media ${
              node.imageMode === 'portrait' ? 'is-portrait' : 'is-wide'
            }`}
          >
            <img
              src={node.image}
              alt={node.title}
              className={`reader-img${
                node.id === 'node-00' && opticalMode === 'noir'
                  ? ' mode-noir'
                  : node.id === 'node-00' && opticalMode === 'flir'
                  ? ' mode-flir'
                  : ''
              }`}
            />
            <div className="reader-media-grain" aria-hidden="true" />
            <div className="reader-media-stamp">
              <span>{node.stampLeft}</span>
              <span>{node.stampRight}</span>
            </div>
          </div>
        )}

        {node.id === 'node-00' && (
          <div className="optical-modes" role="group" aria-label="Режим оптики портрета">
            {[
              ['normal', 'ОПТИКА: НОРМА'],
              ['noir', 'НУАР ПАМЯТИ'],
              ['flir', 'БИОСКАН FLIR']
            ].map(([modeId, label]) => (
              <button
                key={modeId}
                type="button"
                className={`optical-btn${opticalMode === modeId ? ' is-active' : ''}`}
                onClick={() => {
                  audioEngine.click();
                  setOpticalMode(modeId);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <h2 className="reader-title">{node.title}</h2>
        <p className="reader-subtitle">{node.subtitle}</p>

        {node.dossierCards && (
          <div className="dossier-grid">
            {node.dossierCards.map(card => (
              <div
                key={card.label}
                className={`dossier-cell${card.darpa ? ' is-darpa' : ''}`}
              >
                <span className="dossier-cell-lbl">{card.label}</span>
                <span className="dossier-cell-val">{card.value}</span>
              </div>
            ))}
          </div>
        )}

        {node.kind === 'locked' && (
          <div className="locked-panel">
            <span className="locked-badge">УЗЕЛ НЕДОСТУПЕН // СИНХРОНИЗАЦИЯ ПРЕРВАНА</span>
            <div className="locked-slots">
              {node.lockedSlots.map(item => (
                <div className="locked-slot" key={item.slot}>
                  <span>{item.slot}</span>
                  <span>{item.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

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
          <div className="radio-box">
            <div className="radio-ctrl">
              <button
                type="button"
                className="radio-play-btn"
                onClick={startRadioPlayback}
              >
                {radioPlaying ? '■ ОСТАНОВИТЬ ЭФИР' : '▶ ВОСПРОИЗВЕСТИ ПЕРЕХВАТ'}
              </button>
              <div className={`radio-wave${radioPlaying ? ' is-playing' : ''}`} aria-hidden="true">
                {Array.from({ length: 14 }, (_, i) => (
                  <span className="radio-bar" key={i} />
                ))}
              </div>
            </div>

            <div className="radio-lines">
              {node.radioTranscript.map((line, idx) => {
                const isSpeaking = radioPlaying && activeLineIdx === idx;
                const isDim = radioPlaying && activeLineIdx !== idx;
                return (
                  <div
                    key={`${line.speaker}-${idx}`}
                    className={`radio-line${isSpeaking ? ' is-speaking' : ''}${
                      isDim ? ' is-dim' : ''
                    }`}
                  >
                    <span className={`radio-speaker${line.isKraken ? ' is-kraken' : ''}`}>
                      [{line.speaker}]
                    </span>
                    <span className="radio-text">{line.text}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="reader-prose" style={{ marginTop: node.radioTranscript ? 16 : 0 }}>
          {node.paragraphs.map((p, idx) => (
            <p className="reader-p" key={idx}>
              {renderParagraphContent(p)}
            </p>
          ))}

          {node.quote && (
            <blockquote className="reader-quote">
              {node.quote.text}
              <span className="reader-quote-cite">{node.quote.cite}</span>
            </blockquote>
          )}
        </div>
      </div>

      <footer className="reader-footer">
        <button
          type="button"
          className="nav-step-btn"
          onClick={() => onNavigate(prevId)}
          title={prevNode?.shortTitle}
        >
          ← {prevNode?.tabLabel || 'НАЗАД'}
        </button>

        <button
          type="button"
          className="nav-step-btn is-next"
          onClick={() => onNavigate(nextId)}
          title={nextNode?.shortTitle}
        >
          {nextNode?.tabLabel || 'ДАЛЕЕ'} →
        </button>
      </footer>
    </aside>
  );
}
