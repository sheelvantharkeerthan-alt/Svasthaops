import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export default function EmptyState({ icon: Icon = Inbox, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-20 animate-fade-in">
      <div className="p-4 rounded-2xl bg-white/[0.03] mb-5">
        <Icon size={40} className="text-white/15" />
      </div>
      <h3 className="text-lg font-semibold text-white/50">{title}</h3>
      {description && <p className="mt-2 text-sm text-white/30 max-w-sm text-center">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
