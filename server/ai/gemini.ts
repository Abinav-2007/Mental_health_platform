import type { Provider } from './gateway.js';

// Gemini REST adapter. Free-tier data terms may allow Google to use inputs: synthetic data only (Plan v2 §2).
export function geminiProvider(apiKey: string, model: string, baseUrl: string, fetchImpl: typeof fetch = fetch): Provider {
  return {
    name: 'gemini',
    async generate(system, prompt, signal) {
      const res = await fetchImpl(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.4, maxOutputTokens: 600 },
        }),
      });
      if (!res.ok) throw new Error(`gemini http ${res.status}`);
      const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      if (!text) throw new Error('gemini empty response');
      return text;
    },
  };
}
