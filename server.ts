import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.post('/api/gemini/message', async (req, res) => {
  try {
    const {
      customerName,
      preference,
      identifiedProblem,
      suggestedAction,
      winBackOption,
      promisesBroken,
      promisesKept,
    } = req.body ?? {};

    if (!customerName || !suggestedAction) {
      return res.status(400).json({ error: 'customerName and suggestedAction are required.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
        fallbackAvailable: true,
      });
    }

    const prompt = [
      `Write a short, empathetic customer retention message from NovaCart Commerce to ${customerName}.`,
      `Customer preference profile: ${preference || 'Balanced'}.`,
      `Observed operational issue: ${identifiedProblem || 'Recent fulfillment friction'}.`,
      `Approved action / remedy: ${suggestedAction}.`,
      winBackOption ? `Specific offer / remedy details (use EXACT wording/numbers only, do not invent extra discounts): ${winBackOption}.` : 'Do NOT offer any unapproved monetary discount or promo code.',
      `Promise history context: ${promisesKept ?? 0} promises kept, ${promisesBroken ?? 0} broken.`,
      `Keep it under 65 words, warm, honest, plain text without subject lines or markdown.`,
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You write concise, honest customer service recovery messages for NovaCart Commerce. Never invent discounts, promo codes, percentages, or dollar amounts that were not explicitly provided in the prompt. Output only the message text.',
      },
    });

    const text = response.text?.trim();
    if (!text) {
      return res.status(502).json({ error: 'Empty response returned from Gemini.' });
    }

    return res.json({ message: text, model: 'gemini-4-hydrogen' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate AI message';
    return res.status(500).json({ error: message });
  }
});

app.post('/api/gemini/recommendations', async (req, res) => {
  try {
    const { metricsSummary } = req.body ?? {};
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Given these e-commerce operational metrics for NovaCart Commerce: ${JSON.stringify(metricsSummary)}. Return 4 concise operational retention recommendations as a JSON array of objects with keys: problem, solution, expectedBenefit, priority (one of High, Medium, Low), category.`,
      config: {
        responseMimeType: 'application/json',
        systemInstruction:
          'You are an e-commerce operations and retention advisor. Return valid JSON only. Never fabricate guaranteed savings; frame benefits as simulated estimates based on the provided metrics.',
      },
    });

    const text = response.text?.trim() || '[]';
    const parsed = JSON.parse(text);
    return res.json({ recommendations: parsed });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate recommendations';
    return res.status(500).json({ error: message });
  }
});

async function startServer() {
  const isProduction =
    process.env.NODE_ENV === 'production' || process.env.npm_lifecycle_event === 'start';

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Fulfilliq server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
