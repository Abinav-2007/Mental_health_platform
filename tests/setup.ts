import { beforeAll, afterAll, afterEach } from 'vitest';
import { prisma } from '../src/lib/prisma.js';

beforeAll(async () => {
  // Set test environment
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://mindloom:password@localhost:5432/mindloom_test';
  process.env.GEMINI_API_KEY = 'dummy-key-for-testing';
});

afterEach(async () => {
  // Clean up database in correct order to respect foreign key constraints
  // Delete child records first, then parent records
  
  try {
    await prisma.$transaction([
      // Delete all child records that reference other tables
      prisma.auditLog.deleteMany(),
      prisma.consent.deleteMany(),
      prisma.checkIn.deleteMany(),
      prisma.journal.deleteMany(),
      prisma.conversation.deleteMany(),
      prisma.activityLog.deleteMany(),
      prisma.habit.deleteMany(),
      prisma.weeklyReport.deleteMany(),
      prisma.sessionRequest.deleteMany(),
      prisma.event.deleteMany(),
      // Delete users last since everything references them
      prisma.user.deleteMany()
    ]);
  } catch (error) {
    console.error('Error cleaning up database:', error);
    // If transaction fails, try cleaning up tables individually
    await prisma.auditLog.deleteMany().catch(() => {});
    await prisma.consent.deleteMany().catch(() => {});
    await prisma.checkIn.deleteMany().catch(() => {});
    await prisma.journal.deleteMany().catch(() => {});
    await prisma.conversation.deleteMany().catch(() => {});
    await prisma.activityLog.deleteMany().catch(() => {});
    await prisma.habit.deleteMany().catch(() => {});
    await prisma.weeklyReport.deleteMany().catch(() => {});
    await prisma.sessionRequest.deleteMany().catch(() => {});
    await prisma.event.deleteMany().catch(() => {});
    await prisma.user.deleteMany().catch(() => {});
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});
