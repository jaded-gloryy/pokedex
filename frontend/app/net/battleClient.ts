import { PROTOCOL_VERSION, type clientMessage, type serverMessage } from "~/net/protocol";

export type connectionStatus = "connecting" | "open" | "reconnecting" | "closed";

type battleClientOptions = {
    // e.g. https://battle.baranova.tech; the WebSocket is at /ws on the same host
    serverUrl: string;
    // A registered player's token. Without one the player is a guest for this connection.
    token?: string;
    name: string;
    onMessage: (message: serverMessage) => void;
    onStatus: (status: connectionStatus) => void;
}

const CLIENT_NAME = "pokedex/0.1";
const MAX_BACKOFF_MS = 15_000;

export const webSocketUrl = (serverUrl: string) => `${serverUrl.replace(/^http/, "ws").replace(/\/$/, "")}/ws`;

// One connection to the battle server. Sends hello as soon as the socket opens. A registered
// player is reconnected with backoff if the socket drops, and the server puts them back in
// their seat; a guest's seat is gone once they drop, so a guest isn't reconnected.
export class BattleClient {
    private socket: WebSocket | null = null;
    private attempts = 0;
    private closed = false;
    private retryTimer: ReturnType<typeof setTimeout> | undefined;

    constructor(private options: battleClientOptions) {}

    connect() {
        this.closed = false;
        this.options.onStatus(this.attempts === 0 ? "connecting" : "reconnecting");
        const socket = new WebSocket(webSocketUrl(this.options.serverUrl));
        this.socket = socket;

        socket.onopen = () => {
            this.attempts = 0;
            this.options.onStatus("open");
            const { token, name } = this.options;
            this.send(token
                ? { type: "hello", v: PROTOCOL_VERSION, token, client: CLIENT_NAME }
                : { type: "hello", v: PROTOCOL_VERSION, name, client: CLIENT_NAME });
        };
        socket.onmessage = (event) => {
            let message: serverMessage;
            try {
                message = JSON.parse(String(event.data));
            } catch {
                return;
            }
            this.options.onMessage(message);
        };
        socket.onclose = () => {
            if (this.socket !== socket) return;
            this.socket = null;
            if (this.closed || !this.options.token) {
                this.options.onStatus("closed");
                return;
            }
            const delay = Math.min(MAX_BACKOFF_MS, 500 * 2 ** this.attempts);
            this.attempts += 1;
            this.options.onStatus("reconnecting");
            this.retryTimer = setTimeout(() => this.connect(), delay);
        };
    }

    send(message: clientMessage) {
        if (this.socket?.readyState !== WebSocket.OPEN) return false;
        this.socket.send(JSON.stringify(message));
        return true;
    }

    close() {
        this.closed = true;
        clearTimeout(this.retryTimer);
        const socket = this.socket;
        this.socket = null;
        socket?.close();
        this.options.onStatus("closed");
    }
}
