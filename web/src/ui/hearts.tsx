import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { fa } from '../lib/fa.ts';
import { heartsToday, sendHeart, useNest } from '../lib/store.ts';
import { Avatar } from './components.tsx';
import { E3D } from './e3d.tsx';
import { HeartGlyph } from './icons.tsx';

/** Sends one heart per tap and lets a few small ones float up from where it was tapped. */
function useHeartTap() {
  const [floaters, setFloaters] = useState<{ id: number; x: number; r: number }[]>([]);
  const [beat, setBeat] = useState(0);
  const next = useRef(0);
  const tap = () => {
    sendHeart();
    setBeat((b) => b + 1);
    const batch = Array.from({ length: 3 }, () => ({ id: next.current++, x: Math.random() * 100 - 50, r: Math.random() * 40 - 20 }));
    setFloaters((f) => [...f.slice(-18), ...batch]);
    setTimeout(() => setFloaters((f) => f.filter((x) => !batch.includes(x))), 1300);
  };
  const layer = floaters.map((f) => (
    <span key={f.id} className="floater" style={{ '--x': `${f.x}px`, '--r': `${f.r}deg` } as CSSProperties}>
      <E3D name="red-heart" size={26} />
    </span>
  ));
  return { tap, beat, layer };
}

/** The round heart button. */
export function HeartButton({ size = 76 }: { size?: number }) {
  const { tap, beat, layer } = useHeartTap();
  return (
    <div className="heart-wrap" style={{ width: size, height: size }}>
      <button key={beat} className="heart-btn" onClick={tap} aria-label="فرستادن قلب">
        <HeartGlyph size={size * 0.44} />
      </button>
      {layer}
    </div>
  );
}

/** The home screen's heart tile: the whole tile sends a heart and shows today's counts. */
export function HeartTile() {
  const { tap, beat, layer } = useHeartTap();
  return (
    <div className="heart-tile-wrap">
      <button className="qa-tile heart-tile" onClick={tap} aria-label="فرستادن قلب">
        <E3D key={beat} name="red-heart" size={46} className="heart-tile-art" />
        <b>قلب بفرست</b>
        <HeartCounts compact />
      </button>
      {layer}
    </div>
  );
}

export function HeartCounts({ compact }: { compact?: boolean }) {
  const s = useNest();
  const counts = heartsToday(s);
  const me = s.session!.me;
  const partner = s.session!.partner;
  if (compact)
    return (
      <span className="heart-counts compact">
        تو <b>{fa(counts[me.id] ?? 0)}</b>
        {partner && (
          <>
            {' · '}
            {partner.name} <b>{fa(counts[partner.id] ?? 0)}</b>
          </>
        )}
      </span>
    );
  return (
    <div className="heart-counts">
      <span>
        تو فرستادی <b>{fa(counts[me.id] ?? 0)}</b>
      </span>
      {partner && (
        <span>
          {partner.name} فرستاده <b>{fa(counts[partner.id] ?? 0)}</b>
        </span>
      )}
    </div>
  );
}

/** Full-screen moment when the partner's heart arrives live. */
export function HeartRain() {
  const s = useNest();
  const [show, setShow] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setShow(true);
    const t = setTimeout(() => setShow(false), 2400);
    return () => clearTimeout(t);
  }, [s.heartPulse]);

  if (!show || !s.session?.partner) return null;
  const drops = Array.from({ length: 16 }, (_, i) => i);
  return createPortal(
    <div className="heart-rain" key={s.heartPulse} onClick={() => setShow(false)}>
      {drops.map((i) => (
        <span
          key={i}
          style={{ '--x': `${(i * 37) % 100}%`, '--y': `${10 + ((i * 53) % 75)}%`, '--d': `${(i % 5) * 0.12}s`, '--s': `${0.7 + ((i * 13) % 7) / 10}`} as CSSProperties}
        >
          <E3D name={i % 3 ? 'red-heart' : 'sparkling-heart'} size={36} />
        </span>
      ))}
      <div className="heart-rain-card">
        <Avatar emoji={s.session.partner.avatar} photo={s.session.partner.photo} size={64} />
        <div className="big">
          <E3D name="sparkling-heart" size={64} />
        </div>
        <b>{s.session.partner.name} برات قلب فرستاد</b>
        <span className="muted small">امروز {fa(heartsToday(s)[s.session.partner.id] ?? 0)} تا</span>
      </div>
    </div>,
    document.body,
  );
}
