import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';

describe('Habits', () => {
  it('should create a habit', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'habit@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .post('/api/habits')
      .set('Cookie', cookies)
      .send({
        name: 'Morning meditation',
        description: 'Meditate for 10 minutes',
        frequency: 'daily'
      });

    expect(response.status).toBe(201);
    expect(response.body.habit.name).toBe('Morning meditation');
  });

  it('should list habits', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'listhabit@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    await request(app)
      .post('/api/habits')
      .set('Cookie', cookies)
      .send({
        name: 'Exercise',
        frequency: 'daily'
      });

    const response = await request(app)
      .get('/api/habits')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.habits.length).toBeGreaterThan(0);
  });

  it('should complete a habit and update streak', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'completehabit@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const createResponse = await request(app)
      .post('/api/habits')
      .set('Cookie', cookies)
      .send({
        name: 'Reading',
        frequency: 'daily'
      });

    const habitId = createResponse.body.habit.id;

    const response = await request(app)
      .post(`/api/habits/${habitId}/complete`)
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.habit.streakDays).toBe(1);
  });

  it('should update a habit', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'updatehabit@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const createResponse = await request(app)
      .post('/api/habits')
      .set('Cookie', cookies)
      .send({
        name: 'Old name',
        frequency: 'daily'
      });

    const habitId = createResponse.body.habit.id;

    const response = await request(app)
      .patch(`/api/habits/${habitId}`)
      .set('Cookie', cookies)
      .send({
        name: 'New name'
      });

    expect(response.status).toBe(200);
    expect(response.body.habit.name).toBe('New name');
  });

  it('should delete a habit', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'deletehabit@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const createResponse = await request(app)
      .post('/api/habits')
      .set('Cookie', cookies)
      .send({
        name: 'To delete',
        frequency: 'daily'
      });

    const habitId = createResponse.body.habit.id;

    const response = await request(app)
      .delete(`/api/habits/${habitId}`)
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
  });
});
