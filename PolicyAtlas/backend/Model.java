import java.util.*;
import java.util.function.Consumer;

class Model {
  int watchedCitizen = -1;
  Consumer<Map<String, Object>> transitionSink;
  static final String[] STATES = {"well", "queued", "deferred", "care"};

  record Event(double time, int kind, long sequence, Inputs.Citizen agent, Facility pool) {}

  static final class Counts {
    int needs, started, privateIn, publicIn, privateOut, publicOut;
    double wait;

    void admit(Facility p, double delay) {
      started++;
      wait += delay;
      if (p.ip == 1) {
        if (p.sector == 0) publicIn++;
        else privateIn++;
      } else {
        if (p.sector == 0) publicOut++;
        else privateOut++;
      }
    }

    Map<String, Object> values() {
      return Json.obj(
          "needs",
          needs,
          "started",
          started,
          "privateIn",
          privateIn,
          "publicIn",
          publicIn,
          "privateOut",
          privateOut,
          "publicOut",
          publicOut,
          "wait",
          wait);
    }
  }

  static final double[] UTILITY = {1, .7, .6, .8},
      NEED = {.006, .007, .014},
      INPATIENT = {.045, .065, .15};
  final Config c;
  final Inputs data;
  final int seed;
  final List<Inputs.Citizen> agents;
  final Facility[][][] pools;
  final PriorityQueue<Event> events =
      new PriorityQueue<>(
          Comparator.comparingDouble(Event::time)
              .thenComparingInt(Event::kind)
              .thenComparingLong(Event::sequence));
  final Counts[] regions, groups;
  final List<Object> history = new ArrayList<>();
  long seq;
  int needs, started, complete, recovered, beds, slots, busyBeds, busySlots;
  double time,
      utility,
      utilityDays,
      bedDays,
      slotDays,
      wait,
      gov,
      insurer,
      oop,
      variable,
      fixed,
      publicFixed;

  Model(Config c, Inputs data, int seed) {
    this.c = c;
    this.data = data;
    this.seed = seed;
    agents = data.population(c.population(), seed);
    pools = Facility.build(c, data);
    utility = c.population();
    regions = makeCounts(pools.length);
    groups = makeCounts(3);
    for (var r : pools)
      for (var service : r)
        for (var p : service) {
          if (p.ip == 1) beds += p.cap;
          else slots += p.cap;
          double f = (double) p.cap * c.days() * (p.ip == 1 ? 40 : 12);
          fixed += f;
          if (p.sector != 1) publicFixed += f;
        }
    for (var a : agents) nextNeed(a);
  }

  static Counts[] makeCounts(int n) {
    Counts[] result = new Counts[n];
    Arrays.setAll(result, i -> new Counts());
    return result;
  }

  static Double ratio(double a, double b, double factor) {
    return b == 0 ? null : a / b * factor;
  }

  double random(Inputs.Citizen a, int stream, int attempt) {
    return Inputs.draw(seed, a.id, a.episode, stream, attempt);
  }

  void add(double t, int k, Inputs.Citizen a, Facility pool) {
    events.add(new Event(t, k, seq++, a, pool));
  }

  void nextNeed(Inputs.Citizen a) {
    double p = NEED[a.age] * (a.risk ? 1.85 : 1);
    add(time + Math.log(random(a, 3, 0)) / Math.log1p(-p), 1, a, null);
  }

  void advance(double t) {
    double dt = t - time;
    utilityDays += utility * dt;
    bedDays += busyBeds * dt;
    slotDays += busySlots * dt;
    time = t;
  }

  void change(Inputs.Citizen a, int state) {
    if (a.id == watchedCitizen && transitionSink != null) {
      transitionSink.accept(
          Json.obj(
              "day",
              time,
              "episode",
              a.episode,
              "service",
              a.ip == 1 ? "inpatient" : "outpatient",
              "from",
              STATES[a.state],
              "to",
              STATES[state]));
    }
    utility += UTILITY[state] - UTILITY[a.state];
    a.state = state;
    a.since = time;
  }

  void admit(Inputs.Citizen a, Facility pool) {
    if (a.state != 1 || pool.busy >= pool.cap) throw new IllegalStateException("Invalid admission");
    double delay = time - a.since;
    wait += delay;
    started++;
    a.starts++;
    regions[a.s].admit(pool, delay);
    groups[a.group].admit(pool, delay);
    a.lastAny[a.ip] = time;
    if (pool.sector != 0) a.lastPrivate[a.ip] = time;
    double cost = (pool.sector == 0 ? 115 : 155) * (a.ip == 1 ? data.weight : 1);
    variable += cost;
    oop += a.oop;
    insurer += a.insurance;
    gov += pool.sector == 1 ? a.subsidy : Math.max(0, cost - a.oop);
    change(a, 3);
    pool.busy++;
    if (pool.ip == 1) busyBeds++;
    else busySlots++;
    add(time + pool.mean * (-Math.log(random(a, 6, 0))), 0, a, pool);
  }

  void decide(Inputs.Citizen a) {
    Facility p = Facility.choose(a, pools[a.s][a.ip], c, data);
    if (p == null) {
      change(a, 2);
      a.attempt++;
      add(time + 1 + 3 * random(a, 7, a.attempt), 2, a, null);
    } else {
      change(a, 1);
      if (p.busy < p.cap) admit(a, p);
      else p.queue.addLast(a);
    }
  }

  void handle(Event e) {
    var a = e.agent;
    var pool = e.pool;
    switch (e.kind) {
      case 0 -> {
        if (a.state != 3 || pool.busy == 0) throw new IllegalStateException("Invalid release");
        pool.busy--;
        if (pool.ip == 1) busyBeds--;
        else busySlots--;
        complete++;
        change(a, 0);
        nextNeed(a);
        if (!pool.queue.isEmpty()) admit(pool.queue.removeFirst(), pool);
      }
      case 1 -> {
        if (a.state != 0) throw new IllegalStateException("Overlapping episode");
        a.episode++;
        needs++;
        regions[a.s].needs++;
        groups[a.group].needs++;
        a.attempt = 0;
        a.ip = random(a, 4, 0) < INPATIENT[a.age] * (a.risk ? 1.4 : 1) ? 1 : 0;
        decide(a);
      }
      case 2 -> {
        if (random(a, 8, a.attempt) < (a.ip == 1 ? .20 : .55)) {
          recovered++;
          change(a, 0);
          nextNeed(a);
        } else decide(a);
      }
      default -> throw new IllegalStateException("Unknown event");
    }
  }

  Double gini() {
    double[] arr = new double[agents.size()];
    int n = 0;
    for (var a : agents) if (a.episode > 0) arr[n++] = (double) a.starts / a.episode;
    Arrays.sort(arr, 0, n);
    double sum = 0, w = 0;
    for (int i = 0; i < n; i++) {
      sum += arr[i];
      w += (2 * i + 1 - n) * arr[i];
    }
    return ratio(w, n * sum, 1);
  }

  List<Object> regionRows() {
    var rows = new ArrayList<Object>();
    for (int s = 0; s < regions.length; s++) {
      var r = regions[s];
      var row = r.values();
      row.put("name", data.regions.get(s).name());
      row.put("access", ratio(r.started, r.needs, 100));
      rows.add(row);
    }
    return rows;
  }

  Map<String, Object> run(Consumer<Map<String, Object>> monitor) {
    int points = Math.min(24, c.days());
    for (int i = 1; i <= points; i++) {
      if (Thread.currentThread().isInterrupted())
        throw new java.util.concurrent.CancellationException();
      double t = (double) c.days() * i / points;
      while (!events.isEmpty() && events.peek().time < t) {
        Event e = events.remove();
        advance(e.time);
        handle(e);
      }
      advance(t);
      if (monitor != null) {
        var row =
            Json.obj(
                "day",
                t,
                "access",
                ratio(started, needs, 100),
                "util",
                ratio(bedDays, beds * time, 100),
                "gini",
                gini(),
                "wait",
                ratio(wait, started, 1));
        history.add(row);
        var frame = new LinkedHashMap<>(row);
        frame.put("regions", regionRows());
        monitor.accept(frame);
      }
    }
    int queued = 0, deferred = 0, noNeed = 0;
    double age = 0;
    int[][] survey = new int[3][4];
    for (var a : agents) {
      if (a.episode == 0) noNeed++;
      if (a.state == 1) {
        queued++;
        age += time - a.since;
      } else if (a.state == 2) deferred++;
      for (int z = 0; z < 2; z++) {
        double cut = time - (z == 1 ? 365 : 14);
        if (a.lastAny[z] >= cut) survey[a.surveyGroup][2 * z]++;
        if (a.lastPrivate[z] >= cut) survey[a.surveyGroup][2 * z + 1]++;
      }
    }
    if (needs != started + recovered + queued + deferred
        || started != complete + busyBeds + busySlots)
      throw new IllegalStateException("Episode accounting failed");
    var metrics =
        Json.obj(
            "access",
            ratio(started, needs, 100),
            "wait",
            ratio(wait, started, 1),
            "util",
            ratio(bedDays, (double) beds * c.days(), 100),
            "slotUtil",
            ratio(slotDays, (double) slots * c.days(), 100),
            "gini",
            gini(),
            "unmet",
            ratio(queued + deferred, needs, 100),
            "qaly",
            utilityDays / 365,
            "cost",
            variable + fixed,
            "gov",
            gov + publicFixed,
            "insurer",
            insurer,
            "oop",
            oop,
            "needs",
            needs,
            "started",
            started,
            "completed",
            complete,
            "recovered",
            recovered,
            "queued",
            queued,
            "deferred",
            deferred,
            "outstandingWait",
            ratio(age, queued, 1),
            "noNeed",
            noNeed);
    return Json.obj(
        "metrics",
        metrics,
        "regions",
        regionRows(),
        "sector",
        Arrays.stream(groups).map(Counts::values).toList(),
        "survey",
        Arrays.stream(survey)
            .map(
                v -> Json.obj("anyOut", v[0], "privateOut", v[1], "anyIn", v[2], "privateIn", v[3]))
            .toList(),
        "history",
        history,
        "capacity",
        Json.obj("beds", beds, "slots", slots));
  }
}
