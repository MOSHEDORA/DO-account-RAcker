import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';
import dns from 'dns/promises';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;

function readFirebaseApiKey(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      return typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
    }
  } catch {
    // Ignore read error
  }
  return '';
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::' || normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe80:')) {
    return true;
  }
  return false;
}

async function validateOutboundWebhookUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; reason: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Webhook endpoint must use HTTPS' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, reason: 'Private or local hostnames are not permitted' };
  }

  if (net.isIP(host) && isPrivateIp(host)) {
    return { ok: false, reason: 'Private IP addresses are not permitted' };
  }

  try {
    const resolved = await dns.lookup(host, { all: true });
    for (const record of resolved) {
      if (isPrivateIp(record.address)) {
        return { ok: false, reason: 'Resolved endpoint IP is in a restricted network range' };
      }
    }
  } catch {
    return { ok: false, reason: 'Unable to resolve webhook hostname' };
  }

  return { ok: true, url: parsed };
}

async function verifyFirebaseBearerToken(authHeader: string | undefined): Promise<{ uid: string; email?: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    return null;
  }
  const apiKey = readFirebaseApiKey();
  if (!apiKey) {
    return null;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    clearTimeout(timer);
    if (!resp.ok) return null;
    const data = await resp.json() as { users?: Array<{ localId?: string; email?: string }> };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return { uid: user.localId, email: user.email };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'do-account-racker-api' });
  });

  // Authenticated & SSRF-protected third-party webhook dispatcher
  app.post('/api/integrations/dispatch', async (req, res) => {
    const caller = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!caller) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const { endpointUrl, eventType, storeId, payload } = req.body ?? {};
    if (typeof endpointUrl !== 'string' || typeof eventType !== 'string' || typeof storeId !== 'string') {
      res.status(400).json({ error: 'endpointUrl, eventType, and storeId are required strings' });
      return;
    }

    const urlCheck = await validateOutboundWebhookUrl(endpointUrl);
    if (!urlCheck.ok) {
      res.status(400).json({ error: urlCheck.reason });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const upstream = await fetch(urlCheck.url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-DO-Account-RAcker-Event': eventType.slice(0, 64),
          'X-DO-Account-RAcker-Store': storeId.slice(0, 128),
        },
        body: JSON.stringify({
          event: eventType,
          storeId,
          triggeredBy: caller.uid,
          timestamp: new Date().toISOString(),
          data: payload ?? {},
        }),
        redirect: 'error',
        signal: controller.signal,
      });
      clearTimeout(timeout);

      res.json({
        delivered: upstream.ok,
        statusCode: upstream.status,
        statusText: upstream.statusText,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Webhook delivery failed';
      res.status(502).json({ delivered: false, error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`DO-account-RAcker server listening on http://localhost:${PORT}`);
  });
}

startServer();
