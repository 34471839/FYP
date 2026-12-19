import java.lang.reflect.Array;
import java.util.*;

class Json {
  static Map<String, Object> obj(Object... args) {
    Map<String, Object> m = new LinkedHashMap<>();
    for (int i = 0; i < args.length; i += 2) m.put((String) args[i], args[i + 1]);
    return m;
  }

  static String encode(Object o) {
    StringBuilder b = new StringBuilder();
    append(b, o);
    return b.toString();
  }

  static void append(StringBuilder b, Object o) {
    if (o == null) {
      b.append("null");
      return;
    }
    if (o instanceof Number n) {
      b.append(Double.isFinite(n.doubleValue()) ? n : "null");
      return;
    }
    if (o instanceof Boolean) {
      b.append(o);
      return;
    }
    if (o instanceof Map<?, ?> m) {
      b.append('{');
      boolean first = true;
      for (var e : m.entrySet()) {
        if (!first) b.append(',');
        first = false;
        append(b, e.getKey());
        b.append(':');
        append(b, e.getValue());
      }
      b.append('}');
      return;
    }
    if (o instanceof Iterable<?> it) {
      b.append('[');
      boolean first = true;
      for (Object v : it) {
        if (!first) b.append(',');
        first = false;
        append(b, v);
      }
      b.append(']');
      return;
    }
    if (o.getClass().isArray()) {
      b.append('[');
      for (int i = 0; i < Array.getLength(o); i++) {
        if (i > 0) b.append(',');
        append(b, Array.get(o, i));
      }
      b.append(']');
      return;
    }
    b.append('"');
    for (char c : o.toString().toCharArray()) {
      switch (c) {
        case '"', '\\' -> b.append('\\').append(c);
        case '\n' -> b.append("\\n");
        case '\r' -> b.append("\\r");
        case '\t' -> b.append("\\t");
        default -> {
          if (c < 32) b.append(String.format("\\u%04x", (int) c));
          else b.append(c);
        }
      }
    }
    b.append('"');
  }
}
