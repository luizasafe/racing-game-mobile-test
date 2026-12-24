import type * as THREE from 'three';
import type { Gt3Vehicle } from '../physics/Gt3Vehicle';
import type { VehicleState } from '../physics/VehicleBody';
import { around, locateOnTrack } from '../racing/trackPosition';
import type { Track } from '../tracks/Track';
import { drawHold, lightsOutAt, type RaceMode, type StartSignal } from '../ui/RaceStart';
import type { CarColour } from '../ui/CarColour';
import { CAR_COLOURS, type ColourId } from '../vehicles/carColours';
import type { Gt3Car } from '../vehicles/Gt3Car';
import { FriendCar, pack } from './FriendCar';
import { OnlinePanel } from './OnlinePanel';
import { Room, type RaceMessage, type RoomStatus } from './Room';

// Corrida contra até três amigos: junta a sala, os carros deles e a largada combinada.
// Cada aparelho simula o próprio carro e conta onde ele está.

const SEND_MS = 1000 / 30;
/** Tempo para o aviso de largada chegar aos outros aparelhos. */
const START_DELAY_MS = 1200;

export interface OnlineRaceOptions {
  parent: HTMLElement;
  track: Track;
  scene: THREE.Scene;
  player: Gt3Vehicle;
  /** Uma vaga para cada lugar da sala. */
  grid: Track['spawn'][];
  createVisual(colour: ColourId): Gt3Car;
  carColour: CarColour;
  /** A cor deste jogador pode ter mudado. */
  repaint(): void;
  /** Abre a tela em que o dono da sala escolhe as voltas e larga. */
  configure(): void;
  /** Voltas escolhidas neste aparelho; vale quando ele dá a largada. */
  laps(): number;
  /** Chuva escolhida neste aparelho; vale quando ele dá a largada. */
  wet(): boolean;
  /** Leva todos ao grid e acende as luzes na hora combinada. */
  begin(signal: StartSignal): void;
  /** Chegou o tempo final de um amigo; está em `rivals`. */
  friendFinished(): void;
  /** Põe os carros no grid, sem largar. */
  prepare(): void;
  /** Passou a haver, ou deixou de haver, alguém ligado a este aparelho. */
  presence(connected: boolean): void;
  panelToggled(): void;
}

export class OnlineRace {
  readonly panel: OnlinePanel;
  /** Linha do menu da engrenagem. */
  readonly menuButton = document.createElement('button');
  /** Distância de cada amigo, ao lado do painel de tempos. */
  private readonly gaps = document.createElement('div');
  private readonly room = new Room();
  /** Pelo lugar na sala; quem sai deixa o carro guardado para quando voltar. */
  private readonly friends = new Map<number, FriendCar>();
  /** Lugares dos amigos que estão na sala agora. */
  private readonly here = new Set<number>();
  private run = 0;
  /** Do que está valendo, ou do último: REINICIAR repete o mesmo. */
  private mode: RaceMode = 'race';
  private racing = false;
  private lastSent = 0;
  private node = -1;
  private meters: number | null = null;
  private total = 0;
  private lightsOut = 0;
  /** Tempo final de quem já terminou, este jogador inclusive. */
  private readonly finishes = new Map<number, number>();

  constructor(private readonly options: OnlineRaceOptions) {
    const { room } = this;
    this.panel = new OnlinePanel(options.parent, room, options.carColour, {
      configure: () => {
        this.panel.setOpen(false);
        options.configure();
      },
      trial: () => this.requestStart('trial'),
      toggled: () => options.panelToggled(),
    });
    this.menuButton.type = 'button';
    this.gaps.className = 'friend-gaps';
    options.parent.querySelector('.lap-display')?.append(this.gaps);
    room.onStatus = (status, previous) => this.statusChanged(status, previous);
    room.onPlayers = () => this.playersChanged();
    room.onClosed = () => this.panel.notify('Quem criou a sala fechou a sala.');
    room.onRace = (message) => this.raceMessage(message);
    room.onState = (data) => {
      if (this.here.has(data[0])) this.friends.get(data[0])?.receive(data, this.run, (time) => room.toLocal(time));
      if (!this.racing && data[1] > 0) this.panel.setLate(true);
    };
    this.refreshMenuButton();
  }

  get connected() {
    return this.room.connected;
  }

  /** Há uma sala aberta: não é hora de recarregar a página. */
  get active() {
    return this.room.active;
  }

  /** Os amigos na corrida, com o tempo de quem já terminou. */
  get rivals() {
    return [...this.friends].filter(([slot]) => this.here.has(slot) || this.finishes.has(slot))
      .map(([slot, friend]) => ({ id: slot, name: friend.name, meters: friend.meters, finishMs: this.finishes.get(slot) ?? null }));
  }

  /** Relógio da corrida, igual em todos os aparelhos. */
  get clockMs() {
    return this.connected ? performance.now() - this.lightsOut : undefined;
  }

  /** Cor deste jogador na sala. */
  get colour() {
    return this.connected ? this.room.players.find(({ slot }) => slot === this.room.slot)?.colour : undefined;
  }

  /** Cores que já são dos amigos. */
  get takenColours() {
    return this.connected ? this.room.players.filter(({ slot }) => slot !== this.room.slot).map(({ colour }) => colour) : [];
  }

  wishColour(colour: ColourId | null) {
    this.room.wishColour(colour);
  }

  /** Este jogador cruzou a linha final. */
  finish(timeMs: number) {
    const { slot } = this.room;
    if (!this.racing || this.finishes.has(slot)) return;
    this.finishes.set(slot, timeMs);
    this.sendFinishes();
  }

  /** O próprio tempo; quem criou a sala manda o de todos, para quem voltou agora. */
  private sendFinishes() {
    const { room, run } = this;
    for (const [slot, timeMs] of this.finishes) if (room.role === 'host' || slot === room.slot) room.send({ t: 'finish', run, slot, timeMs });
  }

  /** Entrou na sala de alguém e a corrida ainda não começou. */
  get waitingHost() {
    return this.connected && this.room.role === 'guest' && !this.racing;
  }

  /** Abre a tela; sem sala, ela pergunta se é para criar uma ou entrar com um código. */
  openPanel() {
    this.panel.setOpen(true);
  }

  /** Entra pela sala do link de convite, se a página foi aberta por um. */
  joinFromLink() {
    const code = new URLSearchParams(location.search).get('sala');
    if (!code || !/^[a-z0-9]{4,16}$/.test(code)) return;
    this.room.join(code);
    this.panel.setOpen(true);
  }

  /**
   * Alguém pediu a largada (menu, REINICIAR ou controle). Devolve `false`
   * quando não há ninguém na sala e a corrida é só deste aparelho.
   */
  requestStart(mode = this.mode) {
    if (!this.connected) return this.panel.open;
    if (this.room.role === 'host') this.start(mode);
    else if (this.racing && this.here.size > 1) this.panel.notify('Só quem criou a sala pode recomeçar a corrida.');
    else if (this.racing) this.room.send({ t: 'again', mode });
    return true;
  }

  /** Coloca cada carro na sua vaga; o jogador já está na primeira. */
  lineUp() {
    this.node = -1;
    this.meters = null;
    if (!this.connected) return;
    const { player, grid } = this.options, { slot: own } = this.room;
    if (own) player.placeAt(grid[own], 0);
    for (const slot of this.here) this.friends.get(slot)!.lineUp(grid[slot]);
  }

  /** Conta aos amigos onde este carro está; chame depois de a física andar. */
  report(state: VehicleState) {
    const { track, player } = this.options, length = track.nodes.length * track.spacing;
    const place = locateOnTrack(track, state.position, this.node);
    this.node = place.index;
    if (this.meters === null) this.total = around(place.meters, length);
    else this.total += around(place.meters - this.meters, length);
    this.meters = place.meters;
    const time = performance.now();
    if (!this.connected || time - this.lastSent < SEND_MS - 4) return;
    this.lastSent = time;
    this.room.sendState(pack({ slot: this.room.slot, run: this.run, time: this.room.toRoom(time), state, motion: player.motion, braking: player.braking, total: this.total }));
  }

  /** Chame antes de a física andar. */
  sync() {
    for (const friend of this.friends.values()) friend.sync();
  }

  /** Os carros dos amigos que estão na pista. */
  read() {
    return [...this.friends].flatMap(([slot, friend]) => {
      const state = friend.read();
      return state ? [{ id: slot, state, colour: friend.colour }] : [];
    });
  }

  render(delta: number, camera: THREE.Camera, player: THREE.Vector3) {
    for (const friend of this.friends.values()) friend.render(delta, camera, player);
  }

  showGap(playerKmh: number) {
    for (const friend of this.friends.values()) friend.showGap(this.total, playerKmh);
  }

  dispose() {
    this.room.dispose();
    this.panel.dispose();
    for (const friend of this.friends.values()) friend.dispose();
  }

  private start(mode: RaceMode) {
    if (!this.connected) return;
    const signal = { at: performance.now() + START_DELAY_MS, hold: drawHold(), laps: mode === 'trial' ? 0 : this.options.laps(), wet: this.options.wet(), mode };
    this.room.send({ t: 'start', run: this.run + 1, ...signal });
    this.begin(this.run + 1, signal);
  }

  private raceMessage(message: RaceMessage) {
    if (message.t === 'again') {
      if (this.room.role === 'host' && this.racing && this.here.size === 1) this.start(message.mode === 'trial' ? 'trial' : 'race');
      return;
    }
    if (message.t === 'finish') {
      const { run: finishedRun, slot, timeMs } = message;
      if (finishedRun !== this.run || slot === this.room.slot || !this.friends.has(slot) || !Number.isFinite(timeMs)) return;
      this.finishes.set(slot, timeMs);
      this.options.friendFinished();
      return;
    }
    const { run, at, hold, laps, wet, mode } = message;
    if (this.room.role !== 'guest' || ![run, at, hold, laps].every(Number.isFinite)) return;
    this.begin(run, { at: this.room.toLocal(at), hold, laps, wet: wet === true, mode: mode === 'trial' ? 'trial' : 'race' });
  }

  private begin(run: number, signal: StartSignal) {
    this.run = run;
    this.mode = signal.mode;
    for (const friend of this.friends.values()) friend.setGhost(signal.mode === 'trial');
    this.lightsOut = lightsOutAt(signal);
    this.finishes.clear();
    this.racing = this.panel.racing = true;
    this.panel.setLate(false);
    this.panel.setOpen(false);
    this.options.begin(signal);
  }

  private statusChanged(status: RoomStatus, previous: RoomStatus) {
    if (status === 'connected' && previous !== 'connected') {
      this.options.presence(true);
    } else if (previous === 'connected' && status !== 'connected') {
      const host = this.room.role === 'host';
      if (host && status === 'waiting') this.playersChanged();
      for (const slot of this.here) this.friends.get(slot)!.leave();
      this.here.clear();
      this.options.presence(false);
      this.options.repaint();
      if (this.racing && !host && status !== 'off') this.panel.notify('A ligação com a sala caiu. Tentando de novo.');
      if (!this.racing) this.options.prepare();
    } else if (status === 'failed' && !this.panel.open) this.panel.notify(this.room.problem);
    if (status === 'off') {
      this.racing = this.panel.racing = false;
      this.run = 0;
      this.finishes.clear();
      this.panel.setLate(false);
      this.forgetLink();
      this.panel.setOpen(false);
    }
    this.panel.refresh();
    this.refreshMenuButton();
  }

  /** Alguém entrou, saiu ou trocou de cor. */
  private playersChanged() {
    const { room, here, friends, panel, racing } = this;
    const now = new Map(room.players.filter(({ slot }) => slot !== room.slot).map(({ slot, colour }) => [slot, colour]));
    const tell = (colour: ColourId, news: string) => { if (!panel.open) panel.notify(`O carro ${CAR_COLOURS[colour].label.toLowerCase()} ${news}`); };
    let moved = false, arrived = false;
    for (const slot of here) {
      if (now.has(slot)) continue;
      const friend = friends.get(slot)!;
      here.delete(slot);
      friend.leave();
      moved = true;
      tell(friend.colour, 'saiu ou perdeu a ligação.');
    }
    for (const [slot, colour] of now) {
      const friend = friends.get(slot) ?? this.createFriend(slot, colour);
      if (friend.colour !== colour) friend.repaint(colour);
      if (here.has(slot)) continue;
      here.add(slot);
      moved = arrived = true;
      if (racing) tell(colour, room.role === 'host' ? 'entrou. REINICIAR faz todos largarem juntos.' : 'entrou na sala.');
    }
    this.options.repaint();
    if (arrived) this.sendFinishes();
    if (moved && !racing && room.connected) this.options.prepare();
    panel.refresh();
  }

  private createFriend(slot: number, colour: ColourId) {
    const { track, scene, player, createVisual } = this.options;
    const visual = createVisual(colour);
    scene.add(visual.object);
    const friend = new FriendCar(track, player.createFriend(track), visual, colour);
    friend.setGhost(this.racing && this.mode === 'trial');
    this.gaps.append(friend.gapRow);
    this.friends.set(slot, friend);
    return friend;
  }

  private refreshMenuButton() {
    this.menuButton.textContent = this.connected ? 'LIGADO' : this.active ? 'VER SALA' : 'ABRIR';
  }

  /** Fora da sala, recarregar a página não deve voltar para ela. */
  private forgetLink() {
    const url = new URL(location.href);
    if (!url.searchParams.has('sala')) return;
    url.searchParams.delete('sala');
    history.replaceState(null, '', url);
  }
}
