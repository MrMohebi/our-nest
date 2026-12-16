import { MOODS, type MoodKey } from '../../../shared/schema.ts';
import { tehranDay } from '../../../shared/time.ts';
import { moodId } from '../lib/logic.ts';
import { put, useNest } from '../lib/store.ts';
import { E3D, MOOD_ART } from './e3d.tsx';

export function useMood(userId: string | undefined, day = tehranDay()) {
  const { items } = useNest();
  if (!userId) return undefined;
  const item = items[moodId(userId, day)];
  return item?.kind === 'mood' ? (item.data as { mood: MoodKey; note?: string }) : undefined;
}

export function MoodPicker() {
  const { session } = useNest();
  const me = session!.me.id;
  const day = tehranDay();
  const mine = useMood(me, day);
  return (
    <div className="mood-picker">
      {(Object.keys(MOODS) as MoodKey[]).map((k) => (
        <button key={k} className={mine?.mood === k ? 'on' : ''} onClick={() => put('mood', { day, mood: k, note: mine?.note }, moodId(me, day))} aria-label={MOODS[k].label}>
          <span>
            <E3D name={MOOD_ART[k]} size={34} />
          </span>
          <small>{MOODS[k].label}</small>
        </button>
      ))}
    </div>
  );
}
