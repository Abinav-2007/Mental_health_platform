import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';

describe('Chat', () => {
  it('should send a message and get response', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'chat@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .post('/api/chat/message')
      .set('Cookie', cookies)
      .send({
        message: 'Hello, I need support today'
      });

    expect(response.status).toBe(200);
    expect(response.body.conversationId).toBeDefined();
    expect(response.body.response).toBeDefined();
  });

  it('should continue conversation', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'continue@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const firstResponse = await request(app)
      .post('/api/chat/message')
      .set('Cookie', cookies)
      .send({
        message: 'Hello'
      });

    const conversationId = firstResponse.body.conversationId;

    const response = await request(app)
      .post('/api/chat/message')
      .set('Cookie', cookies)
      .send({
        conversationId,
        message: 'How are you?'
      });

    expect(response.status).toBe(200);
    expect(response.body.conversationId).toBe(conversationId);
  });

  it('should list conversations', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'list@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    await request(app)
      .post('/api/chat/message')
      .set('Cookie', cookies)
      .send({
        message: 'Test message'
      });

    const response = await request(app)
      .get('/api/chat/conversations')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.conversations).toBeDefined();
    expect(Array.isArray(response.body.conversations)).toBe(true);
  });
});
