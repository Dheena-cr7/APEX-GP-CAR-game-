// Minimal WebSocket client: JSON messages with a `t` (type) field.
export class NetClient {
  constructor() { this.ws = null; this.handlers = {}; }

  static defaultUrl() {
    const { protocol, hostname, host, port } = location;
    // A static web host (GitHub Pages) has no game server: the player types the address.
    if (NetClient.staticHost()) return '';
    // Served by the game server itself (npm run server) → same host and port.
    if (protocol === 'http:' && port && port !== '5173' && port !== '4173') return `ws://${host}`;
    // Vite dev/preview on this machine or your LAN → the game server's default port on the same machine.
    if (protocol === 'http:' && hostname) return `ws://${hostname}:2567`;
    // Served over HTTPS (e.g. through a tunnel to the game server) → secure socket on the same host.
    if (protocol === 'https:' && hostname) return `wss://${host}`;
    // Opened from a file → assume a server on this computer (editable in the menu).
    return 'ws://localhost:2567';
  }

  /** Served from a static web host with no game server (GitHub Pages)? */
  static staticHost() { return /\.github\.io$/i.test(location.hostname); }

  /** Running inside the Android app (or opened from a file)? Then the game isn't served by the game server. */
  static inApp() { return /CatVsMouseApp/.test(navigator.userAgent) || location.protocol === 'file:'; }

  /** Friendly address → WebSocket URL: "192.168.1.5" → ws://192.168.1.5:2567, "host:3000" → ws://host:3000,
   *  "https://my-server.example" → wss://my-server.example, ws:// and wss:// are kept as typed. */
  static normalize(text) {
    let t = (text || '').trim().replace(/\/+$/, '');
    if (!t) return '';
    if (/^https:\/\//i.test(t)) return 'wss://' + t.slice(8);
    if (/^http:\/\//i.test(t)) return 'ws://' + t.slice(7);
    if (/^wss?:\/\//i.test(t)) return t;
    const hostPort = t.split('/')[0];
    return /:\d+$/.test(hostPort) || hostPort.startsWith('[') ? 'ws://' + t : `ws://${t}:2567`;
  }

  connect(url) {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(url); } catch (e) { return reject(e); }
      const timer = setTimeout(() => { ws.close(); reject(new Error('timeout')); }, 5000);
      ws.onopen = () => { clearTimeout(timer); this.ws = ws; resolve(); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('connection failed')); };
      ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.handlers.close?.(); } };
      ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } this.handlers[m.t]?.(m); };
    });
  }

  on(type, fn) { this.handlers[type] = fn; return this; }
  get connected() { return this.ws?.readyState === 1; }
  send(msg) { if (this.connected) this.ws.send(JSON.stringify(msg)); }
  close() { const ws = this.ws; this.ws = null; ws?.close(); }
}
