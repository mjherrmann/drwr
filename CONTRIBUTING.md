# Contributing

Thank you for your interest in improving this project.

## License for contributions

By submitting a contribution (pull request, patch, issue with code, or other material you intend to be included in the project), you agree that:

1. Your contribution is your original work or you have the right to submit it.
2. You license your contribution under the same terms as this project: the [PolyForm Noncommercial License 1.0.0](LICENSE).
3. You grant the project maintainer the right to include your contribution in **commercial license offerings** and other distributions of the software, without additional compensation, solely to the extent needed to operate and license the project as a whole.

If you cannot accept these terms (for example, because your employer requires a Contributor License Agreement with different wording), contact **[michael@srcinnovation.com.au](mailto:michael@srcinnovation.com.au)** before contributing so we can discuss an alternative CLA.

## Dependencies and license compatibility

This project is distributed under a **source-available, non-commercial** license. When adding dependencies:

- Avoid **copyleft** licenses (GPL, AGPL, LGPL, SSPL, and similar) unless explicitly reviewed and approved—they may impose obligations that conflict with offering separate commercial licenses.
- Prefer permissive licenses (MIT, ISC, Apache-2.0, BSD) for libraries you add.
- Before opening a PR that adds or upgrades dependencies, run a production license audit from the repository root after `npm install`:

  ```bash
  npx license-checker --production
  ```

  Flag any GPL-family or other strong copyleft packages in the PR description.

Maintainers periodically re-check production dependencies with `license-checker` or equivalent tooling.

## Code review

Follow existing code style and conventions in the packages you touch. Keep changes focused. Include tests when behavior changes.

## Questions

For contribution questions unrelated to commercial licensing, open a GitHub/Origin issue. For commercial licensing, see [COMMERCIAL_LICENSE.md](COMMERCIAL_LICENSE.md).