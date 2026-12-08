import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, AuthRequest, requireRole } from '../middleware/auth.js';

const router = Router();

const createSessionRequestSchema = z.object({
  notes: z.string().optional(),
  sharedReportIds: z.array(z.string()).optional()
});

const updateSessionRequestSchema = z.object({
  status: z.enum(['PENDING', 'ACCEPTED', 'DECLINED', 'COMPLETED']).optional(),
  professionalRemarks: z.string().optional()
});

router.post('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = createSessionRequestSchema.parse(req.body);

    const sessionRequest = await prisma.sessionRequest.create({
      data: {
        userId: req.userId!,
        notes: data.notes,
        sharedReportIds: data.sharedReportIds || []
      }
    });

    res.status(201).json({ sessionRequest });
  } catch (error) {
    next(error);
  }
});

router.get('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const where: any = {};

    if (req.userRole === 'USER') {
      where.userId = req.userId;
    } else if (req.userRole === 'PROFESSIONAL') {
      where.OR = [
        { professionalId: req.userId },
        { status: 'PENDING' }
      ];
    }

    const sessionRequests = await prisma.sessionRequest.findMany({
      where,
      orderBy: { requestedAt: 'desc' },
      include: {
        user: {
          select: {
            id: true,
            email: true
          }
        }
      }
    });

    res.json({ sessionRequests });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    
    const sessionRequest = await prisma.sessionRequest.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            email: true
          }
        }
      }
    });

    if (!sessionRequest) {
      return res.status(404).json({ error: 'Session request not found' });
    }

    if (
      req.userRole === 'USER' && sessionRequest.userId !== req.userId ||
      req.userRole === 'PROFESSIONAL' && sessionRequest.professionalId !== req.userId && sessionRequest.status !== 'PENDING'
    ) {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json({ sessionRequest });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = updateSessionRequestSchema.parse(req.body);
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const existing = await prisma.sessionRequest.findUnique({
      where: { id }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Session request not found' });
    }

    if (req.userRole === 'PROFESSIONAL' && data.status === 'ACCEPTED' && !existing.professionalId) {
      data.status = 'ACCEPTED';
      await prisma.sessionRequest.update({
        where: { id },
        data: {
          ...data,
          professionalId: req.userId,
          respondedAt: new Date()
        }
      });
    } else {
      await prisma.sessionRequest.update({
        where: { id },
        data: {
          ...data,
          ...(data.status && { respondedAt: new Date() }),
          ...(data.status === 'COMPLETED' && { completedAt: new Date() })
        }
      });
    }

    const updated = await prisma.sessionRequest.findUnique({
      where: { id }
    });

    res.json({ sessionRequest: updated });
  } catch (error) {
    next(error);
  }
});

export { router as sessionRouter };
