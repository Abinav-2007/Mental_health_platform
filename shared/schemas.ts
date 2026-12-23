import { z } from 'zod';

export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
const scale = z.number().int().min(1).max(5);

export const recordSchemas = {
  journal: z.object({
    title: z.string().trim().max(200).default(''),
    body: z.string().trim().min(1, 'Write something first').max(20000),
    written_at: z.string().datetime(),
  }),
  checkin: z.object({
    day,
    mood: scale, energy: scale, stress: scale, anxiety: scale, motivation: scale,
    sleep: scale.nullable().default(null),
    social: scale.nullable().default(null),
    // Hours slept: typed in, or read from a connected watch.
    sleep_hours: z.number().min(0).max(24).nullable().default(null),
    sleep_source: z.enum(['manual', 'watch']).nullable().default(null),
    note: z.string().trim().max(280).default(''),
    personalised: z.array(z.object({ question_id: z.string().uuid(), answer: scale })).max(5).default([]),
  }),
  habit: z.object({ name: z.string().trim().min(1).max(60), archived: z.boolean().default(false) }),
  habit_tick: z.object({ habit_id: z.string().uuid(), day, done: z.boolean() }),
  activity_log: z.object({
    activity: z.enum(['breathing', 'sounds', 'focus_game', 'thought_record', 'exercise', 'yoga']),
    day,
    duration_s: z.number().int().min(0).max(86400).default(0),
    exercise_id: z.string().uuid().nullable().default(null),
    // N09: optional one-tap "how do you feel" before and after.
    before: scale.nullable().default(null),
    after: scale.nullable().default(null),
  }),
  thought_record: z.object({
    day,
    situation: z.string().trim().min(1).max(2000),
    thought: z.string().trim().min(1).max(2000),
    evidence_for: z.string().trim().max(2000).default(''),
    evidence_against: z.string().trim().max(2000).default(''),
    alternative: z.string().trim().max(2000).default(''),
  }),
} as const;

export type RecordKind = keyof typeof recordSchemas;
export const RECORD_KINDS = Object.keys(recordSchemas) as RecordKind[];

export const changeSchema = z.object({
  change_id: z.string().uuid(),
  id: z.string().uuid(),
  kind: z.enum(RECORD_KINDS as [RecordKind, ...RecordKind[]]),
  base_rev: z.number().int().min(0),
  deleted: z.boolean().default(false),
  data: z.unknown().optional(),
});
export type Change = z.infer<typeof changeSchema>;

export const CONSENT_PURPOSES = ['P1_journal_ai', 'P2_personalisation', 'P3_chat_ai', 'P4_sharing'] as const;
export type Purpose = (typeof CONSENT_PURPOSES)[number];
export const PURPOSE_LABELS: Record<Purpose, { title: string; detail: string }> = {
  P1_journal_ai: { title: 'Journal reflection with AI', detail: 'When you press "Reflect on this", that one entry is sent to the AI service.' },
  P2_personalisation: { title: 'Personalisation with AI', detail: 'Your goals and confirmed About me items may be used by AI to tailor questions and the daily exercise.' },
  P3_chat_ai: { title: 'Chat with AI', detail: 'Your chat messages are sent to the AI service to write replies. Without this, chat uses fixed rules.' },
  P4_sharing: { title: 'Sharing with professionals', detail: 'Lets you create share packs for a professional you book. Turning this off blocks access to every pack at once.' },
};

export const GOALS = ['sleep', 'stress', 'focus', 'relationships', 'mood', 'exercise', 'work', 'study'] as const;
