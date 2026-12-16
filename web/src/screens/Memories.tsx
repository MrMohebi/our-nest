import { useMemo, useState } from 'react';
import type { Item } from '../../../shared/schema.ts';
import { tehranDay } from '../../../shared/time.ts';
import { fa, jdate, jmonth } from '../lib/fa.ts';
import { useOpenParam } from '../lib/router.ts';
import { itemsOf, put, remove, useNest } from '../lib/store.ts';
import { DangerButton, Empty, Fab, Field, Photo, PhotoViewer, Screen, Sheet, usePeople, usePhotoUpload } from '../ui/components.tsx';
import { DateField } from '../ui/DatePicker.tsx';
import { Icon } from '../ui/icons.tsx';
import './love.css';

const MAX_PHOTOS = 10;

function MemoryForm({ item, onDone }: { item?: Item<'memory'>; onDone: () => void }) {
  const d = item?.data;
  const [photos, setPhotos] = useState<string[]>(d?.photos ?? []);
  const [title, setTitle] = useState(d?.title ?? '');
  const [caption, setCaption] = useState(d?.caption ?? '');
  const [day, setDay] = useState(d?.day ?? tehranDay());
  const upload = usePhotoUpload((ids) => setPhotos((p) => [...p, ...ids].slice(0, MAX_PHOTOS)), true);
  const canSave = (photos.length > 0 || caption.trim().length > 0) && upload.busy === 0;

  const save = () => {
    if (!canSave) return;
    put('memory', { title: title.trim() || undefined, caption: caption.trim(), day, photos }, item?.id);
    onDone();
  };

  return (
    <>
      {upload.input}
      <div className="mem-thumbs">
        {photos.map((id) => (
          <div key={id} className="mem-thumb">
            <Photo id={id} />
            <button type="button" className="icon-btn small" onClick={() => setPhotos((p) => p.filter((x) => x !== id))} aria-label="حذف عکس">
              <Icon name="x" size={14} />
            </button>
          </div>
        ))}
        {photos.length < MAX_PHOTOS && (
          <button type="button" className="mem-add" onClick={upload.pick} disabled={upload.busy > 0}>
            <Icon name="camera" />
            <span className="tiny">{upload.busy ? `${fa(upload.busy)} عکس در راه…` : 'افزودن عکس'}</span>
          </button>
        )}
      </div>
      <Field label="عنوان (اختیاری)">
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً سفر شمال" maxLength={100} />
      </Field>
      <Field label="چی شد؟">
        <textarea className="input" value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="از اون روز بنویس…" maxLength={2000} />
      </Field>
      <Field label="کِی؟">
        <DateField value={day} onChange={(v) => setDay(v ?? tehranDay())} minYear={1350} />
      </Field>
      <button className="btn block" disabled={!canSave} onClick={save}>
        {item ? 'ذخیره' : 'نگهش دار'}
      </button>
      {item && (
        <DangerButton
          onConfirm={() => {
            remove(item.id);
            onDone();
          }}
        />
      )}
    </>
  );
}

function MemoryCard({ m, onEdit, onPhoto }: { m: Item<'memory'>; onEdit: () => void; onPhoto: (i: number) => void }) {
  const { whoAvatar, nameOf } = usePeople();
  const [first, ...rest] = m.data.photos;
  return (
    <article className="card mem-card">
      {first && <Photo id={first} className="mem-hero" onClick={() => onPhoto(0)} />}
      {rest.length > 0 && (
        <div className="mem-strip">
          {rest.map((id, i) => (
            <Photo key={id} id={id} onClick={() => onPhoto(i + 1)} />
          ))}
        </div>
      )}
      <div className="mem-body">
        <div className="row gap">
          <span className="grow">
            {m.data.title && <h3 className="mem-title">{m.data.title}</h3>}
            <span className="muted tiny">
              {jdate(m.data.day, { weekday: true, year: true })} · {whoAvatar(m.createdBy)} {nameOf(m.createdBy)}
            </span>
          </span>
          <button className="icon-btn small flat" onClick={onEdit} aria-label="ویرایش خاطره">
            <Icon name="edit" size={18} />
          </button>
        </div>
        {m.data.caption && <p className="mem-caption">{m.data.caption}</p>}
      </div>
    </article>
  );
}

export function Memories() {
  const s = useNest();
  const [open, setOpen] = useState<Item<'memory'> | 'new' | null>(null);
  useOpenParam((id) => s.items[id]?.kind === 'memory' && setOpen(s.items[id] as Item<'memory'>));
  const [viewer, setViewer] = useState<{ ids: string[]; start: number } | null>(null);

  const groups = useMemo(() => {
    const list = itemsOf(s.items, 'memory').sort((a, b) => b.data.day.localeCompare(a.data.day) || b.createdAt - a.createdAt);
    const out: { month: string; items: Item<'memory'>[] }[] = [];
    for (const m of list) {
      const month = jmonth(m.data.day);
      if (out.at(-1)?.month === month) out.at(-1)!.items.push(m);
      else out.push({ month, items: [m] });
    }
    return out;
  }, [s.items]);

  const current = open && open !== 'new' ? (s.items[open.id] as Item<'memory'> | undefined) : undefined;

  return (
    <Screen title="خاطره‌ها" subtitle="لحظه‌هایی که می‌خوایم همیشه یادمون بمونه" back="/more">
      {groups.length === 0 ? (
        <Empty art="camera-with-flash" title="اولین خاطره رو ثبت کن" text="یه عکس از یه روز خوب، با چند خط درباره‌ش" action={<button className="btn" onClick={() => setOpen('new')}>ثبت خاطره</button>} />
      ) : (
        groups.map((g) => (
          <section key={g.month} className="mem-group">
            <h2 className="group-title">
              <span className="mem-dot" />
              {g.month}
            </h2>
            <div className="mem-list">
              {g.items.map((m) => (
                <MemoryCard key={m.id} m={m} onEdit={() => setOpen(m)} onPhoto={(start) => setViewer({ ids: m.data.photos, start })} />
              ))}
            </div>
          </section>
        ))
      )}

      <Fab onClick={() => setOpen('new')} label="خاطره‌ی جدید" />
      <Sheet open={open === 'new' || !!current} onClose={() => setOpen(null)} title={open === 'new' ? 'خاطره‌ی تازه' : 'ویرایش خاطره'}>
        {open === 'new' && <MemoryForm onDone={() => setOpen(null)} />}
        {current && <MemoryForm key={current.id} item={current} onDone={() => setOpen(null)} />}
      </Sheet>
      {viewer && <PhotoViewer ids={viewer.ids} start={viewer.start} onClose={() => setViewer(null)} />}
    </Screen>
  );
}
