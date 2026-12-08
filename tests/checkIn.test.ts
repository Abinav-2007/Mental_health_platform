import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';

describe('Check-ins', () => {
  it('should create a check-in', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'checkin@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .post('/api/checkins')
      .set('Cookie', cookies)
      .send({
        mood: 7,
        energy: 6,
        stress: 4,
        anxiety: 3,
        motivation: 8,
        sleepQuality: 7,
        socialConnection: 6,
        physicalHealth: 7
      });

    expect(response.status).toBe(201);
    expect(response.body.checkIn.mood).toBe(7);
    expect(response.body.checkIn.energy).toBe(6);
  });

  it('should validate check-in values', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'validate@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .post('/api/checkins')
      .set('Cookie', cookies)
      .send({
        mood: 15,
        energy: -1
      });

    expect(response.status).toBe(400);
  });

  it('should get check-in history', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'history@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    await request(app)
      .post('/api/checkins')
      .set('Cookie', cookies)
      .send({
        mood: 7,
        energy: 8
      });

    const response = await request(app)
      .get('/api/checkins')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.checkIns).toBeDefined();
    expect(response.body.checkIns.length).toBeGreaterThan(0);
  });

  it('should get personalized questions', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'questions@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .get('/api/checkins/questions')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.standardQuestions).toBeDefined();
    expect(response.body.personalizedQuestions).toBeDefined();
    expect(response.body.standardQuestions.length).toBe(8);
    expect(response.body.personalizedQuestions.length).toBe(5);
  });
});
