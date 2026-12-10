import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { fa } from '../lib/fa.ts';
import { heartsToday, sendHeart, useNest } from '../lib/store.ts';

const HEART = 'M12 21s-8.2-5-10.1-10C.6 7.4 2.9 3.6 6.7 3.6c2.2 0 3.9 1.2 5.3 3.2 1.4-2 3.1-3.2 5.3-3.2 3.8 0 6.1 3.8 4.8 7.4C20.2 16 12 21 12 21z';

/** The big heart. Every tap sends one heart and lets a few small ones float up. */
export function HeartButton({ size = 150 }: { size?: number }) {
  const [floaters, setFloaters] = useState<{ id: number; x: number; r: number }[]>([]);
  const [beat, setBeat] = useState(0);
  const next = useRef(0);

  const tap = () => {
    sendHeart();
    setBeat((b) => b + 1);
    const batch = Array.from({ length: 3 }, () => ({ id: next.current++, x: Math.random() * 120 - 60, r: Math.random() * 40 - 20 }));
    setFloaters((f) => [...f.slice(-18), ...batch]);
    setTimeout(() => setFloaters((f) => f.filter((x) => !batch.includes(x))), 1300);
  };

  return (
    <div className="heart-wrap" style={{ width: size, height: size }}>
      <button key={beat} className="heart-btn" onClick={tap} aria-label="فرستادن قلب">
        <svg viewBox="0 0 24 24" width={size * 0.62} height={size * 0.62}>
          <defs>
            <linearGradient id="hg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ff8da1" />
              <stop offset="1" stopColor="#e23e62" />
            </linearGradient>
          </defs>
          <path d={HEART} fill="url(#hg)" />
          <path d="M7 7.2c-1.3.2-2.2 1.3-2.3 2.6" stroke="#fff" strokeOpacity=".55" strokeWidth="1.3" strokeLinecap="round" fill="none" />
        </svg>
      </button>
      {floaters.map((f) => (
        <span key={f.id} className="floater" style={{ '--x': `${f.x}px`, '--r': `${f.r}deg` } as CSSProperties}>
          ❤️
        </span>
      ))}
    </div>
  );
}

export function HeartCounts() {
  const s = useNest();
  const counts = heartsToday(s);
  const me = s.session!.me;
  const partner = s.session!.partner;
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

/** Full-screen celebration when the partner's heart arrives live. */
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
        <span key={i} style={{ '--x': `${(i * 37) % 100}%`, '--y': `${10 + ((i * 53) % 75)}%`, '--d': `${(i % 5) * 0.12}s`, '--s': `${0.7 + ((i * 13) % 7) / 10}` } as CSSProperties}>
          ❤️
        </span>
      ))}
      <div className="heart-rain-card">
        <div className="big">💖</div>
        <b>{s.session.partner.name} برات قلب فرستاد</b>
        <span className="muted small">امروز {fa(heartsToday(s)[s.session.partner.id] ?? 0)} تا</span>
      </div>
    </div>,
    document.body,
  );
}
