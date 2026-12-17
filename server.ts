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

app.post('/api/ai/extract-transaction', async (req, res) => {
  try {
    const sentence = typeof req.body?.sentence === 'string' ? req.body.sentence.trim() : '';
    const activeMode = req.body?.activeMode === 'business' ? 'business' : 'home';
    const currentDate = typeof req.body?.currentDate === 'string' ? req.body.currentDate : 'Dec 17, 2026';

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
Users enter short sentences in English, Roman Urdu, or mixed English + Roman Urdu (for example:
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
- dateLabel: concise readable date such as "Dec 17, 2026" or "Dec 16, 2026" (interpret "aaj" = Dec 17, 2026, "kal" = Dec 16, 2026)
- description: clear concise English + Roman Urdu reference if helpful
- targetMode: "home" or "business" (infer from context like shop/dukan/sale/stock/wholesale -> "business", ghar/grocery/sabzi/school/salary -> "home", otherwise default to "${activeMode}")
- paymentMethod: one of "Cash", "Bank / Card", "JazzCash" (default "Cash" unless bank/card/jazzcash/easypaisa mentioned)
- confidence: "High", "Medium", or "Low"`;

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      input: sentence,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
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
        },
      },
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      res.status(502).json({ error: 'The AI model returned an empty response. Please try again.' });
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
