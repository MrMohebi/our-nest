import { z } from 'zod';
import { isEmoji } from './emoji.ts';

const text = (max: number) => z.string().trim().max(max);
const required = (max: number) => z.string().trim().min(1).max(max);
const ref = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const money = z.number().int().min(0).max(1e13);
const timestamp = z.number().int().min(0);
/** Any single emoji, including skin tones, flags and ZWJ sequences. */
export const emojiSchema = z.string().refine(isEmoji, 'must be a single emoji');
/** A user id, or 'both'. Fix-it items may also use 'pro' (a repair person). */
const who = z.string().regex(/^([A-Za-z0-9_-]{1,80})$/);

export const MOODS = {
  love: { emoji: '🥰', label: 'عاشق' },
  happy: { emoji: '😊', label: 'خوشحال' },
  calm: { emoji: '😌', label: 'آروم' },
  tired: { emoji: '😴', label: 'خسته' },
  busy: { emoji: '🤯', label: 'سرشلوغ' },
  sad: { emoji: '😔', label: 'دلگیر' },
  sick: { emoji: '🤒', label: 'ناخوش' },
  angry: { emoji: '😤', label: 'کلافه' },
  miss: { emoji: '🥺', label: 'دلتنگ' },
} as const;
export type MoodKey = keyof typeof MOODS;
const moodKeys = Object.keys(MOODS) as [MoodKey, ...MoodKey[]];

export const NOTE_COLORS = ['rose', 'peach', 'butter', 'mint', 'sky', 'lilac'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export const BUILTIN_CATEGORIES = [
  { id: 'grocery', name: 'خواربار', emoji: '🥦' },
  { id: 'home', name: 'خانه و نظافت', emoji: '🧺' },
  { id: 'big', name: 'خریدهای بزرگ', emoji: '📦' },
  { id: 'health', name: 'دارو و بهداشت', emoji: '💊' },
  { id: 'clothes', name: 'پوشاک', emoji: '👗' },
  { id: 'gift', name: 'هدیه', emoji: '🎁' },
] as const;

export const FIX_PLACES = [
  { id: 'kitchen', name: 'آشپزخانه', emoji: '🍳' },
  { id: 'bathroom', name: 'حمام و دستشویی', emoji: '🚿' },
  { id: 'living', name: 'پذیرایی', emoji: '🛋️' },
  { id: 'bedroom', name: 'اتاق خواب', emoji: '🛏️' },
  { id: 'electric', name: 'برق و روشنایی', emoji: '💡' },
  { id: 'car', name: 'ماشین', emoji: '🚗' },
  { id: 'appliance', name: 'لوازم خانگی', emoji: '🧊' },
  { id: 'other', name: 'سایر', emoji: '🧰' },
] as const;

export const FOLLOWUP_TYPES = ['note', 'blocked', 'unblocked', 'done', 'canceled', 'reopened'] as const;
export type FollowupType = (typeof FOLLOWUP_TYPES)[number];
/** Follow-up types that mean nothing without a comment. */
const TEXT_REQUIRED: readonly FollowupType[] = ['note', 'blocked'];

export const kindSchemas = {
  shopping: z.object({
    title: required(200),
    category: required(80),
    qty: text(40).optional(),
    note: text(500).optional(),
    price: money.optional(),
    done: z.boolean(),
    doneBy: ref.optional(),
    doneAt: timestamp.optional(),
  }),
  /**
   * A shopping category. Custom categories use their own id. A built-in category is
   * edited by an item with id `builtin-<id>` (see BUILTIN_CATEGORIES); `hidden` deletes it.
   */
  category: z.object({
    name: required(40),
    emoji: emojiSchema,
    order: z.number(),
    hidden: z.boolean().optional(),
  }),
  todo: z.object({
    title: required(200),
    note: text(1000).optional(),
    assignee: who,
    /** 'day': `date` is the due date. 'someday': no due date. 'range' (older items): due on `endDate`. */
    scope: z.enum(['day', 'range', 'someday']),
    date: day.optional(),
    endDate: day.optional(),
    repeat: z.enum(['none', 'daily', 'weekly', 'monthly']),
    remindAt: timestamp.optional(),
    done: z.boolean(),
    doneAt: timestamp.optional(),
    doneBy: ref.optional(),
    doneCount: z.number().int().min(0).optional(),
    /** Someone reported a blocker (see follow-ups) that is not resolved yet. */
    blocked: z.boolean().optional(),
    /** Closed without being done ("we dropped it"). Always together with `done`. */
    canceled: z.boolean().optional(),
  }),
  /**
   * A follow-up under a to-do: a progress note, a reported blocker, or a record of the
   * to-do being closed, reopened or unblocked, with an optional comment.
   */
  followup: z
    .object({
      todoId: ref,
      type: z.enum(FOLLOWUP_TYPES),
      text: text(1000),
    })
    .refine((f) => !TEXT_REQUIRED.includes(f.type) || f.text.length > 0, { message: 'text is required', path: ['text'] }),
  fix: z.object({
    title: required(200),
    place: required(80),
    note: text(1000).optional(),
    photo: ref.optional(),
    urgency: z.enum(['urgent', 'soon', 'whenever']),
    handler: who,
    proName: text(80).optional(),
    proPhone: text(30).optional(),
    estCost: money.optional(),
    realCost: money.optional(),
    status: z.enum(['open', 'progress', 'fixed']),
    fixedAt: timestamp.optional(),
  }),
  goal: z.object({
    title: required(200),
    emoji: emojiSchema.optional(),
    target: money,
    photo: ref.optional(),
    targetDate: day.optional(),
    note: text(1000).optional(),
    achievedAt: timestamp.optional(),
  }),
  contribution: z.object({
    goalId: ref,
    amount: z.number().int().min(-1e13).max(1e13),
    note: text(200).optional(),
  }),
  note: z.object({
    text: required(2000),
    color: z.enum(NOTE_COLORS),
    pinned: z.boolean(),
    seenAt: timestamp.optional(),
  }),
  date: z.object({
    title: required(100),
    emoji: emojiSchema,
    type: z.enum(['anniversary', 'birthday', 'other']),
    jy: z.number().int().min(1300).max(1500),
    jm: z.number().int().min(1).max(12),
    jd: z.number().int().min(1).max(31),
    yearly: z.boolean(),
  }),
  mood: z.object({
    day,
    mood: z.enum(moodKeys),
    note: text(200).optional(),
  }),
  memory: z.object({
    title: text(100).optional(),
    caption: text(2000),
    day,
    photos: z.array(ref).max(10),
  }),
} as const;

export type Kind = keyof typeof kindSchemas;
export const KINDS = Object.keys(kindSchemas) as Kind[];
export type KindData = { [K in Kind]: z.infer<(typeof kindSchemas)[K]> };

export interface Item<K extends Kind = Kind> {
  id: string;
  kind: K;
  data: KindData[K];
  createdBy: string;
  createdAt: number;
  updatedBy: string;
  updatedAt: number;
  deleted: boolean;
  seq: number;
}

/** Fields of an item that reference uploaded photos. */
export function photoRefs(item: { kind: Kind; data: unknown }): string[] {
  const d = item.data as Record<string, unknown>;
  if (item.kind === 'memory') return (d.photos as string[]) ?? [];
  if ((item.kind === 'fix' || item.kind === 'goal') && typeof d.photo === 'string') return [d.photo];
  return [];
}

export const PREF_KEYS = [
  'hearts', 'notes', 'todos', 'fixes', 'shopping', 'goals', 'memories', 'moods', 'reminders', 'dates', 'recap',
] as const;
export type PrefKey = (typeof PREF_KEYS)[number];
export const DEFAULT_PREFS: Record<PrefKey, boolean> = {
  hearts: true, notes: true, todos: true, fixes: true, shopping: false,
  goals: true, memories: true, moods: true, reminders: true, dates: true, recap: true,
};

export const prefsSchema = z.object(
  Object.fromEntries(PREF_KEYS.map((k) => [k, z.boolean().optional()])) as Record<PrefKey, z.ZodOptional<z.ZodBoolean>>,
);

/** Suggested avatars; any single emoji is accepted. */
export const AVATARS = ['🐻', '🐰', '🦊', '🐱', '🐼', '🦁', '🐨', '🐧', '🦋', '🌸', '🌙', '☀️', '👩', '👨', '👸', '🤴', '🌹', '💖'] as const;

export interface PublicUser {
  id: string;
  name: string;
  avatar: string;
  username: string;
}

export interface Me extends PublicUser {
  prefs: Record<PrefKey, boolean>;
}

export interface NestInfo {
  id: string;
  startedOn: string | null;
  /** Present only while the nest is waiting for the second partner. */
  inviteCode: string | null;
}

export interface Session {
  me: Me;
  partner: PublicUser | null;
  nest: NestInfo;
  /** Only for the native apps, on sign-in: their bearer token. */
  token?: string;
}

export interface HeartDay {
  day: string;
  counts: Record<string, number>;
}

export interface HeartStats {
  today: Record<string, number>;
  days: HeartDay[];
  total: Record<string, number>;
  streak: number;
}

/** Messages the server pushes over the WebSocket. */
export type ServerMessage =
  | { type: 'items'; items: Item[]; seq: number }
  | { type: 'heart'; from: string; today: Record<string, number> }
  | { type: 'presence'; online: string[] }
  | { type: 'session' };
