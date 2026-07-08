// Shared retry primitives used across the pipeline. Centralizes the
// sleep + linear-backoff pattern (originally inlined in claude.mjs) and the
// single source of truth for detecting a Claude weekly/usage quota error.

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A Claude weekly/usage quota or HTTP 429 won't recover within a single batch
// run — callers use this to fail fast instead of burning minutes on retries.
export function isLimitErr(s = "") {
  return /weekly limit|usage limit|hit your[^"]*limit|api_error_status"?:\s*429/i.test(
    String(s),
  );
}

// Run `fn`, retrying on a transient failure with linear backoff (baseMs,
// 2*baseMs, ...). `shouldRetry(err)` gates whether an error is worth retrying;
// return false for non-recoverable errors (quota, bad credentials) to fail fast.
// `onRetry(err, attempt)` is an optional hook for logging before each backoff.
export async function withRetry(
  fn,
  { retries = 1, baseMs = 8000, shouldRetry = () => true, onRetry } = {},
) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (attempt === retries || !shouldRetry(e)) throw e;
      onRetry?.(e, attempt);
      await sleep(baseMs * (attempt + 1));
    }
  }
  throw lastErr;
}
