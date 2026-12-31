"use client";
import {
  jobFieldTypes,
  MAX_JOB_FIELDS,
  type JobField,
  type JobFieldType,
} from "@/features/jobs/domain";
// `options` is kept as typed text until the job is saved.
export type DraftField = Omit<JobField, "options"> & { options: string };
export const draftFields = (fields: JobField[] = []): DraftField[] =>
  fields.map((f) => ({ ...f, options: f.options.join("\n") }));
export const savedFields = (fields: DraftField[]): JobField[] =>
  fields.map((f) => ({
    ...f,
    options:
      f.type === "CHOICE"
        ? [
            ...new Set(
              f.options
                .split("\n")
                .map((o) => o.trim())
                .filter(Boolean),
            ),
          ]
        : [],
  }));
export function JobFieldsEditor({
  fields,
  setFields,
}: {
  fields: DraftField[];
  setFields: (fields: DraftField[]) => void;
}) {
  const change = (id: string, part: Partial<DraftField>) =>
    setFields(fields.map((f) => (f.id === id ? { ...f, ...part } : f)));
  const move = (from: number, to: number) => {
    const next = [...fields];
    next.splice(to, 0, ...next.splice(from, 1));
    setFields(next);
  };
  return (
    <section className="job-fields" aria-label="Application form">
      <h3>Application form</h3>
      <p className="fine">
        Every applicant must give their full name, email, telephone, LinkedIn
        profile, social profile, CV and one additional document (2 MB per file).
        Add your own fields below if you need more.
      </p>
      {fields.map((f, i) => (
        <fieldset className="job-field" key={f.id}>
          <legend>Custom field {i + 1}</legend>
          <div className="form-grid">
            <label>
              Field name or question
              <input
                required
                minLength={2}
                maxLength={120}
                value={f.label}
                onChange={(e) => change(f.id, { label: e.target.value })}
              />
            </label>
            <label>
              Answer type
              <select
                aria-label="Answer type"
                value={f.type}
                onChange={(e) =>
                  change(f.id, { type: e.target.value as JobFieldType })
                }
              >
                {Object.entries(jobFieldTypes).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {f.type === "CHOICE" && (
            <label>
              Options, one per line (2 to 20)
              <textarea
                required
                maxLength={1700}
                value={f.options}
                onChange={(e) => change(f.id, { options: e.target.value })}
              />
            </label>
          )}
          <label className="checkbox">
            <input
              type="checkbox"
              checked={f.required}
              onChange={(e) => change(f.id, { required: e.target.checked })}
            />
            Mandatory
          </label>
          <div className="row">
            <button
              type="button"
              className="text-button"
              disabled={i === 0}
              onClick={() => move(i, i - 1)}
            >
              Move up
            </button>
            <button
              type="button"
              className="text-button"
              disabled={i === fields.length - 1}
              onClick={() => move(i, i + 1)}
            >
              Move down
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => setFields(fields.filter((x) => x.id !== f.id))}
            >
              Remove field
            </button>
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        className="button secondary"
        disabled={fields.length >= MAX_JOB_FIELDS}
        onClick={() =>
          setFields([
            ...fields,
            {
              id: crypto.randomUUID(),
              label: "",
              type: "TEXT",
              required: false,
              options: "",
            },
          ])
        }
      >
        Add custom field
      </button>
    </section>
  );
}
export function JobFieldList({ fields }: { fields?: JobField[] }) {
  if (!fields) return null;
  return (
    <div>
      <strong>Custom application fields</strong>
      {fields.length ? (
        <ul>
          {fields.map((f) => (
            <li key={f.id}>
              {f.label} ({jobFieldTypes[f.type].toLowerCase()}
              {f.required ? ", mandatory" : ""})
              {f.options.length ? ": " + f.options.join(", ") : ""}
            </li>
          ))}
        </ul>
      ) : (
        <p className="fine">None. Only the standard fields are asked.</p>
      )}
    </div>
  );
}
