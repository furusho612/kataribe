/**
 * 非同期処理をキーごとに到着順で実行するキュー。
 *
 * 前の処理が失敗しても、後続の処理は実行する。
 */
export class KeyedQueue {
  private readonly tails = new Map<string, Promise<void>>();

  async enqueue<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(operation);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(key, tail);
    try {
      return await run;
    } finally {
      if (this.tails.get(key) === tail) {
        this.tails.delete(key);
      }
    }
  }
}

const SERIAL_KEY = 'serial';

/**
 * 非同期処理を 1 本のキューで到着順に実行するキュー。
 *
 * 前の処理が失敗しても、後続の処理は実行する。
 */
export class SerialQueue {
  private readonly queue = new KeyedQueue();

  enqueue<T>(operation: () => Promise<T>): Promise<T> {
    return this.queue.enqueue(SERIAL_KEY, operation);
  }
}
