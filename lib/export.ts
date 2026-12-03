import { YouTubeCooldown } from "./youtube-request";
import { videoUrl, type Entry } from "./source";
import { preferred, type Track, type Video, type youtube } from "./youtube";

export const fields = ["title", "description", "link", "transcript"] as const;
export type Field = (typeof fields)[number];
export type Options = {
  format: "md" | "txt";
  layout: "combined" | "separate";
  fields: Field[];
};
export type Job = {
  title: string;
  entries: Entry[];
  choices: Record<string, string[]>;
  options: Options;
};
type Section = { track: Track; text: string };

export function render(video: Video, captions: Section[], options: Options) {
  const md = options.format === "md",
    has = (f: Field) => options.fields.includes(f);
  const parts = [
    has("title") && (md ? "# " : "") + video.title,
    has("link") && videoUrl(video.id),
    has("description") &&
      video.description &&
      (md ? "## Description" : "Description") + "\n\n" + video.description,
  ];
  if (has("transcript"))
    for (const { track, text } of captions) {
      const automatic =
        track.auto && !/auto.generated/i.test(track.name)
          ? " (auto-generated)"
          : "";
      parts.push(
        (md ? "## " : "") +
          "Transcript — " +
          track.name +
          automatic +
          "\n\n" +
          text,
      );
    }
  return parts.filter(Boolean).join("\n\n");
}

export function filename(title: string, ext: string) {
  let name = Array.from(
    title
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  )
    .slice(0, 72)
    .join("")
    .replace(/^[. ]+|[. ]+$/g, "");
  while (new TextEncoder().encode(name).length > 220)
    name = Array.from(name).slice(0, -1).join("");
  if (/^(con|prn|aux|nul|(?:com|lpt)[1-9])(?:\.|$)/i.test(name))
    name = "_" + name;
  return (name || "YouTube export") + "." + ext;
}

export async function runExport(
  job: Job,
  client: ReturnType<typeof youtube>,
  save: (name: string, text: string) => Promise<void>,
  progress: (done: number, title: string) => void,
  pageTranscript?: (id: string) => Promise<string>,
) {
  const { options, entries } = job;
  if (!options.fields.length || !entries.length)
    throw Error("Select a video and at least one field.");
  const issues: string[] = [],
    combined: string[] = [];
  let files = 0;
  async function write(title: string, text: string) {
    await save(filename(title, options.format), text + "\n");
    files++;
  }
  for (const [index, entry] of entries.entries()) {
    progress(index, entry.title);
    try {
      const video = await client.video(
        entry.id,
        options.fields.includes("transcript"),
      );
      const captions: Section[] = [];
      if (options.fields.includes("transcript")) {
        const noticeStart = issues.length;
        const keys =
          job.choices[entry.id] ??
          [preferred(video.tracks)?.key].filter((key): key is string => !!key);
        if (!keys.length)
          issues.push(
            entry.title +
              " — " +
              (video.captionIssue || "No available captions."),
          );
        for (const key of keys) {
          const track = video.tracks.find((t) => t.key === key);
          try {
            if (!track) throw Error("Track unavailable.");
            captions.push({
              track,
              text: await client.transcript(video, track),
            });
          } catch (error) {
            if (error instanceof YouTubeCooldown) throw error;
            issues.push(
              entry.title +
                " · " +
                (track?.name || key) +
                " — " +
                String(error),
            );
          }
        }
        if (!captions.length && !job.choices[entry.id] && pageTranscript) {
          try {
            const text = await pageTranscript(entry.id);
            captions.push({
              track: {
                key: "page",
                name: "YouTube page transcript",
                language: "",
                auto: false,
              },
              text,
            });
            issues.splice(noticeStart);
          } catch (error) {
            if (error instanceof YouTubeCooldown) throw error;
            issues.push(entry.title + " — " + String(error));
          }
        }
      }
      const text = render(video, captions, options);
      if (!text) continue;
      if (options.layout === "combined") combined.push(text);
      else
        await write(
          (entries.length > 1
            ? String(index + 1).padStart(3, "0") + " - "
            : "") + video.title,
          text,
        );
    } catch (error) {
      if (error instanceof YouTubeCooldown) {
        issues.push(
          "YouTube requested a cooldown. Export stopped at video " +
            (index + 1) +
            " of " +
            entries.length +
            " (" +
            entry.title +
            "). Retry the remaining videos later.",
        );
        break;
      }
      issues.push(entry.title + " — " + String(error));
    }
  }
  if (combined.length) {
    try {
      await write(
        job.title,
        combined.join(
          options.format === "md" ? "\n\n---\n\n" : "\n\n────────\n\n",
        ),
      );
    } catch (error) {
      issues.push(String(error));
    }
  }
  progress(entries.length, "");
  return { files, issues };
}
