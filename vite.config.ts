import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createConversation } from './server/createConversation.ts';
import { endConversation } from './server/endConversation.ts';

/**
 * Dev-only server route. Runs inside the Vite dev server process, so
 * TAVUS_API_KEY never reaches the browser bundle.
 */
function tavusApiPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'tavus-api',
    configureServer(server) {
      process.env.TAVUS_API_KEY = env.TAVUS_API_KEY;
      process.env.TAVUS_PAL_ID = env.TAVUS_PAL_ID;

      server.middlewares.use('/api/create-conversation', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        try {
          const conversation = await createConversation({ preset: 'angry' });
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(conversation));
        } catch (err) {
          console.error(err);
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
      });

      server.middlewares.use('/api/end-conversation', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end();
          return;
        }
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const body = JSON.parse(Buffer.concat(chunks).toString('utf-8') || '{}') as {
            conversation_id?: string;
          };
          if (!body.conversation_id) throw new Error('conversation_id required');
          await endConversation(body.conversation_id);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true }));
        } catch (err) {
          console.error(err);
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: (err as Error).message }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tavusApiPlugin(env)],
  };
});
