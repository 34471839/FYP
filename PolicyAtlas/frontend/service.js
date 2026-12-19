// Native Java backend on localhost. Hosted static builds use the matching worker engine.
const headers = { "X-Atlas-Request": "1" };
async function request(path, options) {
  const response = await fetch(path, { cache: "no-store", ...options }),
    result = await response.json();
  if (!response.ok)
    throw Error(
      result.error || "The run service could not complete this request.",
    );
  return result;
}
export async function serverRun(config, job, onFrame, onProgress) {
  const start = await request("./api/runs", {
    method: "POST",
    headers,
    body: new URLSearchParams(config),
  });
  const path = "./api/runs/" + encodeURIComponent(start.id);
  job.stopServer = () =>
    request(path, { method: "DELETE", headers }).catch(() => {});
  let count = 0;
  try {
    while (!job.cancelled) {
      const status = await request(path);
      if (job.cancelled) return null;
      if (status.error) throw Error(status.error);
      for (const f of status.frames.slice(count)) {
        onFrame(f);
        count++;
      }
      onProgress(status.done);
      if (status.done === 30) return (await request(path + "/result")).pairs;
      await new Promise((resolve) => setTimeout(resolve, 160));
    }
    return null;
  } finally {
    await job.stopServer();
  }
}
