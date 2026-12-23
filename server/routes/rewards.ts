// Aquarium, coins and the book tracker. Coins are earned from the person's own synced records and book pages, never sent by the app.
import { Router } from 'express';
import { z } from 'zod';
import type { Db, Pool } from '../db/pool.js';
import { h, HttpError, parse } from '../http.js';
import { me, requireRole } from '../authz.js';
import { day as daySchema } from '../../shared/schemas.js';
import {
  BADGES, bookCoins, BOOKS, buyUrl, COINS_PER_EBOOK_PAGE, EARN, EBOOK_TEXT, FISH, happiness, ITEMS, LOOKS, moodWord, PAGES_PER_COIN, START_COINS, UPGRADE_PRICES,
  type FishId,
} from '../../shared/rewards.js';

interface State {
  fish?: Partial<Record<FishId, { look: number }>>;
  items?: Record<string, { x: number; y: number }>;
  fed_on?: string;
  cheered?: Partial<Record<FishId, string>>;
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

async function earned(db: Db, userId: string) {
  const { rows: [r] } = await db.query(
    `select
       count(distinct data->>'day') filter (where kind = 'checkin') as checkin,
       count(distinct data->>'day') filter (where kind = 'activity_log') as activity,
       count(distinct data->>'day') filter (where kind = 'habit_tick' and (data->>'done')::boolean) as habit,
       count(distinct substr(data->>'written_at', 1, 10)) filter (where kind = 'journal') as journal
     from records where user_id = $1`, [userId]);
  const { rows: books } = await db.query('select book_id, pages_read from book_progress where user_id = $1', [userId]);
  const b = {
    coins: books.reduce((a, x) => a + bookCoins(BOOKS.find((k) => k.id === x.book_id)?.kind ?? 'print', x.pages_read), 0),
    pages: books.reduce((a, x) => a + x.pages_read, 0),
  };
  const { rows: [s] } = await db.query('select coalesce(sum(amount), 0) as spent from coin_spends where user_id = $1', [userId]);
  const total = START_COINS + Number(r.checkin) * EARN.checkin + Number(r.activity) * EARN.activity + Number(r.habit) * EARN.habit
    + Number(r.journal) * EARN.journal + Number(b.coins);
  return { coins: total - Number(s.spent), pages: Number(b.pages) };
}

/** Last day each kind of care happened: record kinds and activity names. */
async function lastCare(db: Db, userId: string): Promise<Map<string, string>> {
  const { rows } = await db.query(
    `select case when kind = 'activity_log' then data->>'activity' else kind end as what,
            max(coalesce(data->>'day', substr(data->>'written_at', 1, 10))) as last
     from records where user_id = $1 and kind in ('checkin', 'journal', 'habit_tick', 'activity_log', 'thought_record') group by 1`, [userId]);
  return new Map(rows.map((r) => [r.what, r.last]));
}

async function state(db: Db, userId: string, lock = false): Promise<State> {
  await db.query('insert into aquarium (user_id, state) values ($1, $2) on conflict do nothing', [userId, { fish: { goldfish: { look: 0 } } }]);
  return (await db.query(`select state from aquarium where user_id = $1${lock ? ' for update' : ''}`, [userId])).rows[0].state;
}
const save = (db: Db, userId: string, s: State) => db.query('update aquarium set state = $2, updated_at = now() where user_id = $1', [userId, s]);

async function view(db: Db, userId: string, today: string) {
  const s = await state(db, userId);
  const { coins, pages } = await earned(db, userId);
  const care = await lastCare(db, userId);
  const plants = ITEMS.filter((i) => i.kind === 'plant' && s.items?.[i.id]).length;
  const fish = FISH.map((f) => {
    const own = s.fish?.[f.id];
    const days = [s.fed_on, s.cheered?.[f.id], ...f.loves.map((l) => care.get(l))].filter((d): d is string => !!d && d <= today);
    const last = days.sort().at(-1);
    const happy = happiness(last ? daysBetween(last, today) : 1, plants);
    return {
      id: f.id, name: f.name, blurb: f.blurb, owned: !!own, look: own?.look ?? 0, looks: LOOKS,
      adopt_price: own ? null : f.adopt, upgrade_price: own && own.look < 2 ? UPGRADE_PRICES[own.look] : null,
      happiness: happy, mood: moodWord(happy), cheered_today: s.cheered?.[f.id] === today,
    };
  });
  const counts = await db.query(
    `select count(*) filter (where kind = 'journal') as journal,
            count(*) filter (where kind = 'activity_log' and data->>'activity' = 'breathing') as breathing,
            count(distinct data->>'activity') filter (where kind = 'activity_log') as tried,
            count(distinct data->>'day') filter (where kind = 'checkin') as days
     from records where user_id = $1`, [userId]);
  const c = counts.rows[0];
  const progress: Record<string, number> = { first_page: Number(c.journal), steady_breath: Number(c.breathing), explorer: Number(c.tried), seven_days: Number(c.days), bookworm: pages };
  return {
    coins, fed_today: s.fed_on === today, fish,
    items: ITEMS.map((i) => ({ ...i, owned: !!s.items?.[i.id], x: s.items?.[i.id]?.x ?? i.x, y: s.items?.[i.id]?.y ?? i.y })),
    badges: BADGES.map((b) => ({ ...b, progress: Math.min(b.goal, progress[b.id]), earned: progress[b.id] >= b.goal })),
    earn: { ...EARN, pages_per_coin: PAGES_PER_COIN },
  };
}

/** Spends coins and changes the tank in one transaction, so two taps cannot spend the same coins twice. */
async function spend(pool: Pool, userId: string, today: string, fn: (s: State) => { item: string; price: number }) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const s = await state(c, userId, true);
    const { item, price } = fn(s);
    if (price > 0) {
      const { coins } = await earned(c, userId);
      if (coins < price) throw new HttpError(409, `You need ${price - coins} more coins.`);
      await c.query('insert into coin_spends (user_id, item, amount) values ($1, $2, $3)', [userId, item, price]);
    }
    await save(c, userId, s);
    await c.query('commit');
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
  return view(pool, userId, today);
}

const todayBody = z.object({ today: daySchema });
const fishId = z.enum(FISH.map((f) => f.id) as [FishId, ...FishId[]]);
const itemId = z.enum(ITEMS.map((i) => i.id) as [string, ...string[]]);
const bookId = z.enum(BOOKS.map((b) => b.id) as [string, ...string[]]);
const findBook = (id: string) => BOOKS.find((b) => b.id === id)!;

export function rewardRoutes(pool: Pool) {
  const r = Router();
  r.use(requireRole('user'));

  r.get('/aquarium', h(async (req, res) => {
    const { today } = parse(todayBody, req.query);
    res.json(await view(pool, me(req).id, today));
  }));

  r.post('/aquarium/feed', h(async (req, res) => {
    const { today } = parse(todayBody, req.body);
    res.json(await spend(pool, me(req).id, today, (s) => {
      s.fed_on = today;
      return { item: 'feed', price: 0 };
    }));
  }));

  r.post('/aquarium/cheer', h(async (req, res) => {
    const { today, fish } = parse(todayBody.extend({ fish: fishId }), req.body);
    res.json(await spend(pool, me(req).id, today, (s) => {
      if (!s.fish?.[fish]) throw new HttpError(409, 'Adopt this fish first.');
      s.cheered = { ...s.cheered, [fish]: today };
      return { item: `cheer:${fish}`, price: 0 };
    }));
  }));

  r.post('/aquarium/adopt', h(async (req, res) => {
    const { today, fish } = parse(todayBody.extend({ fish: fishId }), req.body);
    res.json(await spend(pool, me(req).id, today, (s) => {
      if (s.fish?.[fish]) throw new HttpError(409, 'Already in your tank.');
      s.fish = { ...s.fish, [fish]: { look: 0 } };
      return { item: `adopt:${fish}`, price: FISH.find((f) => f.id === fish)!.adopt };
    }));
  }));

  r.post('/aquarium/upgrade', h(async (req, res) => {
    const { today, fish } = parse(todayBody.extend({ fish: fishId }), req.body);
    res.json(await spend(pool, me(req).id, today, (s) => {
      const own = s.fish?.[fish];
      if (!own) throw new HttpError(409, 'Adopt this fish first.');
      if (own.look >= 2) throw new HttpError(409, 'Already fully grown.');
      const price = UPGRADE_PRICES[own.look];
      own.look += 1;
      return { item: `upgrade:${fish}:${own.look}`, price };
    }));
  }));

  r.post('/aquarium/buy', h(async (req, res) => {
    const { today, item } = parse(todayBody.extend({ item: itemId }), req.body);
    res.json(await spend(pool, me(req).id, today, (s) => {
      if (s.items?.[item]) throw new HttpError(409, 'Already in your tank.');
      const i = ITEMS.find((x) => x.id === item)!;
      s.items = { ...s.items, [item]: { x: i.x, y: i.y } };
      return { item: `buy:${item}`, price: i.price };
    }));
  }));

  r.post('/aquarium/place', h(async (req, res) => {
    const { today, item, x, y } = parse(todayBody.extend({ item: itemId, x: z.number().min(0).max(1), y: z.number().min(0.5).max(0.95) }), req.body);
    res.json(await spend(pool, me(req).id, today, (s) => {
      if (!s.items?.[item]) throw new HttpError(409, 'Buy this first.');
      s.items[item] = { x, y };
      return { item: `place:${item}`, price: 0 };
    }));
  }));

  r.get('/books', h(async (req, res) => {
    const { rows } = await pool.query('select book_id, status, pages_read from book_progress where user_id = $1', [me(req).id]);
    const mine = new Map(rows.map((x) => [x.book_id, x]));
    res.json({
      pages_per_coin: PAGES_PER_COIN, coins_per_ebook_page: COINS_PER_EBOOK_PAGE,
      books: BOOKS.map((b) => ({
        ...b, buy_url: b.kind === 'print' ? buyUrl(b.title, b.author) : null,
        status: mine.get(b.id)?.status ?? null, pages_read: mine.get(b.id)?.pages_read ?? 0,
      })),
    });
  }));

  // "I own it" for a print book; "Get" for one of our e-books (DEMO: no payment is taken).
  r.post('/books/:id/track', h(async (req, res) => {
    const id = parse(bookId, req.params.id);
    const status = findBook(id).kind === 'ebook' ? 'ebook' : 'own';
    await pool.query('insert into book_progress (user_id, book_id, status) values ($1, $2, $3) on conflict do nothing', [me(req).id, id, status]);
    res.json({ ok: true });
  }));

  r.get('/books/:id/content', h(async (req, res) => {
    const id = parse(bookId, req.params.id);
    const { rows } = await pool.query(`select 1 from book_progress where user_id = $1 and book_id = $2 and status = 'ebook'`, [me(req).id, id]);
    if (!rows.length) throw new HttpError(403, 'Get this book first.');
    res.json({ pages: EBOOK_TEXT[id] });
  }));

  r.post('/books/:id/progress', h(async (req, res) => {
    const id = parse(bookId, req.params.id);
    const book = findBook(id);
    const { pages_read } = parse(z.object({ pages_read: z.number().int().min(0).max(book.pages) }), req.body);
    const { rows } = await pool.query(
      'update book_progress set pages_read = greatest(pages_read, $3), updated_at = now() where user_id = $1 and book_id = $2 returning pages_read',
      [me(req).id, id, pages_read]);
    if (!rows.length) throw new HttpError(404, 'Add this book to your shelf first.');
    res.json({ pages_read: rows[0].pages_read });
  }));

  return r;
}
