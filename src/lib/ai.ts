import { GoogleGenerativeAI } from '@google/generative-ai';
import dotenv from 'dotenv';

dotenv.config();

const provider = process.env.AI_PROVIDER || 'gemini';
const geminiApiKey = process.env.GEMINI_API_KEY || 'dummy-key-for-testing';

export const genAI = new GoogleGenerativeAI(geminiApiKey);
export const MODEL = process.env.GEMINI_MODEL || 'gemini-1.5-flash';
export const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'text-embedding-004';

export async function generateEmbedding(text: string): Promise<number[]> {
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'dummy-key-for-testing') {
    return new Array(768).fill(0).map(() => Math.random());
  }

  try {
    const model = genAI.getGenerativeModel({ model: EMBEDDING_MODEL });
    const result = await model.embedContent(text);
    return result.embedding.values;
  } catch (error) {
    console.error('Embedding error:', error);
    return new Array(768).fill(0).map(() => Math.random());
  }
}

export async function generateChatCompletion(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  options?: {
    temperature?: number;
    maxTokens?: number;
    responseFormat?: { type: 'json_object' };
  }
): Promise<string> {
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY === 'dummy-key-for-testing') {
    if (options?.responseFormat?.type === 'json_object') {
      return JSON.stringify({ 
        questions: [
          'How are you feeling today?',
          'What emotions are you experiencing?',
          'Is there anything on your mind?',
          'How is your energy level?',
          'What would help you feel better?'
        ]
      });
    }
    return 'I am here to support you. How are you feeling today?';
  }

  try {
    const model = genAI.getGenerativeModel({ 
      model: MODEL,
      generationConfig: {
        temperature: options?.temperature || 0.7,
        maxOutputTokens: options?.maxTokens || 1000,
        ...(options?.responseFormat?.type === 'json_object' && { 
          responseMimeType: 'application/json' 
        })
      }
    });

    // Convert messages to Gemini format
    const systemMessage = messages.find(m => m.role === 'system')?.content || '';
    const conversationHistory = messages.filter(m => m.role !== 'system');

    // Build Gemini history format
    const history = conversationHistory.slice(0, -1).map(msg => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }]
    }));

    const lastMessage = conversationHistory[conversationHistory.length - 1];
    const prompt = systemMessage 
      ? `${systemMessage}\n\n${lastMessage.content}`
      : lastMessage.content;

    const chat = model.startChat({ history });
    const result = await chat.sendMessage(prompt);
    const response = result.response;
    
    return response.text();
  } catch (error) {
    console.error('Chat completion error:', error);
    if (options?.responseFormat?.type === 'json_object') {
      return JSON.stringify({ 
        questions: [
          'How are you feeling today?',
          'What emotions are you experiencing?',
          'Is there anything on your mind?',
          'How is your energy level?',
          'What would help you feel better?'
        ]
      });
    }
    return 'I am here to support you. Could you tell me more about what you are experiencing?';
  }
}
