/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { sources, videoUrl } from "../lib/source";
import {
  embedded,
  preferred,
  youtube,
  type Track,
  type Video,
} from "../lib/youtube";
import { fields, filename, render, runExport, type Job } from "../lib/export";

const id = "jNQXAC9IVRw",
  base = "https://www.youtube.com";
const track = (key: string, language: string, auto = false): Track => ({
  key,
  language,
  name: language,
  auto,
});
const english = track("en", "en-US"),
  french = track("fr", "fr"),
  auto = track("en-asr", "en", true);
const video: Video = {
  id,
  title: "Résumé",
  description: "Notes",
  tracks: [french, auto, english],
};
const other = { ...video, id: "12345678901", title: "Second" };
const options: Job["options"] = {
  fields: [...fields],
  layout: "combined",
  format: "md",
};
const job: Job = {
  title: "Playlist",
  entries: [video, other],
  choices: {},
  options,
};
const client = {
  ...youtube(),
  video: async (id: string) => (id === video.id ? video : other),
  transcript: async (_v: Video, t: Track) => "Words " + t.key,
};
function mock(fn: (url: URL, body: any) => unknown) {
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const value = fn(
      new URL(String(input)),
      init?.body && JSON.parse(String(init.body)),
    );
    return new Response(
      typeof value === "string" ? value : JSON.stringify(value),
    );
  };
  return youtube(fetcher as typeof fetch, async () => {});
}
const page = (data: unknown, player = {}) =>
  "var ytInitialData = " +
  JSON.stringify(data) +
  ";var ytInitialPlayerResponse = " +
  JSON.stringify(player) +
  ';ytcfg.set({"INNERTUBE_CONTEXT":{"client":{"clientVersion":"1"}}});';
const entry = (id: string) => ({
  playlistVideoRenderer: { videoId: id, title: { runs: [{ text: id }] } },
});
const continuation = {
  continuationItemRenderer: {
    continuationEndpoint: { continuationCommand: { token: "more" } },
  },
};

describe("source and playlist discovery", () => {
  test("watch, short links, Shorts and playlist context", () => {
    for (const input of [
      videoUrl(id),
      "youtu.be/" + id,
      base + "/shorts/" + id,
      base + "/live/" + id,
    ])
      expect(sources(input)).toEqual([{ kind: "video", id }]);
    expect(sources(videoUrl(id) + "&list=PLabc")).toEqual([
      { kind: "video", id },
      { kind: "playlist", id: "PLabc" },
    ]);
    expect(sources(base + "/playlist?list=PLabc")).toEqual([
      { kind: "playlist", id: "PLabc" },
    ]);
    for (const invalid of [
      "",
      "https://youtube.com.evil.test/watch?v=" + id,
      base + "/watch?v=x",
      base + "/feed",
    ])
      expect(sources(invalid)).toEqual([]);
  });
  test("embedded JSON handles quoted braces and escaped quotes", () => {
    const v = { title: '} { " \\ café' };
    expect(embedded("x=" + JSON.stringify(v) + ";other", /x=/)).toEqual(v);
    expect(embedded("no data", /x=/)).toBeUndefined();
  });
  test("reads subsequent pages in order, ignoring unrelated suggested videos", async () => {
    const service = mock((url, body) => {
      if (url.pathname === "/playlist")
        return page({
          unrelated: entry("noise"),
          playlistMetadataRenderer: { title: "My list" },
          playlistVideoListRenderer: { contents: [entry(id), continuation] },
        });
      expect(body.continuation).toBe("more");
      return {
        onResponseReceivedActions: [
          {
            appendContinuationItemsAction: {
              continuationItems: [entry(other.id)],
            },
          },
        ],
      };
    });
    expect(await service.playlist("PL")).toEqual({
      title: "My list",
      entries: [
        { id, title: id },
        { id: other.id, title: other.id },
      ],
    });
  });
  test("repeated and missing continuation responses fail explicitly", async () => {
    for (const more of [
      { appendContinuationItemsAction: { continuationItems: [continuation] } },
      {},
    ]) {
      const service = mock((url) =>
        url.pathname === "/playlist"
          ? page({ playlistVideoListRenderer: { contents: [continuation] } })
          : more,
      );
      await expect(service.playlist("PL")).rejects.toThrow();
    }
  });
});

describe("caption retrieval", () => {
  test("prefers English, then manual, and falls back per video", () => {
    expect(preferred(video.tracks)).toBe(english);
    expect(preferred([french, auto])).toBe(auto);
    expect(preferred([french])).toBe(french);
    expect(preferred([])).toBeUndefined();
  });
  test("discovers automatic captions and joins JSON3 segments", async () => {
    const service = mock((url) =>
      url.pathname === "/watch"
        ? page(
            {},
            {
              videoDetails: { title: "Hello", shortDescription: "World" },
              captions: {
                playerCaptionsTracklistRenderer: {
                  captionTracks: [
                    {
                      vssId: "a.en",
                      languageCode: "en",
                      kind: "asr",
                      name: { simpleText: "English" },
                      baseUrl: base + "/api/timedtext?v=" + id,
                    },
                  ],
                },
              },
            },
          )
        : {
            events: [
              {},
              { segs: [{ utf8: "One " }, { utf8: "two" }] },
              { segs: [{ utf8: "三" }] },
            ],
          },
    );
    const v = await service.video(id);
    expect(v.description).toBe("World");
    expect(v.tracks[0]?.auto).toBe(true);
    expect(await service.transcript(v, v.tracks[0]!)).toBe("One two\n三");
  });
  test("viewer transcript panel supports language choices", async () => {
    const service = mock((url, body) =>
      url.pathname === "/watch"
        ? page({
            videoPrimaryInfoRenderer: { title: { simpleText: "Hello" } },
            getTranscriptEndpoint: { params: "initial" },
          })
        : body.params === "initial"
          ? {
              sortFilterSubMenuRenderer: {
                subMenuItems: [
                  { title: "French", selected: true },
                  {
                    title: "German",
                    continuation: {
                      reloadContinuationData: { continuation: "de" },
                    },
                  },
                  {
                    title: "English",
                    serviceEndpoint: {
                      getTranscriptEndpoint: { params: "en" },
                    },
                  },
                ],
              },
            }
          : {
              transcriptSegmentRenderer: {
                snippet: {
                  runs: [{ text: body.params === "de" ? "Hallo!" : "Hello!" }],
                },
              },
            },
    );
    const v = await service.video(id);
    expect(v.tracks.length).toBe(3);
    expect(
      await service.transcript(
        v,
        v.tracks.find((t) => t.name === "German")!,
      ),
    ).toBe("Hallo!");
    expect(await service.transcript(v, preferred(v.tracks)!)).toBe("Hello!");
  });
  test("rejects unavailable video and untrusted caption URL", async () => {
    const service = mock(() =>
      page({}, { playabilityStatus: { reason: "Private video" } }),
    );
    await expect(service.video(id)).rejects.toThrow("Private");
    await expect(
      service.transcript(video, { ...english, url: "https://example.org" }),
    ).rejects.toThrow("Unexpected");
  });
});

describe("export workflow", () => {
  test("every field can be exported by itself in either format", () => {
    for (const format of ["md", "txt"] as const)
      for (const field of fields) {
        const s = render(video, [{ track: auto, text: "Captions!" }], {
          ...options,
          format,
          fields: [field],
        });
        for (const [f, value] of Object.entries({
          title: video.title,
          description: "Notes",
          link: videoUrl(id),
          transcript: "Captions!",
        }))
          expect(s.includes(value)).toBe(f === field);
        if (field === "title") expect(s.startsWith("# ")).toBe(format === "md");
        if (field === "transcript") expect(s).toContain("auto-generated");
      }
  });
  test("filesystem-safe Unicode names, reserved names and byte limit", () => {
    expect(filename(".. / :", "md")).toBe("YouTube export.md");
    expect(filename("CON", "txt")).toBe("_CON.txt");
    expect(filename("résumé/a", "md")).toBe("résumé a.md");
    expect(
      new TextEncoder().encode(filename("🌻".repeat(100), "md")).length,
    ).toBeLessThan(255);
  });
  test("combines in order and applies multiple tracks only to chosen video", async () => {
    const saved: string[] = [],
      counts: number[] = [];
    const result = await runExport(
      { ...job, choices: { [id]: ["fr", "en-asr"] } },
      client,
      async (name, text) => {
        saved.push(name, text);
      },
      (n) => counts.push(n),
    );
    expect(result).toEqual({ files: 1, issues: [] });
    expect(saved[0]).toBe("Playlist.md");
    expect(saved[1]).toMatch(
      /Résumé[\s\S]*Words fr[\s\S]*Words en-asr[\s\S]*Second[\s\S]*Words en/,
    );
    expect(counts).toEqual([0, 1, 2]);
  });
  test("separate files retain successes after a download failure", async () => {
    const names: string[] = [];
    const r = await runExport(
      { ...job, options: { ...options, format: "txt", layout: "separate" } },
      client,
      async (name) => {
        names.push(name);
        if (names.length === 1) throw Error("disk full");
      },
      () => {},
    );
    expect(names).toEqual(["001 - Résumé.txt", "002 - Second.txt"]);
    expect(r.files).toBe(1);
    expect(r.issues[0]).toContain("disk full");
  });
  test("missing captions preserve metadata and skip empty transcript-only files", async () => {
    const empty = { ...client, video: async () => ({ ...video, tracks: [] }) };
    for (const only of [true, false]) {
      const r = await runExport(
        {
          ...job,
          entries: [video],
          options: {
            ...options,
            fields: only ? ["transcript"] : ["title", "transcript"],
          },
        },
        empty,
        async () => {},
        () => {},
      );
      expect(r.files).toBe(only ? 0 : 1);
      expect(r.issues).toHaveLength(1);
    }
    const r = await runExport(
      { ...job, entries: [video], options: { ...options, fields: ["title"] } },
      empty,
      async () => {},
      () => {},
    );
    expect(r).toEqual({ files: 1, issues: [] });
  });
  test("continues after failed video, failed track and a stale track selection", async () => {
    const r = await runExport(
      { ...job, choices: { [other.id]: ["gone", "fr", "en"] } },
      {
        ...client,
        video: async (key) => {
          if (key === id) throw Error("Private video");
          return other;
        },
        transcript: async (_v, t) => {
          if (t.key === "fr") throw Error("Track failed");
          return "Success";
        },
      },
      async (_name, text) => {
        expect(text).toContain("Success");
      },
      () => {},
    );
    expect(r.files).toBe(1);
    expect(r.issues).toHaveLength(3);
  });
  test("empty selections are refused", async () => {
    for (const j of [
      { ...job, entries: [] },
      { ...job, options: { ...options, fields: [] } },
    ])
      await expect(
        runExport(
          j,
          client,
          async () => {},
          () => {},
        ),
      ).rejects.toThrow("Select");
  });
});

test("reads current YouTube playlist layout and stops at the advertised video count", async () => {
  const lockup = {
    lockupViewModel: {
      contentId: id,
      contentType: "LOCKUP_CONTENT_TYPE_VIDEO",
      metadata: {
        lockupMetadataViewModel: { title: { content: "First video" } },
      },
    },
  };
  const service = mock((url) => {
    expect(url.pathname).toBe("/playlist");
    return page({
      header: {
        playlistHeaderRenderer: {
          numVideosText: { runs: [{ text: "1 video" }] },
        },
      },
      contents: {
        sectionListRenderer: {
          targetId: "VLPL",
          contents: [
            { itemSectionRenderer: { contents: [lockup] } },
            continuation,
          ],
        },
      },
    });
  });
  expect((await service.playlist("PL")).entries).toEqual([
    { id, title: "First video" },
  ]);
});

test("metadata-only lookup skips caption service calls", async () => {
  const service = mock((url) => {
    expect(url.pathname).toBe("/watch");
    return page(
      { getTranscriptEndpoint: { params: "unused" } },
      { videoDetails: { title: "Metadata only" } },
    );
  });
  expect((await service.video(id, false)).title).toBe("Metadata only");
});

test("menu-less transcript panel is usable only for an unambiguous player track", async () => {
  const service = mock((url) =>
    url.pathname === "/api/timedtext"
      ? { events: [] }
      : {
          transcriptSegmentRenderer: { snippet: { simpleText: "Only track" } },
        },
  );
  const track = { ...english, url: base + "/api/timedtext" };
  const v = {
    ...video,
    tracks: [track],
    context: { client: { clientVersion: "1" } },
    panelParams: "panel",
  };
  expect(await service.transcript(v, track)).toBe("Only track");
  await expect(
    service.transcript({ ...v, tracks: [track, french] }, track),
  ).rejects.toThrow("Selected caption track");
});

test("uses the page transcript when automatic selection fails and preserves explicit track choices", async () => {
  for (const explicit of [true, false]) {
    let opened = 0;
    const output: string[] = [];
    const r = await runExport(
      {
        ...job,
        entries: [video],
        choices: explicit ? { [id]: [english.key] } : {},
      },
      {
        ...client,
        transcript: async () => {
          throw Error("Unavailable");
        },
      },
      async (_, s) => {
        output.push(s);
      },
      () => {},
      async () => {
        opened++;
        return "Visible captions";
      },
    );
    expect(opened).toBe(explicit ? 0 : 1);
    expect(r.issues.length).toBe(explicit ? 1 : 0);
    expect(output[0]?.includes("Visible captions")).toBe(!explicit);
  }
});

test("a forbidden continuation recovers the full ordered browser list or reports the partial list", async () => {
  const listed = [
    { id, title: id },
    { id: other.id, title: other.id },
  ];
  let calls = 0;
  const fetcher = async (input: RequestInfo | URL) =>
    String(input).includes("/playlist?")
      ? new Response(
          page({
            playlistHeaderRenderer: {
              numVideosText: { simpleText: "2 videos" },
            },
            playlistVideoListRenderer: { contents: [entry(id), continuation] },
          }),
        )
      : (++calls, new Response(null, { status: 403 }));
  const api = youtube(fetcher as typeof fetch, async () => {});
  const full = await api.playlist("PL", async (source, count) => {
    expect(source).toBe("PL");
    expect(count).toBe(2);
    return listed;
  });
  expect(full.entries).toEqual(listed);
  expect(full.warning).toBeUndefined();
  const partial = await api.playlist("PL", async () => listed.toReversed());
  expect(partial.entries).toEqual(listed.slice(0, 1));
  expect(partial.warning).toContain("1 of 2");
  expect(calls).toBe(2);
});

test("modern DSA playlist header recovers all 163 entries when pagination ends at 100", async () => {
  const rows = Array.from({ length: 163 }, (_, i) => ({
    id: String(i + 1).padStart(11, "0"),
    title: "Video " + (i + 1),
  }));
  const service = mock(() =>
    page({
      header: {
        pageHeaderRenderer: {
          content: {
            pageHeaderViewModel: {
              metadata: {
                contentMetadataViewModel: {
                  metadataRows: [
                    { metadataParts: [{ text: { content: "163 videos" } }] },
                  ],
                },
              },
            },
          },
        },
      },
      playlistVideoListRenderer: {
        contents: rows.slice(0, 100).map((row) => entry(row.id)),
      },
    }),
  );
  const recovered = await service.playlist("PL", async (_, expected) => {
    expect(expected).toBe(163);
    return rows;
  });
  expect(recovered.entries.map((e) => e.id)).toEqual(rows.map((e) => e.id));
  expect(recovered.warning).toBeUndefined();
  expect((await service.playlist("PL", async () => [])).warning).toContain(
    "100 of 163",
  );
});
