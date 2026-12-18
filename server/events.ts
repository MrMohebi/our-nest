import { FIX_PLACES, MOODS, type FollowupType, type Item, type KindData } from '../shared/schema.ts';
import type { Db, UserRow } from './db.ts';
import type { Push } from './push.ts';

const faNum = new Intl.NumberFormat('fa-IR');
const clip = (s: string, n = 120) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

const FOLLOWUP_TITLES: Record<FollowupType, (name: string) => string> = {
  note: (n) => `💬 ${n} درباره‌ی یه کار نوشت`,
  blocked: (n) => `⚠️ ${n} توی یه کار گیر کرده`,
  unblocked: (n) => `🔓 ${n} مشکل کار رو حل کرد`,
  done: (n) => `✅ ${n} انجامش داد`,
  canceled: (n) => `🚫 ${n} کار رو بست`,
  reopened: (n) => `↩️ ${n} کار رو دوباره باز کرد`,
};

export function partnerOf(db: Db, user: UserRow): UserRow | undefined {
  return db.usersInNest(user.nest_id).find((u) => u.id !== user.id);
}

/** Who should hear about an item assigned to `who` (a user id, 'both' or 'pro'), excluding the actor. */
function recipients(db: Db, actor: UserRow, who: string): string[] {
  const users = db.usersInNest(actor.nest_id);
  const ids = who === 'both' || who === 'pro' ? users.map((u) => u.id) : [who];
  return ids.filter((id) => id !== actor.id && users.some((u) => u.id === id));
}

/** Sends the notifications a change deserves. Never throws. */
export async function onItemWritten(db: Db, push: Push, prev: Item | undefined, next: Item, actor: UserRow) {
  try {
    const partner = partnerOf(db, actor);
    if (!partner || next.deleted) return;
    const name = actor.name;
    const created = !prev || prev.deleted;

    switch (next.kind) {
      case 'note': {
        const d = next.data as KindData['note'];
        if (created) await push.notify(partner.id, { title: `💌 یادداشت از ${name}`, body: clip(d.text), tag: `note-${next.id}`, url: '/notes' }, 'notes');
        break;
      }
      case 'todo': {
        const d = next.data as KindData['todo'];
        const p = prev?.data as KindData['todo'] | undefined;
        if (created) {
          for (const id of recipients(db, actor, d.assignee))
            await push.notify(id, { title: `📝 کار جدید از ${name}`, body: d.title, tag: `todo-${next.id}`, url: '/todos' }, 'todos');
        } else if (p && !d.canceled && ((d.done && !p.done) || (d.doneCount ?? 0) > (p.doneCount ?? 0))) {
          await push.notify(partner.id, { title: `✅ ${name} انجامش داد`, body: d.title, tag: `todo-${next.id}`, url: '/todos' }, 'todos');
        }
        break;
      }
      case 'followup': {
        const d = next.data as KindData['followup'];
        const todo = db.item(d.todoId);
        // Closing without a comment: the to-do's own "done" notification already said it.
        if (!created || !todo || (d.type === 'done' && !d.text)) break;
        const t = todo.data as KindData['todo'];
        const title = FOLLOWUP_TITLES[d.type](name);
        const body = d.text ? `«${clip(t.title, 60)}» — ${clip(d.text)}` : t.title;
        // Same tag as the to-do's own notifications, so a newer one replaces the older.
        const payload = { title, body, tag: `todo-${todo.id}`, url: `/todos?open=${todo.id}` };
        const others = db.usersInNest(actor.nest_id).filter((u) => u.id !== actor.id);
        for (const u of others) await push.notify(u.id, payload, 'todos');
        break;
      }
      case 'fix': {
        const d = next.data as KindData['fix'];
        const p = prev?.data as KindData['fix'] | undefined;
        const place = FIX_PLACES.find((x) => x.id === d.place)?.name ?? d.place;
        if (created) {
          const urgent = d.urgency === 'urgent' ? '🚨 فوری: ' : '';
          await push.notify(partner.id, { title: `🔧 ${urgent}یه چیزی خرابه`, body: `${d.title} — ${place}`, tag: `fix-${next.id}`, url: '/fixes' }, 'fixes');
        } else if (p && d.status === 'fixed' && p.status !== 'fixed') {
          await push.notify(partner.id, { title: '🛠️ درست شد!', body: d.title, tag: `fix-${next.id}`, url: '/fixes' }, 'fixes');
        }
        break;
      }
      case 'shopping': {
        const d = next.data as KindData['shopping'];
        if (created) await push.notify(partner.id, { title: `🛒 ${name} به لیست خرید اضافه کرد`, body: d.title, tag: 'shopping', url: '/shopping' }, 'shopping');
        break;
      }
      case 'contribution': {
        const d = next.data as KindData['contribution'];
        const goal = db.item(d.goalId);
        if (created && goal && d.amount > 0) {
          const g = goal.data as KindData['goal'];
          await push.notify(partner.id, { title: `💰 ${name} پس‌انداز کرد`, body: `${faNum.format(d.amount)} تومان برای «${g.title}»`, tag: `goal-${goal.id}`, url: '/goals' }, 'goals');
        }
        break;
      }
      case 'memory': {
        const d = next.data as KindData['memory'];
        if (created) await push.notify(partner.id, { title: `📸 ${name} یه خاطره ثبت کرد`, body: clip(d.title || d.caption || 'یه عکس جدید'), tag: `memory-${next.id}`, url: '/memories' }, 'memories');
        break;
      }
      case 'mood': {
        const d = next.data as KindData['mood'];
        const p = prev?.data as KindData['mood'] | undefined;
        if (created || p?.mood !== d.mood) {
          const m = MOODS[d.mood];
          await push.notify(partner.id, { title: `${m.emoji} حال امروز ${name}`, body: d.note ? `${m.label} — ${clip(d.note)}` : m.label, tag: 'mood', url: '/' }, 'moods');
        }
        break;
      }
      case 'date': {
        const d = next.data as KindData['date'];
        if (created) await push.notify(partner.id, { title: `${d.emoji} روز خاص جدید`, body: d.title, tag: `date-${next.id}`, url: '/dates' }, 'dates');
        break;
      }
    }
  } catch (err) {
    console.warn('[events] notification failed', err);
  }
}

/**
 * Heart notifications: the first heart notifies right away; taps within the next
 * 20 seconds are folded into one follow-up so the phone doesn't buzz fifty times.
 */
export function createHeartNotifier(push: Push, windowMs = 20_000) {
  const pending = new Map<string, { timer: NodeJS.Timeout; latest: number; sent: number; from: string }>();

  const payload = (from: string, count: number) => ({
    title: `❤️ ${from}`,
    body: count > 1 ? `امروز ${faNum.format(count)} تا قلب برات فرستاده` : 'برات یه قلب فرستاد',
    tag: 'heart',
    url: '/hearts',
  });

  return {
    heart(toUserId: string, fromName: string, todayCount: number) {
      const p = pending.get(toUserId);
      if (p) {
        p.latest = todayCount;
        p.from = fromName;
        return;
      }
      void push.notify(toUserId, payload(fromName, todayCount), 'hearts');
      const entry = {
        latest: todayCount,
        sent: todayCount,
        from: fromName,
        timer: setTimeout(() => {
          pending.delete(toUserId);
          if (entry.latest > entry.sent) void push.notify(toUserId, payload(entry.from, entry.latest), 'hearts');
        }, windowMs),
      };
      entry.timer.unref();
      pending.set(toUserId, entry);
    },
    close() {
      for (const p of pending.values()) clearTimeout(p.timer);
      pending.clear();
    },
  };
}
