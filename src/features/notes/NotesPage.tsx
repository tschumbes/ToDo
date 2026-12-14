import { NotebookPen, Pin, PinOff, Plus, Search, Trash, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../app/Shell';
import { useData } from '../../data/store';
import { formatDateShort, toISODate, todayISO } from '../../domain/dates';
import { isEmptyNote, matchesNote, NOTE_BODY_MAX, NOTE_TITLE_MAX, noteHeading, notePreview, type Note } from '../../domain/notes';
import { cn } from '../../lib/cn';
import { Button, EmptyState, IconButton, SectionTitle, Sheet } from '../../ui/primitives';
import { useToast } from '../../ui/toast';

/** Marker in der Adresse für eine neue, noch nicht gespeicherte Notiz */
const NEW = 'neu';

export function formatEdited(ms: number, today = todayISO()): string {
  const d = new Date(ms);
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const iso = toISODate(d);
  if (iso === today) return `Heute, ${time}`;
  return formatDateShort(iso, today);
}

export function NotesPage() {
  const data = useData();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const openId = params.get('notiz');

  const open = (id: string) => {
    const p = new URLSearchParams(params);
    p.set('notiz', id);
    // eigener Verlaufseintrag → „Zurück“ auf dem Handy schließt die Notiz
    setParams(p);
  };
  const close = () => {
    if (window.history.state?.idx > 0) window.history.back();
    else {
      const p = new URLSearchParams(params);
      p.delete('notiz');
      setParams(p, { replace: true });
    }
  };

  const filtered = useMemo(() => data.notes.filter((n) => matchesNote(n, query)), [data.notes, query]);
  const pinned = filtered.filter((n) => n.pinned);
  const others = filtered.filter((n) => !n.pinned);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Notizen"
        subtitle={data.notes.length ? `${data.notes.length} ${data.notes.length === 1 ? 'Notiz' : 'Notizen'}` : undefined}
        right={
          <span className="hidden md:block">
            <Button variant="primary" onClick={() => open(NEW)} disabled={data.notesDenied}>
              <Plus className="size-4" /> Neue Notiz
            </Button>
          </span>
        }
      />
      <div className="space-y-5 px-4 md:px-8">
        {data.notesDenied ? (
          <p className="rounded-xl bg-warn-soft px-4 py-3 text-[14px] text-warn">
            Notizen sind noch nicht freigeschaltet: Bitte die Firestore-Regeln neu veröffentlichen (Firebase → Firestore → Regeln, Inhalt von „firestore.rules“ einfügen → Veröffentlichen). Danach erscheinen die Notizen automatisch.
          </p>
        ) : (
          <>
            {data.notes.length > 0 && (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-faint" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Notizen durchsuchen …"
                  aria-label="Notizen durchsuchen"
                  className="h-12 w-full rounded-2xl border border-line bg-surface pr-11 pl-11 text-[15px] shadow-card outline-none placeholder:text-faint focus:border-accent [&::-webkit-search-cancel-button]:hidden"
                />
                {query && (
                  <IconButton label="Suche leeren" className="absolute top-1/2 right-1 -translate-y-1/2" onClick={() => setQuery('')}>
                    <X className="size-4" />
                  </IconButton>
                )}
              </div>
            )}

            {data.notes.length === 0 ? (
              <EmptyState
                icon={<NotebookPen className="size-7" />}
                title="Noch keine Notizen"
                text="Für Gedanken, Listen und Infos ohne Datum. Notizen erscheinen nicht im Kalender."
                action={
                  <Button variant="primary" onClick={() => open(NEW)}>
                    <Plus className="size-4" /> Neue Notiz
                  </Button>
                }
              />
            ) : filtered.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">Keine Notiz enthält „{query}“.</p>
            ) : (
              <>
                {pinned.length > 0 && (
                  <section>
                    <SectionTitle count={pinned.length}>Angeheftet</SectionTitle>
                    <NoteGrid notes={pinned} onOpen={open} />
                  </section>
                )}
                {others.length > 0 && (
                  <section>
                    {pinned.length > 0 && <SectionTitle count={others.length}>Weitere</SectionTitle>}
                    <NoteGrid notes={others} onOpen={open} />
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>
      <NoteSheet id={openId} onClose={close} />
    </div>
  );
}

function NoteGrid({ notes, onOpen }: { notes: Note[]; onOpen: (id: string) => void }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {notes.map((n) => {
        const preview = notePreview(n);
        return (
          <li key={n.id}>
            <button
              type="button"
              onClick={() => onOpen(n.id)}
              className="flex h-full w-full flex-col rounded-2xl border border-line bg-surface p-4 text-left shadow-card transition hover:border-accent/50 active:scale-[0.99]"
            >
              <span className="flex w-full items-start gap-2">
                <span className={cn('min-w-0 flex-1 font-semibold break-words', !n.title.trim() && !n.body.trim() && 'text-faint')}>{noteHeading(n)}</span>
                {n.pinned && <Pin className="mt-0.5 size-4 shrink-0 text-accent-text" aria-label="Angeheftet" />}
              </span>
              {preview && <span className="mt-1 line-clamp-4 text-[14px] break-words whitespace-pre-line text-muted">{preview}</span>}
              <span className="mt-3 text-[12px] text-faint">{formatEdited(n.updatedAt)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function NoteSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const data = useData();
  const isNew = id === NEW;
  const note = id && !isNew ? data.notes.find((n) => n.id === id) : undefined;
  const open = !!id && (isNew || !!note || !data.ready);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title={isNew ? 'Neue Notiz' : 'Notiz'} wide bare>
      {open && <NoteEditor key={id!} note={note} onClose={onClose} />}
    </Sheet>
  );
}

function NoteEditor({ note, onClose }: { note?: Note; onClose: () => void }) {
  const data = useData();
  const toast = useToast();
  const [title, setTitle] = useState(note?.title ?? '');
  const [body, setBody] = useState(note?.body ?? '');
  const idRef = useRef<string | null>(note?.id ?? null);
  const saved = useRef({ title: note?.title ?? '', body: note?.body ?? '' });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ title, body });
  latest.current = { title, body };
  const deleted = useRef(false);

  // Speichern: neue Notiz erst anlegen, wenn etwas drinsteht; danach nur Änderungen schreiben
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (deleted.current) return;
    const cur = latest.current;
    if (cur.title === saved.current.title && cur.body === saved.current.body) return;
    if (!idRef.current) {
      if (isEmptyNote(cur)) return;
      // Adresse bleibt bei „neu“, damit der Editor beim Tippen nicht neu aufgebaut wird
      idRef.current = data.createNote(cur);
    } else {
      const patch: Partial<Note> = {};
      if (cur.title !== saved.current.title) patch.title = cur.title;
      if (cur.body !== saved.current.body) patch.body = cur.body;
      data.updateNote(idRef.current, patch);
    }
    saved.current = { ...cur };
  };
  const schedule = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };

  // Beim Schließen: Ungespeichertes sichern, komplett geleerte Notiz entfernen
  useEffect(
    () => () => {
      flush();
      if (!deleted.current && idRef.current && isEmptyNote(latest.current)) data.deleteNote(idRef.current);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  // App wird verlassen/in den Hintergrund geschickt → sofort speichern
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = idRef.current ? data.notes.find((n) => n.id === idRef.current) : undefined;
  const pinned = current?.pinned ?? false;

  const togglePin = () => {
    flush();
    if (!idRef.current) {
      if (isEmptyNote(latest.current)) return;
    }
    if (idRef.current) data.updateNote(idRef.current, { pinned: !pinned });
  };

  const remove = () => {
    flush();
    const id = idRef.current;
    deleted.current = true;
    onClose();
    if (!id) return;
    const snapshot: Note = { ...(current ?? { id, pinned: false, createdAt: Date.now(), updatedAt: Date.now() }), id, title: latest.current.title, body: latest.current.body };
    data.deleteNote(id);
    if (!isEmptyNote(snapshot)) toast({ text: 'Notiz gelöscht', action: { label: 'Rückgängig', run: () => data.restoreNote(snapshot) } });
  };

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col px-5 pb-2">
        <input
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            schedule();
          }}
          placeholder="Titel"
          aria-label="Titel"
          maxLength={NOTE_TITLE_MAX}
          className="w-full bg-transparent py-1 text-xl font-semibold outline-none placeholder:text-faint focus-visible:outline-none"
        />
        <textarea
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            schedule();
          }}
          onBlur={flush}
          placeholder="Notiz schreiben …"
          aria-label="Notiztext"
          maxLength={NOTE_BODY_MAX}
          data-autofocus={!note ? true : undefined}
          autoFocus={!note}
          className="scrollbar-thin mt-2 min-h-[45dvh] w-full flex-1 resize-none bg-transparent text-[16px] leading-relaxed outline-none placeholder:text-faint focus-visible:outline-none md:min-h-[50dvh]"
        />
      </div>
      <div className="flex items-center gap-1 border-t border-line px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <span className="mr-auto px-2 text-[12px] text-faint">
          {current ? `Geändert: ${formatEdited(current.updatedAt)} · wird automatisch gespeichert` : 'Wird automatisch gespeichert'}
        </span>
        <IconButton label={pinned ? 'Nicht mehr anheften' : 'Anheften'} onClick={togglePin} disabled={!current}>
          {pinned ? <PinOff className="size-5" /> : <Pin className="size-5" />}
        </IconButton>
        <IconButton label="Notiz löschen" onClick={remove} disabled={!current && isEmptyNote({ title, body })}>
          <Trash className="size-5" />
        </IconButton>
      </div>
    </>
  );
}
