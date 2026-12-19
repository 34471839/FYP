import { METRICS } from "./config.js";
import { draw } from "./population.js";
const critical = [
  0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08,
  2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045,
];
export function estimate(values) {
  const a = values.filter(Number.isFinite),
    n = a.length;
  if (!n) return { mean: null, lo: null, hi: null, n };
  const mean = a.reduce((s, x) => s + x, 0) / n;
  if (n === 1) return { mean, lo: null, hi: null, n };
  const se = Math.sqrt(
      a.reduce((s, x) => s + (x - mean) ** 2, 0) / (n * (n - 1)),
    ),
    w = critical[n - 1] * se;
  return { mean, lo: mean - w, hi: mean + w, n };
}
export function summary(pairs) {
  const metrics = {};
  for (const k of Object.keys(METRICS)) {
    const a = pairs.map((x) => x.base.metrics[k]),
      b = pairs.map((x) => x.policy.metrics[k]);
    metrics[k] = {
      base: estimate(a),
      policy: estimate(b),
      diff: estimate(
        b.map((v, i) =>
          Number.isFinite(v) && Number.isFinite(a[i]) ? v - a[i] : null,
        ),
      ),
    };
  }
  const plane = pairs.map((x) => ({
    q: x.policy.metrics.qaly - x.base.metrics.qaly,
    c: x.policy.metrics.cost - x.base.metrics.cost,
  }));
  const gain = metrics.qaly.diff.mean,
    cost = metrics.cost.diff.mean;
  let interpretation =
    Math.abs(gain) < 1e-8
      ? "No measurable QALY difference"
      : gain > 0
        ? cost < 0
          ? "Policy dominates"
          : "Additional cost per QALY gained"
        : cost > 0
          ? "Policy is dominated"
          : "Savings per QALY forgone";
  const samples = [],
    gains = [];
  for (let i = 0; i < 1000; i++) {
    let q = 0,
      c = 0;
    for (let j = 0; j < plane.length; j++) {
      const r = plane[Math.floor(draw(440, i, j, 3) * plane.length)];
      q += r.q;
      c += r.c;
    }
    gains.push(q);
    if (Math.abs(q) > 1e-8) samples.push(c / q);
  }
  samples.sort((a, b) => a - b);
  gains.sort((a, b) => a - b);
  const unstable = gains[24] <= 0 && gains[974] >= 0;
  const grouped = (path, n) =>
    Array.from({ length: n }, (_, i) => {
      const rates = (arm) =>
        pairs.map((x) => {
          const v = x[arm][path][i];
          return v.needs ? (100 * v.started) / v.needs : null;
        });
      return {
        name: pairs[0].policy[path][i].name,
        access: estimate(rates("policy")).mean,
        baseline: estimate(rates("base")).mean,
        needs: estimate(pairs.map((x) => x.policy[path][i].needs)).mean,
        started: estimate(pairs.map((x) => x.policy[path][i].started)).mean,
      };
    });
  return {
    metrics,
    plane,
    regions: grouped("regions", pairs[0].policy.regions.length),
    groups: grouped("sector", 3),
    icer: {
      value: Math.abs(gain) < 1e-8 ? null : cost / gain,
      interpretation,
      unstable,
      lo: unstable ? null : samples[Math.floor(samples.length * 0.025)],
      hi: unstable ? null : samples[Math.floor(samples.length * 0.975)],
    },
  };
}
