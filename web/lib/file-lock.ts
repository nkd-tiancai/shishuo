// 进程内文件锁（独立模块，便于测试）
//
// FIX-1: 保留 Promise 队列；不同 key 并发；同 key 串行

class FileLock {
  private queues = new Map<string, Promise<unknown>>();

  async run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(key) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(fn);
    this.queues.set(key, next);
    try {
      return await next;
    } finally {
      if (this.queues.get(key) === next) {
        this.queues.delete(key);
      }
    }
  }
}

export const fileLock = new FileLock();
