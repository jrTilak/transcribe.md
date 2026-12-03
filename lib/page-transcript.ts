// This function runs inside the temporary YouTube tab. Keep it self-contained.
export async function readTranscriptPanel(videoId: string): Promise<string> {
  const until = Date.now() + 20000;
  let opened = false;
  let previous = "";
  let stableSince = 0;
  while (Date.now() < until) {
    if (new URL(location.href).searchParams.get("v") !== videoId)
      throw Error("The YouTube page changed before its transcript loaded.");
    const rows = document.querySelectorAll(
      "transcript-segment-view-model, ytd-transcript-segment-renderer",
    );
    const text = Array.from(rows, (row) =>
      row.querySelector('[role="text"], .segment-text')?.textContent?.trim(),
    )
      .filter(Boolean)
      .join("\n");
    if (text) {
      if (text !== previous) {
        previous = text;
        stableSince = Date.now();
      } else if (Date.now() - stableSince >= 800) return text;
    } else if (!opened) {
      const button = Array.from(document.querySelectorAll("button")).find(
        (b) =>
          (
            b.textContent?.trim() ||
            b.getAttribute("aria-label") ||
            ""
          ).toLowerCase() === "show transcript",
      );
      if (button) {
        button.click();
        opened = true;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw Error("YouTube did not display a transcript for this video.");
}
