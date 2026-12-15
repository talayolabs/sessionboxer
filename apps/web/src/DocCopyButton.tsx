import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { writeClipboard } from "./clipboard";
import { renderedHtml } from "./CopyMessage";
import { Icon } from "./Icons";
import { Menu, MenuItem } from "./ui";

const NOTE_MS = 2000;

/**
 * Copy button of a Markdown or Mermaid document: a click copies it as rich text (the rendering `rendered` returns,
 * with the source as the plain-text flavour) and opens a menu that offers the raw source instead. A note next to
 * the button confirms each copy for two seconds.
 */
export function DocCopyButton({ src, rendered, sourceLabel = "markdown", className }: { src: string; rendered: () => HTMLElement | null; sourceLabel?: string; className?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const [note, setNote] = useState<{ text: string; top: number; right: number } | null>(null);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(t);
  }, [note]);

  const copy = async (rich: boolean) => {
    const rect = button.current?.getBoundingClientRect();
    const show = (text: string) => setNote({ text, top: (rect?.top ?? 0) + (rect?.height ?? 0) / 2, right: window.innerWidth - (rect?.left ?? 0) + 8 });
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(`cannot load (${res.status})`);
      const text = await res.text();
      const root = rich ? rendered() : null;
      await writeClipboard(text, root ? renderedHtml(root) : undefined);
      show(`\u2714\uFE0F Copied as ${root ? "rich text" : `raw ${sourceLabel}`}`);
    } catch {
      show("Copy failed");
    }
  };

  return (
    <>
      <Menu
        className="doc-copy-menu"
        align="end"
        onOpenChange={(open) => {
          if (open) void copy(true);
        }}
        trigger={
          <button ref={button} type="button" className={className} aria-label="Copy as rich text" title="Copy as rich text">
            <Icon name="copy" size={14} />
          </button>
        }
      >
        <MenuItem onSelect={() => void copy(false)}>Copy raw {sourceLabel}</MenuItem>
      </Menu>
      {note &&
        createPortal(
          <span className="tooltip copy-note" role="status" style={{ top: note.top, right: note.right }}>
            {note.text}
          </span>,
          document.body,
        )}
    </>
  );
}
