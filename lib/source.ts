export type Source = { kind: "video" | "playlist"; id: string };
export type Entry = { id: string; title: string };
export const origin = "https://www.youtube.com";
export const videoUrl = (id: string) => origin + "/watch?v=" + id;

export function sources(input: string): Source[] {
  let url: URL;
  try {
    url = new URL(
      /^https?:\/\//i.test(input.trim())
        ? input.trim()
        : "https://" + input.trim(),
    );
  } catch {
    return [];
  }
  const short = url.hostname === "youtu.be";
  if (
    !short &&
    ![
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
    ].includes(url.hostname)
  )
    return [];
  const part = url.pathname.split("/");
  const id = short
    ? part[1]
    : url.pathname === "/watch"
      ? url.searchParams.get("v")
      : ["shorts", "embed", "live"].includes(part[1] ?? "")
        ? part[2]
        : null;
  const list = url.searchParams.get("list");
  const result: Source[] = [];
  if (id && /^[\w-]{11}$/.test(id)) result.push({ kind: "video", id });
  if (
    list &&
    /^[\w-]+$/.test(list) &&
    (result.length || url.pathname === "/playlist")
  )
    result.push({ kind: "playlist", id: list });
  return result;
}
