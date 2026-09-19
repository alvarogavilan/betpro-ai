// ClockAdapter - lets tests control time deterministically without
// touching the real Date/setTimeout globals, and gives the Core one place
// to ask "what time is it" / "wait N ms" instead of scattering Date.now()
// calls that are hard to fake in a disaster-recovery/timeout test.
'use strict';

/**
 * @typedef {Object} ClockAdapter
 * @property {() => number} nowMs
 * @property {(ms: number) => Promise<void>} sleep
 */

/** @returns {ClockAdapter} */
export function systemClock() {
  return {
    nowMs: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

/**
 * A controllable fake clock for tests: advance(ms) moves time forward and
 * resolves any sleep() calls whose deadline has passed.
 * @param {number} [startMs]
 * @returns {ClockAdapter & {advance:(ms:number)=>void}}
 */
export function fakeClock(startMs = 0) {
  let current = startMs;
  /** @type {Array<{deadline:number, resolve:()=>void}>} */
  const pending = [];
  return {
    nowMs: () => current,
    sleep(ms) {
      return new Promise((resolve) => {
        pending.push({ deadline: current + ms, resolve });
      });
    },
    advance(ms) {
      current += ms;
      for (let i = pending.length - 1; i >= 0; i -= 1) {
        if (pending[i].deadline <= current) {
          pending[i].resolve();
          pending.splice(i, 1);
        }
      }
    },
  };
}
