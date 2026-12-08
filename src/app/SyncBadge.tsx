import { Cloud, CloudCheck, CloudOff, RefreshCw, Info } from 'lucide-react';
import type { SyncInfo } from '../data/store';
import { cn } from '../lib/cn';

export function syncLabel(s: SyncInfo): { text: string; tone: 'ok' | 'busy' | 'warn' | 'error' } {
  switch (s.state) {
    case 'synced':
      return { text: 'Synchronisiert', tone: 'ok' };
    case 'syncing':
      return { text: `Synchronisiere … (${s.pending})`, tone: 'busy' };
    case 'connecting':
      return { text: 'Verbinde …', tone: 'busy' };
    case 'offline':
      return { text: s.pending ? `Offline · ${s.pending} ausstehend` : 'Offline · lokal gespeichert', tone: 'warn' };
    case 'quota':
      return { text: 'Tageslimit erreicht', tone: 'warn' };
    case 'error':
      return { text: 'Sync-Problem', tone: 'error' };
  }
}

export function SyncBadge({ sync, compact }: { sync: SyncInfo; compact?: boolean }) {
  const { text, tone } = syncLabel(sync);
  const Icon = tone === 'ok' ? CloudCheck : tone === 'busy' ? RefreshCw : sync.state === 'offline' ? CloudOff : tone === 'error' ? Info : Cloud;
  return (
    <span
      title={sync.message ?? text}
      role="status"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full text-[12px] font-medium',
        compact ? 'px-2 py-1' : 'px-2.5 py-1',
        tone === 'ok' && 'text-success',
        tone === 'busy' && 'text-muted',
        tone === 'warn' && 'bg-warn-soft text-warn',
        tone === 'error' && 'bg-danger-soft text-danger',
      )}
    >
      <Icon className={cn('size-3.5', tone === 'busy' && 'animate-spin [animation-duration:2s]')} />
      <span className={cn(compact && tone === 'ok' && 'sr-only')}>{text}</span>
    </span>
  );
}
