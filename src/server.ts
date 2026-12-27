import { serve } from '@hono/node-server';
import app from './index.js';

const port = Number(process.env.PORT || 3000);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`⚡ devtools-id listening on http://localhost:${info.port}`);
  console.log(`   Docs:       http://localhost:${info.port}/docs`);
  console.log(`   OpenAPI:    http://localhost:${info.port}/openapi.json`);
  console.log(`   LLM index:  http://localhost:${info.port}/llms.txt`);
});
