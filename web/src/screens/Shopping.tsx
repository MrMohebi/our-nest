import { useMemo, useRef, useState, type FormEvent } from 'react';
import { BUILTIN_CATEGORIES, type Item, type KindData } from '../../../shared/schema.ts';
import { fa, tomanShort } from '../lib/fa.ts';
import { navigate } from '../lib/router.ts';
import { itemsOf, patch, put, remove, toast, useNest } from '../lib/store.ts';
import { Check, Chip, Chips, DangerButton, Empty, EmojiPicker, Field, MoneyInput, Screen, Sheet, usePeople } from '../ui/components.tsx';
import { Icon } from '../ui/icons.tsx';
import './lists.css';

interface Category {
  id: string;
  name: string;
  emoji: string;
  custom?: boolean;
}

const CATEGORY_EMOJIS = ['🛍️', '🍞', '🥩', '🍎', '🧴', '🐾', '👶', '📚', '🔌', '🌿', '🎀', '🍰'] as const;

function useCategories(items: Record<string, Item>): Category[] {
  return useMemo(() => {
    const custom = itemsOf(items, 'category')
      .sort((a, b) => a.data.order - b.data.order)
      .map((c) => ({ id: c.id, name: c.data.name, emoji: c.data.emoji, custom: true }));
    return [...BUILTIN_CATEGORIES.map((c) => ({ ...c })), ...custom];
  }, [items]);
}

function ShopRow({ item, onEdit }: { item: Item<'shopping'>; onEdit: () => void }) {
  const { me, nameOf } = usePeople();
  const d = item.data;
  return (
    <div className={`list-row shop-row ${d.done ? 'done' : ''}`}>
      <Check
        checked={d.done}
        label={`${d.done ? 'نخریدم' : 'خریدم'}: ${d.title}`}
        onChange={(done) => patch(item, done ? { done: true, doneBy: me.id, doneAt: Date.now() } : { done: false, doneBy: undefined, doneAt: undefined })}
      />
      <button type="button" className="grow list-edit" onClick={onEdit} aria-label={`ویرایش: ${d.title}`}>
        <span className="title">{d.title}</span>
        {(d.qty || d.note || d.price !== undefined || (d.done && d.doneBy)) && (
          <span className="meta">
            {d.qty && <span className="pill">{d.qty}</span>}
            {d.price !== undefined && <span>{tomanShort(d.price)} تومان</span>}
            {d.note && <span className="ellipsis shop-note">{d.note}</span>}
            {d.done && d.doneBy && <span>✓ {nameOf(d.doneBy)}</span>}
          </span>
        )}
      </button>
    </div>
  );
}

function EditSheet({ item, categories, onClose }: { item: Item<'shopping'>; categories: Category[]; onClose: () => void }) {
  const [form, setForm] = useState<KindData['shopping']>(item.data);
  const set = <K extends keyof KindData['shopping']>(k: K, v: KindData['shopping'][K]) => setForm((f) => ({ ...f, [k]: v }));
  const save = () => {
    if (!form.title.trim()) return toast('اسمش رو بنویس');
    put('shopping', { ...form, title: form.title.trim(), qty: form.qty?.trim() || undefined, note: form.note?.trim() || undefined }, item.id);
    onClose();
  };
  const toGoal = () => {
    put('goal', { title: form.title.trim() || item.data.title, emoji: '🎯', target: form.price ?? 0, note: form.note?.trim() || undefined });
    remove(item.id);
    toast('به هدف‌ها اضافه شد 🎯');
    onClose();
    navigate('/goals');
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title="ویرایش خرید"
      footer={
        <button className="btn" onClick={save}>
          ذخیره
        </button>
      }
    >
      <Field label="چی؟">
        <input className="input" value={form.title} onChange={(e) => set('title', e.target.value)} maxLength={200} />
      </Field>
      <Field label="دسته">
        <div className="shop-cat-pick">
          {categories.map((c) => (
            <Chip key={c.id} active={form.category === c.id} onClick={() => set('category', c.id)}>
              {c.emoji} {c.name}
            </Chip>
          ))}
        </div>
      </Field>
      <div className="row gap">
        <Field label="چندتا / چقدر">
          <input className="input" value={form.qty ?? ''} onChange={(e) => set('qty', e.target.value)} placeholder="مثلاً ۲ کیلو" maxLength={40} />
        </Field>
        <Field label="قیمت تقریبی">
          <MoneyInput value={form.price} onChange={(v) => set('price', v)} />
        </Field>
      </div>
      <Field label="توضیح">
        <input className="input" value={form.note ?? ''} onChange={(e) => set('note', e.target.value)} placeholder="مثلاً از همون مارک همیشگی" maxLength={500} />
      </Field>
      <button type="button" className="btn soft" onClick={toGoal}>
        تبدیل به هدف 🎯
      </button>
      <p className="muted tiny shop-goal-hint">برای خریدهای بزرگ که باید براشون پس‌انداز کنیم.</p>
      <DangerButton onConfirm={() => (remove(item.id), onClose())} />
    </Sheet>
  );
}

function CategoriesSheet({ categories, onClose }: { categories: Category[]; onClose: () => void }) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState<string>(CATEGORY_EMOJIS[0]);
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    put('category', { name: name.trim(), emoji, order: Date.now() });
    setName('');
    toast('دسته‌ی جدید اضافه شد');
  };
  return (
    <Sheet open onClose={onClose} title="دسته‌ها">
      <div className="list">
        {categories.map((c) => (
          <div key={c.id} className="list-row">
            <span className="shop-cat-emoji">{c.emoji}</span>
            <span className="grow title">{c.name}</span>
            {c.custom ? (
              <button className="icon-btn small flat" onClick={() => remove(c.id)} aria-label={`حذف دسته‌ی ${c.name}`}>
                <Icon name="trash" size={17} />
              </button>
            ) : (
              <span className="muted tiny">پیش‌فرض</span>
            )}
          </div>
        ))}
      </div>
      <form className="stack" onSubmit={add}>
        <Field label="دسته‌ی جدید">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلاً حیوون خونگی" maxLength={40} />
        </Field>
        <EmojiPicker value={emoji} options={CATEGORY_EMOJIS} onChange={setEmoji} />
        <button className="btn" disabled={!name.trim()}>
          افزودن دسته
        </button>
      </form>
    </Sheet>
  );
}

export function Shopping() {
  const s = useNest();
  const categories = useCategories(s.items);
  const [filter, setFilter] = useState<string>('all');
  const [editing, setEditing] = useState<Item<'shopping'> | null>(null);
  const [manage, setManage] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [title, setTitle] = useState('');
  const [addCat, setAddCat] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const all = itemsOf(s.items, 'shopping');
  const catIds = new Set(categories.map((c) => c.id));
  const catOf = (i: Item<'shopping'>) => (catIds.has(i.data.category) ? i.data.category : 'grocery');
  const open = all.filter((i) => !i.data.done && (filter === 'all' || catOf(i) === filter)).sort((a, b) => a.createdAt - b.createdAt);
  const done = all.filter((i) => i.data.done && (filter === 'all' || catOf(i) === filter)).sort((a, b) => (b.data.doneAt ?? 0) - (a.data.doneAt ?? 0));
  const countOf = (id: string) => all.filter((i) => !i.data.done && catOf(i) === id).length;
  const quickCat = addCat ?? (filter !== 'all' && catIds.has(filter) ? filter : 'grocery');

  const add = (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    put('shopping', { title: t, category: quickCat, done: false });
    setTitle('');
    inputRef.current?.focus();
  };

  const groups = filter === 'all' ? categories.map((c) => ({ c, items: open.filter((i) => catOf(i) === c.id) })).filter((g) => g.items.length) : null;

  return (
    <Screen
      title="لیست خرید"
      subtitle={open.length ? `${fa(open.length)} قلم مونده` : undefined}
      action={
        <button className="icon-btn" onClick={() => setManage(true)} aria-label="دسته‌ها">
          <Icon name="settings" />
        </button>
      }
    >
      <Chips>
        <Chip active={filter === 'all'} onClick={() => (setFilter('all'), setAddCat(null))}>
          همه <span className="count">{fa(all.filter((i) => !i.data.done).length)}</span>
        </Chip>
        {categories.map((c) => (
          <Chip key={c.id} active={filter === c.id} onClick={() => (setFilter(c.id), setAddCat(null))}>
            {c.emoji} {c.name}
            {countOf(c.id) > 0 && <span className="count">{fa(countOf(c.id))}</span>}
          </Chip>
        ))}
      </Chips>

      {open.length === 0 && done.length === 0 ? (
        <Empty emoji="🧺" title="لیست خالیه" text="هرچی تموم شد همین پایین بنویس؛ اون یکی هم همون لحظه می‌بینه." />
      ) : open.length === 0 ? (
        <div className="card soft center muted small shop-all-done">همه‌چی خریده شده! 🎉</div>
      ) : groups ? (
        groups.map((g) => (
          <div key={g.c.id}>
            <div className="group-title">
              <span>{g.c.emoji}</span>
              {g.c.name}
              <span className="badge shop-count">{fa(g.items.length)}</span>
            </div>
            <div className="list">
              {g.items.map((i) => (
                <ShopRow key={i.id} item={i} onEdit={() => setEditing(i)} />
              ))}
            </div>
          </div>
        ))
      ) : (
        <div className="list shop-filtered">
          {open.map((i) => (
            <ShopRow key={i.id} item={i} onEdit={() => setEditing(i)} />
          ))}
        </div>
      )}

      {done.length > 0 && (
        <div className="shop-done">
          <div className="row between">
            <button className="group-title shop-done-toggle" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}>
              <Icon name="chevronDown" size={16} className={showDone ? '' : 'shop-closed'} />
              خریده شده ({fa(done.length)})
            </button>
            <button
              className="link shop-clear"
              onClick={() => {
                done.forEach((i) => remove(i.id));
                toast('خریده‌ها پاک شدن');
              }}
            >
              پاک کردن خریده‌ها
            </button>
          </div>
          {showDone && (
            <div className="list">
              {done.map((i) => (
                <ShopRow key={i.id} item={i} onEdit={() => setEditing(i)} />
              ))}
            </div>
          )}
        </div>
      )}

      <div className="shop-bar-space" />
      <form className="shop-bar" onSubmit={add}>
        <div className="shop-bar-inner">
          <label className="shop-bar-cat">
            <span aria-hidden="true">{categories.find((c) => c.id === quickCat)?.emoji ?? '🥦'}</span>
            <select value={quickCat} onChange={(e) => setAddCat(e.target.value)} aria-label="دسته">
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.name}
                </option>
              ))}
            </select>
          </label>
          <input ref={inputRef} className="input grow" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="چی باید بخریم؟" maxLength={200} enterKeyHint="send" />
          <button className="shop-bar-add" disabled={!title.trim()} aria-label="افزودن">
            <Icon name="plus" size={22} stroke={2.4} />
          </button>
        </div>
      </form>

      {editing && <EditSheet key={editing.id} item={editing} categories={categories} onClose={() => setEditing(null)} />}
      {manage && <CategoriesSheet categories={categories} onClose={() => setManage(false)} />}
    </Screen>
  );
}
