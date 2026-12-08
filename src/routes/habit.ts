import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';

const router = Router();

const createHabitSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  frequency: z.string()
});

const updateHabitSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  frequency: z.string().optional()
});

router.post('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = createHabitSchema.parse(req.body);

    const habit = await prisma.habit.create({
      data: {
        userId: req.userId!,
        name: data.name,
        description: data.description,
        frequency: data.frequency
      }
    });

    res.status(201).json({ habit });
  } catch (error) {
    next(error);
  }
});

router.get('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const habits = await prisma.habit.findMany({
      where: { userId: req.userId },
      orderBy: { createdAt: 'desc' }
    });

    res.json({ habits });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = updateHabitSchema.parse(req.body);
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const habit = await prisma.habit.update({
      where: {
        id,
        userId: req.userId
      },
      data
    });

    res.json({ habit });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/complete', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    
    const habit = await prisma.habit.findFirst({
      where: {
        id,
        userId: req.userId
      }
    });

    if (!habit) {
      return res.status(404).json({ error: 'Habit not found' });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const lastDone = habit.lastDoneAt ? new Date(habit.lastDoneAt) : null;
    const lastDoneDate = lastDone ? new Date(lastDone.setHours(0, 0, 0, 0)) : null;

    let newStreak = habit.streakDays;
    if (!lastDoneDate) {
      // First completion
      newStreak = 1;
    } else if (lastDoneDate.getTime() === today.getTime()) {
      // Same day, no change
    } else if (lastDoneDate.getTime() === today.getTime() - 86400000) {
      // Consecutive day
      newStreak += 1;
    } else {
      // Streak broken, restart
      newStreak = 1;
    }

    const updated = await prisma.habit.update({
      where: { id },
      data: {
        lastDoneAt: new Date(),
        streakDays: newStreak
      }
    });

    res.json({ habit: updated });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    
    await prisma.habit.delete({
      where: {
        id,
        userId: req.userId
      }
    });

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

export { router as habitRouter };
