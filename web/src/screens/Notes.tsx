import { useEffect, useMemo, useState } from 'react';
import { NOTE_COLORS, type Item, type NoteColor } from '../../../shared/schema.ts';
import { timeAgo } from '../lib/fa.ts';
import { useOpenParam } from '../lib/router.ts';
import { itemsOf, patch, put, remove, toast, useNest } from '../lib/store.ts';
import { DangerButton, Empty, Fab, Field, Screen, Segmented, Sheet, Toggle, usePeople } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import './love.css';

const COLOR_NAMES: Record<NoteColor, string> = {
  rose: 'صورتی',
  peach: 'هلویی',
  butter: 'کره‌ای',
  mint: 'نعنایی',
  sky: 'آسمانی',
  lilac: 'یاسی',
};

type Filter = 'all' | 'forMe' | 'fromMe';

function ColorPicker({ value, onChange }: { value: NoteColor; onChange: (c: NoteColor) => void }) {
  return (
    <div className="notes-colors">
      {NOTE_COLORS.map((c) => (
        <button key={c} type="button" className={`notes-swatch note-${c} ${c === value ? 'on' : ''}`} onClick={() => onChange(c)} aria-label={COLOR_NAMES[c]} aria-pressed={c === value} />
      ))}
    </div>
  );
}

function NoteForm({ note, onDone }: { note?: Item<'note'>; onDone: () => void }) {
  const [text, setText] = useState(note?.data.text ?? '');
  const [color, setColor] = useState<NoteColor>(note?.data.color ?? 'rose');
  const [pinned, setPinned] = useState(note?.data.pinned ?? false);
  const save = () => {
    if (!text.trim()) return;
    if (note) patch(note, { text: text.trim(), color, pinned });
    else {
      put('note', { text: text.trim(), color, pinned });
      toast('یادداشت رسید دستش');
    }
    onDone();
  };
  return (
    <>
      <textarea className={`input notes-textarea note-${color}`} value={text} onChange={(e) => setText(e.target.value)} placeholder="یه چیز قشنگ بنویس…" maxLength={2000} autoFocus />
      <Field label="رنگ">
        <ColorPicker value={color} onChange={setColor} />
      </Field>
      <Toggle
        label={
          <>
            <Icon name="pin" size={18} className="pref-ico" /> سنجاق روی صفحه‌ی خانه
          </>
        }
        checked={pinned} onChange={setPinned} />
      <button className="btn block" disabled={!text.trim()} onClick={save}>
        {note ? 'ذخیره' : 'بفرست'}
      </button>
      {note && (
        <DangerButton
          onConfirm={() => {
            remove(note.id);
            onDone();
          }}
        />
      )}
    </>
  );
}

function NoteView({ note, onDone }: { note: Item<'note'>; onDone: () => void }) {
  const { nameOf } = usePeople();
  return (
    <>
      <div className={`notes-view note-${note.data.color}`}>
        <p>{note.data.text}</p>
        <span className="muted small">
          {nameOf(note.createdBy)} · {timeAgo(note.createdAt)}
        </span>
      </div>
      <Toggle
        label={
          <>
            <Icon name="pin" size={18} className="pref-ico" /> سنجاق روی صفحه‌ی خانه
          </>
        }
        checked={note.data.pinned} onChange={(pinned) => patch(note, { pinned })} />
      <DangerButton
        onConfirm={() => {
          remove(note.id);
          onDone();
        }}
      />
    </>
  );
}

export function Notes() {
  const s = useNest();
  const { me, partner, whoAvatar } = usePeople();
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Item<'note'> | 'new' | null>(null);
  useOpenParam((id) => s.items[id]?.kind === 'note' && setOpen(s.items[id] as Item<'note'>));
  // Notes that were new when they arrived on this screen keep their badge for this visit.
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());

  const notes = useMemo(
    () => itemsOf(s.items, 'note').sort((a, b) => Number(b.data.pinned) - Number(a.data.pinned) || b.createdAt - a.createdAt),
    [s.items],
  );

  useEffect(() => {
    const unseen = notes.filter((n) => n.createdBy !== me.id && !n.data.seenAt);
    if (!unseen.length) return;
    setFresh((f) => new Set([...f, ...unseen.map((n) => n.id)]));
    const now = Date.now();
    for (const n of unseen) patch(n, { seenAt: now });
  }, [notes, me.id]);

  const shown = notes.filter((n) => (filter === 'all' ? true : filter === 'forMe' ? n.createdBy !== me.id : n.createdBy === me.id));
  const current = open && open !== 'new' ? (s.items[open.id] as Item<'note'> | undefined) : undefined;
  const mine = open === 'new' || current?.createdBy === me.id;

  return (
    <Screen title="یادداشت‌ها" subtitle="حرف‌های کوچیک برای همدیگه">
      {notes.length > 0 && (
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'همه' },
            { value: 'forMe', label: 'برای من' },
            { value: 'fromMe', label: 'از من' },
          ]}
        />
      )}

      {notes.length === 0 ? (
        <Empty art="love-letter" title="هنوز یادداشتی نیست" text={`اولین یادداشت رو برای ${partner?.name ?? 'همسرت'} بنویس`} action={<button className="btn" onClick={() => setOpen('new')}>نوشتن یادداشت</button>} />
      ) : shown.length === 0 ? (
        <Empty art="leaf-fluttering-in-wind" title="اینجا خالیه" />
      ) : (
        <div className="notes-grid">
          {shown.map((n) => (
            <button key={n.id} className={`notes-card note-${n.data.color}`} onClick={() => setOpen(n)}>
              {fresh.has(n.id) && <span className="pill rose notes-new">جدید</span>}
              <p>{n.data.text}</p>
              <span className="notes-foot">
                <span className="notes-avatar">{whoAvatar(n.createdBy)}</span>
                <span className="grow tiny muted">{timeAgo(n.createdAt)}</span>
                {n.data.pinned && (
                  <span className="notes-pin" aria-label="سنجاق‌شده">
                    <Icon name="pin" size={15} />
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}

      <Fab onClick={() => setOpen('new')} label="یادداشت جدید" />
      <Sheet open={open !== null && (open === 'new' || !!current)} onClose={() => setOpen(null)} title={open === 'new' ? 'یادداشت تازه' : mine ? 'ویرایش یادداشت' : `یادداشت ${partner?.name ?? ''}`}>
        {open === 'new' && <NoteForm onDone={() => setOpen(null)} />}
        {current && mine && <NoteForm key={current.id} note={current} onDone={() => setOpen(null)} />}
        {current && !mine && <NoteView note={current} onDone={() => setOpen(null)} />}
      </Sheet>
    </Screen>
  );
}
