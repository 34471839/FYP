import java.nio.file.Path;
import java.util.*;

// Print a single synthetic citizen's baseline transitions for calendar verification.
public class TraceCitizen {
  public static void main(String[] args) throws Exception {
    int agent = args.length > 0 ? Integer.parseInt(args[0]) : 0;
    int seed = args.length > 1 ? Integer.parseInt(args[1]) : 1001;
    if (agent < 0 || agent >= 10000)
      throw new IllegalArgumentException("Citizen ID must be 0 to 9999.");
    var data = new Inputs(Path.of("backend"));
    var config = new Config(10000, 365, seed, 0, "B40", 50, 0, "All states", 0);
    var model = new Model(config, data, seed);
    var citizen = model.agents.get(agent);
    var events = new ArrayList<Map<String, Object>>();
    model.watchedCitizen = agent;
    model.transitionSink = events::add;
    model.run(null);
    System.out.println(
        Json.encode(
            Json.obj(
                "citizen",
                agent,
                "seed",
                seed,
                "region",
                data.regions.get(citizen.s).name(),
                "events",
                events)));
  }
}
