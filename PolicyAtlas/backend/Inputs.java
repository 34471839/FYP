import java.io.IOException;
import java.nio.file.*;
import java.util.*;

class Inputs {
  record Region(
      String name,
      double[] ages,
      double[] deciles,
      double perCapita,
      double urban,
      double pub,
      double priv,
      double surveyMid,
      double surveyHigh) {}

  final List<Region> regions = new ArrayList<>();
  final double wc, alpha, beta, tau, weight;
  final double[] protection;

  Inputs(Path directory) throws IOException {
    for (String line : Files.readAllLines(directory.resolve("regions.tsv"))) {
      String[] cols = line.split("\t");
      double[] x = Arrays.stream(cols, 1, cols.length).mapToDouble(Double::parseDouble).toArray();
      if (x.length != 19) throw new IOException("Unexpected regional data format");
      regions.add(
          new Region(
              cols[0],
              Arrays.copyOfRange(x, 0, 3),
              Arrays.copyOfRange(x, 3, 13),
              x[13],
              x[14],
              x[15],
              x[16],
              x[17],
              x[18]));
    }
    double[] v =
        Arrays.stream(Files.readString(directory.resolve("profile.tsv")).trim().split("\t"))
            .mapToDouble(Double::parseDouble)
            .toArray();
    wc = v[0];
    protection = Arrays.copyOfRange(v, 1, 4);
    alpha = v[4];
    beta = v[5];
    tau = v[6];
    weight = v[7];
  }

  static double draw(int seed, int id, int episode, int stream, int attempt) {
    int x =
        seed
            ^ ((id + 1) * 0x9e3779b1)
            ^ ((episode + 1) * 0x85ebca77)
            ^ ((stream + 1) * 0xc2b2ae3d)
            ^ ((attempt + 1) * 0x27d4eb2d);
    x = (x ^ (x >>> 16)) * 0x7feb352d;
    x = (x ^ (x >>> 15)) * 0x846ca68b;
    return (Integer.toUnsignedLong(x ^ (x >>> 16)) + 0.5) / 4294967296.0;
  }

  static int[] allocate(double[] weights, int total) {
    double sum = 0;
    for (double w : weights) sum += w;
    int[] counts = new int[weights.length];
    if (sum == 0) return counts;
    double[] frac = new double[weights.length];
    Integer[] order = new Integer[weights.length];
    int used = 0;
    for (int i = 0; i < weights.length; i++) {
      double value = total * weights[i] / sum;
      counts[i] = (int) value;
      frac[i] = value - counts[i];
      used += counts[i];
      order[i] = i;
    }
    Arrays.sort(order, Comparator.<Integer>comparingDouble(i -> -frac[i]).thenComparingInt(i -> i));
    for (int i = 0; i < total - used; i++) counts[order[i]]++;
    return counts;
  }

  static class Citizen {
    int id, s, group, surveyGroup, age, episode, starts, attempt, ip, state;
    boolean risk, insured;
    double resources, since, oop, insurance, subsidy;
    double[] lastAny = {Double.NEGATIVE_INFINITY, Double.NEGATIVE_INFINITY},
        lastPrivate = lastAny.clone();
  }

  List<Citizen> population(int n, int seed) {
    double[] weights = regions.stream().flatMapToDouble(r -> Arrays.stream(r.ages)).toArray();
    int[] cells = allocate(weights, n);
    ArrayList<Citizen> agents = new ArrayList<>(n);
    for (int s = 0; s < regions.size(); s++) {
      Region r = regions.get(s);
      int count = cells[3 * s] + cells[3 * s + 1] + cells[3 * s + 2];
      double[] equal = new double[10];
      Arrays.fill(equal, 1);
      int[] dc = allocate(equal, count), deciles = new int[count];
      int index = 0;
      for (int d = 0; d < 10; d++) for (int j = 0; j < dc[d]; j++) deciles[index++] = d;
      for (int i = count - 1; i > 0; i--) {
        int j = (int) (draw(seed, i, s, 20, 0) * (i + 1)), tmp = deciles[i];
        deciles[i] = deciles[j];
        deciles[j] = tmp;
      }
      double mean = 0;
      for (double v : r.deciles) mean += v;
      mean /= 10;
      index = 0;
      for (int a = 0; a < 3; a++)
        for (int j = 0; j < cells[3 * s + a]; j++) {
          Citizen c = new Citizen();
          double income = r.deciles[deciles[index++]];
          c.id = agents.size();
          c.s = s;
          c.age = a;
          c.group = income < 5860 ? 0 : income < 12680 ? 1 : 2;
          c.surveyGroup = income < r.surveyMid ? 0 : income < r.surveyHigh ? 1 : 2;
          c.resources = income * r.perCapita / mean;
          c.risk = draw(seed, c.id, 0, 1, 0) < new double[] {0.12, 0.22, 0.52}[a];
          c.insured = draw(seed, c.id, 0, 2, 0) < protection[c.group];
          agents.add(c);
        }
    }
    return agents;
  }
}
