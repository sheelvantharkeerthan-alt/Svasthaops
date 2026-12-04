import React, { useRef, useState, ReactNode } from 'react';
import { motion, useMotionValue, useSpring, useReducedMotion } from 'framer-motion';
import { useCountUp } from '../../hooks/useCountUp';
import './stat-card.css';

export interface DeltaInfo {
  direction: 'up' | 'down' | 'flat';
  text: string;
}

export interface StatCardProps {
  label: string;
  value: number;
  unit?: string;
  accent?: string;
  icon?: ReactNode;
  delta?: DeltaInfo;
  foot?: ReactNode;
  back?: string;
  feature?: boolean;
  decimals?: number;
}

export function StatCard({
  label,
  value,
  unit = '',
  accent = '#d9a857',
  icon,
  delta,
  foot,
  back,
  feature = false,
  decimals,
}: StatCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();
  const [flipped, setFlipped] = useState(false);
  const [hovering, setHovering] = useState(false);
  const countDisplay = useCountUp(value, { decimals });

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const shineX = useMotionValue(50);
  const shineY = useMotionValue(0);

  const rotateX = useSpring(rawRotateX, { stiffness: 220, damping: 22, mass: 0.6 });
  const rotateY = useSpring(rawRotateY, { stiffness: 220, damping: 22, mass: 0.6 });
  const lift = useSpring(0, { stiffness: 260, damping: 24 });

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (prefersReduced || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    rawRotateX.set((0.5 - py) * 14);
    rawRotateY.set((px - 0.5) * 16);
    shineX.set(px * 100);
    shineY.set(py * 100);
  }

  function handlePointerEnter() {
    setHovering(true);
    lift.set(-7);
  }

  function handlePointerLeave() {
    setHovering(false);
    rawRotateX.set(0);
    rawRotateY.set(0);
    lift.set(0);
  }

  return (
    <motion.div
      ref={ref}
      className={`sos-card${feature ? ' sos-card--feature' : ''}`}
      style={{
        // @ts-ignore
        '--accent': accent,
        rotateX: prefersReduced ? 0 : rotateX,
        rotateY: prefersReduced ? 0 : rotateY,
        y: prefersReduced ? 0 : lift,
        transformPerspective: 1000,
      }}
      whileTap={prefersReduced ? undefined : { scale: 0.98 }}
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onClick={() => back && setFlipped((f) => !f)}
      role={back ? 'button' : undefined}
      tabIndex={back ? 0 : undefined}
      onKeyDown={(e) => {
        if (back && (e.key === 'Enter' || e.key === ' ')) setFlipped((f) => !f);
      }}
      aria-pressed={back ? flipped : undefined}
    >
      <div className={`sos-card-glow${hovering ? ' is-visible' : ''}`} />

      <motion.div
        className="sos-card-face sos-card-face--front"
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ type: 'spring', stiffness: 200, damping: 22 }}
      >
        <div
          className="sos-card-shine"
          style={{
            opacity: hovering ? 1 : 0,
            background: `radial-gradient(220px circle at ${shineX.get()}% ${shineY.get()}%, rgba(255,255,255,0.09), transparent 60%)`,
          }}
        />
        <div className="sos-card-top">
          <div className="sos-card-label">{label}</div>
          {icon && (
            <div className="sos-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                {icon}
              </svg>
            </div>
          )}
        </div>

        <div className="sos-metric">
          <span>{countDisplay}</span>
          {unit && <span className="sos-unit">{unit}</span>}
        </div>

        {(delta || foot) && (
          <div className="sos-card-foot">
            {delta && (
              <span className={`sos-delta sos-delta--${delta.direction}`}>
                {delta.direction !== 'flat' && (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    {delta.direction === 'up' ? (
                      <path d="M12 19V5M5 12l7-7 7 7" />
                    ) : (
                      <path d="M12 5v14M5 12l7 7 7-7" />
                    )}
                  </svg>
                )}
                {delta.text}
              </span>
            )}
            {foot}
          </div>
        )}

        {back && <div className="sos-hint">click for detail →</div>}
      </motion.div>

      {back && (
        <motion.div
          className="sos-card-face sos-card-face--back"
          animate={{ rotateY: flipped ? 360 : 180 }}
          transition={{ type: 'spring', stiffness: 200, damping: 22 }}
        >
          <p className="sos-back-text">{back}</p>
        </motion.div>
      )}
    </motion.div>
  );
}
