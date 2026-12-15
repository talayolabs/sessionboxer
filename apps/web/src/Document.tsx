import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { mediaKind } from "@sessionboxer/protocol";
import { api } from "./api";
import { AttachmentSession } from "./Attachments";
import { dirOf, rawFileUrl } from "./attachment-paths";
import { DOC_SCALES, loadDocViewPrefs, saveDocViewPrefs } from "./doc-view-prefs";
import { DocCopyButton } from "./DocCopyButton";
import { DocViewControls } from "./DocViewControls";
import { Markdown } from "./Markdown";
import { Mermaid } from "./Mermaid";
import { buildTranscript, stripHandoffTags } from "./transcript-model";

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

/** The page of a document in its own tab: view controls at the left of the top bar, the reader's width, size and spacing on the body. */
function StandalonePage({ title, hint, detail, actions, children }: { title: string; hint?: string; detail?: string; actions: ReactNode; children: ReactNode }) {
  const [prefs, setPrefs] = useState(loadDocViewPrefs);

  useEffect(() => {
    document.title = `${title} \u00b7 Sessionboxer`;
  }, [title]);
  useEffect(() => saveDocViewPrefs(prefs), [prefs]);
  // Another tab changed the preferences: follow it.
  useEffect(() => {
    const onStorage = () => setPrefs(loadDocViewPrefs());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return (
    <div className="standalone-doc">
      <header className="pane-toolbar standalone-doc-bar">
        <DocViewControls prefs={prefs} onChange={setPrefs} />
        <span className="standalone-doc-title" title={hint}>
          {title}
        </span>
        {detail && <span className="muted standalone-doc-path">{detail}</span>}
        <span className="spacer" />
        {actions}
      </header>
      <main className="standalone-doc-body" data-width={prefs.width} data-density={prefs.density} style={{ "--doc-scale": DOC_SCALES[prefs.scale] ?? 1 } as CSSProperties}>
        {children}
      </main>
    </div>
  );
}

/** Full-page rendered view of a Workspace Markdown or Mermaid file, opened in its own browser tab. */
export function StandaloneDocument({ sessionId, path }: { sessionId: string; path: string }) {
  const [reloadKey, setReloadKey] = useState(0);
  const name = path.slice(path.lastIndexOf("/") + 1) || path;
  const kind = mediaKind(path) === "mermaid" ? "mermaid" : "markdown";
  const raw = rawFileUrl(sessionId, path);

  return (
    <AttachmentSession.Provider value={sessionId}>
      <StandalonePage
        title={name}
        hint={`/workspace/${path}`}
        detail={path !== name ? path : undefined}
        actions={
          <>
            <button type="button" className="small" onClick={() => setReloadKey((k) => k + 1)} title="Reload from the Sandbox">
              Reload
            </button>
            <DocCopyButton className="small" src={raw} sourceLabel={kind === "mermaid" ? "source" : "markdown"} rendered={() => document.querySelector<HTMLElement>(".standalone-doc-body .document")} />
            <a className="button small" href={raw} title="View raw file">
              Raw
            </a>
            <a className="button small" href={rawFileUrl(sessionId, path, true)} download={name} title="Download">
              Download
            </a>
          </>
        }
      >
        <DocumentView src={raw} path={path} kind={kind} reloadKey={reloadKey} />
      </StandalonePage>
    </AttachmentSession.Provider>
  );
}

/** Full-page view of one Agent message (by its transcript key), opened in its own browser tab. */
export function StandaloneMessage({ sessionId, messageKey }: { sessionId: string; messageKey: string }) {
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<State & { ts?: string }>({ state: "loading" });

  useEffect(() => {
    let cancelled = false;
    api
      .events(sessionId)
      .then((events) => {
        if (cancelled) return;
        const item = buildTranscript(events).find((i) => i.key === messageKey);
        if (item?.kind !== "agent") setState({ state: "error", message: "This message is not in the Session's transcript." });
        else setState({ state: "ok", text: item.handoff ? stripHandoffTags(item.text) : item.text, ts: item.ts });
      })
      .catch((e: unknown) => {
        if (!cancelled) setState({ state: "error", message: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, messageKey, reloadKey]);

  return (
    <AttachmentSession.Provider value={sessionId}>
      <StandalonePage
        title="Agent message"
        detail={state.ts ? new Date(state.ts).toLocaleString() : undefined}
        actions={
          <>
            <button type="button" className="small" onClick={() => setReloadKey((k) => k + 1)} title="Load the message again (it grows while the Agent is writing it)">
              Reload
            </button>
            <a className="button small" href={`/#/sessions/${encodeURIComponent(sessionId)}`} title="Open the Session this message belongs to">
              Session
            </a>
          </>
        }
      >
        {state.state === "loading" && <div className="document muted">Loading\u2026</div>}
        {state.state === "error" && <div className="document attachment-error">{state.message}</div>}
        {state.state === "ok" && (
          <div className="document">
            <Markdown text={state.text} attachments />
          </div>
        )}
      </StandalonePage>
    </AttachmentSession.Provider>
  );
}
