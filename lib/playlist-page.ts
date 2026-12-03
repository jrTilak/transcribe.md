import type { Entry } from "./source";

// Runs in an isolated world on YouTube's normal playlist page.
export async function readPlaylistPage(
  id: string,
  expected: number | undefined,
) {
  const videos = new Map<number, Entry>();
  let lastGrowth = Date.now();
  while (Date.now() - lastGrowth < 30000) {
    if (new URL(location.href).searchParams.get("list") !== id)
      throw Error("The playlist page changed.");
    const previous = videos.size;
    let last: HTMLElement | undefined;
    for (const link of document.querySelectorAll<HTMLAnchorElement>(
      "yt-lockup-view-model a.ytLockupMetadataViewModelTitle, ytd-playlist-video-renderer a#video-title",
    )) {
      const url = new URL(link.href);
      const index = Number(url.searchParams.get("index"));
      const video = url.searchParams.get("v");
      if (
        url.searchParams.get("list") !== id ||
        !video ||
        !Number.isInteger(index) ||
        index < 1
      )
        continue;
      videos.set(index, {
        id: video,
        title: link.textContent?.trim() || video,
      });
      last = link;
    }
    if (previous !== videos.size) lastGrowth = Date.now();
    if (expected && videos.size >= expected) break;
    if (last) {
      const row = last.closest(
        "yt-lockup-view-model, ytd-playlist-video-renderer",
      );
      const continuation = row?.parentElement?.querySelector(
        "yt-continuation-item-view-model, ytd-continuation-item-renderer",
      );
      if (continuation) continuation.scrollIntoView({ block: "center" });
      else {
        last.scrollIntoView({ block: "start" });
        window.scrollBy(0, window.innerHeight);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
  return Array.from(videos)
    .sort(([a], [b]) => a - b)
    .map(([, entry]) => entry);
}
