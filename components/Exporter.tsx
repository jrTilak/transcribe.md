import { useEffect, useRef, useState } from "react";
import { fields, type Job, type Options } from "../lib/export";
import { sources, type Entry, type Source } from "../lib/source";
import { youtube, type Video } from "../lib/youtube";
import { ExportOptions } from "./ExportOptions";
import { TrackPicker } from "./TrackPicker";

import { browserPlaylist } from "../lib/browser-transcript";

const client = youtube();
type Loaded = {
  source: Source;
  title: string;
  entries: Entry[];
  warning?: string;
};
export function Exporter() {
  const [url, setUrl] = useState(""),
    [loaded, setLoaded] = useState<Loaded>();
  const [selected, select] = useState<number[]>([]),
    [details, setDetails] = useState<Record<string, Video>>({});
  const [expanded, expand] = useState<string>(),
    [choices, choose] = useState<Job["choices"]>({});
  const [options, configure] = useState<Options>({
    format: "md",
    layout: "combined",
    fields: [...fields],
  });
  const [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const revision = useRef(0);
  function reset() {
    revision.current++;
    setLoaded(undefined);
    setDetails({});
    choose({});
    expand(undefined);
    setError("");
    setBusy("");
  }
  async function load(source?: Source) {
    reset();
    const token = revision.current;
    if (!source) {
      setError("Enter a YouTube video or playlist URL.");
      return;
    }
    setBusy("Loading " + source.kind + "…");
    try {
      const result =
        source.kind === "video"
          ? await client.video(source.id)
          : await client.playlist(source.id, browserPlaylist);
      if (token !== revision.current) return;

      const entries = "entries" in result ? result.entries : [result];
      if ("tracks" in result) {
        setDetails({ [result.id]: result });
        expand(result.id);
      }
      setLoaded({
        source,
        title: result.title,
        entries,
        warning: "warning" in result ? result.warning : undefined,
      });
      select(entries.map((_, i) => i));
    } catch (e) {
      if (token === revision.current) setError(String(e));
    } finally {
      if (token === revision.current) setBusy("");
    }
  }
  useEffect(() => {
    const token = revision.current;
    async function detect() {
      const explicit = new URLSearchParams(location.search).get("source");
      const input =
        explicit ||
        (await browser.tabs.query({ active: true, currentWindow: true }))[0]
          ?.url ||
        "";
      const source = sources(input)[0];
      if (token === revision.current && source) {
        setUrl(input);
        await load(source);
      }
    }
    void detect().catch(() => {});
  }, []);
  async function tracks(id: string) {
    if (expanded === id) {
      expand(undefined);
      return;
    }
    expand(id);
    if (details[id]) return;
    const token = revision.current;
    setBusy("Loading tracks…");
    setError("");
    try {
      const v = await client.video(id);
      if (revision.current === token)
        setDetails((old) => ({ ...old, [id]: v }));
    } catch (e) {
      if (revision.current === token) setError(String(e));
    } finally {
      if (revision.current === token) setBusy("");
    }
  }
  async function start() {
    if (!loaded) return;
    const key = "export-" + crypto.randomUUID();
    const job: Job = {
      title: loaded.title,
      entries: loaded.entries.filter((_, i) => selected.includes(i)),
      choices,
      options,
    };
    setBusy("Opening export…");
    setError("");
    try {
      await browser.storage.local.set({ [key]: job });
      await browser.tabs.create({
        url: browser.runtime.getURL("/popup.html") + "?job=" + key,
      });
    } catch (e) {
      await browser.storage.local.remove(key);
      setError(String(e));
    } finally {
      setBusy("");
    }
  }
  const candidates = sources(url),
    playlist = loaded?.source.kind === "playlist";
  const showTracks = options.fields.includes("transcript");
  return (
    <>
      <section>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void load(candidates[0]);
          }}
        >
          <label htmlFor="url">YouTube video or playlist</label>
          <div className="row">
            <input
              id="url"
              type="text"
              placeholder="Paste a YouTube link"
              value={url}
              onChange={(e) => {
                reset();
                setUrl(e.target.value);
              }}
            />
            <button disabled={!!busy}>Load</button>
          </div>
          {candidates.length > 1 && (
            <button
              type="button"
              disabled={!!busy}
              onClick={() => void load(candidates[1])}
            >
              Load full playlist
            </button>
          )}
        </form>
      </section>
      {loaded && (
        <>
          <section>
            <h2>{loaded.title}</h2>
            {playlist && (
              <>
                <div className="row">
                  <small>
                    {loaded.warning
                      ? selected.length + " loaded videos selected"
                      : selected.length +
                        " of " +
                        loaded.entries.length +
                        " selected"}
                  </small>
                  <button
                    onClick={() =>
                      select(
                        selected.length === loaded.entries.length
                          ? []
                          : loaded.entries.map((_, i) => i),
                      )
                    }
                  >
                    {selected.length === loaded.entries.length
                      ? "Clear all"
                      : "Select all"}
                  </button>
                </div>
                {loaded.warning && <p role="alert">{loaded.warning}</p>}
                <div className="videos">
                  {loaded.entries.map((v, i) => (
                    <article key={i}>
                      <div className="row">
                        <label>
                          <input
                            type="checkbox"
                            checked={selected.includes(i)}
                            onChange={() =>
                              select(
                                selected.includes(i)
                                  ? selected.filter((n) => n !== i)
                                  : [...selected, i],
                              )
                            }
                          />
                          {v.title}
                        </label>
                        {showTracks && (
                          <button
                            disabled={!!busy}
                            onClick={() => void tracks(v.id)}
                          >
                            Tracks
                          </button>
                        )}
                      </div>
                      {showTracks &&
                        expanded === v.id &&
                        details[v.id] &&
                        picker(details[v.id])}
                    </article>
                  ))}
                </div>
              </>
            )}
            {!playlist && showTracks && picker(details[loaded.source.id])}
          </section>
          <ExportOptions
            options={options}
            change={configure}
            playlist={playlist}
          />
          <button
            className="primary"
            disabled={!!busy || !selected.length || !options.fields.length}
            onClick={() => void start()}
          >
            Download export
          </button>
        </>
      )}
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
    </>
  );
  function picker(v?: Video) {
    if (!v) return null;
    return (
      <TrackPicker
        video={v}
        keys={choices[v.id]}
        change={(keys) =>
          choose((old) => {
            const next = { ...old };
            if (keys) next[v.id] = keys;
            else delete next[v.id];
            return next;
          })
        }
      />
    );
  }
}
