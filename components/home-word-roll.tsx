'use client';

import { useLayoutEffect, useRef } from 'react';

// Unit-mass damped spring used by the Word Roll reference. Sample it once,
// then let the browser animate individual glyphs without a permanent frame loop.
function spring(stiffness: number, damping: number) {
  const decay = damping / 2;
  const frequency = Math.sqrt(stiffness - decay ** 2);
  return Array.from({ length: 41 }, (_, index) => {
    const t = 0.65 * index / 40;
    return index === 40 ? 1 : 1 - Math.exp(-decay * t) *
      (Math.cos(frequency * t) + decay / frequency * Math.sin(frequency * t));
  });
}

const widthSpring = spring(320, 30);
const glyphSpring = spring(420, 26);
const enter = glyphSpring.map(t => ({
  transform: 'translateY(' + (1 - t) * 105 + '%)', opacity: Math.max(0, 1 - Math.abs(1 - t) * 0.9),
}));
const leave = glyphSpring.map(t => ({
  transform: 'translateY(' + -t * 105 + '%)', opacity: Math.max(0, 1 - Math.abs(t) * 0.9),
}));

export function HomeWordRoll({ words, active }: { words: readonly string[]; active: number }) {
  const slot = useRef<HTMLSpanElement>(null);
  const previous = useRef(active);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = active;
    const el = slot.current;
    if (!el || before === active || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const oldWord = el.children[before] as HTMLElement;
    const newWord = el.children[active] as HTMLElement;
    const from = oldWord.offsetWidth;
    const to = newWord.offsetWidth;
    const effects = [
      el.animate(widthSpring.map(t => ({ width: (from + (to - from) * t) + 'px' })), 650),
      oldWord.animate([{ visibility: 'visible' }, { visibility: 'visible' }], 650 + 22 * oldWord.children.length),
    ];
    for (const [index, glyph] of Array.from(oldWord.children).entries()) {
      effects.push(glyph.animate(leave, { duration: 650, delay: 22 * index, fill: 'forwards' }));
    }
    for (const [index, glyph] of Array.from(newWord.children).entries()) {
      effects.push(glyph.animate(enter, { duration: 650, delay: 60 + 28 * index, fill: 'backwards' }));
    }
    return () => effects.forEach(effect => effect.cancel());
  }, [active]);

  return (
    <span ref={slot} className="home-roll" aria-hidden="true">
      {words.map((word, index) => (
        <span className="home-roll__word" data-current={index === active || undefined} key={word}>
          {Array.from(word).map((glyph, i) => <span key={i}>{glyph}</span>)}
        </span>
      ))}
    </span>
  );
}
