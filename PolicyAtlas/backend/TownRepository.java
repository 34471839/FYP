import java.nio.file.*;
import java.sql.*;
import java.util.*;

/** Accessed under TownService's lock. One embedded H2 file per installation. */
class TownRepository implements AutoCloseable {
  private final Connection db;

  TownRepository() throws Exception {
    Files.createDirectories(Path.of("data"));
    db = DriverManager.getConnection("jdbc:h2:./data/atlas;WRITE_DELAY=0", "sa", "");
    try (var stmt = db.createStatement()) {
      for (String sql : Files.readString(Path.of("database/schema.sql")).split(";"))
        if (!sql.isBlank()) stmt.execute(sql);
    }
    db.setAutoCommit(false);
  }

  private PreparedStatement query(String sql, Object... args) throws SQLException {
    var p = db.prepareStatement(sql);
    for (int i = 0; i < args.length; i++) p.setObject(i + 1, args[i]);
    return p;
  }

  private void update(String sql, Object... args) throws SQLException {
    try (var p = query(sql, args)) {
      p.executeUpdate();
    }
  }

  void commit() throws SQLException {
    db.commit();
  }

  void rollback() throws SQLException {
    db.rollback();
  }

  public void close() throws SQLException {
    db.close();
  }

  long create(Long parent, int seed) throws SQLException {
    try (var p =
        db.prepareStatement(
            "INSERT INTO town_run(parent_id,seed) VALUES (?,?)", Statement.RETURN_GENERATED_KEYS)) {
      p.setObject(1, parent);
      p.setInt(2, seed);
      p.executeUpdate();
      try (var keys = p.getGeneratedKeys()) {
        keys.next();
        return keys.getLong(1);
      }
    }
  }

  record SavedRun(long id, int seed, int day) {}

  SavedRun find(long id) throws SQLException {
    String sql =
        id == 0
            ? "SELECT * FROM town_run ORDER BY run_id DESC LIMIT 1"
            : "SELECT * FROM town_run WHERE run_id=?";
    try (var p = db.prepareStatement(sql)) {
      if (id != 0) p.setLong(1, id);
      try (var r = p.executeQuery()) {
        if (!r.next()) return null;
        return new SavedRun(r.getLong("run_id"), r.getInt("seed"), r.getInt("last_day"));
      }
    }
  }

  List<Object> list() throws SQLException {
    var list = new ArrayList<>();
    try (var p = query("SELECT run_id,parent_id,last_day FROM town_run ORDER BY run_id DESC");
        var r = p.executeQuery()) {
      while (r.next())
        list.add(Json.obj("id", r.getLong(1), "parent", r.getObject(2), "day", r.getInt(3)));
    }
    return list;
  }

  TreeMap<Integer, TownEngine.Policy> policies(long id) throws SQLException {
    var map = new TreeMap<Integer, TownEngine.Policy>();
    try (var p = query("SELECT effective_day,voucher,slots FROM policy_change WHERE run_id=?", id);
        var r = p.executeQuery()) {
      while (r.next()) map.put(r.getInt(1), new TownEngine.Policy(r.getInt(2), r.getInt(3)));
    }
    return map;
  }

  void policy(long id, int day, TownEngine.Policy v) throws SQLException {
    update(
        "MERGE INTO policy_change KEY(run_id,effective_day) VALUES (?,?,?,?)",
        id,
        day,
        v.voucher(),
        v.slots());
  }

  void day(long id, TownEngine engine, String label) throws SQLException {
    update(
        "INSERT INTO daily_metric VALUES (?,?,?,?,?,?,?,?,?)",
        id,
        engine.day,
        label,
        engine.waiting,
        engine.visits,
        engine.deaths,
        engine.burials,
        engine.subsidy,
        engine.personal);
    if (label.equals("policy")) {
      update("UPDATE town_run SET last_day=? WHERE run_id=?", engine.day, id);
      try (var p = query("INSERT INTO resident_event VALUES (?,?,?,?,?)")) {
        int order = 0;
        for (var e : engine.journal) {
          p.setLong(1, id);
          p.setInt(2, e.residentId());
          p.setInt(3, e.day());
          p.setInt(4, order++);
          p.setString(5, e.description());
          p.addBatch();
        }
        p.executeBatch();
      }
    }
  }

  List<Object> history(long id, int person) throws SQLException {
    var events = new ArrayList<>();
    try (var p =
            query(
                "SELECT sim_day,description FROM resident_event WHERE run_id=? AND resident_id=?"
                    + " ORDER BY sim_day DESC,ordinal DESC",
                id,
                person);
        var r = p.executeQuery()) {
      while (r.next()) events.add(List.of(r.getInt(1), r.getString(2)));
    }
    return events;
  }

  String csv(long id) throws SQLException {
    var b =
        new StringBuilder(
            "run_id,day,scenario,waiting,visits,deaths,burials,subsidy_rm,patient_rm,voucher_rm,public_slots\r\n");
    var policies = policies(id);
    try (var p = query("SELECT * FROM daily_metric WHERE run_id=? ORDER BY sim_day,scenario", id);
        var r = p.executeQuery()) {
      while (r.next()) {
        for (int i = 1; i <= 9; i++) b.append(r.getString(i)).append(',');
        var v =
            r.getString(3).equals("baseline")
                ? TownEngine.DEFAULT
                : policies.floorEntry(r.getInt(2)).getValue();
        b.append(v.voucher()).append(',').append(v.slots()).append("\r\n");
      }
    }
    return b.toString();
  }
}
