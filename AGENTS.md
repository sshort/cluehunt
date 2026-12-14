# Repository instructions

- For every new feature, create a branch and open a pull request targeting `main`.
- Merge feature work into `main` through its pull request. Do not push feature commits directly to `main`.
- Pushing to `main` runs `.github/workflows/publish-image.yml`: tests and build, image publication to GHCR, then Coolify deployment when `GHCR_DEPLOY_READY` is enabled. Check the workflow result after merging.
- Keep user-facing app URLs and access instructions in `README.md`; keep deployment setup and rollback steps in `docs/BUILD_PLAN.md`.

# Hunts repo (`../cluehunt-hunts`)

- Hunt content lives in the sibling repo `../cluehunt-hunts` (https://github.com/sshort/cluehunt-hunts, private), one folder per hunt: `<name>/<name>.hunt.json`, with that hunt's `images/` and `sources/` beside it. See its `AGENTS.md`.
- Where a file goes: anything made from, or pointing at, this repo's own files stays here; anything that is purely one hunt's content goes to `../cluehunt-hunts`. So the Christmas print guides (`hunts/christmas-carol-mask.md`, `hunts/christmas-present-fold.md`) and their pictures (`hunts/img/`, drawn by `scripts/parcel-pictures.py` from `public/printables/`) stay in `hunts/` and change in the same PR as the print files.
- This repo keeps only the two desk hunts in `hunts/` (`desk-general-knowledge`, `desk-computer-geeks`). The API image carries `hunts/` and the server offers them as **New game → An example hunt**. Don't add other hunts here: put new hunts, hunt images and the notes a hunt was written from in `../cluehunt-hunts`. Specs for app features (such as `cluehunt_xmas_mini-games.txt`) and the original plan (`Treasure_Hunt_Master.md`) stay here.
- Tests must not read from `../cluehunt-hunts` (CI only checks out this repo). Use the frozen copies in `test/fixtures/`.
- `npm run pull-hunts -- --dir ../cluehunt-hunts` pulls server games into the hunts repo; `npm run push-hunt -- ../cluehunt-hunts/<name>/<name>.hunt.json` sends one back as a draft. Changing a hunt file in either repo doesn't change the game on the server.
