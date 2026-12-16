import { X509Certificate } from "node:crypto";
import tls from "node:tls";
import type { Settings } from "@sessionboxer/protocol";

/**
 * CA certificates a Sandbox should trust on top of the public ones: what this machine
 * trusts beyond Node's bundled Mozilla list (a corporate proxy's CA, Cloudflare WARP,
 * mitmproxy…), plus whatever the user pasted in Settings. Sandboxes otherwise fail TLS
 * to any host whose traffic the machine's proxy re-signs.
 */

/** Where the bundle is installed in a Sandbox; `update-ca-certificates` links it into the system store. */
export const SANDBOX_CA_FILE = "/usr/local/share/ca-certificates/sessionboxer-extra.crt";

const SANDBOX_FIREFOX_SYNC = "/usr/local/bin/sessionboxer-sync-firefox-certs";
const SANDBOX_FIREFOX_POLICY = "/etc/firefox/policies/policies.json";
const SANDBOX_FIREFOX_CERTS_DIR = "/etc/firefox/policies/certs";

/**
 * Fallback sync for Sandboxes running an image built before `sessionboxer-sync-firefox-certs` existed.
 * Splits the PEM bundle into one file per cert (Firefox's Policies.sys.mjs pemToBase64 parses one cert
 * per file) and writes `policies.Certificates.Install` in policies.json (or clears it when empty).
 */
const FIREFOX_SYNC_JS = [
  `const fs = require("node:fs"), path = require("node:path");`,
  `const [caFile, policyFile, certsDir] = process.argv.slice(1);`,
  `if (!fs.existsSync(policyFile)) process.exit(0);`,
  `const certs = fs.existsSync(caFile) ? (fs.readFileSync(caFile, "utf8").match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g) || []).map((b) => b.trim()) : [];`,
  `fs.rmSync(certsDir, { recursive: true, force: true });`,
  `const doc = JSON.parse(fs.readFileSync(policyFile, "utf8"));`,
  `if (!doc.policies || typeof doc.policies !== "object") doc.policies = {};`,
  `if (certs.length > 0) {`,
  `  fs.mkdirSync(certsDir, { recursive: true, mode: 0o755 });`,
  `  doc.policies.Certificates = { Install: certs.map((p, i) => { const f = path.join(certsDir, \`extra-\${i}.crt\`); fs.writeFileSync(f, \`\${p}\\n\`, { mode: 0o644 }); return f; }) };`,
  `} else { delete doc.policies.Certificates; }`,
  `fs.writeFileSync(policyFile, \`\${JSON.stringify(doc, null, 2)}\\n\`, { mode: 0o644 });`,
].join(" ");

/**
 * Command run as root inside a Sandbox right after `docker start` to activate (or drop) extra CAs
 * in both the system trust store (`update-ca-certificates`) and Firefox's enterprise policy.
 */
export function activateCaCertsArgs(pem: string): string[] {
  const syncFirefox = `if [ -x "$1" ]; then "$1" "$0" "$2" "$3"; elif [ -f "$2" ]; then node -e "$4" "$0" "$2" "$3"; fi`;
  const script =
    pem === ""
      ? `[ ! -e "$0" ] || { rm -f "$0" "/etc/ssl/certs/$(basename "$0" .crt).pem" && update-ca-certificates >/dev/null; }; if [ -d "$3" ]; then ${syncFirefox}; fi`
      : `update-ca-certificates >/dev/null && ${syncFirefox}`;
  return [
    "sh",
    "-c",
    script,
    SANDBOX_CA_FILE,
    SANDBOX_FIREFOX_SYNC,
    SANDBOX_FIREFOX_POLICY,
    SANDBOX_FIREFOX_CERTS_DIR,
    FIREFOX_SYNC_JS,
  ];
}

const PEM_BLOCK = /-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g;

export interface HostCaCert {
  subject: string;
  pem: string;
}

/** Certificates in the system trust store that are not in Node's bundled list, de-duplicated. */
export function hostExtraCaCerts(): HostCaCert[] {
  let system: string[];
  let bundled: string[];
  let extra: string[];
  try {
    system = tls.getCACertificates("system");
    bundled = tls.getCACertificates("bundled");
    extra = tls.getCACertificates("extra");
  } catch {
    return [];
  }
  const publicFingerprints = new Set(bundled.map(fingerprint).filter((f) => f !== null));
  const seen = new Set<string>();
  const out: HostCaCert[] = [];
  for (const pem of [...system, ...extra]) {
    const fp = fingerprint(pem);
    if (fp === null || publicFingerprints.has(fp) || seen.has(fp)) continue;
    seen.add(fp);
    out.push({ subject: subjectOf(pem), pem: pem.trim() });
  }
  return out;
}

/** Parses pasted PEM: every certificate block, validated; throws with the first bad block. */
export function parseExtraCaCerts(text: string): string[] {
  const blocks = text.match(PEM_BLOCK) ?? [];
  if (blocks.length === 0 && text.trim() !== "") {
    throw new Error("Extra CA certificates: no `-----BEGIN CERTIFICATE-----` block found (PEM expected).");
  }
  return blocks.map((b, i) => {
    try {
      new X509Certificate(b);
    } catch {
      throw new Error(`Extra CA certificates: certificate ${i + 1} is not a valid X.509 certificate.`);
    }
    return b.trim();
  });
}

/** The PEM bundle to install in a Sandbox; empty when there is nothing beyond the public CAs. */
export function sandboxCaBundle(settings: Settings): string {
  const pems = [
    ...(settings.trustHostCaCerts ? hostExtraCaCerts().map((c) => c.pem) : []),
    ...(settings.extraCaCerts.match(PEM_BLOCK) ?? []).map((b) => b.trim()),
  ];
  const seen = new Set<string>();
  const unique = pems.filter((pem) => {
    const fp = fingerprint(pem);
    if (fp === null || seen.has(fp)) return false;
    seen.add(fp);
    return true;
  });
  return unique.length === 0 ? "" : `${unique.join("\n")}\n`;
}

/**
 * Every CA this machine trusts, as one PEM bundle: Node's Mozilla roots plus `sandboxCaBundle`
 * (the host's private CAs and the pasted ones). For programs that verify TLS on their own (frpc).
 */
export function trustedCaBundle(settings: Settings): string {
  return `${tls.rootCertificates.map((pem) => pem.trim()).join("\n")}\n${sandboxCaBundle(settings)}`;
}

/**
 * Makes the Control Plane's own TLS clients (`fetch` for downloads and the tunnel server's API,
 * `tls.connect`) trust the same bundle: Node only uses its Mozilla list by default, so behind a
 * re-signing proxy (Cloudflare WARP, a corporate gateway) every download fails with
 * SELF_SIGNED_CERT_IN_CHAIN although the OS trusts the proxy's root. Returns how many CAs were
 * added beyond the public ones; -1 when this Node cannot change its default CAs (< 22.20).
 */
export function applyTrustedCas(settings: Settings): number {
  if (typeof tls.setDefaultCACertificates !== "function") return -1;
  const extra = sandboxCaBundle(settings).match(PEM_BLOCK) ?? [];
  tls.setDefaultCACertificates([...tls.getCACertificates("bundled"), ...tls.getCACertificates("extra"), ...extra]);
  return extra.length;
}

export function countCerts(pem: string): number {
  return pem.match(PEM_BLOCK)?.length ?? 0;
}

function fingerprint(pem: string): string | null {
  try {
    return new X509Certificate(pem).fingerprint256;
  } catch {
    return null;
  }
}

function subjectOf(pem: string): string {
  try {
    const subject = new X509Certificate(pem).subject;
    return subject.split("\n").find((l) => l.startsWith("CN=")) ?? subject.split("\n")[0] ?? "(unknown)";
  } catch {
    return "(unreadable certificate)";
  }
}
