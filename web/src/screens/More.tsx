import { navigate } from '../lib/router.ts';
import { Screen } from '../ui/components.tsx';

const TILES = [
  { to: '/fixes', emoji: '🔧', title: 'تعمیرات', text: 'چیزهایی که باید درست بشن' },
  { to: '/goals', emoji: '🎯', title: 'هدف‌ها', text: 'پس‌انداز برای خریدهای بزرگ' },
  { to: '/dates', emoji: '🎂', title: 'روزهای خاص', text: 'تولد، سالگرد، شمارنده' },
  { to: '/memories', emoji: '📸', title: 'خاطره‌ها', text: 'عکس‌ها و لحظه‌هامون' },
  { to: '/moods', emoji: '🌤️', title: 'حال‌وهوا', text: 'حال هر روزمون' },
  { to: '/hearts', emoji: '❤️', title: 'قلب‌ها', text: 'شمارنده و آمار' },
  { to: '/settings', emoji: '⚙️', title: 'تنظیمات', text: 'پروفایل، اعلان‌ها، پشتیبان' },
];

export function More() {
  return (
    <Screen title="بیشتر">
      <div className="more-grid">
        {TILES.map((t) => (
          <button key={t.to} className="card more-tile" onClick={() => navigate(t.to)}>
            <span>{t.emoji}</span>
            <b>{t.title}</b>
            <small className="muted">{t.text}</small>
          </button>
        ))}
      </div>
    </Screen>
  );
}
