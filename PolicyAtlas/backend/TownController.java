import com.sun.net.httpserver.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.util.*;

class TownController {
  final TownService service;

  TownController(TownService service) {
    this.service = service;
  }

  void handle(HttpExchange x) throws IOException {
    try {
      String path = x.getRequestURI().getPath();
      String raw = x.getRequestURI().getRawQuery();
      var query = raw == null ? Map.<String, String>of() : AtlasServer.parse(raw);
      if (x.getRequestMethod().equals("POST") && path.equals("/api/town/command")) {
        if (!"1".equals(x.getRequestHeaders().getFirst("X-Atlas-Request"))) {
          AtlasServer.json(x, 403, Json.obj("error", "Local app request required"));
          return;
        }
        byte[] body = x.getRequestBody().readNBytes(4097);
        if (body.length > 4096) throw new IllegalArgumentException("Command too large");
        AtlasServer.json(
            x, 200, service.command(AtlasServer.parse(new String(body, StandardCharsets.UTF_8))));
        return;
      }
      if (!x.getRequestMethod().equals("GET")) {
        AtlasServer.json(x, 405, Json.obj("error", "Unsupported method"));
        return;
      }
      switch (path) {
        case "/api/town/state" ->
            AtlasServer.json(
                x, 200, service.snapshot(Long.parseLong(query.getOrDefault("known", "-1"))));
        case "/api/town/runs" -> AtlasServer.json(x, 200, service.list());
        case "/api/town/resident" ->
            AtlasServer.json(
                x,
                200,
                service.person(
                    Config.number(query, "run", 1, Integer.MAX_VALUE),
                    Config.number(query, "id", 1, TownEngine.SIZE)));
        case "/api/town/daily.csv" -> {
          int id = Config.number(query, "run", 1, Integer.MAX_VALUE);
          x.getResponseHeaders()
              .set("Content-Disposition", "attachment; filename=town-" + id + ".csv");
          AtlasServer.send(
              x,
              200,
              "text/csv; charset=utf-8",
              service.export(id).getBytes(StandardCharsets.UTF_8));
        }
        default -> AtlasServer.json(x, 404, Json.obj("error", "Unknown endpoint"));
      }
    } catch (ConcurrentModificationException e) {
      AtlasServer.json(
          x, 409, Json.obj("error", "Town changed. Check the current day and try again."));
    } catch (IllegalArgumentException e) {
      AtlasServer.json(x, 400, Json.obj("error", e.getMessage()));
    } catch (SQLException e) {
      e.printStackTrace();
      AtlasServer.json(x, 500, Json.obj("error", "Database error. Check the server console."));
    } finally {
      x.close();
    }
  }
}
