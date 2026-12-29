# One-time setup scripts

Run manually when bootstrapping the monorepo — not part of `npm run` day-to-day tasks.

## Register npm trusted publishing (GitHub Actions → `ci.yml`)

[`register-npm-trusted-publishers.mjs`](register-npm-trusted-publishers.mjs) runs `npm trust github` for each package in `PUBLIC_PACKAGES.txt`.

### Why E403 happens

`npm trust` is a **governance** call. **Granular Access Tokens** (from npmjs.com → **Access Tokens**, including “bypass 2FA”) always get **403** on `/-/package/.../trust`.  
Pasting `npm_…` into `.npm-trust-userconfig` does **not** work.

You need a **browser login session** in `.npm-trust-userconfig` only. The register script **never writes**
that file. Since Dec 2025, `npm login` session tokens also look like `npm_…` — do not paste your
direnv **`NPM_TOKEN`** (publish GAT) into `.npm-trust-userconfig`; it is a different credential.

### CLI (recommended)

```bash
npm --version   # 11.15.0+
direnv deny     # if .envrc.local exports NPM_TOKEN — required before login

node scripts/one-time/npm-trust-login.mjs
# Browser opens — log in as @drwr owner (mjherrmann), finish 2FA there.

node scripts/one-time/register-npm-trusted-publishers.mjs --dry-run
node scripts/one-time/register-npm-trusted-publishers.mjs
# One run registers all ~20 PUBLIC_PACKAGES.txt names (not one-by-one in the UI).
# Confirm prompts; enter authenticator OTP if asked (do not pass -y on first run).
# After the first package succeeds: node scripts/one-time/register-npm-trusted-publishers.mjs -y

rm -f .npm-trust-userconfig .npm-trust-projectconfig
```

Verify: `NPM_CONFIG_USERCONFIG=.npm-trust-userconfig npm trust list @drwr/doc-engine` (before deleting the session file).

### UI fallback (if CLI still 403s)

For each package (or start with one):

1. https://www.npmjs.com/package/@drwr/doc-engine → **Settings** → **Trusted Publisher**
2. Provider: **GitHub Actions**
3. Repository: `mjherrmann/drwr`, workflow filename: `ci.yml`
4. Allow **publish** (CI runs `npm publish`)

Repeat for other `PUBLIC_PACKAGES.txt` names, or use the script after login is fixed.