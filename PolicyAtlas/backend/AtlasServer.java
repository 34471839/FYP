import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Local Java 21 service. Each task owns one paired replication and its event calendar. */
public class AtlasServer {
  final Path dist;
  final Inputs data;
  final ExecutorService pool;
  final ConcurrentMap<String, Job> jobs = new ConcurrentHashMap<>();

  static class Job {
    final String id = UUID.randomUUID().toString();
    final List<Future<?>> futures = new CopyOnWriteArrayList<>();
    final List<Map<String, Object>> frames = new CopyOnWriteArrayList<>();
    final Map<Integer, Object> pairs = new ConcurrentHashMap<>();
    final AtomicInteger done = new AtomicInteger();
    volatile String error;
    volatile long touched = System.currentTimeMillis();

    void cancel() {
      for (var f : futures) f.cancel(true);
    }
  }

  AtlasServer(Path project) throws IOException {
    dist = project.resolve("frontend").toRealPath();
    data = new Inputs(project.resolve("backend"));
    pool =
        Executors.newFixedThreadPool(
            Math.max(1, Math.min(4, Runtime.getRuntime().availableProcessors() - 1)));
  }

  static void send(HttpExchange x, int code, String type, byte[] bytes) throws IOException {
    x.getResponseHeaders().set("Content-Type", type);
    x.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
    x.sendResponseHeaders(code, bytes.length);
    try (var out = x.getResponseBody()) {
      out.write(bytes);
    }
  }

  static void json(HttpExchange x, int code, Object value) throws IOException {
    x.getResponseHeaders().set("Cache-Control", "no-store");
    send(
        x,
        code,
        "application/json; charset=utf-8",
        Json.encode(value).getBytes(StandardCharsets.UTF_8));
  }

  static Map<String, String> parse(String form) {
    var result = new HashMap<String, String>();
    for (String item : form.split("&")) {
      String[] kv = item.split("=", 2);
      if (kv.length != 2) throw new IllegalArgumentException("Invalid parameter.");
      result.put(
          URLDecoder.decode(kv[0], StandardCharsets.UTF_8),
          URLDecoder.decode(kv[1], StandardCharsets.UTF_8));
    }
    return result;
  }

  synchronized Job create(Config c) {
    long now = System.currentTimeMillis();
    jobs.values()
        .removeIf(
            j -> {
              if (now - j.touched > 900_000) {
                j.cancel();
                return true;
              }
              return false;
            });
    if (jobs.size() >= 8)
      throw new RejectedExecutionException(
          "Finish the current simulations before starting another.");
    Job j = new Job();
    jobs.put(j.id, j);
    for (int i = 0; i < 30; i++) {
      int index = i, seed = c.seed() + i;
      j.futures.add(
          pool.submit(
              () -> {
                try {
                  var base =
                      new Model(c.baseline(), data, seed).run(index == 0 ? frame -> {} : null);
                  var policy = new Model(c, data, seed).run(index == 0 ? j.frames::add : null);
                  j.pairs.put(index, Json.obj("seed", seed, "base", base, "policy", policy));
                  j.done.incrementAndGet();
                } catch (CancellationException ex) {
                  Thread.currentThread().interrupt();
                } catch (RuntimeException ex) {
                  j.error = "Simulation failed: " + ex.getMessage();
                }
              }));
    }
    return j;
  }

  void api(HttpExchange x, String path) throws IOException {
    String method = x.getRequestMethod();
    if (method.equals("POST") || method.equals("DELETE")) {
      if (!"1".equals(x.getRequestHeaders().getFirst("X-Atlas-Request"))) {
        json(x, 403, Json.obj("error", "A same-origin API request is required."));
        return;
      }
    }
    if (path.equals("/api/runs") && method.equals("POST")) {
      byte[] body = x.getRequestBody().readNBytes(4097);
      if (body.length > 4096) {
        json(x, 413, Json.obj("error", "Configuration too large."));
        return;
      }
      var c =
          Config.from(
              parse(new String(body, StandardCharsets.UTF_8)),
              data.regions.stream().map(Inputs.Region::name).toList());
      Job j = create(c);
      json(x, 202, Json.obj("id", j.id));
      return;
    }
    String[] parts = path.split("/");
    if (parts.length < 4 || !parts[2].equals("runs")) {
      json(x, 404, Json.obj("error", "Unknown endpoint."));
      return;
    }
    Job j = jobs.get(parts[3]);
    if (j == null) {
      json(x, 404, Json.obj("error", "Run expired or does not exist."));
      return;
    }
    j.touched = System.currentTimeMillis();
    if (method.equals("DELETE") && parts.length == 4) {
      j.cancel();
      jobs.remove(j.id);
      json(x, 200, Json.obj("cancelled", true));
      return;
    }
    if (!method.equals("GET")) {
      json(x, 405, Json.obj("error", "Unsupported method."));
      return;
    }
    if (parts.length == 4) {
      json(
          x, 200, Json.obj("id", j.id, "done", j.done.get(), "frames", j.frames, "error", j.error));
      return;
    }
    if (parts.length == 5 && parts[4].equals("result")) {
      if (j.done.get() != 30) {
        json(x, 409, Json.obj("error", "Run is incomplete."));
        return;
      }
      var ordered = new ArrayList<Object>();
      for (int i = 0; i < 30; i++) ordered.add(j.pairs.get(i));
      json(x, 200, Json.obj("pairs", ordered));
      return;
    }
    json(x, 404, Json.obj("error", "Unknown endpoint."));
  }

  void handle(HttpExchange x) throws IOException {
    try {
      String path = x.getRequestURI().getPath();
      if (path.startsWith("/api/")) {
        api(x, path);
        return;
      }
      if (!x.getRequestMethod().equals("GET")) {
        json(x, 405, Json.obj("error", "Unsupported method."));
        return;
      }
      if (path.equals("/runtime.json")) {
        json(x, 200, Json.obj("mode", "java"));
        return;
      }
      Path file = dist.resolve(path.equals("/") ? "index.html" : path.substring(1)).normalize();
      if (!file.startsWith(dist)
          || !Files.isRegularFile(file)
          || !file.toRealPath().startsWith(dist)) {
        json(x, 404, Json.obj("error", "File not found."));
        return;
      }
      String ext = file.getFileName().toString().replaceFirst("^.*\\.", "");
      String mime =
          switch (ext) {
            case "html" -> "text/html; charset=utf-8";
            case "js" -> "text/javascript; charset=utf-8";
            case "css" -> "text/css";
            case "json" -> "application/json";
            case "svg" -> "image/svg+xml";
            case "zip" -> "application/zip";
            default -> "application/octet-stream";
          };
      send(x, 200, mime, Files.readAllBytes(file));
    } catch (IllegalArgumentException e) {
      json(x, 400, Json.obj("error", e.getMessage()));
    } catch (RejectedExecutionException e) {
      json(x, 429, Json.obj("error", e.getMessage()));
    } finally {
      x.close();
    }
  }

  public static void main(String[] args) throws Exception {
    int port = args.length > 0 ? Integer.parseInt(args[0]) : 8080;
    AtlasServer app = new AtlasServer(Path.of("").toAbsolutePath());
    var server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 16);
    var repository = new TownRepository();
    var service = new TownService(repository);
    var controller = new TownController(service);
    var clock = Executors.newSingleThreadScheduledExecutor();
    server.createContext("/api/town/", controller::handle);
    server.createContext("/", app::handle);
    clock.scheduleAtFixedRate(service::tick, 0, 100, TimeUnit.MILLISECONDS);
    Runtime.getRuntime()
        .addShutdownHook(
            new Thread(
                () -> {
                  clock.shutdownNow();
                  server.stop(0);
                  synchronized (service) {
                    try {
                      repository.close();
                    } catch (Exception e) {
                      e.printStackTrace();
                    }
                  }
                }));
    server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
    server.start();
    System.out.println(
        "Policy Atlas is ready at http://127.0.0.1:" + server.getAddress().getPort() + "/");
  }
}
