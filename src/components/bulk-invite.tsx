import { useRef, useState } from "react";
import {
  MAX_RECIPIENTS,
  recipients,
} from "@/features/prospects/recipients.mjs";
import type { Prospect } from "./prospects";
type Reply = { status: number; message: string; rows: Prospect[] };
type Skipped = { email: string; reason: string };
const reasons: Record<string, string> = {
  sent: "already invited",
  registered: "already a member",
  onboarded: "already a member",
  sending: "an earlier invitation needs checking",
  review: "an earlier invitation needs checking",
};
export function BulkInvite({
  mail,
  busy,
  setBusy,
  post,
}: {
  mail: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  post: (body: unknown) => Promise<Reply>;
}) {
  const [text, setText] = useState(""),
    [industry, setIndustry] = useState(""),
    [kind, setKind] = useState("Employer"),
    [approved, setApproved] = useState(false),
    [progress, setProgress] = useState(""),
    [skipped, setSkipped] = useState<Skipped[]>([]),
    stop = useRef(false);
  const { people, invalid, repeated } = recipients(text);
  const tooMany = people.length > MAX_RECIPIENTS;
  async function submit(send: boolean) {
    if (
      send &&
      !window.confirm(
        `Send a Netcozy Connect signup invitation to ${people.length} ${people.length === 1 ? "person" : "people"}? Each person gets a separate email. Confirm that everyone asked for it.`,
      )
    )
      return;
    stop.current = false;
    setBusy(true);
    setSkipped([]);
    setProgress("Saving contacts…");
    const left: Skipped[] = [];
    let sent = 0,
      // Addresses that can still be sent; they stay in the box.
      waiting: typeof people = people;
    try {
      const saved = await post({
        action: "add-many",
        contacts: people.map((p) => ({ ...p, industry, kind, approved })),
      });
      if (saved.status !== 200) {
        setProgress(saved.message);
        return;
      }
      const known = new Map(saved.rows.map((row) => [row.email, row]));
      const ready: { person: (typeof people)[number]; id: string }[] = [];
      for (const person of people) {
        const row = known.get(person.email);
        if (row?.status === "ready" && row.source === "Manual")
          ready.push({ person, id: row.id });
        else
          left.push({
            email: person.email,
            reason: !row
              ? "not saved: already a member, added by a colleague, or the contact limit is reached"
              : (reasons[row.status] ?? "managed in Airtable"),
          });
      }
      waiting = ready.map((r) => r.person);
      if (!send) {
        waiting = [];
        setProgress(
          `${ready.length} contacts are saved and ready to invite. No email sent.`,
        );
        return;
      }
      let ended = "";
      for (const { person, id } of ready) {
        if (stop.current) {
          ended = "Stopped.";
          break;
        }
        setProgress(`Sending ${sent + 1} of ${ready.length}…`);
        // Taken off first: if the reply is lost, the email may have been sent.
        waiting = waiting.slice(1);
        const reply = await post({ action: "invite", id }).catch(() => null);
        if (reply?.status === 200) {
          sent++;
          continue;
        }
        if (reply?.status === 429) waiting = [person, ...waiting];
        else
          left.push({
            email: person.email,
            reason: reply?.message ?? "no reply; check its status below",
          });
        // One person who is no longer eligible does not hold up the others.
        if (reply?.status === 409) continue;
        ended = reply?.message ?? "Connection interrupted.";
        break;
      }
      setProgress(
        [
          `${sent} of ${people.length} invitations sent.`,
          ended,
          waiting.length
            ? `${waiting.length} not sent yet. They are saved and stay in the box, so you can send them later.`
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch {
      setProgress("Connection interrupted. No invitations were sent.");
    } finally {
      setText(waiting.map((p) => `"${p.name}" <${p.email}>`).join(", "));
      setSkipped(left);
      setApproved(false);
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>Invite many people</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const button = (e.nativeEvent as SubmitEvent)
            .submitter as HTMLButtonElement | null;
          void submit(button?.value === "send");
        }}
      >
        <fieldset className="prospect-fields" disabled={busy}>
          <label>
            Email addresses
            <textarea
              required
              rows={5}
              value={text}
              placeholder="anna@example.com, ben@example.com, Carla Diaz <carla@example.com>"
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <p className="fine" aria-live="polite">
            Separate addresses with commas, up to {MAX_RECIPIENTS} at a time.
            Each person gets a separate email and cannot see the others.{" "}
            {text.trim() && (
              <strong>
                {people.length} valid
                {repeated > 0 && `, ${repeated} repeated`}
              </strong>
            )}
          </p>
          {invalid.length > 0 && (
            <p className="notice error" role="alert">
              Correct or remove: {invalid.slice(0, 10).join(", ")}
              {invalid.length > 10 && ` and ${invalid.length - 10} more`}
            </p>
          )}
          {tooMany && (
            <p className="notice error" role="alert">
              Remove {people.length - MAX_RECIPIENTS} addresses. The limit is{" "}
              {MAX_RECIPIENTS} at a time.
            </p>
          )}
          <div className="prospect-inputs">
            <label>
              Industry for everyone
              <input
                required
                maxLength={200}
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
              />
            </label>
            <label>
              Role for everyone
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option>Employer</option>
                <option>Recruiter</option>
                <option>Job seeker</option>
              </select>
            </label>
          </div>
          <label className="check">
            <input
              type="checkbox"
              required
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />{" "}
            Everyone listed requested a Netcozy Connect invitation.
          </label>
          <button
            className="button"
            value="send"
            disabled={!mail || !people.length || !!invalid.length || tooMany}
          >
            Send invitations
          </button>{" "}
          <button
            className="button secondary"
            value="save"
            disabled={!people.length || !!invalid.length || tooMany}
          >
            Save without sending
          </button>
        </fieldset>
      </form>
      {busy && progress.startsWith("Sending") && (
        <button
          type="button"
          className="button secondary"
          onClick={() => {
            stop.current = true;
          }}
        >
          Stop sending
        </button>
      )}
      <p role="status">{progress}</p>
      {skipped.length > 0 && (
        <ul aria-label="Addresses not invited">
          {skipped.map((s) => (
            <li key={s.email}>
              {s.email}: {s.reason}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
