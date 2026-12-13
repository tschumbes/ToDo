import * as Dialog from '@radix-ui/react-dialog';
import { Check, X } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }>(
  function Button({ variant = 'secondary', size = 'md', className, ...props }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        {...props}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none',
          size === 'md' ? 'h-11 px-4 text-[15px]' : 'h-9 px-3 text-sm',
          variant === 'primary' && 'bg-accent text-white hover:bg-accent-hover active:scale-[0.98]',
          variant === 'secondary' && 'bg-surface-2 text-text hover:bg-surface-3',
          variant === 'ghost' && 'text-muted hover:bg-surface-2 hover:text-text',
          variant === 'danger' && 'bg-danger-soft text-danger hover:brightness-95',
          className,
        )}
      />
    );
  },
);

export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string }>(
  function IconButton({ label, className, children, ...props }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        aria-label={label}
        title={label}
        {...props}
        className={cn(
          'inline-grid size-10 shrink-0 place-items-center rounded-xl text-muted transition-colors hover:bg-surface-2 hover:text-text disabled:opacity-40',
          className,
        )}
      >
        {children}
      </button>
    );
  },
);

export function Card({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className={cn('rounded-card border border-line bg-surface shadow-card', className)}>
      {children}
    </div>
  );
}

/** Runder Haken – ein Fingertipp genügt. Große Trefferfläche (44 px) für Daumenbedienung. */
export function CheckButton({
  checked,
  onToggle,
  color,
  size = 'md',
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  color?: string;
  size?: 'sm' | 'md';
  label: string;
}) {
  const dim = size === 'md' ? 'size-[22px]' : 'size-[18px]';
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        if (!checked && navigator.vibrate) navigator.vibrate(12);
        onToggle();
      }}
      className={cn('group -m-2.5 grid shrink-0 place-items-center p-2.5', size === 'sm' && '-m-2 p-2')}
    >
      <span
        className={cn(
          dim,
          'grid place-items-center rounded-full border-2 transition-all duration-200',
          checked ? 'anim-check border-transparent text-white' : 'border-[var(--ring)] group-hover:bg-[var(--ring-soft)]',
        )}
        style={{
          ['--ring' as string]: color ?? 'var(--faint)',
          ['--ring-soft' as string]: `color-mix(in srgb, ${color ?? 'var(--faint)'} 14%, transparent)`,
          backgroundColor: checked ? 'var(--success)' : undefined,
        }}
      >
        {checked && <Check className={size === 'md' ? 'size-3.5' : 'size-3'} strokeWidth={3.5} />}
      </span>
    </button>
  );
}

export function ProgressBar({ value, className, color }: { value: number; className?: string; color?: string }) {
  return (
    <div className={cn('h-1.5 overflow-hidden rounded-full bg-surface-3', className)}>
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, background: color ?? 'var(--accent)' }}
      />
    </div>
  );
}

export function ProgressRing({ value, size = 64, stroke = 7, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          style={{ transition: 'stroke-dashoffset 600ms ease' }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function Chip({
  active,
  children,
  onClick,
  className,
  style,
}: {
  active?: boolean;
  children: ReactNode;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      style={style}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors',
        active ? 'border-transparent bg-accent text-white' : 'border-line bg-surface text-muted hover:text-text',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('inline-flex rounded-xl bg-surface-2 p-1', className)} role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex-1 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-all',
            value === o.value ? 'bg-surface text-text shadow-card' : 'text-muted hover:text-text',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-surface-3')}
    >
      <span
        className={cn('absolute top-1 left-1 size-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')}
      />
    </button>
  );
}

/**
 * Bottom-Sheet auf dem Handy, zentrierter Dialog am PC.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  children,
  footer,
  wide,
  bare,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** Inhalt kümmert sich selbst um Scrollbereich und Fußzeile */
  bare?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-fade fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            // Auf Touch-Geräten nicht sofort die Tastatur öffnen, außer ein Feld fordert es an (autoFocus)
            if (matchMedia('(pointer: coarse)').matches && !(e.currentTarget as HTMLElement).querySelector('[data-autofocus]')) e.preventDefault();
          }}
          className={cn(
            'fixed z-50 flex flex-col bg-surface shadow-pop outline-none',
            'inset-x-0 bottom-0 max-h-[92dvh] rounded-t-[1.5rem] anim-sheet',
            'md:inset-auto md:top-1/2 md:left-1/2 md:max-h-[88dvh] md:w-[min(92vw,var(--w))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[1.25rem] md:anim-pop',
          )}
          style={{ ['--w' as string]: wide ? '720px' : '560px' }}
        >
          <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-surface-3 md:hidden" />
          <div className="flex items-center justify-between gap-2 px-5 pt-3 pb-2 md:pt-5">
            <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <IconButton label="Schließen">
                <X className="size-5" />
              </IconButton>
            </Dialog.Close>
          </div>
          {bare ? children : <div className="scrollbar-thin flex-1 overflow-y-auto px-5 pb-4">{children}</div>}
          {footer && <div className="border-t border-line px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  text,
  confirmLabel,
  danger,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  text: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="anim-fade fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className="anim-pop fixed top-1/2 left-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 -translate-y-1/2 rounded-[1.25rem] bg-surface p-5 shadow-pop"
        >
          <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
          <div className="mt-2 text-[15px] text-muted">{text}</div>
          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="ghost">Abbrechen</Button>
            </Dialog.Close>
            <Button
              variant={danger ? 'danger' : 'primary'}
              onClick={() => {
                onConfirm();
                onOpenChange(false);
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-3 grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent-text">{icon}</div>
      <p className="font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-xs text-sm text-muted">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SectionTitle({ children, count, right }: { children: ReactNode; count?: number; right?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between px-1">
      <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">
        {children}
        {count !== undefined && <span className="ml-1.5 font-medium text-faint">{count}</span>}
      </h2>
      {right}
    </div>
  );
}

export const inputClass =
  'w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[15px] text-text placeholder:text-faint outline-none transition focus:border-accent focus:bg-surface';
