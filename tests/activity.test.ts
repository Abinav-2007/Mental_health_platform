import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';

describe('Activities', () => {
  it('should log an activity', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'activity@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .post('/api/activities')
      .set('Cookie', cookies)
      .send({
        type: 'BREATHING',
        name: 'Box Breathing',
        durationMin: 5
      });

    expect(response.status).toBe(201);
    expect(response.body.activity.type).toBe('BREATHING');
  });

  it('should get activity history', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'activityhistory@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    await request(app)
      .post('/api/activities')
      .set('Cookie', cookies)
      .send({
        type: 'CBT_GAME',
        name: 'Thought Challenge'
      });

    const response = await request(app)
      .get('/api/activities')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.activities.length).toBeGreaterThan(0);
  });

  it('should get activity catalog', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'catalog@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .get('/api/activities/catalog')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.catalog).toBeDefined();
    expect(response.body.catalog.length).toBeGreaterThan(0);
  });
});
