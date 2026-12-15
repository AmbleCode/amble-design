# Contributing to Amble Design

Thank you for helping. Amble Design is maintained by the Amble team, and this repository is its
source.

## Before you start

- Open an issue describing the change before a large pull request, so we can agree on the
  approach.
- Read [docs/FEATURES.md](docs/FEATURES.md) and [NOTICE.md](NOTICE.md).

## Making a change

- Keep agent operations and panel actions on the same service, so both kinds of edit share one
  revision history.
- Add or change an agent operation in `shared/actions/` with its input and output schema, and
  handle it in `server/actions/`. Keep existing operation names and error codes.
- Use React Native primitives and the host theme in the client. Do not add a brand colour,
  font or logo from another project.
- Add a test beside the code you change, then run `npx tsc --noEmit -p tsconfig.json` and
  `npx vitest run` (see the README for the setup).
- CI builds, tests, packages and drives the add-on against the AmbleCode/Amble commit pinned in
  [.github/workflows/ci.yml](.github/workflows/ci.yml).
- A file that should ship must be listed in
  [.github/package/product.json](.github/package/product.json); packaging fails otherwise.

## Third-party material

Do not copy code, text, images or presets from another project without checking its licence
first. Only MIT, Apache-2.0 or similarly permissive material is accepted, and the pull request
must update [NOTICE](NOTICE), [NOTICE.md](NOTICE.md) and, for presets,
[presets/provenance.json](presets/provenance.json).

## Licence of contributions

By contributing you agree that your contribution is licensed under the Apache License 2.0 of this
repository.

## Contact

Questions: support@lyrestudio.net
