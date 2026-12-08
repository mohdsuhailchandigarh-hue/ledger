'use client';

import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';

// Module-level store: persists across modal open/close and SPA routes in the current app session,
// and resets automatically when the user closes and reopens the app.
const animatedSessionValues = new Map<string, number>();

type Props = {
  value: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  className?: string;
  style?: React.CSSProperties;
  formatFn?: (val: number) => string;
  sessionKey?: string;
};

export default function AnimatedCounter({
  value,
  duration = 1.3,
  prefix = '',
  suffix = '',
  decimals = 0,
  className,
  style,
  formatFn,
  sessionKey,
}: Props) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const target = Number(value) || 0;

    const updateText = (current: number) => {
      if (!el) return;
      const rounded = decimals > 0 ? current : Math.round(current);
      if (formatFn) {
        el.textContent = `${prefix}${formatFn(rounded)}${suffix}`;
      } else {
        el.textContent = `${prefix}${rounded.toFixed(decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${suffix}`;
      }
    };

    if (sessionKey && animatedSessionValues.has(sessionKey)) {
      const prevVal = animatedSessionValues.get(sessionKey)!;
      if (prevVal === target) {
        updateText(target);
        return;
      }
      // Smoothly animate only the delta from previous value to new value (never reset to 0)
      const obj = { val: prevVal };
      const tween = gsap.to(obj, {
        val: target,
        duration: Math.min(0.6, duration),
        ease: 'power2.out',
        onUpdate: () => updateText(obj.val),
        onComplete: () => {
          updateText(target);
          animatedSessionValues.set(sessionKey, target);
        },
      });
      return () => {
        tween.kill();
      };
    }

    const from = 0;
    const obj = { val: from };
    updateText(0);

    const tween = gsap.to(obj, {
      val: target,
      duration,
      ease: 'power2.out',
      onUpdate: () => {
        updateText(obj.val);
      },
      onComplete: () => {
        updateText(target);
        if (sessionKey) {
          animatedSessionValues.set(sessionKey, target);
        }
      },
    });

    return () => {
      tween.kill();
    };
  }, [value, duration, prefix, suffix, decimals, formatFn, sessionKey]);

  const initialVal =
    sessionKey && animatedSessionValues.has(sessionKey) ? Number(value) || 0 : 0;
  const initial = formatFn
    ? `${prefix}${formatFn(initialVal)}${suffix}`
    : `${prefix}${initialVal}${suffix}`;

  return (
    <span
      ref={ref}
      className={className}
      style={{
        userSelect: 'none',
        WebkitUserSelect: 'none',
        caretColor: 'transparent',
        cursor: 'default',
        ...style,
      }}
      suppressHydrationWarning
    >
      {initial}
    </span>
  );
}
