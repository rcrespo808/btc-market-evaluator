import type { FastifyPluginAsync } from 'fastify';
import type { AppContext } from '../lib/context.js';
import { envelope, notFound, parse } from '../lib/http.js';
import type { RealtimeHub } from '../realtime/hub.js';
import {
  getDemoScenario,
  listDemoScenarios,
  materializePlaybackMessage,
  type DemoScenario,
} from './scenarios.js';
import { z } from 'zod';

const playBodySchema = z.object({
  /** Speed multiplier (2 = twice as fast). Clamped to [0.25, 8]. */
  speed: z.coerce.number().min(0.25).max(8).default(1),
});

export type PlaybackStatus = {
  scenarioId: string | null;
  playing: boolean;
  stepIndex: number;
  stepCount: number;
  startedAt: string | null;
  speed: number;
};

/**
 * Drives the in-process WebSocket hub with timed demo scenario updates.
 * Never writes to Postgres / production tables — memory + hub.emit only.
 */
export class ScenarioPlayback {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private scenario: DemoScenario | null = null;
  private stepIndex = 0;
  private speed = 1;
  private startedAt: string | null = null;
  private playing = false;

  constructor(private readonly hub: RealtimeHub) {}

  status(): PlaybackStatus {
    return {
      scenarioId: this.scenario?.id ?? null,
      playing: this.playing,
      stepIndex: this.stepIndex,
      stepCount: this.scenario?.steps.length ?? 0,
      startedAt: this.startedAt,
      speed: this.speed,
    };
  }

  stop(): PlaybackStatus {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.playing = false;
    return this.status();
  }

  play(scenario: DemoScenario, speed = 1): PlaybackStatus {
    this.stop();
    this.scenario = scenario;
    this.stepIndex = 0;
    this.speed = speed;
    this.startedAt = new Date().toISOString();
    this.playing = true;
    this.scheduleNext(0);
    return this.status();
  }

  private scheduleNext(delayMs: number): void {
    this.timer = setTimeout(() => {
      this.timer = null;
      this.emitCurrentStep();
    }, Math.max(0, delayMs));
  }

  private emitCurrentStep(): void {
    if (!this.scenario || !this.playing) return;
    const step = this.scenario.steps[this.stepIndex];
    if (!step) {
      this.playing = false;
      return;
    }

    const message = materializePlaybackMessage(step.message);
    this.hub.emit(message, step.userId ?? null);

    this.stepIndex += 1;
    const next = this.scenario.steps[this.stepIndex];
    if (!next) {
      this.playing = false;
      return;
    }
    this.scheduleNext(next.delayMs / this.speed);
  }
}

export function demoRoutes(ctx: AppContext, hub: RealtimeHub): FastifyPluginAsync {
  const playback = new ScenarioPlayback(hub);

  return async (app) => {
    app.addHook('onClose', async () => {
      playback.stop();
    });

    app.get('/demo/scenarios', async () => {
      return envelope(ctx.config, {
        scenarios: listDemoScenarios(),
        playback: playback.status(),
        demoUserId: '00000000-0000-4000-8000-000000000001',
        note: 'Demo playback emits in-memory RealtimeMessage events only; nothing is written to the database.',
      });
    });

    app.get('/demo/scenarios/:id', async (request, reply) => {
      const params = parse(z.object({ id: z.string().min(1) }), request.params, reply);
      if (!params) return;
      const scenario = getDemoScenario(params.id);
      if (!scenario) return notFound(reply, `Unknown demo scenario: ${params.id}`);
      return envelope(ctx.config, {
        id: scenario.id,
        title: scenario.title,
        description: scenario.description,
        tags: scenario.tags,
        steps: scenario.steps.map((step, index) => ({
          index,
          delayMs: step.delayMs,
          userId: step.userId ?? null,
          type: step.message.type,
        })),
      });
    });

    app.post('/demo/scenarios/:id/play', async (request, reply) => {
      const params = parse(z.object({ id: z.string().min(1) }), request.params, reply);
      if (!params) return;
      const body = parse(playBodySchema, request.body ?? {}, reply);
      if (!body) return;
      const scenario = getDemoScenario(params.id);
      if (!scenario) return notFound(reply, `Unknown demo scenario: ${params.id}`);
      const status = playback.play(scenario, body.speed);
      return envelope(ctx.config, {
        ...status,
        title: scenario.title,
        note: 'Playing through WebSocket hub. Connect to /api/v1/ws?demoUserId=<demoUserId> for private trade events.',
      });
    });

    app.post('/demo/playback/stop', async () => {
      return envelope(ctx.config, playback.stop());
    });

    app.get('/demo/playback', async () => {
      return envelope(ctx.config, playback.status());
    });
  };
}
