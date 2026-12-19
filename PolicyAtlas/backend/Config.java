import java.util.*;

record Config(
    int population,
    int days,
    int seed,
    int subsidy,
    String eligibility,
    int insurance,
    int capacity,
    String state,
    int purchase) {
  static int number(Map<String, String> data, String key, int low, int high) {
    int value;
    try {
      value = Integer.parseInt(data.get(key));
    } catch (Exception e) {
      throw new IllegalArgumentException(key + " must be a whole number.");
    }
    if (value < low || value > high)
      throw new IllegalArgumentException(key + " must be between " + low + " and " + high);
    return value;
  }

  static Config from(Map<String, String> m, List<String> regions) {
    String eligibility = m.getOrDefault("eligibility", ""), state = m.getOrDefault("state", "");
    if (!Set.of("Universal", "B40", "B40 + M40").contains(eligibility)
        || !(state.equals("All states") || regions.contains(state)))
      throw new IllegalArgumentException("Invalid eligibility or state.");
    return new Config(
        number(m, "population", 1000, 20000),
        number(m, "days", 14, 730),
        number(m, "seed", 1, 2147483500),
        number(m, "subsidy", 0, 500),
        eligibility,
        number(m, "insurance", 0, 100),
        number(m, "capacity", -100, 200),
        state,
        number(m, "purchase", 0, 100));
  }

  Config baseline() {
    return new Config(population, days, seed, 0, "B40", 50, 0, "All states", 0);
  }
}
