import { navigate } from '../lib/router.ts';
import { Screen } from '../ui/components.tsx';
import { E3D, type Art } from '../ui/e3d.tsx';
import { Icon } from '../ui/icons.tsx';

const GROUPS: { title: string; rows: { to: string; art: Art; title: string; text: string }[] }[] = [
  {
    title: 'ما دو تا',
    rows: [
      { to: '/hearts', art: 'red-heart', title: 'قلب‌ها', text: 'شمارنده و آمار' },
      { to: '/moods', art: 'smiling-face-with-hearts', title: 'حال‌وهوا', text: 'حال هر روزمون' },
      { to: '/memories', art: 'camera-with-flash', title: 'خاطره‌ها', text: 'عکس‌ها و لحظه‌هامون' },
      { to: '/dates', art: 'birthday-cake', title: 'روزهای خاص', text: 'تولد، سالگرد، شمارنده' },
    ],
  },
  {
    title: 'خونه',
    rows: [
      { to: '/fixes', art: 'hammer-and-wrench', title: 'تعمیرات', text: 'چیزهایی که باید درست بشن' },
      { to: '/goals', art: 'money-bag', title: 'هدف‌ها', text: 'پس‌انداز برای خریدهای بزرگ' },
    ],
  },
  {
    title: 'مرور',
    rows: [
      { to: '/calendar', art: 'spiral-calendar', title: 'تقویم ما', text: 'همه چیز، روز به روز' },
      { to: '/recap', art: 'open-book', title: 'خلاصه‌ی ماه', text: 'ماهمون چطور گذشت' },
      { to: '/search', art: 'magnifying-glass-tilted-left', title: 'جستجو', text: 'پیدا کردن هر چیزی' },
      { to: '/settings', art: 'gear', title: 'تنظیمات', text: 'پروفایل، عکس‌ها، اعلان‌ها، پشتیبان' },
    ],
  },
];

export function More() {
  return (
    <Screen title="بیشتر">
      {GROUPS.map((g) => (
        <section key={g.title} className="more-group">
          <h2 className="group-title">{g.title}</h2>
          <div className="list">
            {g.rows.map((r) => (
              <button key={r.to} className="list-row more-row" onClick={() => navigate(r.to)}>
                <E3D name={r.art} size={38} />
                <span className="grow house-main">
                  <b className="title">{r.title}</b>
                  <small className="muted tiny">{r.text}</small>
                </span>
                <Icon name="next" size={16} className="house-chev" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </Screen>
  );
}
