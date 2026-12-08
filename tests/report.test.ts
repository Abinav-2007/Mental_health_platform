import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/index.js';
import { prisma } from '../src/lib/prisma.js';

describe('Weekly Reports', () => {
  it('should get reports', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'report@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const response = await request(app)
      .get('/api/reports')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.reports).toBeDefined();
  });

  it('should get latest report summary', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'latest@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];

    const userId = registerResponse.body.user.id;

    await prisma.weeklyReport.create({
      data: {
        userId,
        weekStart: new Date(Date.now() - 7 * 86400000),
        weekEnd: new Date(),
        moodAvg: 7.5,
        energyAvg: 6.8,
        stressAvg: 4.2,
        checkInCount: 5,
        activitiesCount: 3,
        journalCount: 2
      }
    });

    const response = await request(app)
      .get('/api/reports/latest/summary')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.report).toBeDefined();
    expect(response.body.report.moodAvg).toBe(7.5);
  });

  it('should filter reports by date', async () => {
    const registerResponse = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'filterreport@example.com',
        password: 'password123'
      });

    const cookies = registerResponse.headers['set-cookie'];
    const userId = registerResponse.body.user.id;

    const weekStart = new Date('2026-01-01');
    await prisma.weeklyReport.create({
      data: {
        userId,
        weekStart,
        weekEnd: new Date('2026-01-07'),
        moodAvg: 8.0,
        checkInCount: 7
      }
    });

    const response = await request(app)
      .get('/api/reports?startDate=2026-01-01&endDate=2026-01-31')
      .set('Cookie', cookies);

    expect(response.status).toBe(200);
    expect(response.body.reports.length).toBeGreaterThan(0);
  });
});
