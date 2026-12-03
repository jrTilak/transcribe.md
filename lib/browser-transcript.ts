import { readTranscriptPanel } from "./page-transcript";
import { readPlaylistPage } from "./playlist-page";
import { origin, videoUrl } from "./source";

async function withYouTubeTab<T>(
  url: string,
  read: (tabId: number) => Promise<T>,
): Promise<T> {
  const tab = await browser.tabs.create({ url: "about:blank", active: false });
  if (tab.id == null) throw Error("Could not open the YouTube page.");
  const tabId = tab.id;
  const closeTab = () => browser.tabs.remove(tabId).catch(() => {});
  window.addEventListener("pagehide", closeTab, { once: true });
  try {
    await browser.tabs.update(tabId, { muted: true });
    await browser.tabs.update(tabId, { url });
    const until = Date.now() + 20000;
    while (true) {
      const current = await browser.tabs.get(tabId);
      if (
        current.url?.startsWith(url.split("&hl=en")[0]!) &&
        current.status === "complete"
      )
        break;
      if (Date.now() >= until) throw Error("Timed out loading YouTube.");
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return await read(tabId);
  } finally {
    window.removeEventListener("pagehide", closeTab);
    await closeTab();
  }
}

export function browserTranscript(id: string) {
  return withYouTubeTab(videoUrl(id) + "&hl=en", async (tabId) => {
    const [frame] = await browser.scripting.executeScript({
      target: { tabId },
      func: readTranscriptPanel,
      args: [id],
    });
    if (!frame?.result)
      throw Error("YouTube did not display a transcript for this video.");
    return frame.result;
  });
}

export function browserPlaylist(id: string, expected?: number) {
  return withYouTubeTab(
    origin + "/playlist?list=" + encodeURIComponent(id) + "&hl=en",
    async (tabId) => {
      const [frame] = await browser.scripting.executeScript({
        target: { tabId },
        func: readPlaylistPage,
        args: [id, expected ?? 0],
      });
      return frame?.result ?? [];
    },
  );
}
