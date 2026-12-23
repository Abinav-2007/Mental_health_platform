// All runtime configuration comes from the environment (see .env.example).
export type AiMode = 'off' | 'gemini' | 'local';

export interface Config {
  databaseUrl: string;
  port: number;
  sessionSecret: string;
  aiMode: AiMode;
  geminiApiKey: string;
  geminiModel: string;
  geminiBaseUrl: string;
  ollamaUrl: string;
  ollamaModel: string;
  aiTimeoutMs: number;
  secureCookies: boolean;
  trustProxy: number;
  production: boolean;
}

export function loadConfig(env = process.env): Config {
  const aiMode = (env.AI_MODE ?? 'off') as AiMode;
  if (!['off', 'gemini', 'local'].includes(aiMode)) throw new Error(`AI_MODE must be off, gemini or local (got ${aiMode})`);
  const production = env.NODE_ENV === 'production';
  const sessionSecret = env.SESSION_SECRET ?? '';
  if (sessionSecret && sessionSecret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  return {
    databaseUrl: env.DATABASE_URL ?? 'postgres://mh:mh@127.0.0.1:5433/mh',
    port: Number(env.PORT ?? 3000),
    sessionSecret, // empty = generated and stored in the database on first start (see server/index.ts)
    aiMode,
    geminiApiKey: env.GEMINI_API_KEY ?? '',
    geminiModel: env.GEMINI_MODEL ?? 'gemini-2.5-flash',
    geminiBaseUrl: env.GEMINI_BASE_URL ?? 'https://generativelanguage.googleapis.com/v1beta',
    ollamaUrl: env.OLLAMA_URL || 'http://127.0.0.1:11434',
    ollamaModel: env.OLLAMA_MODEL || 'llama3.2:3b',
    aiTimeoutMs: Number(env.AI_TIMEOUT_MS ?? 10000),
    // The demo is served over plain http://localhost, so secure cookies are opt-in.
    secureCookies: env.SECURE_COOKIES === 'true',
    // Number of proxies in front of the server (1 on a host like Render), so client IPs and https are read correctly.
    trustProxy: Number(env.TRUST_PROXY ?? 0),
    production,
  };
}
