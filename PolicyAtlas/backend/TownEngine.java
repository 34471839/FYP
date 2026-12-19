import java.util.*;

/** Daily outpatient simulation. Parameters are teaching assumptions, not clinical estimates. */
final class TownEngine {
  static final int SIZE = 10_000;
  static final int MAX_DAYS = 365;
  static final int PUBLIC = 19, PRIVATE = 5;
  static final int PRIVATE_FEE = 35;

  record Policy(int voucher, int slots) {}

  static final Policy DEFAULT = new Policy(0, 54);

  record Entry(int residentId, int day, String description) {}

  enum State {
    WELL,
    ILL,
    RECOVERING,
    DECEASED,
    BURIED
  }

  static final class Resident {
    int age, reserve, dailyFunds, cash, since, death, recovered, site;
    boolean severe;
    State state = State.WELL;
  }

  final Resident[] people = new Resident[SIZE];
  final int seed;
  final List<Entry> journal = new ArrayList<>();
  int day, visits, deaths, burials, waiting, subsidy, personal;
  Policy active = DEFAULT;

  TownEngine(int seed) {
    this.seed = seed;
    for (int i = 0; i < SIZE; i++) {
      Resident p = new Resident();
      p.age = 3 + (int) (draw(i, 0, 0) * 79);
      p.reserve = (int) (Math.pow(draw(i, 0, 6), 2) * 55);
      p.dailyFunds = 1 + (int) (Math.pow(draw(i, 0, 5), 2) * 22);
      p.cash = p.reserve * 100;
      people[i] = p;
    }
  }

  // Keyed draws keep the two worlds matched even if their event counts diverge.
  private double draw(int i, int d, int stream) {
    int h =
        (i + 17) * 0x85ebca6b ^ (d + 31) * 0xc2b2ae35 ^ (stream + 1) * 0x27d4eb2f ^ (seed - 1001);
    h = (h ^ (h >>> 16)) * 0x45d9f3b;
    return Integer.toUnsignedLong(h ^ (h >>> 16)) / 4294967296.0;
  }

  private void note(int i, String msg) {
    journal.add(new Entry(i + 1, day, msg));
  }

  void advance(Policy policy) {
    active = policy;
    ++day;
    waiting = 0;
    var pub = new ArrayList<Integer>();
    var priv = new ArrayList<Integer>();
    for (int i = 0; i < SIZE; i++) {
      var p = people[i];
      if (p.state == State.BURIED) continue;
      if (p.state == State.DECEASED) {
        if (day >= p.death + 2) {
          p.state = State.BURIED;
          burials++;
          note(i, "Burial at Memorial Gardens");
        }
        continue;
      }
      // Money in sen. The daily contribution is 45% of a synthetic allowance.
      p.cash = Math.min((p.reserve + 3 * p.dailyFunds) * 100, p.cash + p.dailyFunds * 45);
      if (p.state == State.RECOVERING && day >= p.recovered + 3) {
        p.state = State.WELL;
        note(i, "Resumed daily routine");
      }
      if (p.state == State.WELL && draw(i, day, 1) < .016) {
        p.state = State.ILL;
        p.since = day;
        p.severe = draw(i, day, 2) < .15 + p.age * .0015;
        note(i, "Illness began");
      }
      if (p.state != State.ILL) continue;
      int wait = day - p.since;
      if (wait >= 4 && p.severe && draw(i, day, 3) < Math.min(.045, .002 * (wait - 3))) {
        p.state = State.DECEASED;
        p.death = day;
        deaths++;
        note(i, "Died following prolonged severe illness");
        continue;
      }
      if (wait >= 2 && !p.severe && draw(i, day, 4) < .12) {
        p.state = State.WELL;
        note(i, "Recovered at home");
        continue;
      }
      boolean affordable = p.cash >= (PRIVATE_FEE - policy.voucher()) * 100;
      boolean usePrivate =
          affordable && draw(i, day, 5) < .22 + wait * .06 + policy.voucher() / 65.0;
      int site = usePrivate ? PRIVATE : PUBLIC;
      if (p.site != site || wait == 0)
        note(
            i,
            usePrivate
                ? "Requested private care"
                : "Joined public queue" + (affordable ? "" : " - private fee beyond funds"));
      p.site = site;
      (usePrivate ? priv : pub).add(i);
    }
    serve(pub, policy.slots(), false);
    serve(priv, 64, true);
  }

  private void serve(List<Integer> queue, int capacity, boolean isPrivate) {
    // Longest illness first, then a stable tie breaker. Patients re-evaluate each day.
    queue.sort(
        Comparator.<Integer>comparingInt(i -> people[i].since)
            .thenComparingDouble(i -> draw(i, 0, 15)));
    waiting += Math.max(0, queue.size() - capacity);
    for (int n = 0; n < Math.min(queue.size(), capacity); n++) {
      int i = queue.get(n);
      var p = people[i];
      int fee = isPrivate ? PRIVATE_FEE - active.voucher() : 0;
      p.cash -= fee * 100;
      p.state = State.RECOVERING;
      p.recovered = day;
      visits++;
      personal += fee;
      if (isPrivate) subsidy += active.voucher();
      note(i, "Received " + (isPrivate ? "private" : "public") + " care - RM" + fee);
    }
  }

  Object metrics() {
    return Json.obj(
        "visits",
        visits,
        "deaths",
        deaths,
        "burials",
        burials,
        "waiting",
        waiting,
        "subsidy",
        subsidy,
        "personal",
        personal);
  }

  // Only residents outside the default healthy state need records on the map.
  List<int[]> mapChanges() {
    var result = new ArrayList<int[]>();
    for (int i = 0; i < SIZE; i++) {
      var p = people[i];
      if (p.state != State.WELL)
        result.add(new int[] {i, p.state.ordinal(), p.site, p.recovered, p.death});
    }
    return result;
  }
}
