import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';
import { prisma } from '../src/lib/prisma.js';

describe('Events', () => {
  beforeEach(async () => {
    await prisma.event.create({
      data: {
        title: 'Mental Health Support Group',
        description: 'Weekly support group meeting',
        category: 'Support Group',
        startDate: new Date(Date.now() + 86400000),
        locationLat: 12.9716,
        locationLng: 77.5946,
        address: 'Bangalore, India',
        source: 'test',
        verified: true
      }
    });
  });

  it('should update user location', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'location@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .post('/api/events/location')
      .set('Cookie', cookies)
      .send({
        lat: 12.9716,
        lng: 77.5946
      });

    expect(response.status).toBe(200);
  });

  it('should get nearby events', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'events@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    await request(app)
      .post('/api/events/location')
      .set('Cookie', cookies)
      .send({
        lat: 12.9716,
        lng: 77.5946
      });

    const response = await request(app)
      .get('/api/events')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.events).toBeDefined();
  });

  it('should return empty when location not set', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'nolocation@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .get('/api/events')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.message).toBe('Location not set');
  });
});
