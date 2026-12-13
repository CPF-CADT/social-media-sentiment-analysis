import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  PauseCircle,
  XCircle,
} from 'lucide-react';
import { RUN_STATUS_META, type RunStatus } from '../api';

type StatusPillProps = {
  status: RunStatus;
  compact?: boolean;
};

export function StatusPill({ status, compact = false }: StatusPillProps) {
  const meta = RUN_STATUS_META[status] ?? {
    label: status,
    tone: 'muted' as const,
    isActive: false,
    isTerminal: true,
  };

  const toneClasses: Record<typeof meta.tone, string> = {
    success: 'text-[#146c4b] bg-[#3dbb87]/12 border-[#3dbb87]/25',
    active: 'text-[#146c4b] bg-[#1f9d74]/10 border-[#1f9d74]/25',
    warning: 'text-[#9c4c11] bg-[#e8893a]/12 border-[#e8893a]/30',
    danger: 'text-[#9c2b1e] bg-[#e8893a]/16 border-[#9c2b1e]/25',
    muted: 'text-[#51605b] bg-[#f4f8f5] border-[#e8eeeb]',
  };

  const renderIcon = () => {
    const cls = `${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} shrink-0`;
    switch (status) {
      case 'completed':
        return <CheckCircle2 className={cls} aria-hidden="true" />;
      case 'completed_with_warnings':
        return <AlertTriangle className={cls} aria-hidden="true" />;
      case 'paused_quota':
        return <PauseCircle className={cls} aria-hidden="true" />;
      case 'failed':
        return <XCircle className={cls} aria-hidden="true" />;
      case 'cancelled':
        return <Ban className={cls} aria-hidden="true" />;
      case 'queued':
        return <Clock className={cls} aria-hidden="true" />;
      default:
        return <Loader2 className={`${cls} animate-spin`} aria-hidden="true" />;
    }
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border font-medium whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[12px]' : 'px-2.5 py-1 text-[12.5px]'
      } ${toneClasses[meta.tone]}`}
    >
      {renderIcon()}
      <span>{meta.label}</span>
    </span>
  );
}
