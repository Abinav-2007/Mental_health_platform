import type { Provider } from './gateway.js';

// Local adapter (Plan v2 §4 "local, built later"): Ollama's /api/chat on this machine. Nothing leaves the laptop.
// Small local models are not reliable for safety; the deterministic pre-filter and output filter still run first and last.
export function ollamaProvider(baseUrl: string, model: string, fetchImpl: typeof fetch = fetch): Provider {
  return {
    name: 'local',
    async generate(system, prompt, signal) {
      const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/api/chat`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          options: { temperature: 0.4 },
          messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
        }),
      });
      if (!res.ok) throw new Error(`ollama http ${res.status}`);
      const body = (await res.json()) as { message?: { content?: string } };
      const text = body.message?.content ?? '';
      if (!text) throw new Error('ollama empty response');
      return text;
    },
  };
}
