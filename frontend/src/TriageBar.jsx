const PRIORITIES = ["low", "normal", "high", "urgent"];
const STATUSES = ["needs_review", "changes_requested", "approved", "closed"];

export default function TriageBar({ room, users = [], gate, currentUser, onUpdateTriage,
  onControlAction, followDriver, onToggleFollow }) {
  if (!room) return null;
  const isDriver = room.driver_id === currentUser?.id;
  const action = room.driver_id == null ? "claim" : isDriver ? "release" : "takeover";
  const driver = users.find((u) => u.id === room.driver_id);
  const name = (u) => u.name || u.username || u.email || `User ${u.id}`;

  return (
    <header style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", padding: 8 }}>
      <strong>{room.kind} #{room.external_number}</strong>
      <span style={{ flex: "1 1 200px" }}>{room.title}</span>
      <code>{room.head_sha?.slice(0, 7)}</code>

      <select aria-label="Priority" value={room.priority || "normal"}
        onChange={(e) => onUpdateTriage({ priority: e.target.value })}>
        {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
      </select>
      <select aria-label="Assignee" value={room.assignee_id ?? ""}
        onChange={(e) => onUpdateTriage({ assignee_id: e.target.value ? Number(e.target.value) : null })}>
        <option value="">Unassigned</option>
        {users.map((u) => <option key={u.id} value={u.id}>{name(u)}</option>)}
      </select>
      <select aria-label="Status" value={room.status}
        onChange={(e) => onUpdateTriage({ status: e.target.value })}>
        {STATUSES.map((s) => (
          <option key={s} value={s} disabled={s === "approved" && !gate?.can_approve}>
            {s.replace("_", " ")}
          </option>
        ))}
      </select>

      <button disabled={!gate?.can_approve || room.status === "approved" || room.status === "closed"}
        title={gate?.open_blockers ? `${gate.open_blockers} unresolved blocker(s)` : ""}
        onClick={() => onUpdateTriage({ status: "approved" })}>
        Approve
      </button>
      <button onClick={() => onControlAction(action)}>
        {action === "claim" ? "Claim driver" : action === "release" ? "Release driver"
          : `Take over from ${driver ? name(driver) : "driver"}`}
      </button>
      <label>
        <input type="checkbox" checked={followDriver && !isDriver} disabled={isDriver}
          onChange={onToggleFollow} /> Follow Driver
      </label>
    </header>
  );
}
