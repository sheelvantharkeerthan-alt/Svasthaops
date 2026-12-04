interface StatusBadgeProps {
  status: 'created' | 'running' | 'completed' | 'failed' | string;
}

const statusConfig: Record<string, { color: string; bg: string; dotColor: string }> = {
  created: { color: 'text-slate-300', bg: 'bg-slate-500/10', dotColor: 'bg-slate-400' },
  running: { color: 'text-blue-300', bg: 'bg-blue-500/10', dotColor: 'bg-blue-400' },
  completed: { color: 'text-emerald-300', bg: 'bg-emerald-500/10', dotColor: 'bg-emerald-400' },
  failed: { color: 'text-red-300', bg: 'bg-red-500/10', dotColor: 'bg-red-400' },
};

export default function StatusBadge({ status }: StatusBadgeProps) {
  const config = statusConfig[status] || statusConfig.created;

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${config.color} ${config.bg}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${config.dotColor} ${status === 'running' ? 'status-dot-running' : ''}`} />
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}
