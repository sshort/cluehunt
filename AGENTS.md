# Repository instructions

- For every new feature, create a branch and open a pull request targeting `main`.
- Merge feature work into `main` through its pull request. Do not push feature commits directly to `main`.
- Pushing to `main` runs `.github/workflows/publish-image.yml`: tests and build, image publication to GHCR, then Coolify deployment when `GHCR_DEPLOY_READY` is enabled. Check the workflow result after merging.
- Keep user-facing app URLs and access instructions in `README.md`; keep deployment setup and rollback steps in `docs/BUILD_PLAN.md`.
