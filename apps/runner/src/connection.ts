import WebSocket from 'ws';
import {
  bridgeProtocolVersion,
  relayMessageSchema,
  type RelayMessage,
  type RunnerMessage,
} from '@trace/bridge';
import type { RunnerConfig } from './config.js';

const beatMs = 25_000;

/** One outgoing connection that repairs itself; the server needs no open port. */
export class Connection {
  private socket: WebSocket | null = null;
  private failures = 0;
  private closed = false;

  constructor(
    private readonly config: RunnerConfig,
    private readonly handlers: {
      candidates: () => string[];
      open: () => void;
      message: (message: RelayMessage) => void;
      log: (line: string) => void;
    },
  ) {}

  /** Dropped when offline: the relay asks again for everything open after reconnecting. */
  send(message: RunnerMessage) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  close() {
    this.closed = true;
    this.socket?.close(1000);
  }

  open() {
    const url = new URL('/runner', this.config.relayUrl);
    url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:';
    const socket = new WebSocket(url, {
      headers: { authorization: `Bearer ${this.config.token}` },
      handshakeTimeout: 15_000,
    });
    this.socket = socket;
    let answered = true;
    let beat: NodeJS.Timeout | undefined;
    socket.on('open', () => {
      this.failures = 0;
      this.handlers.log('connected');
      this.send({
        type: 'hello',
        protocol: bridgeProtocolVersion,
        name: this.config.name,
        projects: Object.keys(this.config.projects),
        candidates: this.handlers.candidates(),
      });
      this.handlers.open();
      beat = setInterval(() => {
        if (!answered) return socket.terminate();
        answered = false;
        socket.send('ping');
      }, beatMs);
    });
    socket.on('message', (data) => {
      answered = true;
      const text = data.toString();
      if (text === 'pong') return;
      const message = relayMessageSchema.safeParse(JSON.parse(text));
      if (message.success) this.handlers.message(message.data);
      else this.handlers.log('ignored a relay message with an unknown shape');
    });
    socket.on('error', (error) => this.handlers.log(`connection error: ${error.message}`));
    socket.on('close', (code) => {
      clearInterval(beat);
      if (this.closed) return;
      if (code === 4000) {
        this.handlers.log('another runner took over; stopping');
        process.exitCode = 1;
        return;
      }
      this.failures += 1;
      setTimeout(() => this.open(), Math.min(1_000 * 2 ** this.failures, 60_000));
    });
  }
}
