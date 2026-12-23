/**
 * キー付きキューと単一キューの順序、失敗後の継続、キー間の独立性を検証する。
 * 対応する要求: REQ-TAG-001
 */
import { describe, expect, it } from 'vitest';
import { KeyedQueue, SerialQueue } from '../src/main/serial-queue';

type Gate = {
  promise: Promise<void>;
  release: () => void;
};

function createGate(): Gate {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

type Signal = {
  promise: Promise<void>;
  notify: () => void;
};

function createSignal(): Signal {
  let notify: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    notify = resolve;
  });
  return { promise, notify };
}

describe('req_tag_001_keyed_queue', () => {
  it('runs operations with the same key in arrival order', async () => {
    const queue = new KeyedQueue();
    const events: string[] = [];
    const started = createSignal();
    const gate = createGate();

    const first = queue.enqueue('meeting-1', async () => {
      events.push('first:start');
      started.notify();
      await gate.promise;
      events.push('first:end');
    });
    await started.promise;
    const second = queue.enqueue('meeting-1', async () => {
      events.push('second:start');
    });

    await Promise.resolve();
    expect(events).toEqual(['first:start']);

    gate.release();
    await Promise.all([first, second]);
    expect(events).toEqual(['first:start', 'first:end', 'second:start']);
  });

  it('does not wait for operations with different keys', async () => {
    const queue = new KeyedQueue();
    const events: string[] = [];
    const started = createSignal();
    const gate = createGate();

    const blocked = queue.enqueue('meeting-1', async () => {
      events.push('first:start');
      started.notify();
      await gate.promise;
      events.push('first:end');
    });
    await started.promise;

    await queue.enqueue('meeting-2', async () => {
      events.push('second:run');
    });
    expect(events).toEqual(['first:start', 'second:run']);

    gate.release();
    await blocked;
    expect(events).toEqual(['first:start', 'second:run', 'first:end']);
  });

  it('continues with queued operations after a failure', async () => {
    const queue = new KeyedQueue();
    const failing = queue.enqueue('meeting-1', async () => {
      throw new Error('operation failed');
    });
    const next = queue.enqueue('meeting-1', async () => 'next');

    await expect(failing).rejects.toThrow('operation failed');
    await expect(next).resolves.toBe('next');
  });

  it('runs a new operation after the queue becomes empty', async () => {
    const queue = new KeyedQueue();

    await expect(
      queue.enqueue('meeting-1', async () => 'first'),
    ).resolves.toBe('first');
    await expect(
      queue.enqueue('meeting-1', async () => 'second'),
    ).resolves.toBe('second');
  });
});

describe('req_tag_001_serial_queue', () => {
  it('runs operations in arrival order', async () => {
    const queue = new SerialQueue();
    const events: string[] = [];
    const started = createSignal();
    const gate = createGate();

    const first = queue.enqueue(async () => {
      events.push('first:start');
      started.notify();
      await gate.promise;
      events.push('first:end');
    });
    await started.promise;
    const second = queue.enqueue(async () => {
      events.push('second:start');
    });

    await Promise.resolve();
    expect(events).toEqual(['first:start']);

    gate.release();
    await Promise.all([first, second]);
    expect(events).toEqual(['first:start', 'first:end', 'second:start']);
  });

  it('continues with queued operations after a failure', async () => {
    const queue = new SerialQueue();
    const failing = queue.enqueue(async () => {
      throw new Error('operation failed');
    });
    const next = queue.enqueue(async () => 'next');

    await expect(failing).rejects.toThrow('operation failed');
    await expect(next).resolves.toBe('next');
  });
});
