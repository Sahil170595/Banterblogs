import type { FilmCounts } from '../facts';
import type { Detail } from '../kit';
import { shareCores } from './cores';
import type { Job, JobId, JobOutputs, JobResult } from './jobs';

// A few workers that share one queue. They start before the tier is known, so
// that their modules are in by the time it is.

/** One job's output, on its way. */
interface Order {
  output: Promise<unknown>;
  resolve: (output: unknown) => void;
  reject: (error: Error) => void;
}

export class Crew {
  private readonly queue: JobId[] = [];
  private readonly orders = new Map<JobId, Order>();
  /** each with the job it has, if it has one */
  private readonly workers = new Map<Worker, JobId | null>();
  private readonly idle: Worker[] = [];
  private detail: Detail = 1;
  /** nothing more will be asked for */
  private isLast = false;

  constructor(private readonly counts: FilmCounts) {
    const { workers } = shareCores();
    for (let i = 0; i < workers; i++) this.hire();
  }

  /** That job's output, whenever it was or will be asked for. */
  get<Id extends JobId>(id: Id): Promise<JobOutputs[Id]> {
    // orders are kept by id, and a worker answers under the id it was given
    return this.orderFor(id).output as Promise<JobOutputs[Id]>;
  }

  /** Work that is the same at every detail, before the tier is known. */
  begin(ids: readonly JobId[]): void {
    this.enqueue(ids);
    this.handOut();
  }

  /** The rest of the work. Workers with nothing left to do are let go. */
  finish(ids: readonly JobId[], detail: Detail): void {
    this.detail = detail;
    this.isLast = true;
    this.enqueue(ids);
    this.handOut();
    for (const worker of this.idle.splice(0)) this.dismiss(worker);
  }

  dispose(): void {
    this.queue.length = 0;
    this.idle.length = 0;
    for (const worker of [...this.workers.keys()]) this.dismiss(worker);
  }

  private hire(): void {
    const worker = new Worker(new URL('./modelling.worker.ts', import.meta.url), { type: 'module' });
    this.workers.set(worker, null);
    this.idle.push(worker);
    worker.onmessage = ({ data }: MessageEvent<JobResult>) => {
      const order = this.orderFor(data.id);
      if ('error' in data) order.reject(new Error(`${data.id}: ${data.error}`));
      else order.resolve(data.output);
      if (this.isLast && !this.queue.length) this.dismiss(worker);
      else {
        this.workers.set(worker, null);
        this.idle.push(worker);
        this.handOut();
      }
    };
    // one that cannot start, or that ran out of memory, takes its job with it; the others carry on
    worker.onerror = ({ message }) => {
      const id = this.workers.get(worker);
      if (id) this.orderFor(id).reject(new Error(`${id}: a worker failed: ${message || 'it could not start'}`));
      this.dismiss(worker);
      this.handOut();
    };
  }

  private dismiss(worker: Worker): void {
    worker.terminate();
    this.workers.delete(worker);
    // one that failed while it had nothing to do must not be given a job
    const at = this.idle.indexOf(worker);
    if (at >= 0) this.idle.splice(at, 1);
  }

  private enqueue(ids: readonly JobId[]): void {
    this.queue.push(...ids);
    for (const id of ids) this.orderFor(id);
  }

  private handOut(): void {
    while (this.idle.length && this.queue.length) {
      const worker = this.idle.pop();
      const id = this.queue.shift();
      if (!worker || !id) return;
      const job: Job = { id, detail: this.detail, counts: this.counts };
      this.workers.set(worker, id);
      worker.postMessage(job);
    }
    if (this.workers.size) return;
    for (const id of this.queue.splice(0)) this.orderFor(id).reject(new Error(`${id}: no worker is left to make it`));
  }

  private orderFor(id: JobId): Order {
    const known = this.orders.get(id);
    if (known) return known;
    let resolve: Order['resolve'] = () => {};
    let reject: Order['reject'] = () => {};
    const output = new Promise<unknown>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    // whoever asks for the output hears of a failure; until somebody does, it is not an unhandled one
    output.catch(() => {});
    const order = { output, resolve, reject };
    this.orders.set(id, order);
    return order;
  }
}
