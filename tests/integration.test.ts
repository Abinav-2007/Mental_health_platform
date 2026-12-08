import { describe, it, expect } from 'vitest';
import { generateEmbedding, generateChatCompletion } from '../src/lib/ai.js';

describe('AI Integration - Gemini', () => {
  it('should generate embeddings with mock data', async () => {
    const embedding = await generateEmbedding('Test journal entry about feeling happy today');
    
    expect(embedding).toBeDefined();
    expect(Array.isArray(embedding)).toBe(true);
    expect(embedding.length).toBe(768);
  });

  it('should generate chat completion with mock data', async () => {
    const response = await generateChatCompletion([
      { role: 'system', content: 'You are a mental wellbeing companion' },
      { role: 'user', content: 'I feel anxious today' }
    ]);

    expect(response).toBeDefined();
    expect(typeof response).toBe('string');
    expect(response.length).toBeGreaterThan(0);
  });

  it('should generate JSON format for personalized questions', async () => {
    const response = await generateChatCompletion(
      [
        { role: 'system', content: 'Generate 5 check-in questions' },
        { role: 'user', content: 'User has been stressed lately' }
      ],
      { responseFormat: { type: 'json_object' } }
    );

    expect(response).toBeDefined();
    const parsed = JSON.parse(response);
    expect(parsed.questions).toBeDefined();
    expect(Array.isArray(parsed.questions)).toBe(true);
  });
});
