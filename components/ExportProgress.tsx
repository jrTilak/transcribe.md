import { useEffect, useState } from "react";
import { runExport, type Job } from "../lib/export";
import { youtube } from "../lib/youtube";

import { browserTranscript } from "../lib/browser-transcript";
import { download } from "../lib/download";

export function ExportProgress({ id }: { id: string }) {
  const [status, setStatus] = useState("Opening export…"),
    [issues, setIssues] = useState<string[]>([]);
  useEffect(() => {
    async function start() {
      const job = (await browser.storage.local.get(id))[id] as Job | undefined;
      if (!job)
        throw Error(
          "This export session has ended. Start a new export from the toolbar.",
        );
      await browser.storage.local.remove(id);
      const result = await runExport(
        job,
        youtube(),
        download,
        (i, title) =>
          setStatus(
            title
              ? "Processing " +
                  (i + 1) +
                  " of " +
                  job.entries.length +
                  " · " +
                  title
              : "Finishing…",
          ),
        browserTranscript,
      );
      setStatus(
        result.files +
          (result.files === 1 ? " file downloaded" : " files downloaded"),
      );
      setIssues(result.issues);
    }
    void start().catch((e) => setStatus(String(e)));
  }, [id]);
  return (
    <section>
      <h2>Export progress</h2>
      <p role="status">{status}</p>
      {issues.length > 0 && (
        <>
          <h3>Export notices</h3>
          <ul>
            {issues.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
