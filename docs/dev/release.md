# Release Workflow

## Cutting a release

1. Bump the version in `package.json`, `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`)
   and `src/module.json`; date the `CHANGELOG.md` section.
2. Merge to `main`, then push an annotated tag: `git tag -a vX.Y.Z -m "vX.Y.Z" && git push origin vX.Y.Z`.
3. `.github/workflows/release.yml` then:
   - checks the tag matches both versions, runs tests, lint, typecheck and format check;
   - builds, pins `download` in the release `module.json` to `releases/download/vX.Y.Z/module.zip`
     (the `manifest` field stays on `latest` so installed copies keep updating);
   - creates the GitHub release with `module.json` and `module.zip`;
   - publishes the version to the Foundry VTT package registry with
     `scripts/publish-foundry.mjs` ([Package Release API](https://foundryvtt.com/article/package-release-api/)).

## Foundry package release token

The token comes from the "Package Release Token" field on
`https://foundryvtt.com/packages/pp-dice/edit` and is stored as the repository secret
`FOUNDRY_RELEASE_TOKEN`. Set it from your own terminal (the value is prompted, never echoed):

```bash
gh secret set FOUNDRY_RELEASE_TOKEN --repo ynsta/pp-dice
```

Without the secret, the publish step is skipped with a warning. If the token leaks, use
"Refresh" on the package edit page and set the secret again.

## Manual (re)publication

The **Publish to Foundry VTT** workflow (`.github/workflows/foundry-publish.yml`, manual trigger)
publishes an existing release tag, with a dry run by default:

```bash
gh workflow run foundry-publish.yml -f tag=vX.Y.Z -f dry_run=true
gh workflow run foundry-publish.yml -f tag=vX.Y.Z -f dry_run=false
```
