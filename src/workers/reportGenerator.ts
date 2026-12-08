import { prisma } from '../lib/prisma.js';
import { generateChatCompletion } from '../lib/ai.js';

export async function generateWeeklyReports() {
  const users = await prisma.user.findMany({
    where: { role: 'USER' },
    select: { id: true }
  });

  for (const user of users) {
    try {
      await generateWeeklyReportForUser(user.id);
    } catch (error) {
      console.error(`Error generating report for user ${user.id}:`, error);
    }
  }

  console.log(`Generated reports for ${users.length} users`);
}

async function generateWeeklyReportForUser(userId: string) {
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - 7);
  weekStart.setHours(0, 0, 0, 0);

  const weekEnd = new Date(now);
  weekEnd.setHours(23, 59, 59, 999);

  const existing = await prisma.weeklyReport.findFirst({
    where: {
      userId,
      weekStart
    }
  });

  if (existing) {
    return;
  }

  const checkIns = await prisma.checkIn.findMany({
    where: {
      userId,
      date: {
        gte: weekStart,
        lte: weekEnd
      }
    }
  });

  const journals = await prisma.journal.findMany({
    where: {
      userId,
      createdAt: {
        gte: weekStart,
        lte: weekEnd
      }
    }
  });

  const activities = await prisma.activityLog.findMany({
    where: {
      userId,
      completedAt: {
        gte: weekStart,
        lte: weekEnd
      }
    }
  });

  const moodValues = checkIns.map(c => c.mood).filter((m): m is number => m !== null);
  const energyValues = checkIns.map(c => c.energy).filter((e): e is number => e !== null);
  const stressValues = checkIns.map(c => c.stress).filter((s): s is number => s !== null);
  const anxietyValues = checkIns.map(c => c.anxiety).filter((a): a is number => a !== null);
  const motivationValues = checkIns.map(c => c.motivation).filter((m): m is number => m !== null);

  const moodAvg = moodValues.length > 0 ? moodValues.reduce((a, b) => a + b, 0) / moodValues.length : null;
  const energyAvg = energyValues.length > 0 ? energyValues.reduce((a, b) => a + b, 0) / energyValues.length : null;
  const stressAvg = stressValues.length > 0 ? stressValues.reduce((a, b) => a + b, 0) / stressValues.length : null;
  const anxietyAvg = anxietyValues.length > 0 ? anxietyValues.reduce((a, b) => a + b, 0) / anxietyValues.length : null;
  const motivationAvg = motivationValues.length > 0 ? motivationValues.reduce((a, b) => a + b, 0) / motivationValues.length : null;

  const reflectionPrompt = await generateReflectionPrompt({
    moodAvg,
    energyAvg,
    stressAvg,
    checkInCount: checkIns.length,
    activitiesCount: activities.length,
    journalCount: journals.length
  });

  await prisma.weeklyReport.create({
    data: {
      userId,
      weekStart,
      weekEnd,
      moodAvg,
      energyAvg,
      stressAvg,
      anxietyAvg,
      motivationAvg,
      activitiesCount: activities.length,
      journalCount: journals.length,
      checkInCount: checkIns.length,
      reflectionPrompt,
      insights: {
        checkInsCompleted: checkIns.length,
        journalEntriesWritten: journals.length,
        activitiesCompleted: activities.length
      }
    }
  });
}

async function generateReflectionPrompt(data: {
  moodAvg: number | null;
  energyAvg: number | null;
  stressAvg: number | null;
  checkInCount: number;
  activitiesCount: number;
  journalCount: number;
}): Promise<string> {
  if (data.checkInCount === 0) {
    return 'No check-in data this week. Consider starting daily check-ins to track your wellbeing.';
  }

  const systemPrompt = `You are a compassionate wellbeing coach. Generate a brief, supportive reflection prompt based on the user's weekly data. Focus on trends and encourage continued self-care. Keep it under 100 words.`;

  const userPrompt = `Weekly summary:
- Check-ins: ${data.checkInCount}
- Avg Mood: ${data.moodAvg?.toFixed(1) || 'N/A'}/10
- Avg Energy: ${data.energyAvg?.toFixed(1) || 'N/A'}/10
- Avg Stress: ${data.stressAvg?.toFixed(1) || 'N/A'}/10
- Activities: ${data.activitiesCount}
- Journal entries: ${data.journalCount}

Generate a reflection prompt.`;

  try {
    const response = await generateChatCompletion(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      { temperature: 0.7, maxTokens: 150 }
    );

    return response;
  } catch (error) {
    console.error('Error generating reflection prompt:', error);
    return 'This week you completed check-ins and activities. Keep up the self-care!';
  }
}
