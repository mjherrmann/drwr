#!/usr/bin/env node
if (process.env.npm_package_name && process.env.npm_package_name !== "drwr") {
  process.exit(0);
}
console.error(`The root "drwr" workspace is private and is not published to npm.

Publish @drwr/* packages with the workspace runner instead:

  npm run publish:full -- --no-git --no-bump
  npm run publish

Set NPM_TOKEN in this directory (see .envrc.example). Do not run bare "npm publish" here.`);
process.exit(1);