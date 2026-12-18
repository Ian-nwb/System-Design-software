/** Queueing formulas. All are closed form or a short loop, so the model stays deterministic and instant. */

/** Erlang C: chance that a request has to queue, with c servers at utilisation rho (M/M/c). */
export function erlangC(c: number, rho: number): number {
  if (rho <= 0) return 0;
  if (rho >= 1) return 1;
  const a = c * rho;
  let b = 1; // Erlang B by recursion, which avoids factorials
  for (let k = 1; k <= c; k++) b = (a * b) / (k + a * b);
  return b / (1 - rho * (1 - b));
}

/** Queue wait in ms for a station that can serve `cap` requests/s in total. Infinity when it cannot keep up. */
export function queueWait(load: number, cap: number, servers: number): { queued: number; mean: number; p95: number } {
  if (!(cap > 0) || !Number.isFinite(cap)) return { queued: 0, mean: 0, p95: 0 };
  if (load >= cap) return { queued: 1, mean: Infinity, p95: Infinity };
  const c = Math.max(1, Math.min(512, Math.round(servers)));
  const queued = erlangC(c, load / cap);
  const drain = (cap - load) / 1000; // the wait, given that you wait, is exponential with this rate per ms
  return { queued, mean: queued / drain, p95: queued > 0.05 ? Math.log(queued / 0.05) / drain : 0 };
}

/**
 * Extra p95 for `users` people who each wait `thinkMs` between requests (a closed system, so it stays finite when overloaded).
 * Schweitzer's approximation of mean value analysis for one queue plus a delay reduces to a quadratic in the queue residence time.
 */
export function usersWaitP95(users: number, baseMs: number, thinkMs: number, capRps: number): number {
  const d = 1000 / capRps, a = thinkMs + baseMs, b = a - d * users;
  const root = Math.sqrt(b * b + 4 * d * a);
  const r = b > 0 ? (2 * d * a) / (root + b) : (root - b) / 2; // same root, written to avoid cancellation
  const queue = (users * r) / (a + r);
  const wait = Math.max(0, r - d);
  return wait * (1 + 1.645 / Math.sqrt(1 + queue)); // a wait behind many others varies less, relative to its mean
}

/** Inverse of the standard normal CDF (Acklam), for turning evenly spread samples into normal ones. */
export function normalQuantile(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = (q: number) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5, r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
