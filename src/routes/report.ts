import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';

const router = Router();

router.get('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const { startDate, endDate, limit } = req.query;

    const where: any = { userId: req.userId };

    if (startDate || endDate) {
      where.weekStart = {};
      if (startDate) where.weekStart.gte = new Date(startDate as string);
      if (endDate) where.weekStart.lte = new Date(endDate as string);
    }

    const reports = await prisma.weeklyReport.findMany({
      where,
      orderBy: { weekStart: 'desc' },
      take: limit ? parseInt(limit as string) : undefined
    });

    res.json({ reports });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    
    const report = await prisma.weeklyReport.findFirst({
      where: {
        id,
        userId: req.userId
      }
    });

    if (!report) {
      return res.status(404).json({ error: 'Report not found' });
    }

    res.json({ report });
  } catch (error) {
    next(error);
  }
});

router.get('/latest/summary', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const latestReport = await prisma.weeklyReport.findFirst({
      where: { userId: req.userId },
      orderBy: { weekStart: 'desc' }
    });

    if (!latestReport) {
      return res.json({ report: null, message: 'No reports available yet' });
    }

    res.json({ report: latestReport });
  } catch (error) {
    next(error);
  }
});

export { router as reportRouter };
