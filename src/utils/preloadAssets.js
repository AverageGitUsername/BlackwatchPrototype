import { WEB_NODES } from '../data/webData.js';
import { audioEngine } from './audioEngine.js';

const retainedImages = [];
let preloadPromise = null;

function warmImage(url) {
  return new Promise(resolve => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(resolve);
      } else {
        resolve();
      }
    };
    img.onerror = resolve;
    img.src = url;
    retainedImages.push(img);
  });
}

export function preloadAllAssets() {
  if (preloadPromise) return preloadPromise;

  const uniqueImages = Array.from(
    new Set(WEB_NODES.map(n => n.image).filter(Boolean))
  );

  preloadPromise = Promise.all([
    ...uniqueImages.map(warmImage),
    audioEngine.prefetchRawSamples()
  ]);

  return preloadPromise;
}
