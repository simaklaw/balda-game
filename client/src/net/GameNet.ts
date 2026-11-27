import type { ClientMessage, ServerMessage } from './protocol';

export interface GameNetHandlers {
  onMessage: (msg: ServerMessage) => void;
  onClose?: () => void;
}

/**
 * Что нужно сцене партии от канала связи. Реализуют WebSocket-клиент (сервер)
 * и P2P-канал игры с другом — сцена не знает, кто на другом конце.
 */
export interface GameNet {
  setHandlers(next: Partial<GameNetHandlers>): void;
  send(msg: ClientMessage): void;
  reconnect(): Promise<boolean>;
  close(): void;
}
