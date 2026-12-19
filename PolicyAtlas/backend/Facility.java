import java.util.*;

class Facility {
  final int cap, sector, ip;
  final double mean;
  int busy;
  final ArrayDeque<Inputs.Citizen> queue = new ArrayDeque<>();

  Facility(int cap, int sector, int ip) {
    this.cap = cap;
    this.sector = sector;
    this.ip = ip;
    this.mean = ip == 0 ? .085 : sector == 0 ? 4.2 : 3.2;
  }

  static int[] round(double[] weights) {
    double sum = 0;
    for (double x : weights) sum += x;
    return Inputs.allocate(weights, (int) Math.round(sum));
  }

  static int[] adjust(int[] counts, Config c, Inputs data) {
    double[] w = new double[counts.length];
    for (int i = 0; i < w.length; i++) {
      boolean selected =
          c.state().equals("All states") || c.state().equals(data.regions.get(i).name());
      w[i] = counts[i] * (selected ? 1 + c.capacity() / 100.0 : 1);
    }
    return round(w);
  }

  static Facility[][][] build(Config c, Inputs data) {
    int n = data.regions.size();
    double citizens = 0;
    for (var r : data.regions) for (double count : r.ages()) citizens += count;
    int[][] beds = new int[2][], slots = new int[2][];
    for (int s = 0; s < 2; s++) {
      double[] w = new double[n], out = new double[n];
      double sum = 0;
      for (int i = 0; i < n; i++) {
        var r = data.regions.get(i);
        w[i] = s == 0 ? r.pub() : r.priv();
        sum += w[i];
        out[i] = w[i] * c.population() / citizens * .45;
      }
      beds[s] = Inputs.allocate(w, (int) Math.round(sum * c.population() / citizens));
      slots[s] = round(out);
    }
    beds[0] = adjust(beds[0], c, data);
    slots[0] = adjust(slots[0], c, data);
    double[] w = new double[n];
    for (int i = 0; i < n; i++) w[i] = beds[1][i] * c.purchase() / 100.0;
    int[] reserved = round(w);
    Facility[][][] all = new Facility[n][2][];
    for (int i = 0; i < n; i++) {
      all[i][0] = new Facility[] {new Facility(slots[0][i], 0, 0), new Facility(slots[1][i], 1, 0)};
      all[i][1] =
          new Facility[] {
            new Facility(beds[0][i], 0, 1),
            new Facility(beds[1][i] - reserved[i], 1, 1),
            new Facility(reserved[i], 2, 1)
          };
    }
    return all;
  }

  static Facility choose(Inputs.Citizen a, Facility[] options, Config c, Inputs p) {
    double budget = Math.max(1, p.alpha * a.resources),
        friction = 1 + p.beta * (1 - p.regions.get(a.s).urban()),
        bestScore = Double.POSITIVE_INFINITY,
        bestWait = Double.POSITIVE_INFINITY;
    Facility best = null;
    for (Facility pool : options) {
      if (pool.cap == 0) continue;
      boolean priv = pool.sector == 1;
      double bill = priv ? (a.ip == 1 ? 1800 : 85) : (a.ip == 1 ? 45 : 3);
      double insurance = priv && a.insured ? bill * c.insurance() / 100.0 : 0;
      boolean eligible =
          c.eligibility().equals("Universal")
              || a.group == 0
              || c.eligibility().equals("B40 + M40") && a.group == 1;
      double subsidy = eligible ? Math.min(c.subsidy(), bill - insurance) : 0,
          oop = bill - insurance - subsidy;
      if (oop * friction > budget) continue;
      double wait =
          Math.max(0, pool.queue.size() + pool.busy + 1 - pool.cap) * pool.mean / pool.cap;
      double score = p.wc * oop * friction / budget + (1 - p.wc) * wait / p.tau;
      if (best == null
          || score < bestScore
          || score == bestScore && (oop < a.oop || oop == a.oop && wait < bestWait)) {
        a.insurance = insurance;
        a.subsidy = subsidy;
        a.oop = oop;
        best = pool;
        bestScore = score;
        bestWait = wait;
      }
    }
    return best;
  }
}
