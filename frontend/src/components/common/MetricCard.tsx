import { useEffect, useRef } from 'react';
import type { LucideIcon } from 'lucide-react';

interface MetricCardProps {
  label: string;
  value: number;
  icon: LucideIcon;
  color?: 'blue' | 'emerald' | 'amber' | 'purple' | 'rose';
  suffix?: string;
}

const colorMap = {
  blue: { gradient: 'from-blue-500/20 to-blue-600/5', icon: 'text-blue-400', border: 'border-blue-500/20' },
  emerald: { gradient: 'from-emerald-500/20 to-emerald-600/5', icon: 'text-emerald-400', border: 'border-emerald-500/20' },
  amber: { gradient: 'from-amber-500/20 to-amber-600/5', icon: 'text-amber-400', border: 'border-amber-500/20' },
  purple: { gradient: 'from-purple-500/20 to-purple-600/5', icon: 'text-purple-400', border: 'border-purple-500/20' },
  rose: { gradient: 'from-rose-500/20 to-rose-600/5', icon: 'text-rose-400', border: 'border-rose-500/20' },
};

export default function MetricCard({ label, value, icon: Icon, color = 'blue', suffix }: MetricCardProps) {
  const countRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = countRef.current;
    if (!el) return;

    let start = 0;
    const end = value;
    const duration = 1000;
    const startTime = performance.now();

    function animate(currentTime: number) {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
      const current = Math.floor(start + (end - start) * eased);
      el!.textContent = current.toLocaleString();
      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    }

    requestAnimationFrame(animate);
  }, [value]);

  const colors = colorMap[color];

  return (
    <div className={`glass-card p-6 bg-gradient-to-br ${colors.gradient} border ${colors.border}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-white/40 font-medium">{label}</p>
          <div className="mt-2 flex items-baseline gap-1">
            <span ref={countRef} className="text-3xl font-bold text-white font-mono">0</span>
            {suffix && <span className="text-sm text-white/40">{suffix}</span>}
          </div>
        </div>
        <div className={`p-3 rounded-xl bg-white/[0.05] ${colors.icon}`}>
          <Icon size={22} />
        </div>
      </div>
    </div>
  );
}
