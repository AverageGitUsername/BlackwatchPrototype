import { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../utils/audioEngine.js';

const SCRAMBLE_CHARS = 'АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ0123456789#%*+=-/';

export default function InlineDecrypt({ masked, revealed }) {
  const [state, setState] = useState('masked'); // 'masked' | 'decrypting' | 'revealed'
  const [display, setDisplay] = useState(masked);
  const lockedRef = useRef(false);

  useEffect(() => {
    if (state !== 'decrypting') return undefined;
    let tick = 0;
    const totalTicks = 12;
    const timer = setInterval(() => {
      tick += 1;
      if (tick >= totalTicks) {
        clearInterval(timer);
        setDisplay(revealed);
        setState('revealed');
        audioEngine.decrypt(true);
        return;
      }
      audioEngine.decrypt(false);
      const len = Math.min(revealed.length, Math.max(12, Math.round(revealed.length * 0.78)));
      let out = '';
      for (let i = 0; i < len; i += 1) {
        out +=
          i < (tick / totalTicks) * len
            ? revealed[i]
            : SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
      }
      setDisplay(out);
    }, 42);
    return () => clearInterval(timer);
  }, [state, revealed]);

  const triggerReveal = event => {
    if (lockedRef.current || state !== 'masked') {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    lockedRef.current = true;
    setState('decrypting');
  };

  return (
    <span
      role="button"
      tabIndex={state === 'revealed' ? -1 : 0}
      className={`inline-decrypt${state === 'revealed' ? ' is-revealed' : ''}`}
      onClick={triggerReveal}
      onMouseEnter={triggerReveal}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          triggerReveal(event);
        }
      }}
      title={state === 'revealed' ? 'Фрагмент памяти восстановлен' : 'Нажмите или наведите для расшифровки'}
    >
      {display}
    </span>
  );
}
