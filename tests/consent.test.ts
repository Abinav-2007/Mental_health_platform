import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';

describe('Consent Management', () => {
  it('should grant consent', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'consent@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .post('/api/consent')
      .set('Cookie', cookies)
      .send({
        type: 'CHATBOT_CONTEXT',
        granted: true
      });

    expect(response.status).toBe(200);
    expect(response.body.consent.granted).toBe(true);
  });

  it('should revoke consent', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'revoke@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    await request(app)
      .post('/api/consent')
      .set('Cookie', cookies)
      .send({
        type: 'JOURNAL_CONTEXT',
        granted: true
      });

    const response = await request(app)
      .post('/api/consent')
      .set('Cookie', cookies)
      .send({
        type: 'JOURNAL_CONTEXT',
        granted: false
      });

    expect(response.status).toBe(200);
    expect(response.body.consent.granted).toBe(false);
    expect(response.body.consent.revokedAt).toBeDefined();
  });

  it('should list all consents', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'list@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    await request(app)
      .post('/api/consent')
      .set('Cookie', cookies)
      .send({
        type: 'CHATBOT_CONTEXT',
        granted: true
      });

    const response = await request(app)
      .get('/api/consent')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.consents).toBeDefined();
    expect(Array.isArray(response.body.consents)).toBe(true);
  });
});
