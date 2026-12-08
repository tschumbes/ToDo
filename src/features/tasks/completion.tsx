import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useData } from '../../data/store';
import type { Task } from '../../domain/types';
import { formatDateShort } from '../../domain/dates';
import { useToast } from '../../ui/toast';

interface CompletionApi {
  toggle(task: Task): void;
  /** Gerade erledigte Aufgaben bleiben kurz sichtbar (durchgestrichen), bevor sie in „Erledigt“ wandern */
  lingering: Set<string>;
}

const Ctx = createContext<CompletionApi>({ toggle() {}, lingering: new Set() });
export const useCompletion = () => useContext(Ctx);

const LINGER_MS = 1100;

export function CompletionProvider({ children }: { children: ReactNode }) {
  const data = useData();
  const toast = useToast();
  const [lingering, setLingering] = useState<Set<string>>(new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const toggle = useCallback(
    (task: Task) => {
      if (task.status === 'done') {
        data.reopenTask(task.id);
        return;
      }
      const next = data.completeTask(task.id);
      setLingering((s) => new Set(s).add(task.id));
      clearTimeout(timers.current.get(task.id));
      timers.current.set(
        task.id,
        setTimeout(() => {
          setLingering((s) => {
            const n = new Set(s);
            n.delete(task.id);
            return n;
          });
        }, LINGER_MS),
      );
      toast({
        text: next?.dueDate ? `Erledigt · nächster Termin ${formatDateShort(next.dueDate)}` : 'Erledigt',
        action: {
          label: 'Rückgängig',
          run: () => {
            data.reopenTask(task.id);
            if (next) data.purgeTask(next.id);
          },
        },
      });
    },
    [data, toast],
  );

  const value = useMemo(() => ({ toggle, lingering }), [toggle, lingering]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
