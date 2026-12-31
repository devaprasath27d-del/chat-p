const BADGE = { A: "#2da44e", M: "#bf8700", D: "#cf222e" };

export default function FileTree({ files = [], threads = [], activeFilePath, driverFilePath, onSelectFile }) {
  return (
    <nav aria-label="Changed files">
      {files.map((f) => {
        const mine = threads.filter((t) => t.file_path === f.file_path);
        const blockers = mine.filter((t) => t.is_blocker && t.status !== "resolved").length;
        const outdated = mine.filter((t) => t.status === "outdated").length;
        const open = mine.filter((t) => t.status === "open").length;
        const active = f.file_path === activeFilePath;
        const driven = f.file_path === driverFilePath;
        return (
          <button key={f.file_path} onClick={() => onSelectFile(f.file_path)}
            aria-current={active ? "true" : undefined}
            style={{ display: "flex", flexWrap: "wrap", gap: 6, width: "100%", textAlign: "left",
              padding: 6, border: 0, color: "inherit", cursor: "pointer",
              background: active ? "rgba(56,139,253,.18)" : "transparent",
              borderLeft: `3px solid ${driven ? "#8957e5" : "transparent"}` }}>
            <b style={{ color: BADGE[f.change_type] }}>{f.change_type}</b>
            <span style={{ flex: 1, overflowWrap: "anywhere" }}>{f.file_path}</span>
            <span style={{ color: BADGE.A }}>+{f.additions}</span>
            <span style={{ color: BADGE.D }}>-{f.deletions}</span>
            {blockers > 0 && <span title="Unresolved blockers">⛔ {blockers}</span>}
            {outdated > 0 && <span title="Outdated threads">🕘 {outdated}</span>}
            {open > 0 && <span title="Open threads">💬 {open}</span>}
            {driven && <span title="Driver is here">👁</span>}
          </button>
        );
      })}
    </nav>
  );
}
