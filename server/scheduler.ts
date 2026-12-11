import fs from 'node:fs';
import path from 'node:path';
import { photoRefs, type KindData } from '../shared/schema.ts';
import { JALALI_MONTHS, dayToJalali } from '../shared/jalali.ts';
import { dayDiff, nextOccurrence, tehranDay, tehranHour } from '../shared/time.ts';
import type { Db } from './db.ts';
import type { Push } from './push.ts';

const faNum = new Intl.NumberFormat('fa-IR');
const KEEP_BACKUPS = 14;

/** Reminders, special-date alerts, daily backups and clean-up. `tick` runs once a minute. */
export function createScheduler(db: Db, push: Push, dataDir: string) {
  const usersOf = (nestId: string) => db.usersInNest(nestId).map((u) => u.id);

  async function todoReminders(now: number) {
    for (const item of db.liveItemsOfKind('todo')) {
      const d = item.data as KindData['todo'];
      if (d.done || !d.remindAt || d.remindAt > now || d.remindAt < now - 6 * 3_600_000) continue;
      const key = `todo:${item.id}:${d.remindAt}`;
      if (db.wasSent(key)) continue;
      db.markSent(key, now);
      const to = d.assignee === 'both' ? usersOf(item.nestId) : [d.assignee];
      for (const id of to) await push.notify(id, { title: '⏰ یادآوری', body: d.title, tag: `todo-${item.id}`, url: '/todos' }, 'reminders');
    }
  }

  async function dateReminders(now: number) {
    const today = tehranDay(now);
    for (const item of db.liveItemsOfKind('date')) {
      const d = item.data as KindData['date'];
      const occ = nextOccurrence(d, today);
      if (!occ) continue;
      const diff = dayDiff(today, occ);
      if (diff !== 0 && diff !== 1 && diff !== 7) continue;
      const key = `date:${item.id}:${occ}:${diff}`;
      if (db.wasSent(key)) continue;
      db.markSent(key, now);
      const years = dayToJalali(occ).jy - d.jy;
      let payload;
      if (diff === 0) {
        const body =
          d.type === 'anniversary' && d.yearly && years > 0
            ? `${faNum.format(years)} سال گذشت 💞`
            : d.type === 'birthday'
              ? 'تولدت مبارک! 🎂'
              : 'یادت نره جشن بگیریم 🎉';
        payload = { title: `${d.emoji} امروز: ${d.title}`, body };
      } else if (diff === 1) {
        payload = { title: `${d.emoji} فردا: ${d.title}`, body: 'آماده‌ای؟ 🎁' };
      } else {
        payload = { title: `${d.emoji} یک هفته تا ${d.title}`, body: 'وقت برنامه‌ریزیه ✨' };
      }
      for (const id of usersOf(item.nestId)) await push.notify(id, { ...payload, tag: `date-${item.id}`, url: '/dates' }, 'dates');
    }

    // On the first day of each Shamsi month: last month's recap is ready.
    const j = dayToJalali(today);
    if (j.jd === 1) {
      const lastMonth = JALALI_MONTHS[(j.jm + 10) % 12];
      for (const { id: nestId } of db.raw.prepare('SELECT id FROM nests').all() as { id: string }[]) {
        const key = `recap:${nestId}:${j.jy}-${j.jm}`;
        if (db.wasSent(key)) continue;
        db.markSent(key, now);
        for (const id of usersOf(nestId))
          await push.notify(id, { title: `📖 خلاصه‌ی ${lastMonth} ما آماده‌ست`, body: 'ببین این ماه چقدر قلب و خاطره داشتیم 💝', tag: 'recap', url: '/recap' }, 'recap');
      }
    }

    // Every hundredth day together.
    const nests = db.raw.prepare('SELECT id, started_on FROM nests WHERE started_on IS NOT NULL').all() as { id: string; started_on: string }[];
    for (const n of nests) {
      const days = dayDiff(n.started_on, today);
      if (days <= 0 || days % 100 !== 0) continue;
      const key = `together:${n.id}:${days}`;
      if (db.wasSent(key)) continue;
      db.markSent(key, now);
      for (const id of usersOf(n.id))
        await push.notify(id, { title: `💞 ${faNum.format(days)} روز با هم!`, body: 'و هنوز اول راهیم ❤️', tag: 'together', url: '/' }, 'dates');
    }
  }

  function backup(today: string) {
    const dir = path.join(dataDir, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `nest-${today}.db`);
    if (!fs.existsSync(file)) db.raw.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
    const files = fs.readdirSync(dir).filter((f) => /^nest-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
    for (const f of files.slice(0, Math.max(0, files.length - KEEP_BACKUPS))) fs.rmSync(path.join(dir, f));
  }

  /** Deletes photos no live item points to (after a day's grace period). */
  function collectUploads(now: number) {
    const used = new Set<string>();
    for (const kind of ['memory', 'fix', 'goal'] as const)
      for (const item of db.liveItemsOfKind(kind)) for (const id of photoRefs(item)) used.add(id);
    const old = db.raw.prepare('SELECT id FROM uploads WHERE created_at < ?').all(now - 86_400_000) as { id: string }[];
    for (const { id } of old) {
      if (used.has(id)) continue;
      fs.rmSync(path.join(dataDir, 'uploads', id), { force: true });
      db.raw.prepare('DELETE FROM uploads WHERE id = ?').run(id);
    }
  }

  function maintenance(now: number) {
    const today = tehranDay(now);
    if (db.getMeta('maintenance') === today) return;
    db.setMeta('maintenance', today);
    try {
      backup(today);
      collectUploads(now);
      db.raw.prepare('DELETE FROM sessions WHERE last_seen < ?').run(now - 400 * 86_400_000);
      db.raw.prepare('DELETE FROM sent WHERE at < ?').run(now - 90 * 86_400_000);
    } catch (err) {
      console.error('[maintenance] failed', err);
    }
  }

  async function tick(now = Date.now()) {
    try {
      await todoReminders(now);
      if (tehranHour(now) >= 9) await dateReminders(now);
      maintenance(now);
    } catch (err) {
      console.error('[scheduler] tick failed', err);
    }
  }

  let timer: NodeJS.Timeout | undefined;
  return {
    tick,
    start() {
      void tick();
      timer = setInterval(() => void tick(), 60_000);
      timer.unref();
    },
    stop() {
      if (timer) clearInterval(timer);
    },
  };
}
