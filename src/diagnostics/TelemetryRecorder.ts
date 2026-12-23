import type { DrivingInput, VehicleState } from '../physics/VehiclePhysics';

export interface TelemetryMetadata {
  version: string;
  commitId: string;
}

interface TelemetrySample {
  t: number;
  speedKmh: number;
  position: VehicleState['position'];
  rotation: VehicleState['rotation'];
  input: DrivingInput;
}

interface TelemetryEvent {
  t: number;
  type: string;
  details?: Record<string, unknown>;
}

interface StoredSession {
  schema: 'racing-lab-telemetry-v1';
  metadata: TelemetryMetadata;
  startedAt: string;
  samples: TelemetrySample[];
  events: TelemetryEvent[];
}

const STORAGE_KEY = 'racing-lab-telemetry-v1';
const SAMPLE_INTERVAL_MS = 100;
const MAX_SAMPLES = 9000;
const MAX_EVENTS = 2000;

export class TelemetryRecorder {
  private session: StoredSession;
  private elapsedMs = 0;
  private sampleAccumulator = 0;
  private persistAccumulator = 0;
  private recording = true;
  private lastInput: DrivingInput | null = null;

  constructor(metadata: TelemetryMetadata) {
    let restored: StoredSession | null = null;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (
          typeof parsed === 'object' && parsed !== null &&
          'schema' in parsed && parsed.schema === 'racing-lab-telemetry-v1' &&
          'samples' in parsed && Array.isArray(parsed.samples) &&
          'events' in parsed && Array.isArray(parsed.events)
        ) restored = parsed as StoredSession;
      }
    } catch {
      // Armazenamento indisponível ou dados inválidos: iniciar uma sessão nova.
    }

    this.session = restored ?? {
      schema: 'racing-lab-telemetry-v1',
      metadata,
      startedAt: new Date().toISOString(),
      samples: [],
      events: [],
    };
    this.session.metadata = metadata;
    this.elapsedMs = this.session.samples.at(-1)?.t ?? 0;
    this.recording = true;
    this.addEvent('recording_resumed');
  }

  sample(deltaSeconds: number, state: VehicleState, input: DrivingInput) {
    if (!this.recording) return;
    const deltaMs = Math.min(deltaSeconds * 1000, 250);
    this.elapsedMs += deltaMs;
    this.sampleAccumulator += deltaMs;
    this.persistAccumulator += deltaMs;

    if (this.lastInput) {
      (Object.keys(input) as Array<keyof DrivingInput>).forEach((key) => {
        if (input[key] !== this.lastInput?.[key]) {
          this.addEvent('input_changed', { control: key, pressed: input[key] });
        }
      });
    }
    this.lastInput = { ...input };

    if (this.sampleAccumulator >= SAMPLE_INTERVAL_MS) {
      this.sampleAccumulator %= SAMPLE_INTERVAL_MS;
      this.session.samples.push({
        t: Math.round(this.elapsedMs),
        speedKmh: Number(state.speedKmh.toFixed(2)),
        position: {
          x: Number(state.position.x.toFixed(3)),
          y: Number(state.position.y.toFixed(3)),
          z: Number(state.position.z.toFixed(3)),
        },
        rotation: {
          x: Number(state.rotation.x.toFixed(4)),
          y: Number(state.rotation.y.toFixed(4)),
          z: Number(state.rotation.z.toFixed(4)),
          w: Number(state.rotation.w.toFixed(4)),
        },
        input: { ...input },
      });
      if (this.session.samples.length > MAX_SAMPLES) {
        this.session.samples.splice(0, this.session.samples.length - MAX_SAMPLES);
      }
    }

    if (this.persistAccumulator >= 5000) {
      this.persistAccumulator = 0;
      this.persist();
    }
  }

  addEvent(type: string, details?: Record<string, unknown>) {
    if (!this.recording) return;
    this.session.events.push({
      t: Math.round(this.elapsedMs),
      type,
      ...(details ? { details } : {}),
    });
    if (this.session.events.length > MAX_EVENTS) {
      this.session.events.splice(0, this.session.events.length - MAX_EVENTS);
    }
  }

  stop() {
    this.recording = false;
    this.persist();
  }

  resume() {
    if (this.recording) return;
    this.recording = true;
    this.lastInput = null;
    this.addEvent('recording_resumed');
  }

  isRecording() {
    return this.recording;
  }

  getSummary() {
    return {
      samples: this.session.samples.length,
      events: this.session.events.length,
      durationMs: this.elapsedMs,
      recording: this.recording,
    };
  }

  export() {
    this.addEvent('report_exported');
    this.persist();
    return JSON.stringify({
      ...this.session,
      endedAt: new Date().toISOString(),
      summary: this.getSummary(),
      notes: 'Telemetria local de pilotagem. Posição em coordenadas do mundo; velocidade em km/h; amostras a cada ~100 ms.',
    });
  }

  clearAndRestart() {
    this.session = {
      schema: 'racing-lab-telemetry-v1',
      metadata: this.session.metadata,
      startedAt: new Date().toISOString(),
      samples: [],
      events: [],
    };
    this.elapsedMs = 0;
    this.sampleAccumulator = 0;
    this.persistAccumulator = 0;
    this.lastInput = null;
    this.recording = true;
    this.addEvent('recording_started');
    this.persist();
  }

  persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.session));
    } catch {
      // A sessão continua na memória; o usuário ainda pode copiar o relatório.
    }
  }
}
