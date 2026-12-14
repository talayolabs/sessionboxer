import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { parseDocumentHash } from "./attachment-paths";
import { AuthGate } from "./Auth";
import { StandaloneDocument } from "./Document";
import { initTheme } from "./theme";
import { TooltipProvider } from "./ui";
import "./styles/tokens.css";
import "./styles/base.css";
import "./ui/ui.css";
import "./styles.css";

initTheme();

function Root() {
  const [doc, setDoc] = useState(() => parseDocumentHash(location.hash));
  useEffect(() => {
    const onHash = () => setDoc(parseDocumentHash(location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  return doc ? <StandaloneDocument sessionId={doc.sessionId} path={doc.path} /> : <App />;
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
