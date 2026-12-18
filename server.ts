import express from 'express';
import http from 'http';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Fast model first; if Google reports it busy (or it is slow), try the next.
const EXTRACTION_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];
// Give up on one model after this long, and on the whole request after TOTAL.
const ATTEMPT_TIMEOUT_MS = 6000;
const TOTAL_TIMEOUT_MS = 15000;

app.post('/api/ai/extract-transaction', async (req, res) => {
  try {
    const sentence = typeof req.body?.sentence === 'string' ? req.body.sentence.trim() : '';
    const activeMode = req.body?.activeMode === 'business' ? 'business' : 'home';
    const currentDate =
      typeof req.body?.currentDate === 'string' && req.body.currentDate.trim()
        ? req.body.currentDate.trim()
        : new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Karachi' });

    if (!sentence) {
      res.status(400).json({ error: 'Please enter a transaction sentence to extract.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const systemInstruction = `You are HisabSaathi's bilingual financial transaction parser for Pakistani families and small shopkeepers.
Users enter short sentences in English, Roman Urdu, or mixed English + Roman Urdu (examples written as if today were Dec 17, 2026:
- "Aaj 1200 ki bijli ka bill pay kiya." -> amount: 1200, type: "Expense", category: "Electricity & utilities", dateLabel: "Today, Dec 17, 2026", description: "Bijli ka bill (Electricity bill)", targetMode: "home"
- "Shop ki sale 8500 hui." -> amount: 8500, type: "Sale", category: "Daily sales", dateLabel: "Today, Dec 17, 2026", description: "Counter shop sales", targetMode: "business"
- "Kal 500 ki sabzi li thi." -> amount: 500, type: "Expense", category: "Groceries", dateLabel: "Dec 16, 2026", description: "Sabzi (Vegetables)", targetMode: "home"
- "Bought 3 bags of rice for Rs. 5,400." -> amount: 5400, type: "Expense", category: "Groceries", dateLabel: "Today, Dec 17, 2026", description: "3 bags of rice", targetMode: "home"
- "Haji traders se 9500 ka stock khareeda." -> amount: 9500, type: "Purchase", category: "Stock purchases", dateLabel: "Today, Dec 17, 2026", description: "Wholesale stock from Haji Traders", targetMode: "business"
).

Current reference date is ${currentDate}. Current active mode is ${activeMode}.
Extract exact structured fields:
- amount: positive integer in PKR (convert words or "k" like "2.5k" -> 2500; default 0 if completely absent)
- type: one of "Expense", "Income", "Sale", "Purchase"
- category: concise English category (e.g., "Groceries", "Electricity & utilities", "Education", "Health", "Transport", "Income", "Daily sales", "Stock purchases", "Shop utilities", "Other")
- dateLabel: concise readable date such as "Dec 17, 2026" ("aaj"/today = the reference date ${currentDate}; "kal"/yesterday = the day before it; "parson" = two days before it)
- description: clear concise English + Roman Urdu reference if helpful
- targetMode: "home" or "business" (infer from context like shop/dukan/sale/stock/wholesale -> "business", ghar/grocery/sabzi/school/salary -> "home", otherwise default to "${activeMode}")
- paymentMethod: one of "Cash", "Bank / Card", "JazzCash" (default "Cash" unless bank/card/jazzcash/easypaisa mentioned)
- confidence: "High", "Medium", or "Low"`;

    const responseSchema = {
      type: 'object',
      properties: {
        amount: { type: 'number', description: 'Transaction amount in PKR' },
        type: { type: 'string', description: 'One of Expense, Income, Sale, Purchase' },
        category: { type: 'string', description: 'Transaction category' },
        dateLabel: { type: 'string', description: 'Readable date string e.g. Dec 17, 2026' },
        description: { type: 'string', description: 'Clean transaction description' },
        targetMode: { type: 'string', description: 'home or business' },
        paymentMethod: { type: 'string', description: 'Cash, Bank / Card, or JazzCash' },
        confidence: { type: 'string', description: 'High, Medium, or Low' },
      },
      required: ['amount', 'type', 'category', 'dateLabel', 'description', 'targetMode', 'paymentMethod', 'confidence'],
    };

    const startedAt = Date.now();
    let raw = '';
    for (const model of EXTRACTION_MODELS) {
      const timeLeft = TOTAL_TIMEOUT_MS - (Date.now() - startedAt);
      if (timeLeft <= 1000) break;
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), Math.min(ATTEMPT_TIMEOUT_MS, timeLeft));
      try {
        const response = await ai.models.generateContent({
          model,
          contents: sentence,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema,
            abortSignal: abort.signal,
          },
        });
        raw = response.text?.trim() ?? '';
        if (raw) break;
      } catch (err: unknown) {
        // Busy, slow or failing model: log it and try the next one.
        const status = (err as { status?: number })?.status;
        console.warn(`Gemini ${model} failed${abort.signal.aborted ? ' (timed out)' : ''}${status ? ` [${status}]` : ''}`);
      } finally {
        clearTimeout(timer);
      }
    }

    if (!raw) {
      res.status(503).json({
        error: 'The AI is busy right now. Please try again in a moment, or fill in the form yourself.',
      });
      return;
    }

    const parsed = JSON.parse(raw);
    res.json({ extracted: parsed });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to extract transaction details.';
    const status = typeof (err as { status?: number })?.status === 'number' ? (err as { status: number }).status : 500;
    console.error('Gemini extraction error:', err);
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HisabSaathi server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
