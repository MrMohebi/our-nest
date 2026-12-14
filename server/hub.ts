import type { IncomingMessage, Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import type { ServerMessage } from '../shared/schema.ts';
import { COOKIE, parseCookies, userFromToken } from './auth.ts';
import type { Db } from './db.ts';

interface Conn {
  ws: WebSocket;
  userId: string;
  alive: boolean;
}

/** Live connection hub: pushes every change to both partners' open apps. */
export function createHub(db: Db) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const nests = new Map<string, Set<Conn>>();

  const online = (nestId: string) => [...new Set([...(nests.get(nestId) ?? [])].map((c) => c.userId))];

  function broadcast(nestId: string, msg: ServerMessage) {
    const data = JSON.stringify(msg);
    for (const c of nests.get(nestId) ?? []) if (c.ws.readyState === c.ws.OPEN) c.ws.send(data);
  }

  const sameOrigin = (req: IncomingMessage) => {
    const origin = req.headers.origin;
    if (!origin) return true;
    const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  };

  function attach(server: Server) {
    server.on('upgrade', (req, socket, head) => {
      if (!req.url?.startsWith('/api/ws')) return;
      // Native apps pass their token in the URL (a WebSocket can't carry headers from JS);
      // the web app uses its cookie, which is only trusted from the app's own origin.
      const queryToken = new URL(req.url, 'http://local').searchParams.get('token');
      const user = userFromToken(db, queryToken ?? parseCookies(req.headers.cookie)[COOKIE], Date.now());
      if (!user || (!queryToken && !sameOrigin(req))) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        const conn: Conn = { ws, userId: user.id, alive: true };
        const set = nests.get(user.nest_id) ?? new Set();
        nests.set(user.nest_id, set);
        set.add(conn);
        broadcast(user.nest_id, { type: 'presence', online: online(user.nest_id) });
        ws.on('pong', () => (conn.alive = true));
        ws.on('message', (raw) => {
          // The only client message is a keep-alive ping.
          if (raw.toString() === 'ping') ws.send('{"type":"pong"}');
        });
        ws.on('close', () => {
          set.delete(conn);
          broadcast(user.nest_id, { type: 'presence', online: online(user.nest_id) });
        });
      });
    });

    const timer = setInterval(() => {
      for (const set of nests.values())
        for (const c of set) {
          if (!c.alive) c.ws.terminate();
          else {
            c.alive = false;
            c.ws.ping();
          }
        }
    }, 30_000);
    server.on('close', () => clearInterval(timer));
  }

  return {
    attach,
    broadcast,
    online,
    close() {
      for (const set of nests.values()) for (const c of set) c.ws.terminate();
      wss.close();
    },
  };
}

export type Hub = ReturnType<typeof createHub>;
