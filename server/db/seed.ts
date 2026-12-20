// Synthetic seed (N07). Everything here is invented and labelled DEMO. Idempotent: does nothing if already seeded.
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool, Db } from './pool.js';
import { createPool, tx } from './pool.js';
import { loadConfig } from '../config.js';
import { migrate } from './migrate.js';
import { checkinId } from '../../shared/ids.js';
import { addDays } from '../../shared/wording.js';

export const DEMO_ACCOUNTS = {
  user: { email: 'asha@demo.local', password: 'DemoUser#2026', name: 'Asha (DEMO)' },
  user2: { email: 'ravi@demo.local', password: 'DemoUser#2026', name: 'Ravi (DEMO)' },
  pro: { email: 'dr.meera@demo.local', password: 'DemoPro#2026', name: 'Dr. Meera Iyer (DEMO)' },
  admin: { email: 'admin@demo.local', password: 'DemoAdmin#2026', name: 'Admin (DEMO)' },
} as const;
export const SYNTHETIC_PASSWORD = 'Synthetic#2026';

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (n: number) => Math.max(1, Math.min(5, Math.round(n)));

const QUOTES: [string, 'cheerful' | 'gentle'][] = [
  ['Small steps still move you forward.', 'cheerful'],
  ['You showed up today. That counts.', 'cheerful'],
  ['Notice one good thing, however small.', 'cheerful'],
  ['Rest is part of the work, not a break from it.', 'cheerful'],
  ['Curiosity is a kind of courage.', 'cheerful'],
  ['A slow day is still a day you lived.', 'cheerful'],
  ['Progress is rarely a straight line.', 'cheerful'],
  ['Today does not have to be perfect to be okay.', 'cheerful'],
  ['It is okay to have a hard day. You do not have to fix it right now.', 'gentle'],
  ['Be as kind to yourself as you would be to a friend.', 'gentle'],
  ['One breath at a time is enough.', 'gentle'],
  ['Heavy days pass, even when it does not feel that way.', 'gentle'],
  ['You do not have to carry this alone. Reaching out is a strength.', 'gentle'],
  ['Go gently today.', 'gentle'],
];

const EXERCISES = [
  { title: 'Three good things', text: 'Write down three things that went okay today, however small, and what made them possible.', kind: 'prompt', goals: ['mood'], time: 'evening', intensity: 'gentle' },
  { title: 'Name the worry', text: 'Write the one worry taking the most space right now. Then write one thing within your control about it.', kind: 'prompt', goals: ['stress', 'work', 'study'], time: 'any', intensity: 'normal' },
  { title: 'Five-minute walk', text: 'Step outside or walk around your room for five minutes. Notice three things you can see and two you can hear.', kind: 'task', goals: ['exercise', 'mood'], time: 'any', intensity: 'gentle' },
  { title: 'Wind-down hour', text: 'Pick a time tonight to put screens away. Write what you will do instead for the last 30 minutes before sleep.', kind: 'task', goals: ['sleep'], time: 'evening', intensity: 'gentle' },
  { title: 'One focused block', text: 'Choose one task and work on it for 25 minutes with notifications off. Afterwards, note how it went.', kind: 'task', goals: ['focus', 'work', 'study'], time: 'morning', intensity: 'normal' },
  { title: 'Reach out', text: 'Send a short message to someone you have not talked to in a while. It can be as simple as "thinking of you".', kind: 'task', goals: ['relationships'], time: 'afternoon', intensity: 'normal' },
  { title: 'Body check', text: 'Sit comfortably. Notice your shoulders, jaw and hands. Let each one soften for a breath or two.', kind: 'task', goals: ['stress'], time: 'any', intensity: 'gentle' },
  { title: 'What drained, what filled', text: 'List one thing that drained your energy today and one that filled it. Is there a small change for tomorrow?', kind: 'prompt', goals: ['mood', 'work'], time: 'evening', intensity: 'normal' },
  { title: 'Morning intention', text: 'Write one sentence about how you want to treat yourself today.', kind: 'prompt', goals: [], time: 'morning', intensity: 'gentle' },
  { title: 'Glass of water, deep breath', text: 'Drink a glass of water slowly and take three unhurried breaths before your next task.', kind: 'task', goals: [], time: 'any', intensity: 'gentle' },
  { title: 'Study reset', text: 'Write down what you finished today, even partly. Then pick the first small step for tomorrow.', kind: 'prompt', goals: ['study'], time: 'evening', intensity: 'normal' },
  { title: 'Kind words', text: 'Think of a recent moment you were hard on yourself. Write what a supportive friend would have said instead.', kind: 'prompt', goals: ['mood', 'stress'], time: 'any', intensity: 'gentle' },
];

const QUESTIONS: [string, string, boolean][] = [
  ['How rested did you feel when you woke up?', 'sleep', false],
  ['How easy was it to fall asleep last night?', 'sleep', false],
  ['How manageable did your workload feel today?', 'work', false],
  ['How supported did you feel at work today?', 'work', true],
  ['How confident do you feel about your studies this week?', 'study', false],
  ['How much did exam worries take up your thoughts today?', 'study', true],
  ['How connected did you feel to friends today?', 'relationships', false],
  ['How comfortable did things feel with your family today?', 'family', true],
  ['How much did money worries come up today?', 'money', true],
  ['How well could you focus on one thing at a time?', 'focus', false],
  ['How much time did you spend moving your body?', 'exercise', false],
  ['How tense did your body feel today?', 'stress', false],
  ['How much space did you get for yourself today?', 'stress', false],
  ['How steady did your mood feel through the day?', 'mood', false],
  ['How well did you look after your physical health today?', 'health', false],
  ['How much did you enjoy something today?', 'mood', false],
];

const SOUNDS = [
  { title: 'White noise', generator: 'white' },
  { title: 'Soft pink noise', generator: 'pink' },
  { title: 'Deep brown noise', generator: 'brown' },
  { title: 'Slow waves', generator: 'waves' },
  { title: 'Low hum', generator: 'hum' },
].map((s) => ({ ...s, licence: 'CC0 1.0 (generated)', licence_note: 'Synthesised live in your browser by this app\'s own code (Web Audio API). No third-party recording is used.' }));

const JOURNAL: [string, string][] = [
  ['Long day', 'Work was stressful today. The deadline moved up and my manager wanted changes. I felt tense all afternoon but a short walk in the evening helped a bit.'],
  ['Exam prep', 'Studied for the exam most of the day. I keep worrying I have not covered enough. Made a plan for tomorrow, which made me feel a little calmer.'],
  ['Slept badly', 'Could not sleep until 2am. Felt tired and drained the whole day and snapped at my brother. Want to fix my sleep routine.'],
  ['Good chat', 'Had a long call with a friend I had not spoken to in months. Felt happy and grateful afterwards. We plan to meet next week.'],
  ['Family dinner', 'Dinner with family was nice but my parents asked about my plans again and I felt a bit of pressure. Still glad we ate together.'],
  ['Quiet Sunday', 'Did very little today. Read a book, did some yoga. Felt calm and rested for the first time in a while.'],
  ['Money stress', 'Rent is due and the salary is late again. Worried about bills. Wrote a list of expenses which helped me see it more clearly.'],
  ['Feeling low', 'Felt down most of the day without a clear reason. Cried a little in the evening. Tried breathing for a few minutes.'],
  ['Small win', 'Finished the assignment I had been avoiding. Proud of myself. Went for a run to celebrate.'],
  ['Lonely evening', 'Everyone seemed busy tonight and I felt lonely. Watched something to distract myself. Maybe I will message a friend tomorrow.'],
  ['Headache', 'Had a headache most of the day and felt ill. Took it easy and slept early.'],
  ['Meeting went well', 'The meeting at the office went better than expected. Colleague appreciated my work. Feeling hopeful about the project.'],
];

const CITIES: Record<string, [number, number]> = { Chennai: [13.0827, 80.2707], Bengaluru: [12.9716, 77.5946], Mumbai: [19.076, 72.8777] };
const EVENT_TEMPLATES: { title: string; category: string; sensitive: boolean; desc: string }[] = [
  { title: 'Community mental-health awareness walk', category: 'mental_health', sensitive: true, desc: 'A morning walk with short talks on looking after your mind. Open to all.' },
  { title: 'Carnatic music evening', category: 'cultural', sensitive: false, desc: 'An evening of classical music by local students.' },
  { title: 'Drug-free youth awareness session', category: 'anti_narcotics', sensitive: true, desc: 'Talks and a Q&A on substance misuse, with information on where to get help.' },
  { title: 'Temple festival volunteering', category: 'religious', sensitive: false, desc: 'Help with seating and water stations during the festival.' },
  { title: 'Beginner yoga in the park', category: 'wellness', sensitive: false, desc: 'A gentle one-hour yoga session for beginners. Bring a mat.' },
  { title: 'Neighbourhood clean-up', category: 'community', sensitive: false, desc: 'Join neighbours to clean up the local park. Gloves provided.' },
  { title: 'Peer support circle (facilitated)', category: 'mental_health', sensitive: true, desc: 'A small facilitated group to share and listen. Not therapy.' },
];

async function hash(pw: string) { return bcrypt.hash(pw, 12); }

async function insertUser(c: Db, email: string, pwHash: string, role: string, name: string, goals: string[] = [], synthetic = true) {
  const { rows } = await c.query(
    'insert into users (email, password_hash, role, display_name, local_key, goals, is_synthetic) values ($1,$2,$3,$4,$5,$6,$7) returning id',
    [email, pwHash, role, name, randomBytes(32).toString('base64'), goals, synthetic]);
  return rows[0].id as string;
}

// Bulk insert records in chunks.
async function insertRecords(c: Db, rows: [string, string, string, unknown, string][]) {
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const vals: unknown[] = [];
    const ph = chunk.map((r, j) => {
      vals.push(...r);
      const b = j * 5;
      return `($${b + 1}, $${b + 2}, $${b + 3}, 1, $${b + 4}, 0, $${b + 5}, $${b + 5})`;
    });
    await c.query(`insert into records (id, user_id, kind, rev, data, consent_version, created_at, updated_at) values ${ph.join(',')}`, vals);
  }
}

function userHistory(userId: string, rand: () => number, today: string, opts: { days: number; worseningLastWeek?: boolean; skip?: string[] }) {
  const recs: [string, string, string, unknown, string][] = [];
  let base = 3 + (rand() - 0.5);
  for (let i = opts.days; i >= 1; i--) {
    const day = addDays(today, -i);
    if (opts.skip?.includes(day)) continue;
    if (!opts.worseningLastWeek && rand() < 0.18) continue; // synthetic users skip ~18% of days
    base = Math.max(1.5, Math.min(4.5, base + (rand() - 0.5) * 0.6));
    let m = base + (rand() - 0.5) * 1.2;
    let stress = 6 - base + (rand() - 0.5) * 1.2;
    if (opts.worseningLastWeek && i <= 7) { m = 2 + (rand() - 0.5) * 0.6; stress = 4.4 + rand() * 0.6; }
    else if (opts.worseningLastWeek && i <= 14) { m = 3.6 + (rand() - 0.5) * 0.6; stress = 2.4 + (rand() - 0.5) * 0.6; }
    const at = `${day}T20:00:00+05:30`;
    recs.push([checkinId(userId, day), userId, 'checkin', {
      day, mood: clamp(m), energy: clamp(m + (rand() - 0.5)), stress: clamp(stress), anxiety: clamp(stress - 0.3 + (rand() - 0.5)),
      motivation: clamp(m + (rand() - 0.5)), sleep: rand() < 0.6 ? clamp(m + (rand() - 0.5) * 2) : null, social: rand() < 0.5 ? clamp(m + (rand() - 0.5) * 2) : null,
      note: '', personalised: [],
    }, at]);
    if (rand() < 0.33) {
      const [title, body] = JOURNAL[Math.floor(rand() * JOURNAL.length)];
      recs.push([crypto.randomUUID(), userId, 'journal', { title, body, written_at: new Date(`${day}T21:00:00+05:30`).toISOString() }, at]);
    }
    if (rand() < 0.4) {
      const act = ['breathing', 'sounds', 'focus_game', 'exercise'][Math.floor(rand() * 4)];
      recs.push([crypto.randomUUID(), userId, 'activity_log', { activity: act, day, duration_s: 120 + Math.floor(rand() * 400), exercise_id: null }, at]);
    }
  }
  return recs;
}

export async function seedBase(pool: Pool, opts: { log?: (s: string) => void; syntheticUsers?: number; today?: string } = {}) {
  const log = opts.log ?? (() => {});
  const done = await pool.query('select 1 from users where email = $1', [DEMO_ACCOUNTS.admin.email]);
  if (done.rows.length) { log('seed: already present, skipping'); return false; }
  const today = opts.today ?? new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); // IST date
  const rand = rng(20261220);
  const [uHash, pHash, aHash, sHash] = await Promise.all([hash(DEMO_ACCOUNTS.user.password), hash(DEMO_ACCOUNTS.pro.password), hash(DEMO_ACCOUNTS.admin.password), hash(SYNTHETIC_PASSWORD)]);
  await tx(pool, async (c) => {
    for (const [text, tone] of QUOTES) await c.query(`insert into content_items (type, body) values ('quote', $1)`, [{ text, tone, source: 'App library (original)' }]);
    for (const e of EXERCISES) await c.query(`insert into content_items (type, body) values ('exercise', $1)`, [e]);
    for (const [text, topic, sensitive] of QUESTIONS) await c.query(`insert into content_items (type, body) values ('question', $1)`, [{ text, topic, sensitive }]);
    for (const s of SOUNDS) await c.query(`insert into content_items (type, body) values ('sound', $1)`, [s]);

    // ~20 synthetic events across 3 cities, a few already expired to show auto-hiding.
    let n = 0;
    for (const [city, [lat, lng]] of Object.entries(CITIES)) {
      for (const t of EVENT_TEMPLATES) {
        n++;
        const start = new Date(`${addDays(today, (n * 3) % 40 - 3)}T10:00:00+05:30`);
        const expired = n % 9 === 0;
        await c.query(
          `insert into events (title, description, category, city, venue, lat, lng, starts_at, ends_at, source_url, last_verified, expires_at, sensitive)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
          [`${t.title} (DEMO)`, t.desc, t.category, city, `${['Community hall', 'City park', 'Public library', 'Cultural centre'][n % 4]}, ${city}`,
            lat + (rand() - 0.5) * 0.2, lng + (rand() - 0.5) * 0.2, start, new Date(start.getTime() + 2 * 3600_000),
            `https://example.org/demo-events/${n}`, addDays(today, -(n % 10)), expired ? new Date(Date.now() - 86400_000) : new Date(start.getTime() + 3 * 3600_000), t.sensitive]);
      }
    }

    await insertUser(c, DEMO_ACCOUNTS.admin.email, aHash, 'admin', DEMO_ACCOUNTS.admin.name);

    const pros: { email: string; name: string; role: string; reg: string; registry: string; status: string; bio: string; langs: string; hash: string }[] = [
      { email: DEMO_ACCOUNTS.pro.email, name: DEMO_ACCOUNTS.pro.name, role: 'clinical_psychologist', reg: 'RCI-DEMO-10234', registry: 'RCI', status: 'verified', bio: 'Works with stress, study pressure and sleep.', langs: 'English, Tamil', hash: pHash },
      { email: 'dr.arjun@demo.local', name: 'Dr. Arjun Rao (DEMO)', role: 'psychiatrist', reg: 'KMC-DEMO-55821', registry: 'NMC / State Medical Council', status: 'verified', bio: 'Psychiatrist (medical doctor). Sleep and mood.', langs: 'English, Kannada, Hindi', hash: sHash },
      { email: 'neha.counsel@demo.local', name: 'Neha Shah (DEMO)', role: 'counsellor', reg: 'CNS-DEMO-0912', registry: 'Varies (no single registry)', status: 'verified', bio: 'Counsellor focused on relationships and work stress.', langs: 'English, Hindi, Gujarati', hash: sHash },
      { email: 'pending.pro@demo.local', name: 'Kiran Das (DEMO)', role: 'counsellor', reg: 'CNS-DEMO-7781', registry: 'Varies (no single registry)', status: 'pending', bio: 'Awaiting verification.', langs: 'English, Bengali', hash: sHash },
    ];
    const proIds: string[] = [];
    for (const p of pros) {
      const id = await insertUser(c, p.email, p.hash, 'professional', p.name);
      proIds.push(id);
      await c.query(`insert into professional_profiles (user_id, role_type, registry, registration_no, bio, languages, verification_status, evidence_note, decided_at)
                     values ($1,$2,$3,$4,$5,$9,$6,$7,$8)`,
        [id, p.role, p.registry, p.reg, p.bio, p.status, p.status === 'verified' ? 'DEMO: synthetic registration number; no real registry check performed.' : null, p.status === 'verified' ? new Date() : null, p.langs]);
      // Open slots over the next two weeks, 4pm and 6pm IST on alternate days.
      for (let d = 1; d <= 14; d += 2) for (const hr of ['16:00', '18:00']) {
        const s = new Date(`${addDays(today, d)}T${hr}:00+05:30`);
        await c.query('insert into slots (pro_id, starts_at, ends_at) values ($1,$2,$3)', [id, s, new Date(s.getTime() + 50 * 60_000)]);
      }
    }

    // Main demo user: worsening last week with two missing days, a past session and a share pack.
    const asha = await insertUser(c, DEMO_ACCOUNTS.user.email, uHash, 'user', DEMO_ACCOUNTS.user.name, ['stress', 'sleep', 'study']);
    await insertRecords(c, userHistory(asha, rand, today, { days: 180, worseningLastWeek: true, skip: [addDays(today, -2), addDays(today, -5)] }));
    await c.query(`insert into consent_events (user_id, purpose, granted) values ($1, 'P4_sharing', true)`, [asha]);
    const past = new Date(`${addDays(today, -3)}T16:00:00+05:30`);
    const pastSlot = (await c.query(`insert into slots (pro_id, starts_at, ends_at, status) values ($1,$2,$3,'booked') returning id`, [proIds[0], past, new Date(past.getTime() + 50 * 60_000)])).rows[0].id;
    const series = crypto.randomUUID();
    const pastBooking = (await c.query(`insert into bookings (user_id, pro_id, slot_id, series_id, status) values ($1,$2,$3,$4,'completed') returning id`, [asha, proIds[0], pastSlot, series])).rows[0].id;
    await c.query(`insert into remarks (booking_id, author_id, visibility, body) values ($1,$2,'pro_shared',$3)`, [pastBooking, proIds[0], 'DEMO: It was good to meet you. Try the wind-down hour exercise three nights this week.']);
    await c.query(`insert into remarks (booking_id, author_id, visibility, body) values ($1,$2,'pro_private',$3)`, [pastBooking, proIds[0], 'DEMO private note: follow up on sleep routine.']);
    await c.query(`insert into remarks (booking_id, author_id, visibility, body) values ($1,$2,'user_private',$3)`, [pastBooking, asha, 'DEMO: Felt nervous before the session but it went fine.']);
    const cs = (await c.query(`select id, data from records where user_id = $1 and kind = 'checkin' and data->>'day' >= $2 order by data->>'day'`, [asha, addDays(today, -14)])).rows;
    await c.query(
      `insert into share_packs (user_id, pro_id, booking_id, sections, date_from, date_to, snapshot, source_record_ids, consent_version, expires_at, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,1,$9,$10)`,
      [asha, proIds[0], pastBooking, ['checkins'], addDays(today, -14), addDays(today, -4),
        { checkins: cs.filter((x) => x.data.day <= addDays(today, -4)).map((x) => x.data) }, cs.filter((x) => x.data.day <= addDays(today, -4)).map((x) => x.id), new Date(past.getTime() + 7 * 86400_000), new Date(past.getTime() - 3600_000)]);

    // Second named demo user for cross-account checks, plus 48 more synthetic users (50 in total).
    const ravi = await insertUser(c, DEMO_ACCOUNTS.user2.email, uHash, 'user', DEMO_ACCOUNTS.user2.name, ['work', 'focus']);
    await insertRecords(c, userHistory(ravi, rand, today, { days: 180 }));
    const total = opts.syntheticUsers ?? 48;
    for (let i = 1; i <= total; i++) {
      const goals = [['sleep', 'mood'], ['work'], ['study', 'stress'], ['relationships'], ['exercise', 'focus']][i % 5];
      const id = await insertUser(c, `synthetic${String(i).padStart(2, '0')}@demo.local`, sHash, 'user', `Synthetic user ${i} (DEMO)`, goals);
      await insertRecords(c, userHistory(id, rand, today, { days: 180 }));
    }
    await c.query(`insert into audit_log (action, target_type) values ('seed.synthetic', 'database')`);
  });
  log(`seed: synthetic demo data created for ${today}`);
  return true;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const pool = createPool(loadConfig().databaseUrl);
  migrate(pool).then(() => seedBase(pool, { log: console.log }))
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => pool.end());
}
