export async function download(
  filename: string,
  text: string,
  downloads = browser.downloads,
) {
  const url = URL.createObjectURL(
    new Blob([text], {
      type: filename.endsWith(".md")
        ? "text/markdown;charset=utf-8"
        : "text/plain;charset=utf-8",
    }),
  );
  try {
    const id = await downloads.download({
      url,
      filename,
      conflictAction: "uniquify",
    });
    await new Promise<void>((resolve, reject) => {
      const finish = (state?: string) => {
        if (state !== "complete" && state !== "interrupted") return;
        downloads.onChanged.removeListener(listener);
        if (state === "complete") resolve();
        else reject(Error("Download interrupted."));
      };
      const listener = (delta: {
        id: number;
        state?: { current?: string };
      }) => {
        if (delta.id === id) finish(delta.state?.current);
      };
      downloads.onChanged.addListener(listener);
      void downloads
        .search({ id })
        .then((items) => finish(items[0]?.state))
        .catch((error) => {
          downloads.onChanged.removeListener(listener);
          reject(error);
        });
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
