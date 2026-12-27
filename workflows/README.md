# Activate GitHub Actions workflows

GitHub OAuth apps require the extra `workflow` scope to write files directly into `.github/workflows/` via API. These files are staged here so they can be enabled in seconds without re-authorizing the app:

## Via GitHub web UI (fastest)

1. Open `ci.yml` from this folder -> click **Raw** -> copy its content.
2. Go to repository root -> **Add file** -> **Create new file** -> name it `.github/workflows/ci.yml` -> paste -> **Commit changes**.
3. Repeat for `workflows/release-please.yml` -> save as `.github/workflows/release-please.yml` (optional: automatic release & changelog PRs).

## Via git locally

```bash
git clone https://github.com/Ditthtzyriness/devtools-id.git
cd devtools-id
mkdir -p .github/workflows
cp workflows/ci.yml .github/workflows/ci.yml
cp workflows/release-please.yml .github/workflows/release-please.yml
git add .github/workflows
git commit -m "ci: enable CI and release-please workflows"
git push origin main
```

Once `ci.yml` is active in `.github/workflows/`, you can add the CI badge to the top of `README.md`:

```markdown
[![CI](https://github.com/Ditthtzyriness/devtools-id/actions/workflows/ci.yml/badge.svg)](https://github.com/Ditthtzyriness/devtools-id/actions/workflows/ci.yml)
```
