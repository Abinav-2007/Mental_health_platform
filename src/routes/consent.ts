import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';

const router = Router();

const updateConsentSchema = z.object({
  type: z.enum([
    'CHATBOT_CONTEXT',
    'JOURNAL_CONTEXT',
    'CHECKIN_CONTEXT',
    'ACTIVITY_CONTEXT',
    'PROFESSIONAL_SHARING',
    'LOCATION_ACCESS'
  ]),
  granted: z.boolean()
});

router.get('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const consents = await prisma.consent.findMany({
      where: { userId: req.userId },
      select: {
        id: true,
        type: true,
        granted: true,
        grantedAt: true,
        revokedAt: true,
        updatedAt: true
      }
    });

    res.json({ consents });
  } catch (error) {
    next(error);
  }
});

router.post('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = updateConsentSchema.parse(req.body);

    const consent = await prisma.consent.upsert({
      where: {
        userId_type: {
          userId: req.userId!,
          type: data.type
        }
      },
      create: {
        userId: req.userId!,
        type: data.type,
        granted: data.granted,
        grantedAt: data.granted ? new Date() : null
      },
      update: {
        granted: data.granted,
        grantedAt: data.granted ? new Date() : null,
        revokedAt: data.granted ? null : new Date()
      }
    });

    await prisma.auditLog.create({
      data: {
        userId: req.userId!,
        action: 'CONSENT_UPDATE',
        resource: data.type,
        metadata: { granted: data.granted }
      }
    });

    res.json({ consent });
  } catch (error) {
    next(error);
  }
});

export { router as consentRouter };
