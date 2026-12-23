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
const EXPORT_INTERVAL_MS = 500;
const MAX_SAMPLES = 9000;
const MAX_EVENTS = 2000;

function steerPercent(input: DrivingInput): number | null {
  return input.steering === undefined ? null : Math.round(input.steering * 100);
}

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
    this.session.events = this.session.events.filter((event) => event.details?.control !== 'steering');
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
        // O esterço analógico muda a cada quadro; ele fica nas amostras, não nos eventos.
        if (key === 'steering') return;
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

    // Exporta uma amostra a cada 500 ms em tuplas compactas:
    // [tempo_ms, velocidade_km_h, x, z, direção_rad, comandos_bitmask, esterço_%].
    // esterço_% vai de -100 (esquerda) a 100 (direita); null no modo de toque.
    const samples: Array<[number, number, number, number, number, number, number | null]> = [];
    let lastExportedAt = -EXPORT_INTERVAL_MS;
    for (const sample of this.session.samples) {
      if (sample.t - lastExportedAt < EXPORT_INTERVAL_MS) continue;
      const { x, y, z, w } = sample.rotation;
      const heading = Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + z * z));
      const controls =
        (sample.input.accelerate ? 1 : 0) |
        (sample.input.brake ? 2 : 0) |
        (sample.input.left ? 4 : 0) |
        (sample.input.right ? 8 : 0) |
        (sample.input.reverse ? 16 : 0);
      samples.push([
        sample.t,
        Number(sample.speedKmh.toFixed(1)),
        Number(sample.position.x.toFixed(1)),
        Number(sample.position.z.toFixed(1)),
        Number(heading.toFixed(2)),
        controls,
        steerPercent(sample.input),
      ]);
      lastExportedAt = sample.t;
    }

    const last = this.session.samples.at(-1);
    if (last && samples.length && samples[samples.length - 1][0] !== last.t) {
      const { x, y, z, w } = last.rotation;
      const heading = Math.atan2(2 * (w * y + x * z), 1 - 2 * (y * y + z * z));
      const controls =
        (last.input.accelerate ? 1 : 0) |
        (last.input.brake ? 2 : 0) |
        (last.input.left ? 4 : 0) |
        (last.input.right ? 8 : 0) |
        (last.input.reverse ? 16 : 0);
      samples.push([
        last.t,
        Number(last.speedKmh.toFixed(1)),
        Number(last.position.x.toFixed(1)),
        Number(last.position.z.toFixed(1)),
        Number(heading.toFixed(2)),
        controls,
        steerPercent(last.input),
      ]);
    }

    return JSON.stringify({
      v: 3,
      meta: this.session.metadata,
      start: this.session.startedAt,
      end: new Date().toISOString(),
      duration_s: Math.round(this.elapsedMs / 1000),
      sample_count: this.session.samples.length,
      samples_exported: samples.length,
      // Bitmask: 1=acelerar, 2=frear, 4=esquerda, 8=direita, 16=ré.
      sample_format: ['t_ms', 'kmh', 'x', 'z', 'yaw_rad', 'input_mask', 'steer_pct'],
      samples,
      // Eventos de controles em tuplas curtas para evitar relatórios enormes.
      events: this.session.events.map((event) => {
        if (event.type === 'input_changed') {
          const controlCodes: Record<string, number> = { accelerate: 1, brake: 2, left: 3, right: 4, reverse: 5 };
          const control = String(event.details?.control ?? '');
          return [event.t, 1, controlCodes[control] ?? 0, event.details?.pressed ? 1 : 0];
        }
        const eventCodes: Record<string, number> = { recording_resumed: 1, recording_started: 2, report_exported: 3, vehicle_reset: 4 };
        return [event.t, 0, eventCodes[event.type] ?? 0];
      }),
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
