// Publishes a released version to the Foundry VTT package registry through the
// Package Release API: https://foundryvtt.com/article/package-release-api/
//
// Environment:
//   FOUNDRY_RELEASE_TOKEN  package release token (required)
//   TAG                    git tag of the GitHub release, e.g. v1.0.15 (required)
//   DRY_RUN                "true" to validate without saving (optional)
//   GITHUB_REPOSITORY      owner/repo (set by GitHub Actions; defaults to ynsta/pp-dice)
import { readFileSync } from 'node:fs';

const API_URL = 'https://foundryvtt.com/_api/packages/release_version/';

const token = process.env.FOUNDRY_RELEASE_TOKEN;
const tag = process.env.TAG;
const dryRun = process.env.DRY_RUN === 'true';
const repo = process.env.GITHUB_REPOSITORY || 'ynsta/pp-dice';

if (!token) throw new Error('FOUNDRY_RELEASE_TOKEN is not set');
if (!tag) throw new Error('TAG is not set');

const mod = JSON.parse(readFileSync('src/module.json', 'utf8'));
const version = tag.startsWith('v') ? tag.slice(1) : tag;
if (mod.version !== version) {
  throw new Error(`src/module.json version (${mod.version}) does not match tag (${tag})`);
}

const body = {
  id: mod.id,
  'dry-run': dryRun,
  release: {
    version,
    // Must be the version-specific manifest, not the "latest" one
    manifest: `https://github.com/${repo}/releases/download/${tag}/module.json`,
    notes: `https://github.com/${repo}/releases/tag/${tag}`,
    compatibility: {
      minimum: mod.compatibility.minimum,
      verified: mod.compatibility.verified,
    },
  },
};

console.log(`Publishing ${mod.id} ${version} to Foundry VTT (dry-run: ${dryRun})`);
console.log(JSON.stringify(body.release, null, 2));

const response = await fetch(API_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: token },
  body: JSON.stringify(body),
});

const text = await response.text();
let result;
try {
  result = JSON.parse(text);
} catch {
  result = { status: 'error', raw: text.slice(0, 500) };
}

if (!response.ok || result.status !== 'success') {
  console.error(`Foundry API error (HTTP ${response.status}):`, JSON.stringify(result, null, 2));
  process.exit(1);
}

console.log(result.message ?? `Published: ${result.page}`);
