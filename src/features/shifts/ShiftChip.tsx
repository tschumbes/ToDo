import { Briefcase, Coffee, Sparkles } from 'lucide-react';
import { useMemo } from 'react';
import { useData } from '../../data/store';
import { describeShift, endsNextDay, type ShiftDay, type ShiftKind } from '../../domain/shifts';
import { cn } from '../../lib/cn';

export const SHIFT_STYLE: Record<ShiftKind, { color: string; soft: string; Icon: typeof Briefcase }> = {
  work: { color: 'var(--shift-work)', soft: 'var(--shift-work-soft)', Icon: Briefcase },
  off: { color: 'var(--shift-off)', soft: 'var(--shift-off-soft)', Icon: Coffee },
  other: { color: 'var(--shift-other)', soft: 'var(--shift-other-soft)', Icon: Sparkles },
};

/** Datum → Dienst (für Kalender, Übersicht, Statistik) */
export function useShiftsByDate(): Map<string, ShiftDay> {
  const { shiftWeeks } = useData();
  return useMemo(() => {
    const m = new Map<string, ShiftDay>();
    for (const w of shiftWeeks) for (const [date, d] of Object.entries(w.days)) m.set(date, d);
    return m;
  }, [shiftWeeks]);
}

/** Dienst-Markierung – bewusst ohne Abhak-Kästchen, farbig hinterlegt, mit Symbol */
export function ShiftChip({ day, size = 'md', className }: { day: ShiftDay; size?: 'xs' | 'sm' | 'md'; className?: string }) {
  const st = SHIFT_STYLE[day.kind];
  const text =
    size === 'xs'
      ? day.kind === 'work'
        ? `${day.start}–${day.end}`
        : day.kind === 'off'
          ? 'Frei'
          : day.label ?? 'Dienst'
      : describeShift(day);
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 truncate rounded-md font-medium',
        size === 'xs' && 'gap-1 px-1.5 py-0.5 text-[11px]',
        size === 'sm' && 'px-2 py-1 text-[12px]',
        size === 'md' && 'px-2.5 py-1.5 text-[13px]',
        className,
      )}
      style={{ background: st.soft, color: st.color, boxShadow: `inset 3px 0 0 ${st.color}` }}
      title={describeShift(day) + (day.note ? ` · ${day.note}` : '')}
    >
      <st.Icon className={size === 'xs' ? 'size-3 shrink-0' : 'size-3.5 shrink-0'} aria-hidden />
      <span className="truncate">
        {text}
        {size !== 'xs' && endsNextDay(day) && <span className="sr-only"> bis zum Folgetag</span>}
      </span>
    </span>
  );
}
