import type { Config } from '../config.js';
import type { Provider } from './gateway.js';
import { geminiProvider } from './gemini.js';
import { ollamaProvider } from './ollama.js';

export function makeProvider(cfg: Config): Provider | null {
  if (cfg.aiMode === 'gemini') return cfg.geminiApiKey ? geminiProvider(cfg.geminiApiKey, cfg.geminiModel, cfg.geminiBaseUrl) : null;
  if (cfg.aiMode === 'local') return ollamaProvider(cfg.ollamaUrl, cfg.ollamaModel);
  return null;
}
