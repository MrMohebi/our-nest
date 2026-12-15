import { useMemo, useState } from 'react';
import { FIX_PLACES, type Item, type KindData } from '../../../shared/schema.ts';
import { tehranDay } from '../../../shared/time.ts';
import { fa, jdate, tomanShort, toman } from '../lib/fa.ts';
import { navigate, useOpenParam } from '../lib/router.ts';
import { itemsOf, patch, put, remove, toast, useNest } from '../lib/store.ts';
import { Chip, Chips, DangerButton, Empty, Fab, Field, MoneyInput, NumberInput, Photo, PhotoPicker, PersonPicker, Screen, Segmented, Sheet, usePeople } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import './home-money.css';

type Fix = KindData['fix'];
type Status = Fix['status'];
type Urgency = Fix['urgency'];

const URGENCY: Record<Urgency, { label: string; cls: string; order: number }> = {
  urgent: { label: 'فوری', cls: 'danger', order: 0 },
  soon: { label: 'به‌زودی', cls: 'gold', order: 1 },
  whenever: { label: 'هر وقت شد', cls: 'mint', order: 2 },
};

const STATUS_LABELS: Record<Status, string> = { open: 'باز', progress: 'در حال انجام', fixed: 'تعمیرشده' };

const placeOf = (id: string) => FIX_PLACES.find((p) => p.id === id) ?? FIX_PLACES.find((p) => p.id === 'other')!;

function FixCard({ item, onOpen }: { item: Item<'fix'>; onOpen: () => void }) {
  const { who, whoAvatar } = usePeople();
  const d = item.data;
  const place = placeOf(d.place);
  const u = URGENCY[d.urgency];
  return (
    <div className="card fix-card" role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <div className="fix-main">
        {d.photo && <Photo id={d.photo} className="fix-thumb" />}
        <div className="grow">
          <div className="fix-title">{d.title}</div>
          <div className="fix-meta">
            <span className="pill">
              {place.emoji} {place.name}
            </span>
            {d.status !== 'fixed' && <span className={`pill ${u.cls}`}>{u.label}</span>}
          </div>
          <div className="fix-who">
            <span>{whoAvatar(d.handler)}</span>
            <span className="grow ellipsis">{d.handler === 'pro' ? d.proName || 'تعمیرکار' : who(d.handler)}</span>
            {d.handler === 'pro' && d.proPhone && (
              <a className="icon-btn small fix-call" href={`tel:${d.proPhone}`} onClick={(e) => e.stopPropagation()} aria-label={`تماس با ${d.proName || 'تعمیرکار'}`}>
                <Icon name="phone" size={16} />
              </a>
            )}
          </div>
        </div>
      </div>
      <div className="fix-foot">
        <span className="muted small">
          {d.status === 'fixed'
            ? `${d.fixedAt ? `درست شد ${jdate(tehranDay(d.fixedAt))}` : 'درست شد'}${d.realCost !== undefined ? ` · ${toman(d.realCost)}` : ''}`
            : d.estCost !== undefined
              ? `حدوداً ${toman(d.estCost)}`
              : 'هزینه معلوم نیست'}
        </span>
        {d.status === 'open' && (
          <button
            className="btn small soft"
            onClick={(e) => {
              e.stopPropagation();
              patch(item, { status: 'progress' });
              toast('دست به کار شدی');
            }}
          >
            شروع کردم
          </button>
        )}
        {d.status === 'progress' && (
          <button
            className="btn small"
            onClick={(e) => {
              e.stopPropagation();
              patch(item, { status: 'fixed', fixedAt: Date.now() });
              toast('درست شد!');
            }}
          >
            <Icon name="check" size={16} stroke={2.4} /> درست شد
          </button>
        )}
      </div>
    </div>
  );
}

function FixSheet({ item, open, onClose }: { item?: Item<'fix'>; open: boolean; onClose: () => void }) {
  const { me } = usePeople();
  const [draft, setDraft] = useState<Fix>(() => item?.data ?? { title: '', place: 'other', urgency: 'soon', handler: me.id, status: 'open' });
  const [part, setPart] = useState('');
  const set = <K extends keyof Fix>(k: K, v: Fix[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const save = () => {
    const title = draft.title.trim();
    if (!title) return toast('بنویس چی خرابه');
    const pro = draft.handler === 'pro';
    const fixed = draft.status === 'fixed';
    const data: Fix = {
      title,
      place: draft.place,
      urgency: draft.urgency,
      handler: draft.handler,
      status: draft.status,
      note: draft.note?.trim() || undefined,
      photo: draft.photo,
      proName: pro ? draft.proName?.trim() || undefined : undefined,
      proPhone: pro ? draft.proPhone?.trim() || undefined : undefined,
      estCost: draft.estCost,
      realCost: fixed ? draft.realCost : undefined,
      fixedAt: fixed ? (item?.data.fixedAt ?? Date.now()) : undefined,
    };
    put('fix', data, item?.id);
    toast(item ? 'ذخیره شد' : 'به لیست تعمیرات اضافه شد 🔧');
    onClose();
  };

  const addPart = () => {
    const title = part.trim();
    if (!title) return;
    put('shopping', { title, category: 'home', note: `برای تعمیر: ${draft.title.trim()}`, done: false });
    setPart('');
    toast('به لیست خرید اضافه شد 🛒');
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={item ? 'ویرایش تعمیر' : 'یه چیزی خرابه'}
      footer={
        <>
          <button className="btn" onClick={save}>
            ذخیره
          </button>
          <button className="btn ghost" onClick={onClose}>
            انصراف
          </button>
        </>
      }
    >
      <Field label="چی خرابه؟">
        <input className="input" value={draft.title} onChange={(e) => set('title', e.target.value)} placeholder="مثلاً شیر آب آشپزخونه چکه می‌کنه" maxLength={200} />
      </Field>
      <Field label="کجا؟">
        <Chips>
          {FIX_PLACES.map((p) => (
            <Chip key={p.id} active={draft.place === p.id} onClick={() => set('place', p.id)}>
              {p.emoji} {p.name}
            </Chip>
          ))}
        </Chips>
      </Field>
      <Field label="چقدر فوریه؟">
        <Segmented value={draft.urgency} onChange={(v) => set('urgency', v)} options={(Object.keys(URGENCY) as Urgency[]).map((k) => ({
            value: k,
            label: (
              <>
                <i className={`dot-tone tone-${URGENCY[k].cls}`} /> {URGENCY[k].label}
              </>
            ),
          }))} />
      </Field>
      <Field label="کی درستش می‌کنه؟">
        <PersonPicker value={draft.handler} onChange={(v) => set('handler', v)} allowPro />
      </Field>
      {draft.handler === 'pro' && (
        <div className="fix-pro">
          <input className="input" value={draft.proName ?? ''} onChange={(e) => set('proName', e.target.value)} placeholder="اسم تعمیرکار" maxLength={80} />
          <NumberInput value={draft.proPhone ?? ''} onChange={(v) => set('proPhone', v)} placeholder="شماره تماس" />
        </div>
      )}
      <Field label="هزینه‌ی تقریبی">
        <MoneyInput value={draft.estCost} onChange={(v) => set('estCost', v)} />
      </Field>
      {item && (
        <Field label="وضعیت">
          <Segmented value={draft.status} onChange={(v) => set('status', v)} options={(Object.keys(STATUS_LABELS) as Status[]).map((k) => ({ value: k, label: STATUS_LABELS[k] }))} />
        </Field>
      )}
      {draft.status === 'fixed' && (
        <Field label="آخرش چقدر شد؟">
          <MoneyInput value={draft.realCost} onChange={(v) => set('realCost', v)} />
        </Field>
      )}
      <Field label="یادداشت">
        <textarea className="input" value={draft.note ?? ''} onChange={(e) => set('note', e.target.value)} placeholder="جزئیات، مدل، هر چیزی که لازمه…" maxLength={1000} />
      </Field>
      <Field label="عکس">
        <PhotoPicker value={draft.photo} onChange={(v) => set('photo', v)} />
      </Field>

      {item && (
        <div className="card soft stack fix-actions">
          <Field label="قطعه لازم داره؟">
            <div className="row gap">
              <input className="input grow" value={part} onChange={(e) => setPart(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addPart()} placeholder="مثلاً واشر شیر آب" maxLength={200} />
              <button type="button" className="btn small" onClick={addPart} disabled={!part.trim()}>
                به خرید
              </button>
            </div>
          </Field>
          <button
            type="button"
            className="btn ghost"
            onClick={() => {
              put('goal', { title: draft.title.trim() || item.data.title, emoji: '🔧', target: draft.estCost ?? 0 });
              toast('یه هدف پس‌انداز ساختیم');
              navigate('/goals');
            }}
          >
            تبدیل به هدف
          </button>
          <DangerButton
            onConfirm={() => {
              remove(item.id);
              onClose();
            }}
          />
        </div>
      )}
    </Sheet>
  );
}

export function Fixes() {
  const { items } = useNest();
  const [tab, setTab] = useState<Status>('open');
  const [editing, setEditing] = useState<string | null>(null);
  useOpenParam((id) => {
    const it = items[id];
    if (it?.kind !== 'fix') return;
    setTab((it as Item<'fix'>).data.status);
    setEditing(id);
  });
  const [adding, setAdding] = useState(0);

  const all = useMemo(() => itemsOf(items, 'fix'), [items]);
  const by = (st: Status) =>
    all
      .filter((f) => f.data.status === st)
      .sort((a, b) => (st === 'fixed' ? (b.data.fixedAt ?? b.updatedAt) - (a.data.fixedAt ?? a.updatedAt) : URGENCY[a.data.urgency].order - URGENCY[b.data.urgency].order || b.createdAt - a.createdAt));
  const open = all.filter((f) => f.data.status !== 'fixed');
  const urgent = open.filter((f) => f.data.urgency === 'urgent').length;
  const estimate = open.reduce((s, f) => s + (f.data.estCost ?? 0), 0);
  const list = by(tab);
  const spent = by('fixed').reduce((s, f) => s + (f.data.realCost ?? 0), 0);
  const editItem = editing ? (items[editing] as Item<'fix'> | undefined) : undefined;

  return (
    <Screen title="تعمیرات" subtitle="چیزهایی که باید درست بشن" back="/more">
      <div className="card fix-summary">
        <div>
          <b>{fa(open.length)}</b>
          <small>مورد باز</small>
        </div>
        <div className={urgent ? 'fix-urgent' : ''}>
          <b>{fa(urgent)}</b>
          <small>فوری</small>
        </div>
        <div>
          <b>{tomanShort(estimate)}</b>
          <small>هزینه‌ی تقریبی</small>
        </div>
      </div>

      <div className="spacer" />
      <Segmented
        value={tab}
        onChange={setTab}
        options={(Object.keys(STATUS_LABELS) as Status[]).map((k) => ({ value: k, label: `${STATUS_LABELS[k]} ${fa(by(k).length)}` }))}
      />

      {tab === 'fixed' && list.length > 0 && <p className="muted small fix-spent">تا حالا {toman(spent)} خرج تعمیرات شده</p>}

      <div className="fix-list">
        {list.length === 0 ? (
          tab === 'open' ? (
            <Empty art="hammer-and-wrench" title="همه چی سالمه!" text="هر وقت چیزی خراب شد اینجا بنویس تا یادمون نره." />
          ) : tab === 'progress' ? (
            <Empty art="wrench" title="فعلاً کسی مشغول تعمیر نیست" />
          ) : (
            <Empty art="check-mark-button" title="هنوز چیزی تعمیر نشده" />
          )
        ) : (
          list.map((f) => <FixCard key={f.id} item={f} onOpen={() => setEditing(f.id)} />)
        )}
      </div>

      <Fab label="افزودن تعمیر" onClick={() => setAdding((n) => n + 1)} />
      {adding > 0 && <FixSheet key={`new-${adding}`} open onClose={() => setAdding(0)} />}
      {editItem && <FixSheet key={editItem.id} item={editItem} open onClose={() => setEditing(null)} />}
    </Screen>
  );
}
