// Align multi-scene backgrounds to the narration: each scene's `cue` (a team/
// player name spoken in the VO) is matched against the word timings, so the
// image switches when that subject is first mentioned. Falls back to an even
// split for any cue that isn't found, and always keeps scenes in order.
function norm(s) {
  return (s || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .trim();
}

export function alignScenes(scenes, words, durationMs) {
  const list = Array.isArray(scenes) ? scenes : [];
  const W = Array.isArray(words) ? words : [];
  const total =
    durationMs || (W.length ? W[W.length - 1].endMs : 20000) || 20000;
  if (!list.length) return [];

  // First-mention time per scene (scene 0 always starts at 0).
  const starts = list.map((sc, i) => {
    if (i === 0) return 0;
    const key = norm(sc.cue).split(/\s+/).filter(Boolean)[0];
    if (!key) return null;
    const w = W.find((x) => {
      const t = norm(x.text);
      return t === key || t.startsWith(key) || key.startsWith(t);
    });
    return w ? w.startMs : null;
  });

  // Fill gaps with an even split, then force strictly increasing starts.
  const step = total / list.length;
  const at = starts.map((s, i) => (s == null ? Math.round(step * i) : s));
  for (let i = 1; i < at.length; i++) {
    if (at[i] <= at[i - 1]) at[i] = Math.min(total - 1, at[i - 1] + Math.round(step / 2));
  }

  return list.map((sc, i) => ({
    index: i,
    fromMs: Math.max(0, Math.min(at[i], total - 200)),
    toMs: i < list.length - 1 ? at[i + 1] : total,
  }));
}
