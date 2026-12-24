import type * as THREE from 'three';
import type { Gt3Vehicle } from '../physics/Gt3Vehicle';
import type { VehicleState } from '../physics/VehicleBody';
import { around, locateOnTrack } from '../racing/trackPosition';
import type { Track } from '../tracks/Track';
import { drawHold, lightsOutAt, type RaceMode, type StartSignal } from '../ui/RaceStart';
import type { Gt3Car } from '../vehicles/Gt3Car';
import { FriendCar, pack } from './FriendCar';
import { OnlinePanel } from './OnlinePanel';
import { Room, type RaceMessage, type RoomStatus } from './Room';

// Corrida contra um amigo: junta a sala, o carro dele e a largada combinada.
// Cada aparelho simula o próprio carro e conta onde ele está.

const SEND_MS = 1000 / 30;
/** Tempo para o aviso de largada chegar ao outro aparelho. */
const START_DELAY_MS = 1200;

export interface OnlineRaceOptions {
  parent: HTMLElement;
  track: Track;
  scene: THREE.Scene;
  player: Gt3Vehicle;
  /** Vaga ao lado da do dono da sala. */
  guestSpot: Track['spawn'];
  createVisual(): Gt3Car;
  /** Abre a tela em que o dono da sala escolhe as voltas e larga. */
  configure(): void;
  /** Voltas escolhidas neste aparelho; vale quando ele dá a largada. */
  laps(): number;
  /** Chuva escolhida neste aparelho; vale quando ele dá a largada. */
  wet(): boolean;
  /** Leva os dois ao grid e acende as luzes na hora combinada. */
  begin(signal: StartSignal): void;
  /** O amigo terminou, com o tempo que o aparelho dele mediu. */
  friendFinished(timeMs: number): void;
  /** Põe os carros no grid, sem largar. */
  prepare(): void;
  /** O amigo entrou ou saiu. */
  presence(connected: boolean): void;
  panelToggled(): void;
}

export class OnlineRace {
  readonly panel: OnlinePanel;
  /** Linha do menu da engrenagem. */
  readonly menuButton = document.createElement('button');
  private readonly room = new Room();
  private friend: FriendCar | null = null;
  private run = 0;
  /** Do que está valendo, ou do último: REINICIAR repete o mesmo. */
  private mode: RaceMode = 'race';
  private racing = false;
  private lastSent = 0;
  private node = -1;
  private meters: number | null = null;
  private total = 0;
  private lightsOut = 0;
  private ownFinishMs: number | null = null;
  private friendFinishMs: number | null = null;

  constructor(private readonly options: OnlineRaceOptions) {
    const { room } = this;
    this.panel = new OnlinePanel(options.parent, room, {
      configure: () => {
        this.panel.setOpen(false);
        options.configure();
      },
      trial: () => this.requestStart('trial'),
      toggled: () => options.panelToggled(),
    });
    this.menuButton.type = 'button';
    room.onStatus = (status, previous) => this.statusChanged(status, previous);
    room.onFriendLeft = () => this.panel.notify(room.role === 'host' ? 'Seu amigo saiu da sala.' : 'Seu amigo fechou a sala.');
    room.onRace = (message) => this.raceMessage(message);
    room.onState = (data) => this.friend?.receive(data, this.run, (time) => room.toLocal(time));
    this.refreshMenuButton();
  }

  get connected() {
    return this.room.connected;
  }

  /** Há uma sala aberta: não é hora de recarregar a página. */
  get active() {
    return this.room.active;
  }

  /** Metros do amigo desde a linha; `null` sem amigo na pista. */
  get friendMeters() {
    return this.friend?.meters ?? null;
  }

  /** Relógio da corrida, igual nos dois aparelhos, e a chegada do amigo. */
  get timing() {
    return this.connected ? { clockMs: performance.now() - this.lightsOut, friendFinishMs: this.friendFinishMs } : undefined;
  }

  /** Este jogador cruzou a linha final. */
  finish(timeMs: number) {
    if (!this.racing || this.ownFinishMs !== null) return;
    this.ownFinishMs = timeMs;
    this.sendFinish();
  }

  private sendFinish() {
    if (this.ownFinishMs !== null) this.room.send({ t: 'finish', run: this.run, timeMs: this.ownFinishMs });
  }

  /** Entrou pelo link e a corrida ainda não começou. */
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
   * quando não há amigo e a corrida é só deste aparelho.
   */
  requestStart(mode = this.mode) {
    if (!this.connected) return this.panel.open;
    if (this.room.role === 'host') this.start(mode);
    else if (this.racing) this.room.send({ t: 'again', mode });
    return true;
  }

  /** Coloca cada carro na sua vaga; o jogador já está na primeira. */
  lineUp() {
    this.node = -1;
    this.meters = null;
    if (!this.connected) return;
    const { track, player, guestSpot } = this.options, host = this.room.role === 'host';
    if (!host) player.placeAt(guestSpot, 0);
    this.friend?.lineUp(host ? guestSpot : track.spawn);
  }

  /** Conta ao amigo onde este carro está; chame depois de a física andar. */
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
    this.room.sendState(pack({ run: this.run, time, state, motion: player.motion, braking: player.braking, total: this.total }));
  }

  /** Chame antes de a física andar. */
  sync() {
    this.friend?.sync();
  }

  read() {
    return this.friend?.read() ?? null;
  }

  render(delta: number, camera: THREE.Camera, player: THREE.Vector3) {
    this.friend?.render(delta, camera, player);
  }

  showGap(playerKmh: number) {
    this.friend?.showGap(this.total, playerKmh);
  }

  dispose() {
    this.room.dispose();
    this.panel.dispose();
    this.friend?.dispose();
  }

  private start(mode: RaceMode) {
    if (!this.connected) return;
    const signal = { at: performance.now() + START_DELAY_MS, hold: drawHold(), laps: mode === 'trial' ? 0 : this.options.laps(), wet: this.options.wet(), mode };
    this.room.send({ t: 'start', run: this.run + 1, ...signal });
    this.begin(this.run + 1, signal);
  }

  private raceMessage(message: RaceMessage) {
    if (message.t === 'again') {
      if (this.room.role === 'host' && this.racing) this.start(message.mode === 'trial' ? 'trial' : 'race');
      return;
    }
    if (message.t === 'finish') {
      if (message.run !== this.run || !Number.isFinite(message.timeMs)) return;
      this.friendFinishMs = message.timeMs;
      this.options.friendFinished(message.timeMs);
      return;
    }
    const { run, at, hold, laps, wet, mode } = message;
    if (this.room.role !== 'guest' || ![run, at, hold, laps].every(Number.isFinite)) return;
    this.begin(run, { at: this.room.toLocal(at), hold, laps, wet: wet === true, mode: mode === 'trial' ? 'trial' : 'race' });
  }

  private begin(run: number, signal: StartSignal) {
    this.run = run;
    this.mode = signal.mode;
    this.friend?.setGhost(signal.mode === 'trial');
    this.lightsOut = lightsOutAt(signal);
    this.ownFinishMs = this.friendFinishMs = null;
    this.racing = this.panel.racing = true;
    this.panel.setOpen(false);
    this.options.begin(signal);
  }

  private statusChanged(status: RoomStatus, previous: RoomStatus) {
    if (status === 'connected' && previous !== 'connected') {
      if (!this.friend) this.createFriend();
      this.options.presence(true);
      this.sendFinish();
      if (this.racing) this.panel.notify('Seu amigo voltou. REINICIAR faz os dois largarem juntos.');
      else this.options.prepare();
    } else if (previous === 'connected' && status !== 'connected') {
      this.friend?.leave();
      this.options.presence(false);
      if (this.racing && status !== 'off') this.panel.notify('A ligação com seu amigo caiu. Tentando de novo.');
      if (!this.racing) this.options.prepare();
    } else if (status === 'failed' && !this.panel.open) this.panel.notify(this.room.problem);
    if (status === 'off') {
      this.racing = this.panel.racing = false;
      this.run = 0;
      this.forgetLink();
      this.panel.setOpen(false);
    }
    this.panel.refresh();
    this.refreshMenuButton();
  }

  private createFriend() {
    const { track, scene, player, createVisual, parent } = this.options;
    const visual = createVisual();
    scene.add(visual.object);
    this.friend = new FriendCar(track, player.createFriend(track), visual);
    parent.querySelector('.lap-display')?.append(this.friend.gapRow);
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
