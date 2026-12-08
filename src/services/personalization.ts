import { prisma } from '../lib/prisma.js';
import { generateChatCompletion, generateEmbedding } from '../lib/ai.js';

export async function generatePersonalizedQuestions(userId: string): Promise<string[]> {
  try {
    const consent = await prisma.consent.findFirst({
      where: {
        userId,
        type: 'CHATBOT_CONTEXT',
        granted: true
      }
    });

    if (!consent) {
      return getDefaultPersonalizedQuestions();
    }

    const recentCheckIns = await prisma.checkIn.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
      take: 7
    });

    const recentJournals = await prisma.journal.findMany({
      where: {
        userId,
        allowAIContext: true
      },
      orderBy: { createdAt: 'desc' },
      take: 3,
      select: { content: true }
    });

    const recentActivities = await prisma.activityLog.findMany({
      where: { userId },
      orderBy: { completedAt: 'desc' },
      take: 5,
      select: { type: true, name: true }
    });

    const contextSummary = buildContextSummary(recentCheckIns, recentJournals, recentActivities);

    const systemPrompt = `You are a compassionate mental wellbeing assistant. Generate 5 personalized check-in questions based on the user's recent patterns. Questions should be supportive, non-diagnostic, and focused on self-reflection. Return ONLY a JSON array of 5 strings, nothing else.`;

    const userPrompt = `Based on this context:\n${contextSummary}\n\nGenerate 5 personalized check-in questions for today.`;

    const response = await generateChatCompletion(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      { temperature: 0.8, maxTokens: 500, responseFormat: { type: 'json_object' } }
    );

    const parsed = JSON.parse(response);
    if (parsed.questions && Array.isArray(parsed.questions) && parsed.questions.length === 5) {
      return parsed.questions;
    }

    return getDefaultPersonalizedQuestions();
  } catch (error) {
    console.error('Error generating personalized questions:', error);
    return getDefaultPersonalizedQuestions();
  }
}

function buildContextSummary(checkIns: any[], journals: any[], activities: any[]): string {
  let summary = '';

  if (checkIns.length > 0) {
    const avgMood = checkIns.reduce((sum, c) => sum + (c.mood || 0), 0) / checkIns.filter(c => c.mood).length;
    const avgStress = checkIns.reduce((sum, c) => sum + (c.stress || 0), 0) / checkIns.filter(c => c.stress).length;
    summary += `Recent check-ins show average mood: ${avgMood.toFixed(1)}/10, stress: ${avgStress.toFixed(1)}/10. `;
  }

  if (journals.length > 0) {
    summary += `User has been journaling. Recent themes: ${journals[0].content.slice(0, 150)}... `;
  }

  if (activities.length > 0) {
    const activityTypes = [...new Set(activities.map(a => a.type))];
    summary += `Recent activities: ${activityTypes.join(', ')}. `;
  }

  return summary || 'No recent context available.';
}

function getDefaultPersonalizedQuestions(): string[] {
  return [
    'What was the highlight of your day so far?',
    'Is there anything weighing on your mind right now?',
    'How connected do you feel to your goals today?',
    'What emotion have you felt most strongly today?',
    'What would make today feel more fulfilling?'
  ];
}
