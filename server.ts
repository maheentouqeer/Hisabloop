import express from 'express';
import type { Request, Response } from 'express';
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

// Receipt photos arrive as base64 JPEG (the app shrinks them first).
app.use(express.json({ limit: '6mb' }));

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
// Reading a photo takes longer than reading a sentence.
const IMAGE_ATTEMPT_TIMEOUT_MS = 15000;
const IMAGE_TOTAL_TIMEOUT_MS = 35000;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Clean a list of short names sent by the app (categories, products). */
function cleanNames(value: unknown, max = 60): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, max);
}

function isoToday(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
}

/**
 * Turn one sentence (English, Roman Urdu or mixed) into a list of entries for
 * the user to review. Nothing is saved here: the app shows the entries and
 * saves only what the user confirms.
 */
export const extractTransactionHandler = async (req: Request, res: Response) => {
  try {
    const sentence = typeof req.body?.sentence === 'string' ? req.body.sentence.trim().slice(0, 1000) : '';
    // Optional receipt photo: { mimeType, data } with data in base64.
    const rawImage = req.body?.image as { mimeType?: unknown; data?: unknown } | undefined;
    const image =
      rawImage &&
      typeof rawImage.mimeType === 'string' &&
      IMAGE_TYPES.includes(rawImage.mimeType) &&
      typeof rawImage.data === 'string' &&
      /^[A-Za-z0-9+/=]+$/.test(rawImage.data.slice(0, 200)) &&
      rawImage.data.length <= 6_000_000
        ? { mimeType: rawImage.mimeType, data: rawImage.data }
        : null;
    if (rawImage && !image) {
      res.status(400).json({ error: 'That photo could not be read. Please use a JPG or PNG picture.' });
      return;
    }
    const mode = req.body?.activeMode === 'business' ? 'business' : 'home';
    const today =
      typeof req.body?.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.today) ? req.body.today : isoToday();
    const expenseCategories = cleanNames(req.body?.categories?.expense);
    const incomeCategories = cleanNames(req.body?.categories?.income);
    const products = Array.isArray(req.body?.products)
      ? (req.body.products as unknown[])
          .map((p) => {
            const r = p as { name?: unknown; unit?: unknown };
            return typeof r?.name === 'string' && r.name.trim()
              ? `${r.name.trim().slice(0, 60)} (${typeof r.unit === 'string' ? r.unit.slice(0, 12) : 'pcs'})`
              : '';
          })
          .filter(Boolean)
          .slice(0, 200)
      : [];

    if (!sentence && !image) {
      res.status(400).json({ error: 'Please enter a sentence first.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'The AI is not set up on the server (GEMINI_API_KEY is missing).' });
      return;
    }

    const weekday = new Date(`${today}T12:00:00+05:00`).toLocaleDateString('en-US', {
      weekday: 'long',
      timeZone: 'Asia/Karachi',
    });

    const modeRules =
      mode === 'home'
        ? `The user is in a HOUSEHOLD workspace. Allowed types: "Expense", "Income".
Expense categories (use exactly one of these): ${expenseCategories.join(', ') || 'Other'}.
Income categories (use exactly one of these): ${incomeCategories.join(', ') || 'Other'}.
Leave productName "", quantity 0, unit "", unitPrice 0, partyName "".`
        : `The user is in a SHOP workspace. Allowed types: "Sale" (goods sold to a customer), "Purchase" (goods bought to resell, i.e. stock), "Expense" (shop running costs such as rent, bills, salaries, transport).
Expense categories (use exactly one of these): ${expenseCategories.join(', ') || 'Other'}.
The shop's products: ${products.join(', ') || '(none yet)'}.
For every Sale and Purchase: productName = the matching product name copied exactly from the list (match synonyms and Urdu words, e.g. cheeni = Sugar, chawal = Rice, aata = Flour); if nothing matches, write the product's plain English name. quantity = how many units; unit = the unit (kg, g, litre, ml, dozen, pack, box, bag or pcs; use the product's unit from the list when it matches); unitPrice = price per unit. Read prices the same way for Sales and Purchases: a price right after the quantity with "ke/ka/ki/mein/for" is the TOTAL for all units ("3 sabun 120 ke beche" = 3 pcs, unitPrice 40; "50 sabun 4500 ke khareede" = 50 pcs, unitPrice 90); it is the price of ONE unit only when the note says so ("per", "fi", "ek ka/ka ek", "har ek", "wala", "per kg", "120 ka ek"). When only a total is given, set unitPrice = total / quantity. One product per entry: "2 kg sugar aur 1 kg chawal becha" is two Sale entries. category for Sale/Purchase = "".
partyName = the customer (Sale) or supplier (Purchase) if mentioned, else "".`;

    const systemInstruction = `You turn short money notes from Pakistani families and small shopkeepers into bookkeeping entries.
Notes may be in English, Roman Urdu, Urdu script or a mix ("aaj 1200 ki bijli ka bill diya", "kal 500 ki sabzi li", "Haji traders se 10 kg chawal 250 per kg liye", "کل پانچ سو کی سبزی لی").
Notes often come from voice typing, so numbers may be words in any of these languages ("fifteen hundred" = 1500, "dhai hazar" = 2500, "پندرہ سو" = 1500, "بارہ سو" = 1200, "ڈیڑھ لاکھ" = 150000) and words may be misspelled. Read Urdu script exactly like Roman Urdu: کل = kal, آج = aaj, سبزی = sabzi, بجلی = bijli, تنخواہ = salary. Write descriptions in English or Roman Urdu, never Urdu script.

Today is ${weekday}, ${today} (Asia/Karachi). date must be YYYY-MM-DD: "aaj"/today = ${today}; "kal" in the past tense = yesterday; "parson" = two days ago; a weekday name = the most recent such day. No date mentioned = ${today}.

${modeRules}

Rules:
- Make one entry per separate money event. "1500 ki sabzi aur 800 ka petrol" = two entries.
- amount = the entry's total in PKR as a plain number ("2.5k" = 2500, "1 lakh" = 100000, "dhai hazar" = 2500).
- paymentMethod: "JazzCash" for JazzCash or Easypaisa, "Bank / Card" for bank, card or transfer, otherwise "Cash".
- description: short and clear, English with the Roman Urdu word if helpful, e.g. "Sabzi (vegetables)".
- confidence: "High" if amount and meaning are clear, "Medium" if you had to guess something, "Low" if unsure.
- otherMode: true only if the entry clearly belongs to the other kind of workspace (a household note in a shop, or a shop note in a household).
- If the text contains no money event, return an empty items list.

Receipt photos: when a photo is attached it is a bill, receipt or invoice (printed or handwritten, English or Urdu). Any text sent with it is a note from the user that overrides the photo.
- Use the date printed on the receipt if there is one and it is not after ${today}; otherwise ${today}.
- ${
      mode === 'home'
        ? 'Household receipt: usually ONE Expense for the grand total (after discounts and tax), with the best matching category and the shop name in the description, e.g. "Imtiaz Supermarket groceries". Only split it if it clearly mixes very different kinds of spending.'
        : 'Shop receipt: a supplier invoice for goods to resell = one Purchase entry per line item (productName, quantity, unit, unitPrice), partyName = the supplier name on the invoice. A bill for shop running costs (electricity, rent, transport, repairs) = one Expense for the total.'
    }
- Read amounts carefully; if a number is unclear, use your best reading and set confidence to "Low".
- If the photo is not a receipt or has no readable amounts, return an empty items list.`;

    const entrySchema = {
      type: 'object',
      properties: {
        type: { type: 'string', enum: mode === 'home' ? ['Expense', 'Income'] : ['Sale', 'Purchase', 'Expense'] },
        amount: { type: 'number' },
        category: { type: 'string' },
        date: { type: 'string', description: 'YYYY-MM-DD' },
        description: { type: 'string' },
        paymentMethod: { type: 'string', enum: ['Cash', 'Bank / Card', 'JazzCash'] },
        productName: { type: 'string' },
        quantity: { type: 'number' },
        unit: { type: 'string' },
        unitPrice: { type: 'number' },
        partyName: { type: 'string' },
        confidence: { type: 'string', enum: ['High', 'Medium', 'Low'] },
        otherMode: { type: 'boolean' },
      },
      required: [
        'type',
        'amount',
        'category',
        'date',
        'description',
        'paymentMethod',
        'productName',
        'quantity',
        'unit',
        'unitPrice',
        'partyName',
        'confidence',
        'otherMode',
      ],
    };
    const responseSchema = {
      type: 'object',
      properties: { items: { type: 'array', items: entrySchema } },
      required: ['items'],
    };

    const contents = image
      ? [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: image.mimeType, data: image.data } },
              { text: sentence ? `Note from the user: ${sentence}` : 'Read this receipt.' },
            ],
          },
        ]
      : sentence;
    const totalTimeout = image ? IMAGE_TOTAL_TIMEOUT_MS : TOTAL_TIMEOUT_MS;
    const attemptTimeout = image ? IMAGE_ATTEMPT_TIMEOUT_MS : ATTEMPT_TIMEOUT_MS;

    const startedAt = Date.now();
    let raw = '';
    for (const model of EXTRACTION_MODELS) {
      const timeLeft = totalTimeout - (Date.now() - startedAt);
      if (timeLeft <= 1000) break;
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), Math.min(attemptTimeout, timeLeft));
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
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

    const parsed = JSON.parse(raw) as { items?: unknown };
    res.json({ items: Array.isArray(parsed.items) ? parsed.items : [] });
  } catch (err: unknown) {
    console.error('AI extraction error:', err);
    res.status(500).json({ error: 'The AI could not read that. Please try again or fill in the form yourself.' });
  }
};

app.post('/api/ai/extract-transaction', extractTransactionHandler);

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

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer();
}
