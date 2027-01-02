import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adoptGeometry } from '../../kit';
import { shareCores } from '../cores';
import { Crew } from '../crew';
import type { Job, JobResult } from '../jobs';
import { Life } from '../life';
import { bakeOcclusion } from '../occlusion';
import { Temporary } from '../temporary';

// What is made off stage, and that all of it is given back.

describe('the workers', () => {
  class FakeWorker {
    static all: FakeWorker[] = [];
    jobs: Job[] = [];
    isOver = false;
    onmessage: ((event: { data: JobResult }) => void) | null = null;
    onerror: ((event: { message: string }) => void) | null = null;
    constructor() {
      FakeWorker.all.push(this);
    }
    postMessage(job: Job) {
      this.jobs.push(job);
    }
    terminate() {
      this.isOver = true;
    }
    /** Hands its last job back. */
    fail(error: string) {
      const job = this.jobs[this.jobs.length - 1];
      this.onmessage?.({ data: { id: job.id, error } });
    }
  }
  const hire = (cores: number) => {
    FakeWorker.all = [];
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('navigator', { hardwareConcurrency: cores });
    return new Crew({ reports: 40, measurements: 1000 });
  };
  const asked = () => FakeWorker.all.flatMap(({ jobs }) => jobs.map(({ id }) => id));
  afterEach(() => vi.unstubAllGlobals());

  it('leave some cores to the page', () => {
    hire(16);
    expect(FakeWorker.all).toHaveLength(5);
    hire(4);
    expect(FakeWorker.all).toHaveLength(2);
  });

  it('share the cores with the driver, or wait for it where there are too few', () => {
    expect(shareCores(32)).toEqual({ workers: 5, programs: 26, isEnough: true });
    expect(shareCores(12)).toEqual({ workers: 5, programs: 6, isEnough: true });
    expect(shareCores(8)).toEqual({ workers: 5, programs: 4, isEnough: false });
    expect(shareCores(4)).toEqual({ workers: 2, programs: 2, isEnough: false });
    vi.stubGlobal('navigator', {});
    expect(shareCores()).toEqual(shareCores(4));
  });

  it('take the work in its order as they come free, and go when there is no more', () => {
    const crew = hire(4);
    crew.begin(['noise']);
    crew.finish(['hull', 'dark', 'page'], 0.5);
    expect(asked().sort()).toEqual(['hull', 'noise']);
    const [first, second] = FakeWorker.all;
    first.fail('x');
    expect(first.jobs[1] ?? second.jobs[1]).toMatchObject({ id: 'dark', detail: 0.5, counts: { reports: 40 } });
    second.fail('x');
    first.fail('x');
    expect(first.isOver).toBe(true);
    second.fail('x');
    expect(second.isOver).toBe(true);
    expect(asked()).toHaveLength(4);
  });

  it('are let go at once if there is nothing left for them', () => {
    const crew = hire(16);
    crew.finish(['hull'], 1);
    expect(FakeWorker.all.filter(({ isOver }) => !isOver)).toHaveLength(1);
  });

  it('say which job failed, whenever it is asked for', async () => {
    const crew = hire(4);
    crew.finish(['echo'], 1);
    FakeWorker.all.find(({ jobs }) => jobs.length)?.fail('no such thing');
    await expect(crew.get('echo')).rejects.toThrow('echo: no such thing');
  });

  it('cost the film one job where one of them fails, and the others carry on', async () => {
    const crew = hire(4);
    crew.finish(['hull', 'echo', 'page'], 1);
    const at = (id: string) => FakeWorker.all.find(({ jobs }) => jobs.at(-1)?.id === id);
    const failed = at('echo');
    failed?.onerror?.({ message: '' });
    await expect(crew.get('echo')).rejects.toThrow('echo: a worker failed: it could not start');
    expect(failed?.isOver).toBe(true);
    at('hull')?.fail('x');
    expect(at('page')).toBeDefined();
    expect(at('page')).not.toBe(failed);
    // the last one: what it had is lost, and so is what nobody is left to make
    const alone = hire(4);
    alone.finish(['hull', 'dark', 'page'], 1);
    for (const worker of FakeWorker.all) worker.onerror?.({ message: 'out of memory' });
    await expect(alone.get('hull')).rejects.toThrow('hull: a worker failed: out of memory');
    await expect(alone.get('page')).rejects.toThrow('page: no worker is left');
  });

  it('get no job if they failed while they had none', async () => {
    const crew = hire(4);
    const [first, second] = FakeWorker.all;
    second.onerror?.({ message: '' });
    crew.finish(['echo'], 1);
    expect(second.jobs).toEqual([]);
    expect(first.jobs.map(({ id }) => id)).toEqual(['echo']);
    // and with nobody left, whoever waits hears of it
    const alone = hire(4);
    for (const worker of FakeWorker.all) worker.onerror?.({ message: '' });
    alone.finish(['echo', 'hull'], 1);
    await expect(alone.get('echo')).rejects.toThrow('echo: no worker is left');
    await expect(alone.get('hull')).rejects.toThrow('hull: no worker is left');
  });

  it('all stop when the film goes away', () => {
    const crew = hire(16);
    crew.begin(['noise']);
    crew.dispose();
    expect(FakeWorker.all.every(({ isOver }) => isOver)).toBe(true);
  });
});

describe("a film's life", () => {
  it('ends once, tells whoever works for it first, and gives everything back, the last thing first', async () => {
    const life = new Life();
    const order: string[] = [];
    life.signal.addEventListener('abort', () => order.push('told'));
    life.hold(() => order.push('context'));
    life.hold(() => order.push('renderer'));
    const reason = new Error('enough');
    life.end(reason);
    life.end();
    expect(order).toEqual(['told', 'renderer', 'context']);
    await expect(life.over).rejects.toBe(reason);
    expect(() => life.check()).toThrow('the film is gone');
  });

  it('gives the rest back if one thing cannot be', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const life = new Life();
    const context = vi.fn();
    const broken = new Error('already gone');
    life.hold(context);
    life.hold(() => {
      throw broken;
    });
    life.end();
    expect(context).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.any(String), broken);
    log.mockRestore();
  });

  it("ends with its owner's reason, and does not listen to the owner afterwards", async () => {
    const owner = new AbortController();
    const remove = vi.spyOn(owner.signal, 'removeEventListener');
    const life = new Life(owner.signal);
    owner.abort('left the page');
    await expect(life.over).rejects.toBe('left the page');
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

it('what is held for a while is freed once: by hand, or with the film, unless the film took it over', () => {
  const temporary = new Temporary();
  const [byHand, withFilm, taken] = [vi.fn(), vi.fn(), vi.fn()];
  const first = temporary.hold(byHand);
  temporary.hold(withFilm);
  temporary.hold(taken).release();
  first.free();
  first.free();
  temporary.dispose();
  temporary.dispose();
  expect([byHand, withFilm, taken].map(({ mock }) => mock.calls.length)).toEqual([1, 1, 0]);
});

describe('occlusion', () => {
  const OPTIONS = { directions: 32, size: 128, power: 1 };
  /** The mean light that reaches the top of a floor. */
  const lightOn = (roofed: boolean) => {
    const root = new THREE.Group();
    const floor = adoptGeometry(new THREE.PlaneGeometry(4, 4, 8, 8).rotateX(-Math.PI / 2));
    root.add(new THREE.Mesh(floor));
    if (roofed) root.add(new THREE.Mesh(adoptGeometry(new THREE.BoxGeometry(6, 0.2, 6).translate(0, 0.4, 0))));
    bakeOcclusion(root, OPTIONS);
    const kit = floor.getAttribute('kit');
    let sum = 0;
    for (let i = 0; i < kit.count; i++) sum += kit.getX(i);
    return sum / kit.count;
  };

  it('leaves an open floor light and darkens one under a roof', () => {
    const open = lightOn(false);
    expect(open).toBeGreaterThan(0.85);
    expect(lightOn(true)).toBeLessThan(open * 0.6);
  });
});
