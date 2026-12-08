import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authenticate, AuthRequest } from '../middleware/auth.js';

const router = Router();

const updateLocationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  manual: z.boolean().default(false)
});

router.post('/location', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const data = updateLocationSchema.parse(req.body);

    await prisma.user.update({
      where: { id: req.userId },
      data: {
        locationLat: data.lat,
        locationLng: data.lng,
        locationManual: data.manual
      }
    });

    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

router.get('/', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { locationLat: true, locationLng: true }
    });

    if (!user || !user.locationLat || !user.locationLng) {
      return res.json({ events: [], message: 'Location not set' });
    }

    const radiusKm = parseFloat(process.env.EVENT_RADIUS_KM || '50');
    const radiusDegrees = radiusKm / 111.0;

    const events = await prisma.event.findMany({
      where: {
        locationLat: {
          gte: user.locationLat - radiusDegrees,
          lte: user.locationLat + radiusDegrees
        },
        locationLng: {
          gte: user.locationLng - radiusDegrees,
          lte: user.locationLng + radiusDegrees
        },
        startDate: {
          gte: new Date()
        }
      },
      orderBy: { startDate: 'asc' },
      take: 50
    });

    const filteredEvents = events.filter(event => {
      const latDiff = event.locationLat - user.locationLat!;
      const lngDiff = event.locationLng - user.locationLng!;
      const distance = Math.sqrt(latDiff * latDiff + lngDiff * lngDiff) * 111.0;
      return distance <= radiusKm;
    });

    res.json({ events: filteredEvents });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    
    const event = await prisma.event.findUnique({
      where: { id }
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    res.json({ event });
  } catch (error) {
    next(error);
  }
});

export { router as eventRouter };
