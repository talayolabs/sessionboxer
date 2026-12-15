import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { parseDocumentHash, parseMessageHash } from "./attachment-paths";
import { AuthGate } from "./Auth";
import { StandaloneDocument, StandaloneMessage } from "./Document";
import { initTheme } from "./theme";
import { TooltipProvider } from "./ui";
import "./styles/tokens.css";
import "./styles/base.css";
import "./ui/ui.css";
import "./styles.css";

initTheme();

function Root() {
  const [hash, setHash] = useState(location.hash);
  const doc = parseDocumentHash(hash);
  const message = parseMessageHash(hash);
  useEffect(() => {
    const onHash = () => setHash(location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  if (doc) return <StandaloneDocument sessionId={doc.sessionId} path={doc.path} />;
  if (message) return <StandaloneMessage sessionId={message.sessionId} messageKey={message.key} />;
  return <App />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <TooltipProvider>
      <AuthGate>
        <Root />
      </AuthGate>
    </TooltipProvider>
  </StrictMode>,
);
