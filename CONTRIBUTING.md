# Contributing to ThreadGardenX

Thanks for helping! A few things to know:

- **License.** ThreadGardenX is licensed under the GNU AGPL v3 (`LICENSE`).
  By submitting a pull request you agree that your contribution is licensed
  under the same terms.
- **Before you start** something large, open an issue to discuss it.
- **Development setup, commands and project rules** (security, theming,
  schema changes in both TypeScript and Rust) are in `docs/DEVELOPMENT.md`;
  the design is described in `docs/ARCHITECTURE.md`.
- **Before opening a pull request**, run `npm run verify` and `npm run e2e`.
  New behaviour needs tests. Changes to the file format need fixtures in
  `fixtures/` and an update to Appendix A of the manual (`manuals/`).
- **New dependencies** need a line in `docs/DEPENDENCIES.md`, an
  AGPL-compatible license (`cargo deny check` enforces the allow-list), and a
  refresh of `THIRD_PARTY_LICENSES.md` (`node scripts/third-party-licenses.mjs`).
- **Security issues:** please don't open a public issue; see `SECURITY.md`.
