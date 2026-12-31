import { useEffect, useMemo, useRef, useState } from "react";

const TINT = { add: "rgba(46,160,67,.15)", del: "rgba(248,81,73,.15)", context: "transparent" };
const numberOn = (line, side) => (side === "LEFT" ? line.old_line : line.new_line);

export default function DiffViewer({ file, hunks = [], threads = [], highlightedLine, isDriver,
  onStartThread, onSelectThread, onSpotlightLine }) {
  const [cursor, setCursor] = useState(-1);
  const [hover, setHover] = useState(-1);
  const rowRefs = useRef([]);
  const lines = useMemo(() => hunks.flatMap((h) => h.lines), [hunks]);
  const fileThreads = threads.filter((t) => t.file_path === file?.file_path);

  const isHighlighted = (line) =>
    highlightedLine && numberOn(line, highlightedLine.side) === highlightedLine.line;

  const start = (line) => onStartThread({
    file_path: file.file_path, side: line.side,
    line_number: numberOn(line, line.side), line_content_hash: line.line_hash,
  });

  useEffect(() => { setCursor(-1); setHover(-1); }, [file?.file_path]);

  useEffect(() => {
    const i = lines.findIndex(isHighlighted);
    if (i >= 0) rowRefs.current[i]?.scrollIntoView({ block: "center" });
  }, [highlightedLine, lines]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey ||
          e.target.closest?.("input, textarea, select, [contenteditable]")) return;
      if (e.key === "j" || e.key === "k") {
        if (!lines.length) return;
        e.preventDefault();
        const next = Math.max(0, Math.min(lines.length - 1, cursor + (e.key === "j" ? 1 : -1)));
        setCursor(next);
        rowRefs.current[next]?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "c" && lines[cursor]) {
        e.preventDefault();
        start(lines[cursor]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!file) return <p>Select a file to review.</p>;

  const gutter = (line, side) => {
    const number = numberOn(line, side);
    const here = number == null ? [] : fileThreads.filter(
      (t) => t.status !== "outdated" && t.side === side && t.line_number === number);
    return (
      <span style={{ width: 62, flex: "none", textAlign: "right", paddingRight: 6, opacity: 0.8 }}>
        {here.map((t) => (
          <button key={t.id} title={`${t.is_blocker ? "Blocker, " : ""}${t.status}`}
            onClick={(e) => { e.stopPropagation(); onSelectThread(t); }}
            style={{ border: 0, background: "none", padding: 0, cursor: "pointer" }}>
            {t.status === "resolved" ? "✅" : t.is_blocker ? "⛔" : "💬"}
          </button>
        ))}
        {number}
      </span>
    );
  };

  const outdated = fileThreads.filter((t) => t.status === "outdated");
  let index = 0;

  return (
    <section aria-label={file.file_path}>
      <h3 style={{ overflowWrap: "anywhere" }}>{file.file_path}</h3>
      {outdated.map((t) => (
        <button key={t.id} onClick={() => onSelectThread(t)}>
          {t.is_blocker ? "⛔ " : ""}Outdated thread on {t.side} line {t.line_number}
        </button>
      ))}
      {!hunks.length && <p>No text diff available (binary, too large, or rename only).</p>}
      <div style={{ overflowX: "auto", fontFamily: "monospace", fontSize: 13 }}>
        {hunks.map((h) => (
          <div key={h.header} style={{ minWidth: "max-content" }}>
            <div style={{ opacity: 0.6, padding: 4 }}>{h.header}</div>
            {h.lines.map((line) => {
              const i = index++;
              return (
                <div key={i} ref={(el) => (rowRefs.current[i] = el)}
                  onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(-1)}
                  onClick={() => {
                    setCursor(i);
                    if (isDriver) onSpotlightLine({ file_path: file.file_path,
                      side: line.side, line: numberOn(line, line.side) });
                  }}
                  style={{ display: "flex", background: isHighlighted(line)
                    ? "rgba(137,87,229,.35)" : TINT[line.kind],
                    outline: cursor === i ? "2px solid #388bfd" : "none", outlineOffset: -2 }}>
                  {gutter(line, "LEFT")}
                  {gutter(line, "RIGHT")}
                  <span style={{ width: 26, flex: "none" }}>
                    <button aria-label="Start thread"
                      onClick={(e) => { e.stopPropagation(); start(line); }}
                      style={{ opacity: hover === i || cursor === i ? 1 : 0, padding: "0 4px" }}>+</button>
                  </span>
                  <span style={{ whiteSpace: "pre" }}>
                    {line.kind === "add" ? "+" : line.kind === "del" ? "-" : " "}{line.content}
                  </span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
