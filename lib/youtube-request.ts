export class YouTubeHttpError extends Error {
  constructor(public status: number) {
    super("YouTube returned HTTP " + status);
  }
}

export class YouTubeCooldown extends YouTubeHttpError {}

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export function youtubeRequest(
  request: (url: string, init?: RequestInit) => Promise<Response>,
  wait = sleep,
) {
  let next = 0;
  let blockedUntil = 0;
  return async (url: string, init?: RequestInit) => {
    for (let attempt = 0; ; attempt++) {
      const now = Date.now();
      if (blockedUntil > now) throw new YouTubeCooldown(429);
      const start = Math.max(now, next);
      next = start + 1000;
      if (start > now) await wait(start - now);
      const response = await request(url, {
        credentials: "include",
        signal: AbortSignal.timeout(30000),
        ...init,
      });
      if (response.ok) return response;
      const header = response.headers.get("Retry-After")?.trim();
      const retryAfter =
        header && /^\d+$/.test(header)
          ? Number(header) * 1000
          : header
            ? Date.parse(header) - Date.now()
            : NaN;
      const limited =
        response.status === 429 ||
        (response.status === 403 && Number.isFinite(retryAfter));
      if (!limited) throw new YouTubeHttpError(response.status);
      const delay = Math.max(
        3000 * 2 ** attempt,
        Number.isFinite(retryAfter) ? retryAfter : 0,
      );
      await response.body?.cancel();
      if (attempt >= 2 || delay > 60000) {
        blockedUntil = Date.now() + delay;
        throw new YouTubeCooldown(response.status);
      }
      next = Math.max(next, Date.now() + delay);
    }
  };
}
