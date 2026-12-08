import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';

const router = Router();

const logActivitySchema = z.object({
  type: z.enum(['CBT_GAME', 'BREATHING', 'SOUND', 'GUIDED_DISCOVERY', 'INTROSPECTIVE']),
  name: z.string(),
  durationMin: z.number().int().positive().optional(),
  metadata: z.record(z.any()).optional()
});

router.post('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = logActivitySchema.parse(req.body);

    const activity = await prisma.activityLog.create({
      data: {
        userId: req.userId!,
        type: data.type,
        name: data.name,
        durationMin: data.durationMin,
        metadata: data.metadata || {}
      }
    });

    res.status(201).json({ activity });
  } catch (error) {
    next(error);
  }
});

router.get('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const { startDate, endDate, type } = req.query;

    const where: any = { userId: req.userId };

    if (type) {
      where.type = type;
    }

    if (startDate || endDate) {
      where.completedAt = {};
      if (startDate) where.completedAt.gte = new Date(startDate as string);
      if (endDate) where.completedAt.lte = new Date(endDate as string);
    }

    const activities = await prisma.activityLog.findMany({
      where,
      orderBy: { completedAt: 'desc' }
    });

    res.json({ activities });
  } catch (error) {
    next(error);
  }
});

router.get('/catalog', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const catalog = [
      {
        type: 'CBT_GAME',
        activities: [
          { id: 'thought-challenge', name: 'Thought Challenge', description: 'Identify and reframe negative thoughts' },
          { id: 'gratitude-game', name: 'Gratitude Game', description: 'Practice appreciation and positive focus' }
        ]
      },
      {
        type: 'BREATHING',
        activities: [
          { id: 'box-breathing', name: 'Box Breathing', description: '4-4-4-4 breathing pattern' },
          { id: 'deep-breathing', name: 'Deep Breathing', description: 'Simple deep breathing exercise' }
        ]
      },
      {
        type: 'SOUND',
        activities: [
          { id: 'nature-sounds', name: 'Nature Sounds', description: 'Calming nature ambience' },
          { id: 'white-noise', name: 'White Noise', description: 'Focus and relaxation sounds' }
        ]
      },
      {
        type: 'GUIDED_DISCOVERY',
        activities: [
          { id: 'values-exploration', name: 'Values Exploration', description: 'Discover your core values' },
          { id: 'emotion-mapping', name: 'Emotion Mapping', description: 'Understand your emotional patterns' }
        ]
      },
      {
        type: 'INTROSPECTIVE',
        activities: [
          { id: 'daily-reflection', name: 'Daily Reflection', description: 'Guided daily introspection' },
          { id: 'self-compassion', name: 'Self-Compassion Exercise', description: 'Practice self-kindness' }
        ]
      }
    ];

    res.json({ catalog });
  } catch (error) {
    next(error);
  }
});

export { router as activityRouter };
