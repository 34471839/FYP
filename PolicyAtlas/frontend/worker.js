import { PROFILE } from "./profile.js";
import { run } from "./engine.js";
import { BASE } from "./config.js";
self.onmessage = ({ data: { config, index, trace } }) => {
  try {
    const seed = config.seed + index;
    const base = run(
      { ...config, ...BASE },
      seed,
      PROFILE,
      trace ? () => {} : null,
    );
    const policy = run(
      config,
      seed,
      PROFILE,
      trace ? (frame) => self.postMessage({ frame }) : null,
    );
    self.postMessage({ index, base, policy });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
