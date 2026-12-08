import { MOODS, type MoodKey } from '../../../shared/schema.ts';
import { addDays, tehranDay } from '../../../shared/time.ts';
import { relDay } from '../lib/fa.ts';
import { moodId } from '../lib/logic.ts';
import { useNest } from '../lib/store.ts';
import { Screen, Section, usePeople } from '../ui/components.tsx';
import { MoodPicker } from '../ui/mood.tsx';

export function Moods() {
  const { items } = useNest();
  const { me, partner } = usePeople();
  const today = tehranDay();
  const days = Array.from({ length: 30 }, (_, i) => addDays(today, -i));
  const moodOf = (uid: string | undefined, day: string) => {
    const it = uid ? items[moodId(uid, day)] : undefined;
    return it?.kind === 'mood' ? MOODS[(it.data as { mood: MoodKey }).mood] : undefined;
  };

  return (
    <Screen title="حال‌وهوا" subtitle="هر روز حالت رو ثبت کن تا همسرت بدونه" back="/more">
      <MoodPicker />
      <Section title="۳۰ روز اخیر">
        <div className="list">
          <div className="list-row mood-row head">
            <span className="grow muted small">روز</span>
            <span className="mood-cell">{me.avatar}</span>
            {partner && <span className="mood-cell">{partner.avatar}</span>}
          </div>
          {days.map((d) => {
            const a = moodOf(me.id, d);
            const b = moodOf(partner?.id, d);
            return (
              <div key={d} className="list-row mood-row">
                <span className="grow">{relDay(d)}</span>
                <span className="mood-cell" title={a?.label}>
                  {a?.emoji ?? <i className="dot" />}
                </span>
                {partner && (
                  <span className="mood-cell" title={b?.label}>
                    {b?.emoji ?? <i className="dot" />}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </Section>
    </Screen>
  );
}
