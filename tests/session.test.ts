import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';

describe('Professional Sessions', () => {
  it('should create a session request', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'session@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookies)
      .send({
        notes: 'I would like to discuss my anxiety'
      });

    expect(response.status).toBe(201);
    expect(response.body.sessionRequest.status).toBe('PENDING');
  });

  it('should list session requests for user', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'sessionlist@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    await request(app)
      .post('/api/sessions')
      .set('Cookie', cookies)
      .send({
        notes: 'Session request'
      });

    const response = await request(app)
      .get('/api/sessions')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.sessionRequests.length).toBeGreaterThan(0);
  });

  it('should allow professional to accept session', async () => {
    const userResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'userforpro@example.com',
        password: 'password123'
      });

    const userCookies = userResponse.headers['set-cookie'];

    const sessionResponse = await request(app)
      .post('/api/sessions')
      .set('Cookie', userCookies)
      .send({
        notes: 'Need help'
      });

    const sessionId = sessionResponse.body.sessionRequest.id;

    const proResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'professional@example.com',
        password: 'password123',
        role: 'PROFESSIONAL'
      });

    const proCookies = proResponse.headers['set-cookie'];

    const response = await request(app)
      .patch(`/api/sessions/${sessionId}`)
      .set('Cookie', proCookies)
      .send({
        status: 'ACCEPTED'
      });

    expect(response.status).toBe(200);
    expect(response.body.sessionRequest.status).toBe('ACCEPTED');
  });
});
