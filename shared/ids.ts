import { v5 } from 'uuid';

// Deterministic ids make "one check-in per day" and "one tick per habit per day" collide across devices,
// so two devices editing the same day surface as a sync conflict instead of two rows.
const NS = '6f1c1b7e-3f0a-4d8a-9a51-0b6c7d2e9f10';
export const checkinId = (userId: string, day: string) => v5(`checkin:${userId}:${day}`, NS);
export const habitTickId = (userId: string, habitId: string, day: string) => v5(`tick:${userId}:${habitId}:${day}`, NS);
