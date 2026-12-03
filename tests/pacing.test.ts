/// <reference types="bun" />
import { expect, test } from "bun:test";
import { youtubeRequest, YouTubeCooldown } from "../lib/youtube-request";

test("spaces requests and respects a temporary 403's Retry-After", async () => {
  const waits: number[] = [];
  let calls = 0;
  const get = youtubeRequest(
    async () =>
      ++calls === 2
        ? new Response(null, { status: 403, headers: { "Retry-After": "9" } })
        : new Response("ok"),
    async (ms) => {
      waits.push(ms);
    },
  );
  await get("https://www.youtube.com");
  await get("https://www.youtube.com");
  expect(calls).toBe(3);
  expect(waits[0]).toBeGreaterThan(950);
  expect(waits[1]).toBeGreaterThan(8950);
});
test("backs off twice on 429 and stops sending requests during cooldown", async () => {
  const waits: number[] = [];
  let calls = 0;
  const get = youtubeRequest(
    async () => {
      calls++;
      return new Response(null, { status: 429 });
    },
    async (ms) => {
      waits.push(ms);
    },
  );
  await expect(get("https://www.youtube.com")).rejects.toBeInstanceOf(
    YouTubeCooldown,
  );
  await expect(get("https://www.youtube.com")).rejects.toBeInstanceOf(
    YouTubeCooldown,
  );
  expect(calls).toBe(3);
  expect(waits).toHaveLength(2);
  expect(waits[1]!).toBeGreaterThan(waits[0]!);
});
