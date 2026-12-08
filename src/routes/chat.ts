import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';
import { generateContextAwareResponse } from '../services/chat.js';

const router = Router();

const sendMessageSchema = z.object({
  message: z.string().min(1),
  conversationId: z.string().optional()
});

router.post('/message', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = sendMessageSchema.parse(req.body);

    let conversation;
    if (data.conversationId) {
      conversation = await prisma.conversation.findFirst({
        where: {
          id: data.conversationId,
          userId: req.userId
        }
      });

      if (!conversation) {
        return res.status(404).json({ error: 'Conversation not found' });
      }
    } else {
      conversation = await prisma.conversation.create({
        data: {
          userId: req.userId!,
          messages: []
        }
      });
    }

    const messages = (conversation.messages as any[]) || [];
    messages.push({
      role: 'user',
      content: data.message,
      timestamp: new Date().toISOString()
    });

    const response = await generateContextAwareResponse(req.userId!, data.message, messages);

    messages.push({
      role: 'assistant',
      content: response,
      timestamp: new Date().toISOString()
    });

    conversation = await prisma.conversation.update({
      where: { id: conversation.id },
      data: { messages }
    });

    res.json({
      conversationId: conversation.id,
      response
    });
  } catch (error) {
    next(error);
  }
});

router.get('/conversations', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const conversations = await prisma.conversation.findMany({
      where: { userId: req.userId },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        summary: true,
        createdAt: true,
        updatedAt: true
      }
    });

    res.json({ conversations });
  } catch (error) {
    next(error);
  }
});

router.get('/conversations/:id', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    
    const conversation = await prisma.conversation.findFirst({
      where: {
        id,
        userId: req.userId
      }
    });

    if (!conversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }

    res.json({ conversation });
  } catch (error) {
    next(error);
  }
});

export { router as chatRouter };
