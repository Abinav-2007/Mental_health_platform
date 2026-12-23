// Aquarium and book catalogue, prices and earning rules. The server is the only place coins are counted.

export const START_COINS = 24;
export const EARN = { checkin: 10, activity: 10, habit: 5, journal: 5 } as const;
export const PAGES_PER_COIN = 10;
export const COINS_PER_EBOOK_PAGE = 2; // our e-book pages are short screens

/** Coins for pages read in one book. */
export const bookCoins = (kind: string, pages: number) => (kind === 'ebook' ? pages * COINS_PER_EBOOK_PAGE : Math.floor(pages / PAGES_PER_COIN));
export const UPGRADE_PRICES = [80, 160] as const; // Little -> Bright, Bright -> Glowing
export const LOOKS = ['Little', 'Bright', 'Glowing'] as const;
export const HAPPY_FLOOR = 30;

// `loves`: activity_log activities (or record kinds) that count as care for that fish.
export const FISH = [
  { id: 'goldfish', name: 'Goldfish', blurb: 'Loves your daily check-in', adopt: 0, loves: ['checkin'] },
  { id: 'betta', name: 'Betta', blurb: 'Loves journal writing', adopt: 40, loves: ['journal'] },
  { id: 'clownfish', name: 'Clownfish', blurb: 'Loves breathing and calming sounds', adopt: 40, loves: ['breathing', 'sounds', 'yoga'] },
  { id: 'angelfish', name: 'Angelfish', blurb: 'Loves ticking off daily habits', adopt: 60, loves: ['habit_tick'] },
  { id: 'pufferfish', name: 'Pufferfish', blurb: 'Loves the focus game and worksheet', adopt: 80, loves: ['focus_game', 'thought_record'] },
] as const;
export type FishId = (typeof FISH)[number]['id'];

export const ITEMS = [
  { id: 'seagrass', name: 'Seagrass', kind: 'plant', price: 30, x: 0.1, y: 0.78 },
  { id: 'java_fern', name: 'Java fern', kind: 'plant', price: 40, x: 0.88, y: 0.8 },
  { id: 'red_ludwigia', name: 'Red ludwigia', kind: 'plant', price: 60, x: 0.62, y: 0.8 },
  { id: 'rock_arch', name: 'Rock arch', kind: 'decoration', price: 50, x: 0.45, y: 0.8 },
  { id: 'treasure_chest', name: 'Treasure chest', kind: 'decoration', price: 70, x: 0.58, y: 0.86 },
  { id: 'castle', name: 'Castle', kind: 'decoration', price: 90, x: 0.22, y: 0.78 },
  { id: 'shipwreck', name: 'Shipwreck', kind: 'decoration', price: 120, x: 0.74, y: 0.76 },
] as const;
export type ItemId = (typeof ITEMS)[number]['id'];

/** Happiness drops 10 a day without care (8 with one plant, 6 with two, 4 with three) and never below the floor. */
export function happiness(daysSinceCare: number, plants: number): number {
  const perDay = Math.max(4, 10 - 2 * plants);
  return Math.max(HAPPY_FLOOR, 100 - perDay * Math.max(0, daysSinceCare));
}
export const moodWord = (h: number) => (h >= 70 ? 'Happy' : h >= 45 ? 'Okay' : 'Sleepy');

export const BADGES = [
  { id: 'first_page', name: 'First page', goal: 1, unit: 'journal entry', text: 'Write your first journal entry' },
  { id: 'steady_breath', name: 'Steady breath', goal: 5, unit: 'breathing sessions', text: 'breathing sessions' },
  { id: 'explorer', name: 'Curious explorer', goal: 4, unit: 'activities tried', text: 'activities tried' },
  { id: 'seven_days', name: 'Seven days', goal: 7, unit: 'days', text: 'days checked in' },
  { id: 'bookworm', name: 'Bookworm', goal: 100, unit: 'pages', text: 'pages read' },
] as const;

// Covers come from Open Library by ISBN; the app draws a plain cover when there is none.
export const BOOKS = [
  { id: 'atomic-habits', title: 'Atomic Habits', author: 'James Clear', pages: 320, isbn: '9780735211292', kind: 'print',
    description: 'Small, repeatable changes and how to make good habits easy and bad ones hard.' },
  { id: 'power-of-now', title: 'The Power of Now', author: 'Eckhart Tolle', pages: 236, isbn: '9781577314806', kind: 'print',
    description: 'A guide to stepping out of anxious thinking and into the present moment.' },
  { id: 'mans-search', title: "Man's Search for Meaning", author: 'Viktor E. Frankl', pages: 165, isbn: '9780807014271', kind: 'print',
    description: 'A psychiatrist on surviving the camps, and on finding purpose in hard times.' },
  { id: 'ikigai', title: 'Ikigai', author: 'Héctor García & Francesc Miralles', pages: 208, isbn: '9780143130727', kind: 'print',
    description: 'Ideas from Okinawa on purpose, community and a gentle pace of life.' },
  { id: 'feeling-good', title: 'Feeling Good', author: 'David D. Burns', pages: 736, isbn: '9780380810338', kind: 'print',
    description: 'A classic self-help book on noticing and reworking unhelpful thoughts.' },
  { id: 'body-keeps-score', title: 'The Body Keeps the Score', author: 'Bessel van der Kolk', pages: 464, isbn: '9780143127741', kind: 'print',
    description: 'How stress and trauma live in the body, and the paths people take to heal.' },
  { id: 'small-calm', title: 'Small Calm', author: 'Mindful Press', kind: 'ebook', price_inr: 99, isbn: null,
    description: 'Five short pages on slowing down in a busy day.', pages: 5 },
  { id: 'kind-mind', title: 'A Kinder Inner Voice', author: 'Mindful Press', kind: 'ebook', price_inr: 149, isbn: null,
    description: 'Practical steps for talking to yourself the way you would to a friend.', pages: 5 },
  { id: 'sleep-easy', title: 'Sleep, Gently', author: 'Mindful Press', kind: 'ebook', price_inr: 0, isbn: null,
    description: 'A free little guide to evenings that make sleep easier.', pages: 5 },
] as const;
export type BookId = (typeof BOOKS)[number]['id'];

/** Affiliate link for a physical copy. DEMO tag: no commission is earned. */
export const buyUrl = (title: string, author: string) =>
  `https://www.amazon.in/s?k=${encodeURIComponent(`${title} ${author}`)}&tag=mindful-demo-21`;

export const EBOOK_TEXT: Record<string, string[]> = {
  'small-calm': [
    'Calm is not a place you arrive at. It is a small thing you can make, a few seconds at a time. This book has five pages. Read one a day, or all at once.',
    'Notice your feet. Press them gently into the floor. Feel the weight of your body held up by something solid. Stay with that for three breaths.',
    'Pick one task and give it your whole attention for five minutes. When your mind wanders, that is normal. Bring it back without telling yourself off.',
    'Step outside, or open a window. Name three things you can hear. You do not need to like them. Just notice them.',
    'Before bed, write one thing that went okay today. It can be very small. Small calm adds up.',
  ],
  'kind-mind': [
    'Most of us speak to ourselves more harshly than we would ever speak to a friend. This book is about noticing that voice and softening it.',
    'Catch the thought. When you think "I always mess this up", write it down exactly. Seeing it on paper makes it easier to look at.',
    'Ask: what would I say to a friend who said this? Write that reply under the thought.',
    'Look for evidence on both sides. When did it go wrong? When did it go fine? Both lists are usually longer than you expect.',
    'Practise a short phrase for hard moments, such as "This is hard, and I am doing my best." Say it slowly. Repeat as needed.',
  ],
  'sleep-easy': [
    'Sleep cannot be forced, but it can be invited. These pages are about making the evening a softer runway into rest.',
    'Keep a steady wake-up time, even after a poor night. Your body learns rhythm from mornings more than from bedtimes.',
    'An hour before bed, dim the lights and put screens a little further away. Choose something slow: a book, a shower, quiet music.',
    'If thoughts race, write them down with one next step each. Then close the notebook. They will still be there tomorrow.',
    'If you cannot sleep after a while, get up and do something calm in low light, then try again. Lying awake and worrying teaches the bed the wrong lesson.',
  ],
};
