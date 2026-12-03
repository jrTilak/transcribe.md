import { fields, type Options } from "../lib/export";
export function ExportOptions({
  options,
  change,
  playlist,
}: {
  options: Options;
  change: (options: Options) => void;
  playlist: boolean;
}) {
  return (
    <section>
      <h2>File settings</h2>
      <div className="row">
        <label>
          Format
          <select
            value={options.format}
            onChange={(e) =>
              change({
                ...options,
                format: e.target.value as Options["format"],
              })
            }
          >
            <option value="md">Markdown (.md)</option>
            <option value="txt">Plain text (.txt)</option>
          </select>
        </label>
        {playlist && (
          <label>
            Files
            <select
              value={options.layout}
              onChange={(e) =>
                change({
                  ...options,
                  layout: e.target.value as Options["layout"],
                })
              }
            >
              <option value="combined">One combined file</option>
              <option value="separate">One per video</option>
            </select>
          </label>
        )}
      </div>
      <fieldset>
        <legend>Include in export</legend>
        <div className="fields">
          {fields.map((field) => (
            <label key={field}>
              <input
                type="checkbox"
                checked={options.fields.includes(field)}
                onChange={() =>
                  change({
                    ...options,
                    fields: options.fields.includes(field)
                      ? options.fields.filter((f) => f !== field)
                      : [...options.fields, field],
                  })
                }
              />
              {field}
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}
