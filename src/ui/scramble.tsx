import { useEffect, useRef, useState } from 'react';

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=/<>_[]{}';
const CJK = '算龛观展思臂核光空机码阵像流汇种工坊';

export function useScramble(text: string, reduced: boolean, duration = 320): string {
  const [out, setOut] = useState(text);
  const raf = useRef(0);
  useEffect(() => {
    if (reduced) return setOut(text);
    const chars = [...text];
    const start = performance.now();
    const frame = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const settled = Math.floor(p * chars.length);
      let s = '';
      for (let i = 0; i < chars.length; i += 1) {
        const ch = chars[i];
        if (i < settled || ch === ' ' || ch === '·') s += ch;
        else {
          const pool = /[\u3400-\u9fff]/.test(ch) ? CJK : GLYPHS;
          s += pool[Math.floor(Math.random() * pool.length)];
        }
      }
      setOut(s);
      if (p < 1) raf.current = requestAnimationFrame(frame);
      else setOut(text);
    };
    raf.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf.current);
  }, [text, reduced, duration]);
  return out;
}

export function Scramble({ text, reduced, duration }: { text: string; reduced: boolean; duration?: number }) {
  return <>{useScramble(text, reduced, duration)}</>;
}
