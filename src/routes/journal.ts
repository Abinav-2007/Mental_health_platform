import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { generateEmbedding } from '../lib/ai.js';

const router = Router();

const createJournalSchema = z.object({
  title: z.string().optional(),
  content: z.string().min(1),
  allowAIContext: z.boolean().default(true)
});

const updateJournalSchema = z.object({
  title: z.string().optional(),
  content: z.string().optional(),
  allowAIContext: z.boolean().optional()
});

router.post('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = createJournalSchema.parse(req.body);

    let embedding: number[] | undefined;
    if (data.allowAIContext) {
      embedding = await generateEmbedding(data.content);
    }

    const journal = await prisma.$executeRaw`
      INSERT INTO "Journal" (id, "userId", title, content, "allowAIContext", embedding, "createdAt", "updatedAt", synced)
      VALUES (gen_random_uuid(), ${req.userId}, ${data.title || null}, ${data.content}, ${data.allowAIContext}, ${embedding ? `[${embedding.join(',')}]` : null}::vector, NOW(), NOW(), true)
      RETURNING *
    `;

    const created = await prisma.journal.findFirst({
      where: { userId: req.userId },
      orderBy: { createdAt: 'desc' }
    });

    res.status(201).json({ journal: created });
  } catch (error) {
    next(error);
  }
});

router.get('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const { startDate, endDate, limit } = req.query;

    const where: any = { userId: req.userId };

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }

    const journals = await prisma.journal.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit ? parseInt(limit as string) : undefined,
      select: {
        id: true,
        title: true,
        content: true,
        allowAIContext: true,
        createdAt: true,
        updatedAt: true
      }
    });

    res.json({ journals });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    
    const journal = await prisma.journal.findFirst({
      where: {
        id,
        userId: req.userId
      }
    });

    if (!journal) {
      return res.status(404).json({ error: 'Journal not found' });
    }

    res.json({ journal });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = updateJournalSchema.parse(req.body);
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    const existing = await prisma.journal.findFirst({
      where: {
        id,
        userId: req.userId
      }
    });

    if (!existing) {
      return res.status(404).json({ error: 'Journal not found' });
    }

    let embedding = undefined;
    if (data.allowAIContext !== false && (data.content || existing.allowAIContext)) {
      const textToEmbed = data.content || existing.content;
      embedding = await generateEmbedding(textToEmbed);
    }

    const updateData: any = {
      ...(data.title !== undefined && { title: data.title }),
      ...(data.content !== undefined && { content: data.content }),
      ...(data.allowAIContext !== undefined && { allowAIContext: data.allowAIContext })
    };

    const journal = await prisma.journal.update({
      where: { id },
      data: updateData
    });

    if (embedding) {
      await prisma.$executeRaw`
        UPDATE "Journal"
        SET embedding = ${`[${embedding.join(',')}]`}::vector
        WHERE id = ${id}
      `;
    }

    res.json({ journal });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    
    await prisma.journal.delete({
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

export { router as journalRouter };
