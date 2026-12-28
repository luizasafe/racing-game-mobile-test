import type { DataConnection, Peer } from 'peerjs';
import type { RaceMode } from '../ui/RaceStart';
import { isCarNumber, isColour, shareColours, type ColourId } from '../vehicles/carColours';

// A sala: liga até quatro aparelhos sem servidor próprio. O serviço gratuito do
// PeerJS só apresenta um ao outro; depois, os dados da corrida vão direto entre
// eles (ou por um retransmissor, quando a rede não deixa ligar direto).
// Todos se ligam a quem criou a sala, que repassa as posições de um para os outros.
// O relógio dele é a hora da sala.

/** Mude quando o formato das mensagens mudar: versões diferentes não se entendem. */
const PROTOCOL = 6;
export const MAX_PLAYERS = 4;
const PEER_PREFIX = 'racing-lab-sala-';
const ID_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const STATE_CHANNEL = 100;
const RETRY_MS = 2500;
const ATTEMPT_MS = 15000;
/** Sem conseguir falar com o serviço por este tempo, desiste. */
const SERVICE_MS = 20000;
/** Quem recebeu o link espera este tanto pelo dono da sala. */
const SEARCH_MS = 5 * 60 * 1000;
/** Nome da ligação com quem criou a sala, no aparelho dos convidados. */
const HOST = 'host';
const PING_MS = 1000;
const SILENCE_MS = 8000;
const CLOCK_SAMPLES = 10;
/** Tentativas que acharam o amigo mas não conseguiram ligar, antes de desistir. */
const NETWORK_TRIES = 2;

export type RoomStatus = 'off' | 'creating' | 'waiting' | 'joining' | 'connected' | 'failed';
export type RaceMessage = { t: 'start'; run: number; at: number; hold: number; laps: number; wet: boolean; mode: RaceMode } | { t: 'again'; mode: RaceMode } | { t: 'finish'; run: number; slot: number; timeMs: number };

export interface RoomPlayer {
  /** Lugar na sala e no grid; 0 é quem criou. */
  slot: number;
  colour: ColourId;
  /** Número escolhido; ausente, vale o da cor. */
  number?: string;
}

type Message = RaceMessage | { t: 'ping'; at: number } | { t: 'pong'; at: number; now: number } | { t: 'bye' | 'full' | 'version' }
  | { t: 'players'; slot: number; players: RoomPlayer[] } | { t: 'colour'; colour: string | null; number?: string | null };

interface Link {
  conn: DataConnection;
  states: RTCDataChannel;
  id: string;
  slot: number;
  /** Cor que ele pediu. */
  colour: string | null;
  /** Número do carro dele. */
  number: string | null;
  /** Relógio acertado. */
  ready: boolean;
  lastHeard: number;
  clocks: { offset: number; delay: number }[];
}

const PROBLEMS = {
  service: 'O serviço gratuito que apresenta os dois aparelhos não respondeu. Confira a internet e tente de novo daqui a pouco.',
  network: 'Achei a sala, mas a rede de um de vocês não deixou ligar os aparelhos. Troquem para outro Wi-Fi, ou para o 4G/5G, e tentem de novo.',
  gone: 'Não encontrei seu amigo nesta sala. Peça um código novo.',
  full: 'Esta sala já está cheia: cabem quatro jogadores.',
  version: 'Vocês estão com versões diferentes do jogo. Fechem e abram o jogo de novo, todos.',
  browser: 'Este navegador não consegue jogar online.',
};

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => ID_LETTERS[n % ID_LETTERS.length]).join('');
/** Só números, para ditar e digitar fácil no celular. */
export const CODE_LENGTH = 6;
const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, '0');
/** "123456" vira "123 456". */
export const readableCode = (code: string) => (code.length === CODE_LENGTH ? `${code.slice(0, 3)} ${code.slice(3)}` : code);
const now = () => performance.now();

/** Posições: se uma se perder, a próxima já serve, então nada é reenviado nem espera na fila. */
function push(states: RTCDataChannel, data: Float64Array<ArrayBuffer>) {
  if (states.readyState === 'open' && states.bufferedAmount < 2000) states.send(data);
}

const bestClock = ({ clocks }: Link) => (clocks.length ? clocks.reduce((best, clock) => (clock.delay < best.delay ? clock : best)) : null);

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
  /** Todos na sala, incluindo este jogador, por ordem de lugar. */
  players: RoomPlayer[] = [];
  /** Lugar deste jogador. */
  slot = 0;
  /** Mudou quem está na sala ou a cor de alguém. */
  onPlayers: () => void = () => {};
  /** Quem criou a sala a fechou. */
  onClosed: () => void = () => {};
  onRace: (message: RaceMessage) => void = () => {};
  onState: (data: Float64Array) => void = () => {};

  private readonly me = playerId();
  private peer: Peer | null = null;
  /** Convidado: só quem criou a sala. Dono da sala: um por convidado, pelo nome do jogador. */
  private readonly links = new Map<string, Link>();
  private readonly seats = new Map<string, number>();
  private colour: string | null = null;
  private number: string | null = null;
  private attempt: DataConnection | null = null;
  /** Muda a cada sala: respostas atrasadas de uma sala antiga são ignoradas. */
  private session = 0;
  private retryTimer = 0;
  private attemptTimer = 0;
  private pingTimer = 0;
  private startedAt = 0;
  private networkFailures = 0;
  private lastPing = 0;
  private hiddenAt = 0;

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

  /** Ida e volta até o aparelho mais demorado, em ms. */
  get delay() {
    return Math.max(0, ...[...this.links.values()].map((link) => bestClock(link)?.delay ?? 0));
  }

  /** Cor pedida por este jogador (`null` aceita a do lugar dele) e o número do carro. */
  wishColour(colour: string | null, number: string | null) {
    this.colour = colour;
    this.number = number;
    if (!this.connected) return;
    if (this.role === 'host') this.seatPlayers();
    else this.send({ t: 'colour', colour, number });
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

  /** Converte uma hora da sala para o relógio deste aparelho. */
  toLocal(roomTime: number) {
    return roomTime - this.clockOffset;
  }

  /** O contrário: uma hora deste aparelho na hora da sala. */
  toRoom(localTime: number) {
    return localTime + this.clockOffset;
  }

  private get clockOffset() {
    const host = this.role === 'guest' ? this.links.get(HOST) : undefined;
    return (host && bestClock(host)?.offset) ?? 0;
  }

  /** Dono da sala: para todos os convidados. Convidado: para o dono. */
  send(message: Message) {
    for (const link of this.links.values()) this.sendTo(link, message);
  }

  private sendTo(link: Link, message: Message) {
    if (link.conn.open) void link.conn.send(message);
  }

  sendState(data: Float64Array<ArrayBuffer>) {
    for (const link of this.links.values()) if (link.ready) push(link.states, data);
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.shutDown();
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
    for (const id of [...this.links.keys()]) this.dropLink(id);
    this.seats.clear();
    this.players = [];
    this.slot = 0;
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
    if (!this.active || this.attempt || (this.role === 'guest' && this.connected)) return;
    const waited = now() - this.startedAt, ready = this.peer?.open;
    if (!ready && waited >= SERVICE_MS && (this.role === 'guest' || this.status === 'creating')) return this.fail('service');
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
      reliable: true, serialization: 'json', metadata: { player: this.me, protocol: PROTOCOL, colour: this.colour, number: this.number },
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
      this.adopt(conn, HOST, 0, null, null);
    });
  }

  private dropAttempt() {
    clearTimeout(this.attemptTimer);
    const { attempt } = this;
    this.attempt = null;
    attempt?.close();
  }

  /** Alguém bateu na porta da sala. */
  private answer(conn: DataConnection) {
    const { session } = this;
    const { player, protocol, colour, number } = (conn.metadata ?? {}) as { player?: unknown; protocol?: unknown; colour?: unknown; number?: unknown };
    conn.on('open', () => {
      if (session !== this.session) return conn.close();
      const id = String(player), slot = this.seatFor(id);
      if (protocol === PROTOCOL && slot !== null) return this.adopt(conn, id, slot, typeof colour === 'string' ? colour : null, isCarNumber(number) ? number : null);
      void conn.send({ t: protocol === PROTOCOL ? 'full' : 'version' } satisfies Message);
      setTimeout(() => conn.close(), 500);
    });
  }

  /** Vaga de um jogador: a mesma de antes, se ele está voltando; `null` com a sala cheia. */
  private seatFor(id: string) {
    const kept = this.seats.get(id);
    if (kept !== undefined) return kept;
    const taken = new Set(this.seats.values());
    for (let slot = 1; slot < MAX_PLAYERS; slot++) if (!taken.has(slot)) return slot;
    // Sem vaga livre, vale a de quem caiu e não voltou.
    for (const [absent, slot] of this.seats) {
      if (this.links.has(absent)) continue;
      this.seats.delete(absent);
      return slot;
    }
    return null;
  }

  private adopt(conn: DataConnection, id: string, slot: number, colour: string | null, number: string | null) {
    this.dropLink(id);
    if (this.role === 'guest') clearTimeout(this.retryTimer);
    else this.seats.set(id, slot);
    const states = conn.peerConnection.createDataChannel('estado', {
      negotiated: true, id: STATE_CHANNEL, ordered: false, maxRetransmits: 0,
    });
    states.binaryType = 'arraybuffer';
    const link: Link = { conn, states, id, slot, colour, number, ready: false, lastHeard: now(), clocks: [] };
    const current = () => this.links.get(id) === link;
    states.onmessage = ({ data }) => {
      if (!current() || !link.ready || !(data instanceof ArrayBuffer) || data.byteLength % 8 || !data.byteLength) return;
      link.lastHeard = now();
      const report = new Float64Array(data);
      if (this.role === 'host') {
        // Cada um só fala do próprio carro; quem criou a sala repassa aos outros.
        if (report[0] !== slot) return;
        for (const other of this.links.values()) if (other !== link && other.ready) push(other.states, report);
      }
      if (this.connected) this.onState(report);
    };
    this.links.set(id, link);
    conn.on('data', (data) => { if (current()) this.receive(link, data as Message); });
    conn.on('close', () => { if (current()) this.lose(link); });
    conn.on('error', () => { if (current()) this.lose(link); });
    if (!this.pingTimer) {
      this.lastPing = now();
      this.pingTimer = window.setInterval(() => this.pingAll(), PING_MS);
    }
    this.sendTo(link, { t: 'ping', at: now() });
  }

  private pingAll() {
    const time = now(), slept = time - this.lastPing > PING_MS * 3;
    this.lastPing = time;
    for (const link of [...this.links.values()]) {
      // O aparelho dormiu: dá tempo de as mensagens chegarem antes de desistir.
      if (slept) link.lastHeard = time;
      if (time - link.lastHeard > SILENCE_MS) this.lose(link);
      else this.sendTo(link, { t: 'ping', at: time });
    }
  }

  private receive(link: Link, message: Message) {
    link.lastHeard = now();
    const host = this.role === 'host';
    switch (message?.t) {
      case 'ping':
        this.sendTo(link, { t: 'pong', at: message.at, now: now() });
        break;
      case 'pong': {
        const time = now();
        link.clocks.push({ offset: message.now - (message.at + time) / 2, delay: time - message.at });
        if (link.clocks.length > CLOCK_SAMPLES) link.clocks.shift();
        if (link.ready) break;
        // Só vale como ligado depois de acertar os relógios: a largada depende disso.
        link.ready = true;
        if (host) this.seatPlayers();
        else this.enter();
        break;
      }
      case 'players':
        if (host || !Array.isArray(message.players)) break;
        this.slot = message.slot;
        this.players = message.players.filter((player) => Number.isInteger(player?.slot) && player.slot >= 0 && player.slot < MAX_PLAYERS && isColour(player.colour) && (player.number === undefined || isCarNumber(player.number)));
        if (this.connected) this.onPlayers();
        else this.enter();
        break;
      case 'colour':
        if (!host) break;
        link.colour = typeof message.colour === 'string' ? message.colour : null;
        link.number = isCarNumber(message.number) ? message.number : null;
        this.seatPlayers();
        break;
      case 'bye':
        if (host) {
          this.seats.delete(link.id);
          this.lose(link);
        } else {
          this.shutDown();
          this.setStatus('off');
          this.onClosed();
        }
        break;
      case 'full':
      case 'version':
        if (!host) this.fail(message.t);
        break;
      case 'finish':
        if (host) {
          if (message.slot !== link.slot) break;
          for (const other of this.links.values()) if (other !== link && other.ready) this.sendTo(other, message);
        }
        if (this.connected) this.onRace(message);
        break;
      case 'start':
      case 'again':
        if (this.connected) this.onRace(message);
    }
  }

  /** Convidado: entrou de vez quando sabe a hora da sala e quem está nela. */
  private enter() {
    if (this.connected || !this.players.length || ![...this.links.values()].some((link) => link.ready)) return;
    this.networkFailures = 0;
    this.friendAway = false;
    this.setStatus('connected');
    this.onPlayers();
  }

  /** Dono da sala: refaz a lista de quem está nela, com a cor de cada um, e avisa todos. */
  private seatPlayers() {
    const guests = [...this.links.values()].filter((link) => link.ready);
    const seated = [{ slot: 0, colour: this.colour, number: this.number }, ...guests].sort((a, b) => a.slot - b.slot);
    this.slot = 0;
    this.players = shareColours(seated).map((player, index) => ({ ...player, number: seated[index].number ?? undefined }));
    for (const link of guests) this.sendTo(link, { t: 'players', slot: link.slot, players: this.players });
    const status = guests.length ? 'connected' : 'waiting';
    if (this.status !== status) this.setStatus(status);
    this.onPlayers();
  }

  private dropLink(id: string) {
    const link = this.links.get(id);
    if (!link) return;
    this.links.delete(id);
    if (!this.links.size) {
      clearInterval(this.pingTimer);
      this.pingTimer = 0;
    }
    setTimeout(() => link.conn.close(), 200);
  }

  /** A ligação caiu: a sala continua, e quem entrou pelo código tenta voltar. */
  private lose(link: Link) {
    this.dropLink(link.id);
    if (this.role === 'host') return this.seatPlayers();
    this.players = [];
    this.startedAt = now();
    this.setStatus('joining');
    this.onPlayers();
    this.retryLater();
  }

  /**
   * Ao mandar o convite, o dono da sala sai para outro app, e o iPhone derruba a
   * conversa com o serviço sem avisar. Na volta, refaz a apresentação.
   */
  private readonly onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      this.hiddenAt = now();
      return;
    }
    if (!this.active || this.attempt || !this.peer || now() - this.hiddenAt < 3000) return;
    if (this.role === 'guest' && this.links.size) return;
    this.startedAt = now();
    if (!this.peer.destroyed && !this.peer.disconnected) this.peer.disconnect();
    this.keepTrying();
  };
}
