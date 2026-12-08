import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';

describe('Authentication', () => {
  it('should register a new user', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'test@example.com',
        password: 'password123'
      });

    expect(response.status).toBe(201);
    expect(response.body.user).toBeDefined();
    expect(response.body.user.email).toBe('test@example.com');
    expect(response.body.user.role).toBe('USER');
  });

  it('should not register duplicate email', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({
        email: 'duplicate@example.com',
        password: 'password123'
      });

    const response = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'duplicate@example.com',
        password: 'password456'
      });

    expect(response.status).toBe(409);
  });

  it('should login with valid credentials', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({
        email: 'login@example.com',
        password: 'password123'
      });

    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'login@example.com',
        password: 'password123'
      });

    expect(response.status).toBe(200);
    expect(response.body.user).toBeDefined();
    expect(response.headers['set-cookie']).toBeDefined();
  });

  it('should not login with invalid credentials', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({
        email: 'wrongpass@example.com',
        password: 'password123'
      });

    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'wrongpass@example.com',
        password: 'wrongpassword'
      });

    expect(response.status).toBe(401);
  });

  it('should get current user when authenticated', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'me@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .get('/api/auth/me')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe('me@example.com');
  });

  it('should not get user when not authenticated', async () => {
    const response = await request(app).get('/api/auth/me');

    expect(response.status).toBe(401);
  });

  it('should logout successfully', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'logout@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
  });
});
