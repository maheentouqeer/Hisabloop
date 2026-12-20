/**
 * Vercel serverless entry point for natural-language and receipt extraction.
 * The same handler is used by the local Express development server.
 */
export { extractTransactionHandler as default } from '../../server.ts';
