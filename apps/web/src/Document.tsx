import { useEffect, useState } from "react";
import { mediaKind } from "@sessionboxer/protocol";
import { AttachmentSession } from "./Attachments";
import { dirOf, rawFileUrl } from "./attachment-paths";
import { Markdown } from "./Markdown";
import { Mermaid } from "./Mermaid";

type State = { state: "loading" } | { state: "ok"; text: string } | { state: "error"; message: string };

/** A Markdown or Mermaid file fetched from the Sandbox and rendered (chat cards for `.md` / `.mmd`). */
export function DocumentView({ src, path, kind, reloadKey = 0 }: { src: string; path: string; kind: "markdown" | "mermaid"; reloadKey?: number }) {
  const [state, setState] = useState<State>({ state: "loading" });

  useEffect(() => {
    let cancelled = false;
    setState({ state: "loading" });
    fetch(src)
      .then(async (res) => {
        if (!res.ok) throw new Error(res.status === 404 ? "not found in the Workspace" : res.status === 409 ? "Sandbox stopped; Resume the Session to view it" : `cannot load (${res.status})`);
        return res.text();
      })
      .then((text) => {
        if (!cancelled) setState({ state: "ok", text });
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ state: "error", message: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [src, reloadKey]);

  if (state.state === "loading") return <div className="document muted">Loading…</div>;
  if (state.state === "error") return <div className="document attachment-error">{state.message}</div>;
  return <div className="document">{kind === "mermaid" ? <Mermaid code={state.text} /> : <Markdown text={state.text} base={dirOf(path)} />}</div>;
}

/** Full-page rendered view of a Workspace Markdown or Mermaid file, opened in its own browser tab. */
export function StandaloneDocument({ sessionId, path }: { sessionId: string; path: string }) {
  const [reloadKey, setReloadKey] = useState(0);
  const name = path.slice(path.lastIndexOf("/") + 1) || path;
  const kind = mediaKind(path) === "mermaid" ? "mermaid" : "markdown";
  const raw = rawFileUrl(sessionId, path);

  useEffect(() => {
    document.title = `${name} · Sessionboxer`;
  }, [name]);

  return (
    <AttachmentSession.Provider value={sessionId}>
      <div className="standalone-doc">
        <header className="pane-toolbar standalone-doc-bar">
          <span className="standalone-doc-title" title={`/workspace/${path}`}>
            {name}
          </span>
          {path !== name && <span className="muted standalone-doc-path">{path}</span>}
          <span className="spacer" />
          <button type="button" className="small" onClick={() => setReloadKey((k) => k + 1)} title="Reload from the Sandbox">
            Reload
          </button>
          <a className="button small" href={raw} title="View raw file">
            Raw
          </a>
          <a className="button small" href={rawFileUrl(sessionId, path, true)} download={name} title="Download">
            Download
          </a>
        </header>
        <main className="standalone-doc-body">
          <DocumentView src={raw} path={path} kind={kind} reloadKey={reloadKey} />
        </main>
      </div>
    </AttachmentSession.Provider>
  );
}
