import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import dotenv from 'dotenv';
import { generateWeeklyReports } from './reportGenerator.js';

dotenv.config();

const connection = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null
});

export const reportQueue = new Queue('reports', { connection });

const reportWorker = new Worker(
  'reports',
  async (job) => {
    console.log(`Processing job ${job.id}: ${job.name}`);
    
    if (job.name === 'generate-weekly-reports') {
      await generateWeeklyReports();
    }
    
    return { success: true };
  },
  { connection }
);

reportWorker.on('completed', (job) => {
  console.log(`Job ${job.id} completed`);
});

reportWorker.on('failed', (job, err) => {
  console.error(`Job ${job?.id} failed:`, err);
});

async function scheduleWeeklyReports() {
  await reportQueue.add(
    'generate-weekly-reports',
    {},
    {
      repeat: {
        pattern: '0 0 * * 1'
      }
    }
  );
  console.log('Weekly report generation scheduled');
}

scheduleWeeklyReports();

console.log('Worker started');
