import java.sql.SQLException;
import java.util.*;

/** A single desktop workspace. Commands and clock updates share one lock. */
class TownService {
  final TownRepository db;
  private long id, lastPoll, lastTick;
  private long revision = System.currentTimeMillis();
  private TownEngine policy, baseline;
  private TreeMap<Integer, TownEngine.Policy> changes;
  private boolean paused = true;
  private double hour = 8.5;
  private int speed = 1;
  private String fault = "";

  TownService(TownRepository db) throws SQLException {
    this.db = db;
    if (db.find(0) == null) {
      create(false);
      paused = false;
    } else load(0);
    db.commit();
    lastTick = System.nanoTime();
  }

  private void init(long key, int seed) throws SQLException {
    id = key;
    policy = new TownEngine(seed);
    baseline = new TownEngine(seed);
    changes = db.policies(id);
    hour = 8.5;
    paused = true;
    speed = 1;
    revision++;
  }

  private void load(long key) throws SQLException {
    var saved = db.find(key);
    if (saved == null) throw new IllegalArgumentException("Unknown town");
    init(saved.id(), saved.seed());
    // Reconstruct from the seed and policy timeline without duplicating database rows.
    advanceTo(saved.day(), false);
  }

  private void create(boolean fork) throws SQLException {
    int day = fork ? policy.day : 1;
    long next = db.create(fork ? id : null, 1001);
    if (fork) {
      for (var entry : changes.headMap(day, true).entrySet())
        db.policy(next, entry.getKey(), entry.getValue());
    } else db.policy(next, 1, TownEngine.DEFAULT);
    init(next, 1001);
    advanceTo(day, true);
  }

  private void advanceTo(int target, boolean save) throws SQLException {
    while (policy.day < target) {
      policy.advance(changes.floorEntry(policy.day + 1).getValue());
      baseline.advance(TownEngine.DEFAULT);
      if (save) {
        db.day(id, policy, "policy");
        db.day(id, baseline, "baseline");
      }
      policy.journal.clear();
      baseline.journal.clear();
      revision++;
    }
    if (policy.day >= TownEngine.MAX_DAYS) paused = true;
  }

  private void recover(long previous) throws SQLException {
    db.rollback();
    load(previous);
    paused = true;
    fault = "Save failed. Paused at the last committed day.";
  }

  synchronized void tick() {
    long now = System.nanoTime();
    double delta = Math.min(.5, (now - lastTick) / 1e9);
    lastTick = now;
    if (lastPoll == 0) return;
    if (now - lastPoll > 8_000_000_000L) paused = true;
    if (paused) return;
    hour += delta * speed;
    if (hour >= 24) {
      try {
        advanceTo(policy.day + 1, true);
        db.commit();
        hour = policy.day == TownEngine.MAX_DAYS ? 10 : hour - 24;
      } catch (Exception e) {
        paused = true;
        e.printStackTrace();
        try {
          recover(id);
        } catch (Exception fatal) {
          fault = "Restart the server to reconnect to the database.";
          fatal.printStackTrace();
        }
      }
    }
  }

  synchronized Object command(Map<String, String> form) throws SQLException {
    int requested = Config.number(form, "run", 1, Integer.MAX_VALUE);
    if (requested != id || !Long.toString(revision).equals(form.get("revision")))
      throw new ConcurrentModificationException();
    String action = form.getOrDefault("action", "");
    long previous = id;
    try {
      switch (action) {
        case "new" -> create(false);
        case "fork" -> create(true);
        case "open" -> load(Config.number(form, "target", 1, Integer.MAX_VALUE));
        case "pause" -> paused = true;
        case "play" -> {
          if (policy.day < TownEngine.MAX_DAYS) paused = false;
        }
        case "speed" -> speed = Config.number(form, "speed", 1, 12);
        case "policy" -> {
          if (policy.day == TownEngine.MAX_DAYS)
            throw new IllegalArgumentException("This town reached day 365.");
          var v =
              new TownEngine.Policy(
                  Config.number(form, "voucher", 0, 35), Config.number(form, "slots", 20, 150));
          db.policy(id, policy.day + 1, v);
          changes.put(policy.day + 1, v);
        }
        case "jump" -> {
          int target = Config.number(form, "target", policy.day + 1, TownEngine.MAX_DAYS);
          advanceTo(target, true);
          paused = true;
          hour = 10;
        }
        default -> throw new IllegalArgumentException("Unknown action");
      }
      db.commit();
      fault = "";
      revision++;
      lastTick = System.nanoTime();
      return snapshot(-1);
    } catch (SQLException ex) {
      recover(previous);
      throw ex;
    }
  }

  synchronized Object snapshot(long known) {
    lastPoll = System.nanoTime();
    var m =
        Json.obj(
            "id",
            id,
            "revision",
            revision,
            "paused",
            paused,
            "speed",
            speed,
            "day",
            policy.day,
            "hour",
            hour,
            "error",
            fault);
    if (known != revision) {
      m.put("live", policy.metrics());
      m.put("base", baseline.metrics());
      m.put("changes", policy.mapChanges());
      m.put("voucher", policy.active.voucher());
      m.put("slots", policy.active.slots());
      var next = changes.get(policy.day + 1);
      if (next != null) m.put("pending", List.of(next.voucher(), next.slots()));
      int[] ages = new int[TownEngine.SIZE];
      for (int i = 0; i < ages.length; i++) ages[i] = policy.people[i].age;
      m.put("ages", ages);
    }
    return m;
  }

  synchronized Object person(int run, int n) throws SQLException {
    if (run != id) throw new ConcurrentModificationException();
    var p = policy.people[n - 1];
    return Json.obj(
        "id",
        n,
        "cash",
        p.cash / 100.0,
        "events",
        db.history(id, n),
        "baseline",
        baseline.people[n - 1].state.name().toLowerCase(Locale.ROOT));
  }

  synchronized Object list() throws SQLException {
    return db.list();
  }

  synchronized String export(int run) throws SQLException {
    return db.csv(run);
  }
}
