'use strict';

(function expose(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SEMSyncSessionFence = api;
})(typeof window !== 'undefined' ? window : globalThis, function build() {
  function createSyncSessionFence(initialUserId = null) {
    let generation = 0;
    let activeUserId = initialUserId;
    let paused = !initialUserId;
    const pending = new Set();

    function capture() {
      if (paused || typeof activeUserId !== 'string' || !activeUserId) {
        throw new Error('sync session is not active');
      }
      return Object.freeze({ userId: activeUserId, generation });
    }

    function isCurrent(token) {
      return !!token && !paused &&
        token.userId === activeUserId &&
        token.generation === generation;
    }

    function run(token, task) {
      if (!isCurrent(token)) {
        return Promise.reject(new Error('stale or paused sync session'));
      }
      if (typeof task !== 'function') {
        return Promise.reject(new TypeError('sync task must be a function'));
      }
      let tracked;
      tracked = Promise.resolve()
        .then(() => {
          if (!isCurrent(token)) throw new Error('sync session changed before task start');
          return task();
        })
        .finally(() => pending.delete(tracked));
      pending.add(tracked);
      return tracked;
    }

    async function pauseAndDrain() {
      paused = true;
      generation += 1;
      await Promise.allSettled(Array.from(pending));
      return { drained: true, pending: pending.size };
    }

    function activate(userId) {
      if (pending.size) throw new Error('cannot activate a session while prior sync tasks are pending');
      if (typeof userId !== 'string' || !userId.trim()) {
        throw new TypeError('a non-empty authenticated user ID is required');
      }
      generation += 1;
      activeUserId = userId;
      paused = false;
      return capture();
    }

    return Object.freeze({ capture, isCurrent, run, pauseAndDrain, activate });
  }

  return { createSyncSessionFence };
});
