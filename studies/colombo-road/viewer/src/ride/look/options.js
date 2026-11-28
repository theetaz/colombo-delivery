export function parseLookOptions(options = {}, search = "") {
  const query = new URLSearchParams(search);
  const look = query.get("look"), quality = query.get("quality");
  return {
    wallTintStrength: Number.isFinite(options.wallTintStrength) ? Math.max(0, Math.min(1, options.wallTintStrength)) : .6,
    look: ["illustrated", "original"].includes(look) ? look : options.look === "illustrated" ? "illustrated" : "original",
    quality: ["high", "balanced"].includes(quality) ? quality : options.quality === "high" ? "high" : "balanced",
  };
}

export function createFrameAverage(capacity = 120) {
  const samples = new Float64Array(capacity);
  let count = 0, cursor = 0, sum = 0;
  return {
    add(milliseconds) {
      if (!Number.isFinite(milliseconds) || milliseconds < 0) return this.value();
      sum -= samples[cursor]; samples[cursor] = milliseconds; sum += milliseconds;
      cursor = (cursor + 1) % capacity; count = Math.min(capacity, count + 1);
      return this.value();
    },
    value: () => count ? sum / count : 0,
    reset() { samples.fill(0); count = cursor = sum = 0; },
  };
}
