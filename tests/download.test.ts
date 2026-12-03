/// <reference types="bun" />
import { expect, test } from "bun:test";
import { download } from "../lib/download";

for (const [file, mime] of [
  ["transcript.md", "text/markdown"],
  ["transcript.txt", "text/plain"],
] as const) {
  test(
    "downloads " + file + " with matching MIME and releases the blob",
    async () => {
      let savedUrl = "",
        removed = false;
      const downloads = {
        download: async (o: {
          filename: string;
          url: string;
          conflictAction: string;
        }) => {
          expect(o.filename).toBe(file);
          expect(o.conflictAction).toBe("uniquify");
          savedUrl = o.url;
          const r = await fetch(o.url);
          expect(r.headers.get("content-type")).toContain(mime);
          expect(await r.text()).toBe("Résumé");
          return 123;
        },
        onChanged: {
          addListener: () => {},
          removeListener: () => {
            removed = true;
          },
        },
        search: async () => [{ state: "complete" }],
      };
      await download(
        file,
        "Résumé",
        downloads as unknown as typeof browser.downloads,
      );
      expect(removed).toBe(true);
      await expect(fetch(savedUrl)).rejects.toThrow();
    },
  );
}
test("reports interruptions after a download starts", async () => {
  let listener: (event: { id: number; state: { current: string } }) => void;
  const downloads = {
    download: async () => 123,
    onChanged: {
      addListener: (fn: typeof listener) => (listener = fn),
      removeListener: () => {},
    },
    search: async () => {
      queueMicrotask(() =>
        listener({ id: 123, state: { current: "interrupted" } }),
      );
      return [{ state: "in_progress" }];
    },
  };
  await expect(
    download(
      "notes.md",
      "data",
      downloads as unknown as typeof browser.downloads,
    ),
  ).rejects.toThrow("interrupted");
});
