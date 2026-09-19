// Real timeout + real cancellation for one scan cycle, with a
// never-release-a-resource-before-the-work-actually-stops guarantee.
//
// JavaScript cannot force-kill a running async function from the outside -
// Promise.race() alone only stops *waiting* on the loser, it does not stop
// the loser from continuing to run and produce side effects. This module
// exists specifically to close that gap:
//   - `workFn` receives a real AbortSignal. Fetch calls made with it (see
//     provider-call-budget.js, which merges this signal into every
//     outbound call for the cycle) are genuinely cancelled at the network
//     level when the timeout fires - not just abandoned client-side.
//   - On timeout, the caller gets an immediate `{timedOut:true, drain}`
//     result to answer the HTTP request with (e.g. 504) - but `drain` is
//     the ORIGINAL work promise, still running. The caller MUST await
//     `drain` before releasing anything the cycle held exclusively (the
//     scan lock, the provider-call-budget cycle) - that is what prevents a
//     second scan from ever overlapping with a timed-out one's leftover
//     work.
'use strict';

/**
 * @param {(signal: AbortSignal) => Promise<any>} workFn
 * @param {{timeoutMs: number, controller?: AbortController, onTimeout?: () => void}} options
 * @returns {Promise<{timedOut:false, ok:true, value:any} | {timedOut:false, ok:false, error:any} | {timedOut:true, drain: Promise<{ok:true,value:any}|{ok:false,error:any}>}>}
 */
export function runAbortableCycle(workFn, { timeoutMs, controller = new AbortController(), onTimeout } = {}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError('runAbortableCycle requires a positive integer timeoutMs');
  }
  if (typeof workFn !== 'function') {
    throw new TypeError('runAbortableCycle requires workFn to be a function');
  }

  const workPromise = (async () => workFn(controller.signal))();
  const outcome = workPromise.then(
    (value) => ({ ok: true, value }),
    (error) => ({ ok: false, error })
  );

  return new Promise((resolve) => {
    let decided = false;

    const timer = setTimeout(() => {
      if (decided) return;
      decided = true;
      controller.abort();
      try {
        onTimeout?.();
      } catch {
        // onTimeout is best-effort defensive cleanup (e.g. marking a
        // provider-call cycle aborted) - a throw here must not prevent us
        // from resolving the timeout result and handing back `drain`.
      }
      resolve({ timedOut: true, drain: outcome });
    }, timeoutMs);

    outcome.then((result) => {
      clearTimeout(timer);
      if (decided) return;
      decided = true;
      resolve({ timedOut: false, ...result });
    });
  });
}
