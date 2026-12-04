import { useEffect, useRef } from 'react';
import { cx } from '../ui';
import { useVoice, type CallStatus } from './VoiceProvider';

/** 0..1 loudness from an analyser, or a soft synthetic pulse when there is none. */
function level(a: AnalyserNode | undefined, buf: Uint8Array<ArrayBuffer>, t: number, idle: number) {
  if (!a) return idle * (0.5 + 0.5 * Math.sin(t / 700));
  a.getByteFrequencyData(buf);
  let sum = 0; for (let i = 2; i < buf.length * 0.6; i++) sum += buf[i];
  return Math.min(1, sum / (buf.length * 0.58 * 150));
}

/**
 * Live waveform: bars from the mic while you talk and from Banana's voice while it answers,
 * a lazy idle ripple otherwise. Also drives --lvl on its parent so the orb swells with the voice.
 */
export function Waveform({ bars = 38, className = '', color = 'var(--color-banana)', height = 56 }: { bars?: number; className?: string; color?: string; height?: number }) {
  const { levels, status } = useVoice();
  const ref = useRef<HTMLCanvasElement>(null);
  const st = useRef<CallStatus>(status); st.current = status;
  useEffect(() => {
    const cv = ref.current!; const g = cv.getContext('2d')!;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = bars * 8, h = height; cv.width = w * dpr; cv.height = h * dpr; g.scale(dpr, dpr);
    const buf = new Uint8Array(new ArrayBuffer(64));
    const hist = new Array(bars).fill(0.08);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0, last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < 33) return; last = t; // ~30fps is plenty
      const s = st.current;
      const src = s === 'speaking' ? levels.current?.agent : s === 'listening' ? levels.current?.mic : undefined;
      const idle = s === 'thinking' ? 0.35 : s === 'connecting' ? 0.25 : 0.12;
      const l = still ? 0.15 : level(src, buf, t, idle);
      hist.shift(); hist.push(Math.max(0.06, l));
      cv.parentElement?.style.setProperty('--lvl', l.toFixed(3));
      g.clearRect(0, 0, w, h);
      g.fillStyle = color.startsWith('var(') ? getComputedStyle(cv).getPropertyValue(color.slice(4, -1)) || '#FFD43B' : color;
      for (let i = 0; i < bars; i++) {
        // Newest sample in the middle, older ones rippling out to both sides.
        const d = Math.round(Math.abs(i - (bars - 1) / 2)), k = hist[bars - 1 - d] ?? 0.06;
        const wobble = s === 'thinking' ? 0.5 + 0.5 * Math.sin(t / 180 + i / 2) : 1;
        const bh = Math.max(4, k * wobble * h);
        g.globalAlpha = 0.45 + 0.55 * Math.min(1, bh / h);
        const x = i * 8, y = (h - bh) / 2;
        g.beginPath(); g.roundRect(x, y, 4, bh, 2); g.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [bars, color, height, levels]);
  return <canvas ref={ref} aria-hidden className={cx('block', className)} style={{ width: bars * 8, height }} />;
}

/** The banana sphere. Breathes at rest, swells with --lvl during a call. */
export function OrbBall({ size = 168, live = false, className = '' }: { size?: number; live?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cx('orb block rounded-full', !live && 'animate-breathe', className)}
      style={{ width: size, height: size, transform: live ? 'scale(calc(1 + var(--lvl, 0) * 0.14))' : undefined, transition: 'transform 120ms linear' }} />
  );
}

/** Static seven-bar glyph used on idle orbs and the tab bar. */
export const BarsGlyph = ({ className = '', size = 1 }: { className?: string; size?: number }) => (
  <svg width={78 * size} height={44 * size} viewBox="0 0 78 44" fill="currentColor" aria-hidden className={className}>
    {[[0, 16, 12], [12, 8, 28], [24, 0, 44], [36, 10, 24], [48, 4, 36], [60, 12, 20], [72, 18, 8]].map(([x, y, h]) => <rect key={x} x={x} y={y} width="6" height={h} rx="3" />)}
  </svg>
);
