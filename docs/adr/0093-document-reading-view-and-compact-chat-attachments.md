# ADR 0093: A reading view for documents and messages, and compact attachments in chat

## Status

Accepted

## Context

Files attached to a prompt were embedded at full size in the sent message, so a prompt with a few documents pushed the conversation off the screen, while the composer showed the same files as small chips. Document cards in the Agent's replies could not be folded. A long Agent message could only be read inside the chat column. The standalone Markdown view (the tab **Open** leads to) had one fixed column width, text size and spacing.

## Decision

- **Sent attachments are chips.** `UploadedAttachments` renders the chips of the composer (thumbnail or type badge, name, size). A click opens the composer's preview dialog on the file in the Sandbox; a file with no preview downloads.
- **Cards fold.** Every attachment card in a message has a chevron that hides its body. The folded cards are remembered in `localStorage` (`sessionboxer.collapsedAttachments`, `<sessionId>:<path>`, the last 500).
- **A message opens in a tab.** Agent messages get an open button next to **Copy**. The route is `#/sessions/<id>/message?key=<key>`, where the key is the message's transcript key (the `seq` of its first event). The tab loads the Session's events and builds the transcript with `buildTranscript`, so the text is the one the chat shows. No new API route.
- **The standalone view has reading controls** at the left of its top bar, for documents and messages alike: three column widths (920 px, 1400 px, full), text size in nine steps (80%–200%), and three Markdown styles (Compact, Medium, Expanded) that change the heading-to-text scale, line height and block spacing through CSS custom properties. One preference for all documents, kept in `localStorage` (`sessionboxer.docView`) and followed by other open tabs.
- **Document cards copy.** The card of a Markdown or Mermaid file, and the document tab, have a copy button (`DocCopyButton`): a click copies the rendering as rich text with the source as plain text and opens a menu with **Copy raw markdown**. A folded document card stays rendered (hidden) so its rich copy still works. **Open** and **Download** on cards are icons.
- Icons are Lucide (rectangles, plus, minus, external-link, chevrons) and Tabler (baseline-density) paths added to `Icons.tsx`; no icon package is added.

## Consequences

- No protocol, database or Sandbox image change.
- An image attached to a prompt is no longer visible in the chat without a click.
- The message tab reads the whole event list of the Session to find one message; it does not follow a message that is still being written (**Reload** fetches it again).
- The preferences are per browser, like the color theme; they do not follow the user to another device.
