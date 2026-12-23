// Activities library (F04: no clinical claims).
export const ACTIVITIES = {
  breathing: { title: 'Paced breathing', blurb: 'Slow your breathing with visual, text and vibration cues.' },
  sounds: { title: 'Sounds', blurb: 'Calming noise generated on your device.' },
  focus_game: { title: 'Focus break', blurb: 'A short matching game to give your mind a pause. Not a treatment.' },
  thought_record: { title: 'Guided discovery', blurb: 'A structured worksheet: situation, thought, evidence, alternative view.' },
  exercise: { title: 'Daily exercise', blurb: "Today's short introspection prompt or task." },
  yoga: { title: 'Yoga & meditation', blurb: 'Guided poses and breathing chosen for your mood and stress.' },
} as const;
export type ActivityKey = keyof typeof ACTIVITIES;
export const ACTIVITY_KEYS = Object.keys(ACTIVITIES) as ActivityKey[];

// Rules-based activity suggestions per possible emotion (used when AI is off).
export const EMOTION_SUGGESTIONS: Record<string, ActivityKey[]> = {
  anxious: ['breathing', 'sounds'],
  stressed: ['breathing', 'focus_game'],
  sad: ['thought_record', 'exercise'],
  frustrated: ['thought_record', 'breathing'],
  lonely: ['exercise', 'thought_record'],
  tired: ['sounds', 'breathing'],
  hopeful: ['exercise'],
  calm: ['exercise'],
  happy: ['exercise'],
  overwhelmed: ['breathing', 'focus_game'],
};
