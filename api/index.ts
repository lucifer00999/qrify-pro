import { createApiApp } from './app.ts';

// Vercel Serverless Function Entry Point (handles all /api/* requests)
const app = createApiApp();

export default app;
