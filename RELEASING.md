# Releasing

Releases are published to npm by the [Release workflow](.github/workflows/release.yml)
when a version tag is pushed. It uses
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers), so no npm
token is stored in GitHub, and npm adds a provenance statement that links each
version to the commit and workflow that built it.

## One-time setup

A maintainer of `@kevit/mask` on npmjs.com adds GitHub Actions as a trusted publisher:

1. Open the package on npmjs.com, then **Settings** → **Trusted Publisher**.
2. Choose **GitHub Actions** and enter:
   - Organization or user: `kevit-io`
   - Repository: `mask`
   - Workflow filename: `release.yml`
   - Environment: leave empty
3. Save.

Optionally, under **Publishing access**, choose to require 2FA and disallow
tokens, so the workflow is the only way to publish without 2FA.

## Each release

1. Merge a PR that sets `version` in `package.json` and `package-lock.json`
   and adds a `## <version> (<date>)` section to `CHANGELOG.md`.
2. Tag the merge commit on master and push the tag:

   ```sh
   git checkout master && git pull origin master
   git tag v2.4.0 && git push origin v2.4.0
   ```

3. The workflow checks that the tag matches `package.json` and is on master,
   runs the checks, publishes to npm and creates the GitHub release from the
   changelog section.

If the workflow fails before `npm publish`, fix the problem, delete the tag
(`git push origin --delete v2.4.0 && git tag -d v2.4.0`) and tag again.
