import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { generatePersonalizedQuestions } from '../services/personalization.js';

const router = Router();

const createCheckInSchema = z.object({
  mood: z.number().int().min(1).max(10).optional(),
  energy: z.number().int().min(1).max(10).optional(),
  stress: z.number().int().min(1).max(10).optional(),
  anxiety: z.number().int().min(1).max(10).optional(),
  motivation: z.number().int().min(1).max(10).optional(),
  sleepQuality: z.number().int().min(1).max(10).optional(),
  socialConnection: z.number().int().min(1).max(10).optional(),
  physicalHealth: z.number().int().min(1).max(10).optional(),
  personalizedAnswers: z.array(z.string()).optional()
});

router.post('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = createCheckInSchema.parse(req.body);

    const existingQuestions = await prisma.checkIn.findFirst({
      where: {
        userId: req.userId,
        date: {
          gte: new Date(new Date().setHours(0, 0, 0, 0))
        }
      },
      select: { personalizedQuestions: true }
    });

    const checkIn = await prisma.checkIn.create({
      data: {
        userId: req.userId!,
        mood: data.mood,
        energy: data.energy,
        stress: data.stress,
        anxiety: data.anxiety,
        motivation: data.motivation,
        sleepQuality: data.sleepQuality,
        socialConnection: data.socialConnection,
        physicalHealth: data.physicalHealth,
        personalizedQuestions: existingQuestions?.personalizedQuestions ?? undefined,
        personalizedAnswers: data.personalizedAnswers ?? undefined
      }
    });

    res.status(201).json({ checkIn });
  } catch (error) {
    next(error);
  }
});

router.get('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const { startDate, endDate, limit } = req.query;

    const where: any = { userId: req.userId };

    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate as string);
      if (endDate) where.date.lte = new Date(endDate as string);
    }

    const checkIns = await prisma.checkIn.findMany({
      where,
      orderBy: { date: 'desc' },
      take: limit ? parseInt(limit as string) : undefined
    });

    res.json({ checkIns });
  } catch (error) {
    next(error);
  }
});

router.get('/questions', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const standardQuestions = [
      { id: 'mood', text: 'How would you rate your overall mood today?', scale: '1-10' },
      { id: 'energy', text: 'How energetic do you feel?', scale: '1-10' },
      { id: 'stress', text: 'What is your stress level?', scale: '1-10' },
      { id: 'anxiety', text: 'How anxious do you feel?', scale: '1-10' },
      { id: 'motivation', text: 'How motivated are you?', scale: '1-10' },
      { id: 'sleepQuality', text: 'How well did you sleep last night?', scale: '1-10' },
      { id: 'socialConnection', text: 'How connected do you feel to others?', scale: '1-10' },
      { id: 'physicalHealth', text: 'How would you rate your physical health today?', scale: '1-10' }
    ];

    const personalizedQuestions = await generatePersonalizedQuestions(req.userId!);

    res.json({
      standardQuestions,
      personalizedQuestions
    });
  } catch (error) {
    next(error);
  }
});

export { router as checkInRouter };
