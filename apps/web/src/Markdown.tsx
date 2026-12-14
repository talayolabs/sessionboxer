import type { Element, ElementContent } from "hast";
import { memo, useContext, useMemo } from "react";
import ReactMarkdown, { defaultUrlTransform, type Components, type Options } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { mediaKind } from "@sessionboxer/protocol";
import { AttachmentList, AttachmentSession } from "./Attachments";
import { docFileUrl, findAttachments, rawFileUrl, workspacePath } from "./attachment-paths";
import { FileLink, OpenFile } from "./FileLink";
import { parseFileRef, refOf, rehypeFileLinks } from "./file-links";
import { GRAMMARS } from "./highlight";
import { Mermaid } from "./Mermaid";

const REMARK_PLUGINS = [remarkGfm, remarkBreaks];
const HIGHLIGHT: NonNullable<Options["rehypePlugins"]>[number] = [rehypeHighlight, { languages: GRAMMARS, plainText: ["mermaid"] }];
const REHYPE_PLUGINS: NonNullable<Options["rehypePlugins"]> = [HIGHLIGHT];
/**
 * For text written by other people on a PR: the HTML in it is parsed and then cut down to GitHub's
 * allowlist (tables, details/summary, images, links… no script/style/iframe/form, no on* handlers,
 * http(s)/mailto links only, ids prefixed so they cannot clobber the page). Sanitising runs before
 * the highlighter, which adds its own classes afterwards.
 */
const HTML_PLUGINS: NonNullable<Options["rehypePlugins"]> = [rehypeRaw, [rehypeSanitize, defaultSchema], HIGHLIGHT];

function textOf(nodes: ElementContent[]): string {
  return nodes.map((n) => (n.type === "text" ? n.value : n.type === "element" ? textOf(n.children) : "")).join("");
}

/** The ```mermaid source when this <pre> holds one, else null. */
function mermaidSource(pre: Element | undefined): string | null {
  const code = pre?.children[0];
  if (!code || code.type !== "element" || code.tagName !== "code") return null;
  const cls = code.properties.className;
  const classes = Array.isArray(cls) ? cls.map(String) : [];
  return classes.includes("language-mermaid") ? textOf(code.children) : null;
}

const Pre: Components["pre"] = ({ node, children, ...rest }) => {
  const source = mermaidSource(node);
  return source !== null ? <Mermaid code={source} /> : <pre {...rest}>{children}</pre>;
};

/** Links to Workspace files point at the Sandbox's copy (or rendered view for Markdown/Mermaid links). */
function resolveHref(sessionId: string | null, href: string, base: string, forLink = false): string {
  if (!sessionId) return href;
  const rel = workspacePath(href, base);
  if (!rel) return href;
  if (forLink) {
    const kind = mediaKind(rel);
    if (kind === "markdown" || kind === "mermaid") return docFileUrl(sessionId, rel);
  }
  return rawFileUrl(sessionId, rel);
}

/**
 * Renders Agent/user text as GitHub-flavoured Markdown; plain text reads as before (newlines kept).
 * With `attachments`, Workspace media files the text mentions (`/workspace/demo.mp4`) are embedded
 * below it, and links to Workspace files open the file from the Sandbox. Where a Code pane is
 * around (`OpenFile` context), paths to Workspace source files in prose, inline code or links
 * (`src/App.tsx:42`) open the file there instead. Fenced code is highlighted; ```mermaid blocks
 * are drawn as diagrams. `base` is the Workspace directory relative links resolve against (the
 * folder of a .md file being previewed). With `html`, inline HTML (as GitHub renders it in PR
 * comments) is shown too, sanitised; without it HTML is dropped, as react-markdown does. Memoised:
 * parsing is the transcript's main cost, and a message that did not change is not parsed again
 * when its neighbours do.
 */
export const Markdown = memo(function Markdown({
  text,
  attachments = false,
  base = "",
  html = false,
}: {
  text: string;
  attachments?: boolean;
  base?: string;
  html?: boolean;
}) {
  const sessionId = useContext(AttachmentSession);
  const openFile = useContext(OpenFile);
  const found = useMemo(() => (attachments && sessionId ? findAttachments(text, base) : []), [attachments, sessionId, text, base]);
  const rehypePlugins = useMemo<NonNullable<Options["rehypePlugins"]>>(() => {
    const plugins = html ? HTML_PLUGINS : REHYPE_PLUGINS;
    return openFile ? [...plugins, [rehypeFileLinks, { base }]] : plugins;
  }, [openFile, base, html]);
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={rehypePlugins}
        urlTransform={(href) => sessionId && workspacePath(href, base) ? href : defaultUrlTransform(href)}
        components={{
          pre: Pre,
          code: ({ node, children, ...rest }) => {
            const ref = refOf(node?.properties);
            return ref ? (
              <FileLink fileRef={ref}>
                <code {...rest}>{children}</code>
              </FileLink>
            ) : (
              <code {...rest}>{children}</code>
            );
          },
          a: ({ node, children, href }) => {
            const ref = openFile ? (refOf(node?.properties) ?? (href ? parseFileRef(href, base) : null)) : null;
            if (ref) return <FileLink fileRef={ref}>{children}</FileLink>;
            return (
              <a href={href ? resolveHref(sessionId, href, base, true) : href} target="_blank" rel="noreferrer noopener">
                {children}
              </a>
            );
          },
          img: ({ src, alt }) => <img src={typeof src === "string" ? resolveHref(sessionId, src, base) : src} alt={alt ?? ""} loading="lazy" />,
        }}
      >
        {text}
      </ReactMarkdown>
      <AttachmentList attachments={found} />
    </div>
  );
});
