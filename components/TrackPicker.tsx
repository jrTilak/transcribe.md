import { preferred, type Video } from "../lib/youtube";
export function TrackPicker({
  video,
  keys,
  change,
}: {
  video: Video;
  keys?: string[];
  change: (keys?: string[]) => void;
}) {
  if (!video.tracks.length)
    return (
      <p role="status">
        {video.captionIssue ||
          "No accessible captions. Metadata can still be exported."}
      </p>
    );
  const selected = keys || [preferred(video.tracks)!.key];
  return (
    <fieldset>
      <legend>Caption tracks</legend>
      {video.tracks.map((track) => (
        <label key={track.key}>
          <input
            type="checkbox"
            checked={selected.includes(track.key)}
            onChange={() => {
              const next = selected.includes(track.key)
                ? selected.filter((k) => k !== track.key)
                : [...selected, track.key];
              change(next.length ? next : undefined);
            }}
          />
          {track.name}
          {track.auto &&
            !/auto.generated/i.test(track.name) &&
            " (auto-generated)"}
        </label>
      ))}
    </fieldset>
  );
}
