import { CircleCheck, Flame, ListTodo, Percent } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader } from '../../app/Shell';
import { useData } from '../../data/store';
import { addDays, addMonths, monthName, startOfMonth, startOfWeek, toISODate, todayISO } from '../../domain/dates';
import { isDone, isOpen, isOverdue } from '../../domain/tasks';
import { CategoryIcon, catColor } from '../../ui/icons';
import { Card, Segmented } from '../../ui/primitives';
import { formatHours, summarize, weekId, weekLabel } from '../../domain/shifts';

interface Point {
  label: string;
  full: string;
  value: number;
}

export function StatsPage() {
  const { tasks, categories, shiftWeeks } = useData();
  const [range, setRange] = useState<'weeks' | 'months'>('weeks');
  const today = todayISO();

  const s = useMemo(() => {
    const open = tasks.filter(isOpen);
    const done = tasks.filter(isDone);
    const overdue = tasks.filter((t) => isOverdue(t, today));
    const doneDates = done.filter((t) => t.completedAt).map((t) => toISODate(new Date(t.completedAt!)));

    // Erledigt pro Woche (letzte 12 Wochen)
    const thisMonday = startOfWeek(today);
    const weeks: Point[] = Array.from({ length: 12 }, (_, i) => {
      const start = addDays(thisMonday, -7 * (11 - i));
      const end = addDays(start, 6);
      const [, m, d] = start.split('-').map(Number);
      return {
        label: `${d}.${m}.`,
        full: `Woche ab ${d}.${m}.`,
        value: doneDates.filter((x) => x >= start && x <= end).length,
      };
    });

    // Erledigt pro Monat (letzte 12 Monate)
    const thisMonth = startOfMonth(today);
    const months: Point[] = Array.from({ length: 12 }, (_, i) => {
      const start = addMonths(thisMonth, -(11 - i));
      const key = start.slice(0, 7);
      const [y, m] = start.split('-').map(Number);
      return { label: monthName(m).slice(0, 3), full: `${monthName(m)} ${y}`, value: doneDates.filter((x) => x.startsWith(key)).length };
    });

    // Erledigungsquote: Aufgaben mit Fälligkeit in den letzten 30 Tagen, die erledigt wurden
    const from = addDays(today, -30);
    const dueRecent = tasks.filter((t) => !t.deletedAt && t.dueDate && t.dueDate >= from && t.dueDate < today);
    const rate = dueRecent.length ? dueRecent.filter((t) => t.status === 'done').length / dueRecent.length : null;
    const onTime = done.filter((t) => t.dueDate && t.completedAt && toISODate(new Date(t.completedAt)) <= t.dueDate).length;
    const withDue = done.filter((t) => t.dueDate).length;

    // Serie: Tage in Folge mit mindestens einer erledigten Aufgabe
    const daySet = new Set(doneDates);
    let streak = 0;
    for (let d = daySet.has(today) ? today : addDays(today, -1); daySet.has(d); d = addDays(d, -1)) streak++;

    const byCategory = categories
      .map((c) => ({
        c,
        open: open.filter((t) => t.categoryId === c.id).length,
        done: done.filter((t) => t.categoryId === c.id).length,
      }))
      .filter((x) => x.open + x.done > 0)
      .sort((a, b) => b.open + b.done - (a.open + a.done));

    return {
      open: open.length,
      done: done.length,
      overdue: overdue.length,
      weeks,
      months,
      rate,
      onTimeRate: withDue ? onTime / withDue : null,
      streak,
      byCategory,
      thisWeek: weeks[11].value,
      thisMonth: months[11].value,
    };
  }, [tasks, categories, today]);

  const series = range === 'weeks' ? s.weeks : s.months;

  // Arbeitsstunden laut Dienstplan: letzte 9 Wochen + kommende Woche
  const work = useMemo(() => {
    const byId = new Map(shiftWeeks.map((w) => [w.id, w]));
    const thisMonday = startOfWeek(today);
    const points = Array.from({ length: 10 }, (_, i) => {
      const monday = addDays(thisMonday, -7 * (8 - i));
      const w = byId.get(weekId(monday));
      const sum = w ? summarize(w) : null;
      return { label: weekLabel(monday).replace('KW ', ''), full: `${weekLabel(monday)}${i === 8 ? ' (aktuell)' : i === 9 ? ' (kommend)' : ''}`, value: sum ? Math.round((sum.minutes / 60) * 10) / 10 : 0, days: sum?.workDays ?? 0, has: !!w };
    });
    const withData = points.slice(0, 9).filter((p) => p.has);
    const avg = withData.length ? withData.reduce((n, p) => n + p.value, 0) / withData.length : null;
    return { points, avg, any: points.some((p) => p.has) };
  }, [shiftWeeks, today]);
  const max = Math.max(1, ...s.byCategory.map((x) => x.open + x.done));

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Statistik" subtitle="Dein Fortschritt auf Basis deiner Aufgaben" />
      <div className="space-y-5 px-4 md:px-8">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile icon={<CircleCheck className="size-4" />} label="Erledigt" value={s.done} hint={`${s.thisWeek} diese Woche`} />
          <Tile icon={<ListTodo className="size-4" />} label="Offen" value={s.open} />
          <Tile icon={<Flame className="size-4" />} label="Überfällig" value={s.overdue} danger={s.overdue > 0} />
          <Tile
            icon={<Percent className="size-4" />}
            label="Erledigungsquote"
            value={s.rate === null ? '–' : `${Math.round(s.rate * 100)} %`}
            hint="fällig in den letzten 30 Tagen"
          />
        </div>

        <Card className="p-4 md:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Erledigte Aufgaben</h2>
              <p className="text-sm text-muted">
                {range === 'weeks' ? `pro Woche · ${s.thisWeek} in dieser Woche` : `pro Monat · ${s.thisMonth} in diesem Monat`}
              </p>
            </div>
            <Segmented
              value={range}
              onChange={setRange}
              options={[
                { value: 'weeks', label: 'Wochen' },
                { value: 'months', label: 'Monate' },
              ]}
            />
          </div>
          <div className="h-56" role="img" aria-label={`Balkendiagramm: ${series.map((p) => `${p.full}: ${p.value}`).join(', ')}`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series} margin={{ top: 8, right: 4, left: -24, bottom: 0 }} barCategoryGap="28%">
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--faint)', fontSize: 11 }} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--faint)', fontSize: 11 }} width={40} />
                <Tooltip
                  cursor={{ fill: 'var(--surface-2)' }}
                  content={({ active, payload }) =>
                    active && payload?.length ? (
                      <div className="rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-pop">
                        <p className="text-muted">{(payload[0].payload as Point).full}</p>
                        <p className="font-semibold">{payload[0].value} erledigt</p>
                      </div>
                    ) : null
                  }
                />
                <Bar dataKey="value" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {work.any && (
          <Card className="p-4 md:p-5">
            <h2 className="font-semibold">Arbeitsstunden laut Dienstplan</h2>
            <p className="mb-4 text-sm text-muted">
              pro Kalenderwoche{work.avg !== null ? ` · Ø ${formatHours(Math.round(work.avg * 60))}` : ''}
            </p>
            <div className="h-48" role="img" aria-label={`Balkendiagramm Arbeitsstunden: ${work.points.map((p) => `${p.full}: ${p.has ? p.value + ' Stunden' : 'kein Plan'}`).join(', ')}`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={work.points} margin={{ top: 8, right: 4, left: -24, bottom: 0 }} barCategoryGap="28%">
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--faint)', fontSize: 11 }} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--faint)', fontSize: 11 }} width={40} />
                  <Tooltip
                    cursor={{ fill: 'var(--surface-2)' }}
                    content={({ active, payload }) => {
                      const p = payload?.[0]?.payload as (typeof work.points)[number] | undefined;
                      return active && p ? (
                        <div className="rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-pop">
                          <p className="text-muted">{p.full}</p>
                          <p className="font-semibold">{p.has ? `${formatHours(Math.round(p.value * 60))} · ${p.days} Arbeitstage` : 'Kein Dienstplan'}</p>
                        </div>
                      ) : null;
                    }}
                  />
                  <Bar dataKey="value" fill="var(--shift-work)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        <div className="grid gap-5 md:grid-cols-2">
          <Card className="p-4 md:p-5">
            <h2 className="font-semibold">Nach Kategorie</h2>
            <p className="mb-4 text-sm text-muted">offen und erledigt</p>
            {s.byCategory.length === 0 ? (
              <p className="py-6 text-center text-sm text-faint">Noch keine Daten.</p>
            ) : (
              <ul className="space-y-3">
                {s.byCategory.map(({ c, open, done }) => (
                  <li key={c.id}>
                    <div className="mb-1 flex items-center gap-2 text-sm">
                      <span style={{ color: catColor(c.color) }}>
                        <CategoryIcon icon={c.icon} className="size-4" />
                      </span>
                      <span className="font-medium">{c.name}</span>
                      <span className="ml-auto text-muted tabular-nums">
                        {done} erledigt · {open} offen
                      </span>
                    </div>
                    <div className="flex h-2 gap-[2px] overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full rounded-l-full" style={{ width: `${(done / max) * 100}%`, background: catColor(c.color) }} title={`${done} erledigt`} />
                      <div className="h-full opacity-35" style={{ width: `${(open / max) * 100}%`, background: catColor(c.color) }} title={`${open} offen`} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="space-y-4 p-4 md:p-5">
            <h2 className="font-semibold">Gewohnheiten</h2>
            <Row label="Tage in Folge mit erledigten Aufgaben" value={`${s.streak} ${s.streak === 1 ? 'Tag' : 'Tage'}`} />
            <Row label="Pünktlich erledigt (bis zum Fälligkeitstag)" value={s.onTimeRate === null ? '–' : `${Math.round(s.onTimeRate * 100)} %`} />
            <Row label="Erledigt in diesem Monat" value={String(s.thisMonth)} />
            <Row label="Ø pro Woche (12 Wochen)" value={(s.weeks.reduce((n, w) => n + w.value, 0) / 12).toLocaleString('de-DE', { maximumFractionDigits: 1 })} />
          </Card>
        </div>
      </div>
    </div>
  );
}

function Tile({ icon, label, value, hint, danger }: { icon: ReactNode; label: string; value: number | string; hint?: string; danger?: boolean }) {
  return (
    <Card className="p-4">
      <div className={`mb-3 grid size-8 place-items-center rounded-lg ${danger ? 'bg-danger-soft text-danger' : 'bg-surface-2 text-muted'}`}>{icon}</div>
      <p className={`text-2xl font-semibold tabular-nums ${danger ? 'text-danger' : ''}`}>{value}</p>
      <p className="text-[13px] text-muted">{label}</p>
      {hint && <p className="mt-0.5 text-[12px] text-faint">{hint}</p>}
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3 text-sm last:border-0 last:pb-0">
      <span className="text-muted">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  );
}
