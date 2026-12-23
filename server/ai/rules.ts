// AI-off mode (N05): every AI-assisted feature has a deterministic rules version.
import { EMOTION_SUGGESTIONS, type ActivityKey } from '../../shared/activities.js';
import { normalise } from '../../shared/safety.js';

export const EMOTIONS = Object.keys(EMOTION_SUGGESTIONS);

const EMOTION_WORDS: Record<string, string[]> = {
  anxious: ['anxious', 'anxiety', 'nervous', 'worried', 'worry', 'panic', 'scared', 'afraid', 'uneasy', 'tense'],
  stressed: ['stressed', 'stress', 'pressure', 'deadline', 'too much', 'busy', 'rushed'],
  sad: ['sad', 'down', 'cry', 'cried', 'crying', 'unhappy', 'miss', 'low', 'empty'],
  frustrated: ['frustrated', 'annoyed', 'angry', 'irritated', 'unfair', 'fed up', 'mad'],
  lonely: ['lonely', 'alone', 'isolated', 'nobody', 'no one', 'left out'],
  tired: ['tired', 'exhausted', 'sleepy', 'drained', 'no energy', 'fatigue'],
  overwhelmed: ['overwhelmed', 'drowning', 'cannot cope', "can't cope", 'too many'],
  hopeful: ['hopeful', 'looking forward', 'excited', 'optimistic'],
  happy: ['happy', 'glad', 'grateful', 'good day', 'enjoyed', 'fun', 'proud'],
  calm: ['calm', 'peaceful', 'relaxed', 'rested'],
};

export const TOPICS: Record<string, { label: string; words: string[] }> = {
  study: { label: 'Exams or studies weigh on you', words: ['exam', 'exams', 'study', 'studies', 'assignment', 'college', 'semester', 'marks', 'grades'] },
  work: { label: 'Work affects how you feel', words: ['work', 'office', 'boss', 'manager', 'job', 'deadline', 'meeting', 'colleague'] },
  sleep: { label: 'Sleep affects your days', words: ['sleep', 'slept', 'insomnia', 'awake', 'night', 'tired'] },
  family: { label: 'Family is on your mind', words: ['family', 'mother', 'father', 'mom', 'dad', 'amma', 'appa', 'parents', 'sister', 'brother'] },
  relationships: { label: 'Friends and relationships matter to you', words: ['friend', 'friends', 'partner', 'relationship', 'boyfriend', 'girlfriend'] },
  health: { label: 'Physical health is on your mind', words: ['sick', 'ill', 'headache', 'pain', 'fever', 'doctor', 'health'] },
  money: { label: 'Money worries come up', words: ['money', 'rent', 'loan', 'salary', 'fees', 'expenses', 'bills'] },
  exercise: { label: 'Movement helps you', words: ['walk', 'walked', 'run', 'gym', 'yoga', 'exercise', 'cycling'] },
};

const has = (t: string, w: string) => new RegExp(`\\b${w}\\b`).test(t);

export function detectEmotion(text: string): string | null {
  const t = normalise(text);
  let best: [string, number] | null = null;
  for (const [emo, words] of Object.entries(EMOTION_WORDS)) {
    const n = words.filter((w) => has(t, w)).length;
    if (n && (!best || n > best[1])) best = [emo, n];
  }
  return best?.[0] ?? null;
}

export function detectTopics(text: string): string[] {
  const t = normalise(text);
  return Object.entries(TOPICS).filter(([, v]) => v.words.some((w) => has(t, w))).map(([k]) => k);
}

export function summarise(text: string): string {
  const sentences = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/);
  let out = '';
  for (const s of sentences) {
    if ((out + ' ' + s).length > 240) break;
    out = out ? `${out} ${s}` : s;
  }
  if (!out) out = text.slice(0, 237) + (text.length > 237 ? '…' : '');
  return `You wrote about: ${out}`;
}

export interface Reflection { summary: string; possible_emotion: string | null; suggestions: ActivityKey[]; themes: string[] }

export function reflectRules(text: string): Reflection {
  const emotion = detectEmotion(text);
  return {
    summary: summarise(text),
    possible_emotion: emotion,
    suggestions: emotion ? EMOTION_SUGGESTIONS[emotion] : ['exercise', 'breathing'],
    themes: detectTopics(text),
  };
}

export function chatRules(message: string): string {
  const t = normalise(message);
  if (/\b(how (do|does|can) i|help me use|what can you do|where is|how to)\b/.test(t)) {
    return 'I can help you reflect, explain the app, or suggest an activity. Daily check-ins are on Today, your journal is under Journal, and breathing, sounds and guided discovery are under Activities. The Help button at the top is always there.';
  }
  const emotion = detectEmotion(message);
  if (emotion) {
    const acts = EMOTION_SUGGESTIONS[emotion].map((a) => ACT_NAMES[a]).join(' or ');
    return `It sounds like you might be feeling ${emotion}. That's worth noticing. If it would help, you could try ${acts} from Activities. Would you like to say more about what happened?`;
  }
  return "Thanks for sharing that. What's been on your mind the most today? You can also write it in your journal, or try an activity if you'd like a pause.";
}

const ACT_NAMES: Record<ActivityKey, string> = {
  breathing: 'paced breathing', sounds: 'calming sounds', focus_game: 'a focus break', thought_record: 'guided discovery', exercise: "today's exercise", yoga: 'yoga and meditation',
};
