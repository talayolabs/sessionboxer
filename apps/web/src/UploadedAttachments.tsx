import { useContext, useState } from "react";
import type { PromptAttachment } from "@sessionboxer/protocol";
import { AttachmentPreviewDialog, AttachmentThumb, previewKind } from "./AttachmentPreview";
import { AttachmentSession } from "./Attachments";
import { appFileUrl, rawFileUrl } from "./attachment-paths";
import { formatBytes } from "./format";

/** Files the user attached to a prompt, as the chips the composer showed: a click opens the preview. */
export function UploadedAttachments({ attachments }: { attachments: PromptAttachment[] }) {
  const sessionId = useContext(AttachmentSession);
  const [openPath, setOpenPath] = useState<string | null>(null);
  if (!sessionId || attachments.length === 0) return null;
  const open = attachments.find((a) => a.path === openPath) ?? null;
  const openKind = open ? previewKind(open.name, open.mimeType) : null;
  const urlOf = (a: PromptAttachment, kind: string | null) => (kind === "html" ? appFileUrl(sessionId, a.path) : rawFileUrl(sessionId, a.path));
  return (
    <>
      <ul className="attach-list uploaded" aria-label="Attached files">
        {attachments.map((a) => {
          const kind = previewKind(a.name, a.mimeType);
          const label = (
            <>
              <AttachmentThumb kind={kind} url={urlOf(a, kind)} name={a.name} />
              <span className="attach-name">{a.name}</span>
            </>
          );
          return (
            <li key={a.path} className="attach-chip ready" title={`/workspace/${a.path} \u00b7 ${a.mimeType}`}>
              {kind ? (
                <button type="button" className="attach-open" title={`Preview ${a.name}`} onClick={() => setOpenPath(a.path)}>
                  {label}
                </button>
              ) : (
                <a className="attach-open" href={rawFileUrl(sessionId, a.path, true)} download={a.name} title={`Download ${a.name}`}>
                  {label}
                </a>
              )}
              <span className="attach-meta">{formatBytes(a.size)}</span>
            </li>
          );
        })}
      </ul>
      {open && openKind && (
        <AttachmentPreviewDialog
          item={{ name: open.name, size: open.size, url: urlOf(open, openKind), downloadUrl: rawFileUrl(sessionId, open.path, true) }}
          kind={openKind}
          onClose={() => setOpenPath(null)}
        />
      )}
    </>
  );
}
