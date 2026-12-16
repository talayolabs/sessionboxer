// The Sandbox image's Provider variants (ADR-0088): every id in PROVIDERS has its payload stage
// (`agent-<id>`) and its final target (`<id>`) in images/sandbox/Dockerfile, `all` carries every
// payload, and `npm run build:image -- --provider …` maps to the targets and tags of the contract.
// Adding a Provider without its image variant fails here. Run after `tsc -b` (the id list parsed
// from the protocol source is checked against the compiled PROVIDERS).
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEV_REPOSITORY, IMAGE_REPOSITORY, ROOT, dockerfileStages, imageTarget, parseArgs, providerIds } from "./sandbox-image-targets.mjs";

const { PROVIDERS } = await import("../packages/protocol/dist/index.js");
const ids = providerIds();
const stages = dockerfileStages();
const dockerfile = readFileSync(join(ROOT, "images/sandbox/Dockerfile"), "utf8");

/** The instructions of one stage, from its FROM to the next. */
function stageBody(name) {
  const match = dockerfile.match(new RegExp(`^FROM \\S+ AS ${name}\\s*$([\\s\\S]*?)(?=^FROM |$(?![\\s\\S]))`, "m"));
  assert.ok(match, `stage ${name}`);
  return match[1];
}

test("the ids parsed from the protocol source are PROVIDERS", () => {
  assert.deepEqual(ids, [...PROVIDERS]);
  assert.ok(ids.length >= 13);
});

test("the Dockerfile has the toolchain → base → all spine and all is the default (last) target", () => {
  const byName = new Map(stages.map((s) => [s.name, s.parent]));
  assert.equal(byName.get("toolchain"), "ubuntu:24.04");
  assert.equal(byName.get("base"), "toolchain");
  assert.equal(byName.get("all"), "base");
  assert.equal(stages.at(-1).name, "all");
});

for (const id of ids) {
  test(`${id}: an agent-${id} payload stage from toolchain and a ${id} final from base`, () => {
    const byName = new Map(stages.map((s) => [s.name, s.parent]));
    assert.equal(byName.get(`agent-${id}`), "toolchain", `FROM toolchain AS agent-${id}`);
    assert.equal(byName.get(id), "base", `FROM base AS ${id}`);
    const payload = `/opt/sessionboxer/providers/${id}`;
    assert.match(stageBody(`agent-${id}`), new RegExp(`sessionboxer-payload-manifest ${id} `), "writes its manifest");
    const final = stageBody(id);
    assert.ok(final.includes(`COPY --from=agent-${id} ${payload} ${payload}`), "copies exactly its payload");
    assert.equal((final.match(/COPY --from=agent-/g) ?? []).length, 1);
    assert.match(final, /RUN sessionboxer-link-providers/);
    assert.match(final, new RegExp(`io\\.sessionboxer\\.providers="${id}"`));
    assert.ok(stageBody("all").includes(`COPY --from=agent-${id} ${payload} ${payload}`), "all carries it");
  });
}

test("no payload stage or final target for an id outside PROVIDERS", () => {
  const extra = stages.filter((s) => s.name.startsWith("agent-") && !ids.includes(s.name.slice("agent-".length)));
  assert.deepEqual(extra, []);
  const finals = stages.filter((s) => s.parent === "base").map((s) => s.name);
  assert.deepEqual(finals, [...ids, "all"]);
});

test("the all target lists every Provider in its label, base none", () => {
  assert.match(stageBody("all"), new RegExp(`io\\.sessionboxer\\.providers="${ids.join(",")}"`));
  assert.match(stageBody("base"), /io\.sessionboxer\.providers=""/);
  assert.match(stageBody("base"), /io\.sessionboxer\.payload-format="1"/);
  assert.match(stageBody("base"), /io\.sessionboxer\.agent-abi="1"/, "the base label matches AGENT_ABI in sandbox-images.ts");
});

test("--provider maps to the target and tags of the contract", () => {
  assert.deepEqual(imageTarget(undefined, "1.6.0", ids), { target: "all", tags: [`${IMAGE_REPOSITORY}:1.6.0`, `${DEV_REPOSITORY}:dev`] });
  assert.deepEqual(imageTarget("codex", "1.6.0", ids), { target: "codex", tags: [`${IMAGE_REPOSITORY}:1.6.0-codex`, `${DEV_REPOSITORY}:dev-codex`] });
  assert.deepEqual(imageTarget("claude-code", "1.6.0", ids).tags, [`${IMAGE_REPOSITORY}:1.6.0-claude-code`, `${DEV_REPOSITORY}:dev-claude-code`]);
  assert.deepEqual(imageTarget("base", "1.6.0", ids), { target: "base", tags: [`${IMAGE_REPOSITORY}:1.6.0-base`, `${DEV_REPOSITORY}:dev-base`] });
  assert.deepEqual(imageTarget("all", "1.6.0", ids), { target: "all", tags: [`${IMAGE_REPOSITORY}:1.6.0-all`, `${DEV_REPOSITORY}:dev-all`] });
  assert.throws(() => imageTarget("claude", "1.6.0", ids), /unknown --provider "claude"; expected one of claude-code, devin, .*, base, all/);
});

test("--provider is consumed, everything else is forwarded to docker build", () => {
  assert.deepEqual(parseArgs(["--no-cache", "--provider", "fx", "--progress=plain"]), { provider: "fx", forwarded: ["--no-cache", "--progress=plain"] });
  assert.deepEqual(parseArgs(["--provider=base"]), { provider: "base", forwarded: [] });
  assert.deepEqual(parseArgs([]), { provider: undefined, forwarded: [] });
  assert.throws(() => parseArgs(["--provider"]), /needs a value/);
});

test("base image installs and runs sessionboxer-sync-firefox-certs after firefox-policies.json", () => {
  const base = stageBody("base");
  const policyIdx = base.indexOf("COPY images/sandbox/firefox-policies.json /etc/firefox/policies/policies.json");
  const syncCopyIdx = base.indexOf("COPY --chmod=0755 images/sandbox/sync-firefox-certs /usr/local/bin/sessionboxer-sync-firefox-certs");
  const syncRunIdx = base.indexOf("RUN /usr/local/bin/sessionboxer-sync-firefox-certs");
  assert.ok(policyIdx >= 0, "copies firefox-policies.json");
  assert.ok(syncCopyIdx > policyIdx, "installs sessionboxer-sync-firefox-certs after policies.json");
  assert.ok(syncRunIdx > syncCopyIdx, "runs sessionboxer-sync-firefox-certs at build time");
});

test("sync-firefox-certs splits multi-cert PEM bundles into Certificates.Install and clears when empty", () => {
  const dir = mkdtempSync(join(tmpdir(), "sbx-ff-certs-"));
  try {
    const syncBin = join(ROOT, "images/sandbox/sync-firefox-certs");
    const caFile = join(dir, "sessionboxer-extra.crt");
    const policyFile = join(dir, "policies.json");
    const certsDir = join(dir, "certs");
    writeFileSync(policyFile, readFileSync(join(ROOT, "images/sandbox/firefox-policies.json"), "utf8"));

    // Missing CA file: preserves policies, adds no Certificates key or certs dir.
    execFileSync(syncBin, [caFile, policyFile, certsDir]);
    let doc = JSON.parse(readFileSync(policyFile, "utf8"));
    assert.equal(doc.policies.DisableAppUpdate, true);
    assert.equal("Certificates" in doc.policies, false);
    assert.equal(existsSync(certsDir), false);

    // Multi-cert PEM bundle: one file per cert in Certificates.Install.
    const cert1 = "-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----";
    const cert2 = "-----BEGIN CERTIFICATE-----\nBBBB\n-----END CERTIFICATE-----";
    writeFileSync(caFile, `${cert1}\n${cert2}\n`);
    execFileSync(syncBin, [caFile, policyFile, certsDir]);
    doc = JSON.parse(readFileSync(policyFile, "utf8"));
    assert.deepEqual(doc.policies.Certificates, {
      Install: [join(certsDir, "extra-0.crt"), join(certsDir, "extra-1.crt")],
    });
    assert.equal(readFileSync(join(certsDir, "extra-0.crt"), "utf8"), `${cert1}\n`);
    assert.equal(readFileSync(join(certsDir, "extra-1.crt"), "utf8"), `${cert2}\n`);
    assert.equal(doc.policies.DisableAppUpdate, true);

    // Removing the CA file cleans up certsDir and removes Certificates from policies.json.
    rmSync(caFile);
    execFileSync(syncBin, [caFile, policyFile, certsDir]);
    doc = JSON.parse(readFileSync(policyFile, "utf8"));
    assert.equal("Certificates" in doc.policies, false);
    assert.equal(existsSync(certsDir), false);
    assert.equal(doc.policies.DisableAppUpdate, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
