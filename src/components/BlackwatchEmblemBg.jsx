import { useEffect, useId, useRef } from 'react';
import { WORLD_W } from '../data/webData.js';

const CX = 320;
const CY = 250;

// Build 10 faceted triangles for the 5-pointed military star (matching LOGO.png bevels)
function buildStarFacets() {
  const outerR = 132;
  const innerR = 50;
  const facets = [];
  for (let i = 0; i < 5; i += 1) {
    const aTip = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const aLeft = aTip - Math.PI / 5;
    const aRight = aTip + Math.PI / 5;

    const tip = `${(CX + Math.cos(aTip) * outerR).toFixed(1)},${(CY + Math.sin(aTip) * outerR).toFixed(1)}`;
    const left = `${(CX + Math.cos(aLeft) * innerR).toFixed(1)},${(CY + Math.sin(aLeft) * innerR).toFixed(1)}`;
    const right = `${(CX + Math.cos(aRight) * innerR).toFixed(1)},${(CY + Math.sin(aRight) * innerR).toFixed(1)}`;
    const center = `${CX},${CY}`;

    facets.push({ points: `${center} ${tip} ${left}`, lit: true, key: `l-${i}` });
    facets.push({ points: `${center} ${tip} ${right}`, lit: false, key: `r-${i}` });
  }
  return facets;
}

const STAR_FACETS = buildStarFacets();

function BlackwatchLogoSvg({ layerClass }) {
  const uid = useId().replace(/:/g, '');
  const topArcId = `bw-top-arc-${uid}`;
  const botArcId = `bw-bot-arc-${uid}`;

  // Wing silhouette (exact 4-feather stepped geometry from LOGO.png, mirrored left/right)
  const leftWing =
    'M 248,224 L 34,174 L 34,228 L 76,256 L 94,256 L 106,294 L 138,294 L 154,324 L 188,324 L 222,292 L 248,274 Z';
  const rightWing =
    'M 392,224 L 606,174 L 606,228 L 564,256 L 546,256 L 534,294 L 502,294 L 486,324 L 452,324 L 418,292 L 392,274 Z';

  // Inner dark crimson wing feather bands
  const leftFeathers = [
    'M 238,228 L 50,192 L 50,218 L 194,244 Z',
    'M 222,248 L 88,242 L 116,280 L 204,264 Z',
    'M 214,270 L 146,284 L 164,310 L 208,286 Z'
  ];
  const rightFeathers = [
    'M 402,228 L 590,192 L 590,218 L 446,244 Z',
    'M 418,248 L 552,242 L 524,280 L 436,264 Z',
    'M 426,270 L 494,284 L 476,310 L 432,286 Z'
  ];

  return (
    <svg
      className={`bw-logo-svg ${layerClass}`}
      viewBox="0 0 640 500"
      aria-hidden="true"
    >
      <defs>
        {/* Top clockwise arc centered inside annular ring (R=163) */}
        <path id={topArcId} d="M 157,250 A 163,163 0 1,1 483,250" />
        {/* Bottom concentric counter-clockwise arc (R=163, 512px arc length) */}
        <path id={botArcId} d="M 157,250 A 163,163 0 0,0 483,250" />
      </defs>

      {/* Outer & inner badge circles */}
      <circle
        cx={CX}
        cy={CY}
        r="192"
        className="bw-badge-outer"
      />
      <circle
        cx={CX}
        cy={CY}
        r="134"
        className="bw-badge-inner"
      />

      {/* Curved Top Text: BLACKWATCH */}
      <text className="bw-arc-text bw-arc-top" dominantBaseline="central">
        <textPath href={`#${topArcId}`} startOffset="50%" textAnchor="middle">
          BLACKWATCH
        </textPath>
      </text>

      {/* Curved Bottom Text: BIOLOGICAL WARFARE COMMAND */}
      <text className="bw-arc-text bw-arc-bot" dominantBaseline="central">
        <textPath href={`#${botArcId}`} startOffset="50%" textAnchor="middle">
          BIOLOGICAL WARFARE COMMAND
        </textPath>
      </text>

      {/* Symmetrical Stepped Wings */}
      <path d={leftWing} className="bw-wing-frame" />
      <path d={rightWing} className="bw-wing-frame" />

      {leftFeathers.map((d, i) => (
        <path key={`lf-${i}`} d={d} className="bw-wing-feather" />
      ))}
      {rightFeathers.map((d, i) => (
        <path key={`rf-${i}`} d={d} className="bw-wing-feather" />
      ))}

      {/* Central Faceted 5-Pointed Military Star */}
      <g className="bw-star-group">
        {STAR_FACETS.map(f => (
          <polygon
            key={f.key}
            points={f.points}
            className={f.lit ? 'bw-star-lit' : 'bw-star-dark'}
          />
        ))}
      </g>
    </svg>
  );
}

export default function BlackwatchEmblemBg({ cameraRef }) {
  const anchorRef = useRef(null);

  useEffect(() => {
    let rafId = 0;
    const WORLD_CX = WORLD_W * 0.5; // 1300
    const WORLD_ANCHOR_Y = 580; // Slightly above node-00 (780)
    const WORLD_CENTER_Y = 780;
    const PARALLAX = 0.45;

    const tick = () => {
      const el = anchorRef.current;
      const snap = cameraRef.current;
      if (el && snap) {
        const mobileFit = snap.vw < 640 ? Math.max(0.56, snap.vw / 560) : 1;
        const px = (WORLD_CX - snap.x) * PARALLAX * snap.zoom;
        const py =
          (WORLD_ANCHOR_Y - WORLD_CENTER_Y) * snap.zoom +
          (WORLD_CENTER_Y - snap.y) * PARALLAX * snap.zoom;
        const scale = (0.48 + snap.zoom * 0.44) * mobileFit;
        el.style.transform = `translate3d(calc(-50% + ${px.toFixed(1)}px), calc(-50% + ${py.toFixed(1)}px), 0) scale(${scale.toFixed(3)})`;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [cameraRef]);

  return (
    <div className="bw-holo-stage" aria-hidden="true">
      <div className="bw-holo-anchor" ref={anchorRef}>
        <div className="bw-holo-spinner">
          <div className="bw-holo-layer is-back">
            <BlackwatchLogoSvg layerClass="is-back" />
          </div>
          <div className="bw-holo-layer is-mid-back">
            <BlackwatchLogoSvg layerClass="is-mid" />
          </div>
          <div className="bw-holo-layer is-mid-front">
            <BlackwatchLogoSvg layerClass="is-mid" />
          </div>
          <div className="bw-holo-layer is-front">
            <BlackwatchLogoSvg layerClass="is-front" />
          </div>
        </div>
      </div>
    </div>
  );
}
