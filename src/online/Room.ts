import type { DataConnection, Peer } from 'peerjs';
import type { RaceMode } from '../ui/RaceStart';

// A sala: liga dois aparelhos sem servidor próprio. O serviço gratuito do PeerJS
// só apresenta um ao outro; depois, os dados da corrida vão direto entre eles
// (ou por um retransmissor, quando a rede não deixa ligar direto).

/** Mude quando o formato das mensagens mudar: versões diferentes não se entendem. */
const PROTOCOL = 5;
const PEER_PREFIX = 'racing-lab-sala-';
const ID_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const STATE_CHANNEL = 100;
const RETRY_MS = 2500;
const ATTEMPT_MS = 15000;
/** Sem conseguir falar com o serviço por este tempo, desiste. */
const SERVICE_MS = 20000;
/** Quem recebeu o link espera este tanto pelo dono da sala. */
const SEARCH_MS = 5 * 60 * 1000;
const PING_MS = 1000;
const SILENCE_MS = 8000;
const CLOCK_SAMPLES = 10;
/** Tentativas que acharam o amigo mas não conseguiram ligar, antes de desistir. */
const NETWORK_TRIES = 2;

export type RoomStatus = 'off' | 'creating' | 'waiting' | 'joining' | 'connected' | 'failed';
export type RaceMessage = { t: 'start'; run: number; at: number; hold: number; laps: number; wet: boolean; mode: RaceMode } | { t: 'again'; mode: RaceMode } | { t: 'finish'; run: number; timeMs: number };
type Message = RaceMessage | { t: 'ping'; at: number } | { t: 'pong'; at: number; now: number } | { t: 'bye' | 'full' | 'version' };

const PROBLEMS = {
  service: 'O serviço gratuito que apresenta os dois aparelhos não respondeu. Confira a internet e tente de novo daqui a pouco.',
  network: 'Achei seu amigo, mas a rede de um de vocês não deixou ligar os aparelhos. Troquem para outro Wi-Fi, ou para o 4G/5G, e tentem de novo.',
  gone: 'Não encontrei seu amigo nesta sala. Peça um código novo.',
  full: 'Esta sala já tem dois jogadores.',
  version: 'Vocês estão com versões diferentes do jogo. Fechem e abram o jogo de novo, os dois.',
  browser: 'Este navegador não consegue jogar online.',
};

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => ID_LETTERS[n % ID_LETTERS.length]).join('');
/** Só números, para ditar e digitar fácil no celular. */
export const CODE_LENGTH = 6;
const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, '0');
/** "123456" vira "123 456". */
export const readableCode = (code: string) => (code.length === CODE_LENGTH ? `${code.slice(0, 3)} ${code.slice(3)}` : code);
const now = () => performance.now();

/** Quem é este jogador, para reconhecê-lo quando a conexão cai e volta. */
function playerId() {
  const key = 'racing-lab-online-id';
  try {
    const saved = sessionStorage.getItem(key);
    if (saved) return saved;
    const created = newId();
    sessionStorage.setItem(key, created);
    return created;
  } catch {
    return newId();
  }
}

export class Room {
  status: RoomStatus = 'off';
  role: 'host' | 'guest' = 'host';
  code = '';
  /** Por que parou, quando `status` é `failed`. */
  problem = '';
  /** Quem entrou pelo link ainda não achou o dono da sala com o jogo aberto. */
  friendAway = false;
  onStatus: (status: RoomStatus, previous: RoomStatus) => void = () => {};
  /** O amigo saiu porque quis. */
  onFriendLeft: () => void = () => {};
  onRace: (message: RaceMessage) => void = () => {};
  onState: (data: Float64Array) => void = () => {};

  private readonly me = playerId();
  private peer: Peer | null = null;
  private link: { conn: DataConnection; states: RTCDataChannel; friend: string } | null = null;
  private attempt: DataConnection | null = null;
  /** Muda a cada sala: respostas atrasadas de uma sala antiga são ignoradas. */
  private session = 0;
  private retryTimer = 0;
  private attemptTimer = 0;
  private pingTimer = 0;
  private startedAt = 0;
  private networkFailures = 0;
  private lastHeard = 0;
  private lastPing = 0;
  private hiddenAt = 0;
  private clocks: { offset: number; delay: number }[] = [];

  constructor() {
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  get active() {
    return this.status !== 'off' && this.status !== 'failed';
  }

  get connected() {
    return this.status === 'connected';
  }

  get inviteUrl() {
    return `${location.origin}${location.pathname}?sala=${this.code}`;
  }

  /** Ida e volta até o amigo, em ms. */
  get delay() {
    return this.bestClock?.delay ?? 0;
  }

  create() {
    this.begin('host', newCode(), 'creating');
  }

  join(code: string) {
    this.begin('guest', code, 'joining');
  }

  retry() {
    if (this.role === 'host') this.create();
    else this.join(this.code);
  }

  leave() {
    this.send({ t: 'bye' });
    this.shutDown();
    this.setStatus('off');
  }

  /** Converte uma hora do relógio do amigo para o deste aparelho. */
  toLocal(friendTime: number) {
    return friendTime - (this.bestClock?.offset ?? 0);
  }

  send(message: Message) {
    if (this.link?.conn.open) void this.link.conn.send(message);
  }

  /** Posição do carro: se uma se perder, a próxima já serve, então nada é reenviado. */
  sendState(data: Float64Array<ArrayBuffer>) {
    const states = this.link?.states;
    if (states?.readyState === 'open' && states.bufferedAmount < 2000) states.send(data);
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.shutDown();
  }

  private get bestClock() {
    return this.clocks.length ? this.clocks.reduce((best, clock) => (clock.delay < best.delay ? clock : best)) : null;
  }

  private setStatus(status: RoomStatus) {
    const previous = this.status;
    this.status = status;
    this.onStatus(status, previous);
  }

  private begin(role: Room['role'], code: string, status: RoomStatus) {
    this.shutDown();
    this.role = role;
    this.code = code;
    this.problem = '';
    this.friendAway = false;
    this.networkFailures = 0;
    this.startedAt = now();
    this.setStatus(status);
    void this.openPeer();
  }

  private fail(problem: keyof typeof PROBLEMS) {
    this.shutDown();
    this.problem = PROBLEMS[problem];
    this.setStatus('failed');
  }

  private shutDown() {
    this.session++;
    clearTimeout(this.retryTimer);
    this.dropAttempt();
    this.dropLink();
    const { peer } = this;
    this.peer = null;
    // Um instante para a despedida sair antes de fechar tudo.
    if (peer) setTimeout(() => peer.destroy(), 300);
  }

  // --- Serviço que apresenta os aparelhos ---

  private async openPeer() {
    const { session } = this;
    let PeerClass: typeof Peer;
    try {
      ({ Peer: PeerClass } = await import('peerjs'));
    } catch {
      if (session === this.session) this.fail('service');
      return;
    }
    if (session !== this.session) return;
    const peer = this.role === 'host' ? new PeerClass(PEER_PREFIX + this.code, { debug: 0 }) : new PeerClass({ debug: 0 });
    this.peer = peer;
    const current = () => session === this.session && peer === this.peer;
    peer.on('open', () => {
      if (!current()) return;
      if (this.role === 'guest') this.call();
      else if (this.status === 'creating') this.setStatus('waiting');
    });
    peer.on('connection', (conn) => {
      if (current() && this.role === 'host') this.answer(conn);
    });
    peer.on('disconnected', () => {
      if (current()) this.retryLater();
    });
    peer.on('error', (error) => {
      if (!current()) return;
      if (error.type === 'browser-incompatible') this.fail('browser');
      else if (error.type === 'peer-unavailable') {
        this.friendAway = true;
        this.dropAttempt();
        this.setStatus(this.status);
        this.retryLater();
      } else if (error.type === 'unavailable-id' && this.status === 'creating') {
        // Outra sala já usa este código: tenta outro.
        this.code = newCode();
        void this.openPeer();
      } else if (error.type !== 'webrtc') this.retryLater();
    });
    // O serviço pode aceitar a conexão e nunca responder.
    this.retryLater(SERVICE_MS);
  }

  private retryLater(wait = RETRY_MS) {
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => this.keepTrying(), wait);
  }

  /** Volta ao serviço, se caiu, e procura o amigo de novo. */
  private keepTrying() {
    if (!this.active || this.connected || this.attempt) return;
    const waited = now() - this.startedAt, ready = this.peer?.open;
    if (!ready && waited >= SERVICE_MS && this.status !== 'waiting') return this.fail('service');
    if (this.role === 'guest' && waited > SEARCH_MS) return this.fail('gone');
    if (ready) {
      if (this.role === 'guest') this.call();
      return;
    }
    if (!this.peer || this.peer.destroyed) void this.openPeer();
    else {
      if (this.peer.disconnected) this.peer.reconnect();
      this.retryLater(RETRY_MS * 2);
    }
  }

  // --- Ligação entre os aparelhos ---

  private call() {
    if (this.attempt || this.connected || !this.peer) return;
    const conn = this.peer.connect(PEER_PREFIX + this.code, {
      reliable: true, serialization: 'json', metadata: { player: this.me, protocol: PROTOCOL },
    });
    if (!conn) return this.retryLater();
    this.attempt = conn;
    const failed = () => {
      if (this.attempt !== conn) return;
      // Resposta recebida e mesmo assim sem ligação: é a rede.
      const reached = !!conn.peerConnection?.remoteDescription;
      this.dropAttempt();
      if (reached && ++this.networkFailures >= NETWORK_TRIES) this.fail('network');
      else this.retryLater();
    };
    this.attemptTimer = window.setTimeout(failed, ATTEMPT_MS);
    conn.on('error', failed);
    conn.on('close', failed);
    conn.on('open', () => {
      if (this.attempt !== conn) return;
      this.attempt = null;
      clearTimeout(this.attemptTimer);
      this.adopt(conn, PEER_PREFIX + this.code);
    });
  }

  private dropAttempt() {
    clearTimeout(this.attemptTimer);
    const { attempt } = this;
    this.attempt = null;
    attempt?.close();
  }

  private answer(conn: DataConnection) {
    const { session } = this;
    const { player, protocol } = (conn.metadata ?? {}) as { player?: unknown; protocol?: unknown };
    conn.on('open', () => {
      if (session !== this.session) return conn.close();
      const refusal = protocol !== PROTOCOL ? 'version' : this.link && this.link.friend !== player ? 'full' : null;
      if (!refusal) return this.adopt(conn, String(player));
      void conn.send({ t: refusal } satisfies Message);
      setTimeout(() => conn.close(), 500);
    });
  }

  private adopt(conn: DataConnection, friend: string) {
    this.dropLink();
    clearTimeout(this.retryTimer);
    const states = conn.peerConnection.createDataChannel('estado', {
      negotiated: true, id: STATE_CHANNEL, ordered: false, maxRetransmits: 0,
    });
    states.binaryType = 'arraybuffer';
    const current = () => this.link?.conn === conn;
    states.onmessage = ({ data }) => {
      if (!current() || !this.connected || !(data instanceof ArrayBuffer) || data.byteLength % 8) return;
      this.lastHeard = now();
      this.onState(new Float64Array(data));
    };
    this.link = { conn, states, friend };
    this.clocks = [];
    this.lastHeard = this.lastPing = now();
    conn.on('data', (data) => { if (current()) this.receive(data as Message); });
    conn.on('close', () => { if (current()) this.lose(); });
    conn.on('error', () => { if (current()) this.lose(); });
    this.pingTimer = window.setInterval(() => this.ping(), PING_MS);
    this.ping();
  }

  private ping() {
    const time = now();
    // O aparelho dormiu: dá tempo de as mensagens chegarem antes de desistir.
    if (time - this.lastPing > PING_MS * 3) this.lastHeard = time;
    this.lastPing = time;
    if (time - this.lastHeard > SILENCE_MS) this.lose();
    else this.send({ t: 'ping', at: time });
  }

  private receive(message: Message) {
    this.lastHeard = now();
    switch (message?.t) {
      case 'ping':
        this.send({ t: 'pong', at: message.at, now: now() });
        break;
      case 'pong': {
        const time = now();
        this.clocks.push({ offset: message.now - (message.at + time) / 2, delay: time - message.at });
        if (this.clocks.length > CLOCK_SAMPLES) this.clocks.shift();
        // Só vale como conectado depois de acertar os relógios: a largada depende disso.
        if (!this.connected) {
          this.networkFailures = 0;
          this.friendAway = false;
          this.setStatus('connected');
        }
        break;
      }
      case 'bye':
        if (this.role === 'guest') {
          this.shutDown();
          this.setStatus('off');
        } else this.lose();
        this.onFriendLeft();
        break;
      case 'full':
      case 'version':
        if (this.role === 'guest') this.fail(message.t);
        break;
      case 'start':
      case 'again':
      case 'finish':
        if (this.connected) this.onRace(message);
    }
  }

  private dropLink() {
    clearInterval(this.pingTimer);
    const { link } = this;
    this.link = null;
    if (link) setTimeout(() => link.conn.close(), 200);
  }

  /** A ligação caiu: a sala continua, e quem entrou pelo link tenta voltar. */
  private lose() {
    this.dropLink();
    this.startedAt = now();
    this.setStatus(this.role === 'host' ? 'waiting' : 'joining');
    this.retryLater();
  }

  /**
   * Ao mandar o link, o dono da sala sai para outro app, e o iPhone derruba a
   * conversa com o serviço sem avisar. Na volta, refaz a apresentação.
   */
  private readonly onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      this.hiddenAt = now();
      return;
    }
    if (!this.active || this.link || this.attempt || !this.peer || now() - this.hiddenAt < 3000) return;
    this.startedAt = now();
    if (!this.peer.destroyed && !this.peer.disconnected) this.peer.disconnect();
    this.keepTrying();
  };
}
