import type { MoodKey } from '../../../shared/schema.ts';

/** 3D icons from Microsoft's Fluent Emoji (MIT), served from /3d. */
export type Art =
  | 'red-heart' | 'sparkling-heart' | 'shopping-cart' | 'check-mark-button' | 'love-letter' | 'envelope-with-arrow'
  | 'wrench' | 'hammer-and-wrench' | 'money-bag' | 'bullseye' | 'birthday-cake' | 'spiral-calendar' | 'camera-with-flash'
  | 'framed-picture' | 'open-book' | 'magnifying-glass-tilted-left' | 'gear' | 'bell' | 'mobile-phone' | 'fire' | 'key'
  | 'glowing-star' | 'seedling' | 'party-popper' | 'leaf-fluttering-in-wind' | 'wrapped-gift'
  | 'smiling-face-with-hearts' | 'smiling-face-with-smiling-eyes' | 'relieved-face' | 'sleeping-face' | 'exploding-head'
  | 'pensive-face' | 'face-with-thermometer' | 'face-with-steam-from-nose' | 'pleading-face';

export const MOOD_ART: Record<MoodKey, Art> = {
  love: 'smiling-face-with-hearts',
  happy: 'smiling-face-with-smiling-eyes',
  calm: 'relieved-face',
  tired: 'sleeping-face',
  busy: 'exploding-head',
  sad: 'pensive-face',
  sick: 'face-with-thermometer',
  angry: 'face-with-steam-from-nose',
  miss: 'pleading-face',
};

export function E3D({ name, size = 40, className }: { name: Art; size?: number; className?: string }) {
  return <img className={`e3d ${className ?? ''}`} src={`/3d/${name}.png`} width={size} height={size} alt="" aria-hidden="true" draggable={false} decoding="async" />;
}
