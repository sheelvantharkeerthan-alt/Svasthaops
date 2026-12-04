interface StageTagProps {
  stage: 'none' | 'staging' | 'production' | 'archived' | string;
}

const stageConfig: Record<string, { color: string; bg: string }> = {
  none: { color: 'text-slate-400', bg: 'bg-slate-500/10' },
  staging: { color: 'text-amber-300', bg: 'bg-amber-500/10' },
  production: { color: 'text-emerald-300', bg: 'bg-emerald-500/10' },
  archived: { color: 'text-slate-400', bg: 'bg-slate-500/10' },
};

export default function StageTag({ stage }: StageTagProps) {
  const config = stageConfig[stage] || stageConfig.none;

  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium ${config.color} ${config.bg}`}>
      {stage === 'none' ? 'None' : stage.charAt(0).toUpperCase() + stage.slice(1)}
    </span>
  );
}
