import {
  youtubeRequest,
  YouTubeHttpError,
  YouTubeCooldown,
  sleep,
} from "./youtube-request";
import { origin, videoUrl, type Entry } from "./source";

// YouTube embeds JSON inside script elements. Read the balanced object without executing page code.
export function embedded(html: string, marker: RegExp) {
  const match = marker.exec(html);
  if (!match) return undefined;
  const start = match.index + match[0].length;
  let depth = 0,
    quoted = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (quoted && c === "\\") {
      i++;
      continue;
    }
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === "{") depth++;
    if (c === "}" && --depth === 0) return JSON.parse(html.slice(start, i + 1));
  }
}

// Only this adapter depends on YouTube's unversioned renderer names.
type Node = Record<string, any>;
function* nodes(value: unknown, key: string): Generator<Node> {
  if (!value || typeof value !== "object") return;
  for (const [name, child] of Object.entries(value)) {
    if (name === key && child && typeof child === "object") yield child;
    else yield* nodes(child, key);
  }
}
const first = (value: unknown, key: string): Node | undefined =>
  nodes(value, key).next().value;
const label = (value?: Node) =>
  String(
    value?.simpleText ??
      value?.content ??
      value?.runs?.map((r: Node) => r.text).join("") ??
      "",
  );
export type Track = {
  key: string;
  language: string;
  name: string;
  auto: boolean;
  url?: string;
  params?: string;
};
export type Video = Entry & {
  description: string;
  tracks: Track[];
  context?: Node;
  panelParams?: string;
  captionIssue?: string;
};
export function preferred(tracks: Track[]) {
  const score = (t: Track) =>
    (/^en(?:-|$)/i.test(t.language) || /^English\b/i.test(t.name) ? 2 : 0) +
    Number(!t.auto);
  return tracks.reduce<Track | undefined>(
    (best, t) => (!best || score(t) > score(best) ? t : best),
    undefined,
  );
}

export function youtube(request: typeof fetch = fetch, wait = sleep) {
  const get = youtubeRequest(request, wait);
  async function page(url: string) {
    const html = await (await get(url + "&hl=en")).text();
    return {
      data: embedded(html, /(?:var\s+)?ytInitialData\s*=\s*/),
      player: embedded(html, /(?:var\s+)?ytInitialPlayerResponse\s*=\s*/),
      context: embedded(html, /"INNERTUBE_CONTEXT"\s*:\s*/),
    };
  }
  async function api(path: string, context: Node | undefined, fields: Node) {
    if (!context?.client)
      throw Error("YouTube did not supply a viewer context.");
    return (
      await get(origin + "/youtubei/v1/" + path + "?prettyPrint=false", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Youtube-Client-Name": "1",
          ...(context.client.visitorData
            ? { "X-Goog-Visitor-Id": context.client.visitorData }
            : {}),
          "X-Youtube-Client-Version": context.client.clientVersion,
        },
        body: JSON.stringify({ context, ...fields }),
      })
    ).json();
  }
  function panelTracks(panel: Node, initial: string): Track[] {
    const tracks: Track[] = [];
    for (const item of nodes(panel, "sortFilterSubMenuRenderer")) {
      for (const option of item.subMenuItems ?? []) {
        const params =
          first(option, "getTranscriptEndpoint")?.params ??
          option.continuation?.reloadContinuationData?.continuation ??
          (option.selected ? initial : undefined);
        if (params)
          tracks.push({
            key: String(option.title),
            name: String(option.title),
            language: "",
            auto: /auto.generated/i.test(option.title),
            params,
          });
      }
    }
    return tracks;
  }
  async function video(id: string, discoverCaptions = true): Promise<Video> {
    const { data, player, context } = await page(videoUrl(id));
    const details = player?.videoDetails;
    const title =
      details?.title || label(first(data, "videoPrimaryInfoRenderer")?.title);
    if (!title)
      throw Error(
        player?.playabilityStatus?.reason ||
          "Video unavailable. Check the link and your YouTube access.",
      );
    const tracks: Track[] = (
      player?.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
    ).map((t: Node) => ({
      key: t.vssId || t.languageCode,
      language: t.languageCode,
      name: label(t.name) || t.languageCode,
      auto: t.kind === "asr",
      url: t.baseUrl,
    }));
    const params = first(data, "getTranscriptEndpoint")?.params;
    const result: Video = {
      id,
      title,
      description:
        details?.shortDescription ??
        first(data, "attributedDescription")?.content ??
        "",
      tracks,
      context,
      panelParams: params,
    };
    if (discoverCaptions && !tracks.length && params) {
      try {
        const panel = await api("get_transcript", context, { params });
        result.tracks = panelTracks(panel, params);
        if (!result.tracks.length && segments(panel).length)
          result.tracks.push({
            key: "default",
            name: "Default",
            language: "",
            auto: false,
            params,
          });
      } catch (error) {
        if (error instanceof YouTubeCooldown) throw error;
        result.captionIssue = [
          player?.playabilityStatus?.reason,
          String(error),
          "Open the video in YouTube to check transcript access.",
        ]
          .filter(Boolean)
          .join(" ");
      }
    }
    return result;
  }
  function segments(panel: Node) {
    const lines = [...nodes(panel, "transcriptSegmentRenderer")].map((s) =>
      label(s.snippet),
    );
    return lines.length
      ? lines
      : [...nodes(panel, "transcriptSegmentViewModel")].map((s) =>
          typeof s.simpleText === "string"
            ? s.simpleText
            : label(s.simpleText ?? s.snippet),
        );
  }
  async function transcript(video: Video, track: Track) {
    let lines: string[] = [];
    if (track.url) {
      const url = new URL(track.url);
      if (url.origin !== origin || url.pathname !== "/api/timedtext")
        throw Error("Unexpected caption URL.");
      url.searchParams.set("fmt", "json3");
      try {
        const data = await (await get(url.href)).json();
        lines = (data.events ?? []).map((e: Node) =>
          (e.segs ?? []).map((s: Node) => s.utf8).join(""),
        );
      } catch (error) {
        if (error instanceof YouTubeCooldown || !video.panelParams) throw error;
      }
    }
    if (!lines.some((s) => s.trim()) && (track.params || video.panelParams)) {
      let panel = await api("get_transcript", video.context, {
        params: track.params || video.panelParams,
      });
      if (!track.params) {
        const menu = panelTracks(panel, video.panelParams!);
        const match = menu.find((t) => t.name === track.name);
        const onlyTrack =
          !menu.length &&
          video.tracks.length === 1 &&
          video.tracks[0]?.key === track.key;
        if (!match && !onlyTrack)
          throw Error("Selected caption track is unavailable.");
        if (match && match.params !== video.panelParams)
          panel = await api("get_transcript", video.context, {
            params: match.params,
          });
      }
      lines = segments(panel);
    }
    const text = lines
      .map((s) => s.trim())
      .filter(Boolean)
      .join("\n");
    if (!text) throw Error("YouTube returned empty captions.");
    return text;
  }
  async function playlist(
    id: string,
    readPage?: (id: string, expected?: number) => Promise<Entry[]>,
  ) {
    const { data, context } = await page(origin + "/playlist?list=" + id);
    const section = [...nodes(data?.contents, "sectionListRenderer")].find(
      (s) => s.targetId === "VL" + id,
    );
    const list = first(data, "playlistVideoListRenderer") || section;
    const header = data?.header ?? data;
    const metadata = first(
      first(header, "pageHeaderViewModel")?.metadata,
      "contentMetadataViewModel",
    );
    const countLabels = [
      label(first(header, "playlistHeaderRenderer")?.numVideosText),
      ...(metadata?.metadataRows ?? []).flatMap((row: Node) =>
        (row.metadataParts ?? []).map((part: Node) => label(part.text)),
      ),
    ];
    const countMatch = countLabels
      .map((text) => /^([\d,]+) videos?$/i.exec(text))
      .find(Boolean);
    const expected = countMatch
      ? Number(countMatch[1]!.replaceAll(",", ""))
      : undefined;
    if (!list)
      throw Error("Playlist unavailable. Check its visibility and URL.");
    let items: Node[] = list.contents ?? [];
    const entries: Entry[] = [],
      seen = new Set<string>();
    let incomplete = false;
    let canReadPage = true;
    while (true) {
      const rows: Node[] = items.flatMap(
        (item) => item.itemSectionRenderer?.contents ?? [item],
      );
      for (const item of rows) {
        const lockup = item.lockupViewModel;
        if (lockup?.contentType === "LOCKUP_CONTENT_TYPE_VIDEO") {
          entries.push({
            id: lockup.contentId,
            title:
              label(first(lockup.metadata, "lockupMetadataViewModel")?.title) ||
              lockup.contentId,
          });
        }
        const v = item.playlistVideoRenderer;
        if (v?.videoId)
          entries.push({ id: v.videoId, title: label(v.title) || v.videoId });
      }
      if (expected && entries.length >= expected) break;
      const continuation = [...rows, ...items].find(
        (i) => i.continuationItemRenderer || i.continuationItemViewModel,
      );
      const next = [...nodes(continuation, "continuationCommand")]
        .map((c) => c.token ?? c.innertubeCommand?.continuationCommand?.token)
        .find(Boolean);
      if (!next) {
        incomplete = expected !== undefined && entries.length < expected;
        break;
      }
      try {
        if (seen.has(next))
          throw Error("YouTube repeated a playlist page. Please retry.");
        seen.add(next);
        const more = await api("browse", context, { continuation: next });
        items = first(more, "appendContinuationItemsAction")?.continuationItems;
        if (!Array.isArray(items))
          throw Error("Could not read the next playlist page.");
      } catch (error) {
        if (
          !entries.length ||
          (!readPage && !(error instanceof YouTubeHttpError))
        )
          throw error;
        incomplete = true;
        canReadPage = !(error instanceof YouTubeCooldown);
        break;
      }
    }
    if (incomplete && canReadPage && readPage) {
      const rendered = await readPage(id, expected).catch(() => []);
      if (
        rendered.length > entries.length &&
        entries.every((e, i) => e.id === rendered[i]?.id)
      )
        entries.push(...rendered.slice(entries.length));
    }
    const warning =
      incomplete && (!expected || entries.length < expected)
        ? "Loaded " +
          entries.length +
          (expected ? " of " + expected : "") +
          " videos. You can export the loaded videos or reload the playlist to try again."
        : undefined;
    if (!entries.length) throw Error("Playlist has no available videos.");
    return {
      ...(warning ? { warning } : {}),
      title:
        first(data, "playlistMetadataRenderer")?.title || "YouTube playlist",
      entries,
    };
  }
  return { video, playlist, transcript };
}
