import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';

describe('Journal', () => {
  it('should create a journal entry', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'journal@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .post('/api/journals')
      .set('Cookie', cookies)
      .send({
        title: 'My First Entry',
        content: 'Today was a good day. I felt productive and happy.',
        allowAIContext: true
      });

    expect(response.status).toBe(201);
    expect(response.body.journal).toBeDefined();
  });

  it('should get journal entries', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'getjournal@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    await request(app)
      .post('/api/journals')
      .set('Cookie', cookies)
      .send({
        content: 'Entry 1'
      });

    const response = await request(app)
      .get('/api/journals')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.journals.length).toBeGreaterThan(0);
  });

  it('should update a journal entry', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'updatejournal@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const createResponse = await request(app)
      .post('/api/journals')
      .set('Cookie', cookies)
      .send({
        content: 'Original content'
      });

    const journalId = createResponse.body.journal.id;

    const response = await request(app)
      .patch(`/api/journals/${journalId}`)
      .set('Cookie', cookies)
      .send({
        content: 'Updated content'
      });

    expect(response.status).toBe(200);
    expect(response.body.journal.content).toBe('Updated content');
  });

  it('should delete a journal entry', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'deletejournal@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const createResponse = await request(app)
      .post('/api/journals')
      .set('Cookie', cookies)
      .send({
        content: 'To be deleted'
      });

    const journalId = createResponse.body.journal.id;

    const response = await request(app)
      .delete(`/api/journals/${journalId}`)
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
  });
});
