# Contributing

## Branch workflow
- `main` is the stable branch.
- `dev` is the integration branch. **All PRs must target `dev`.**
- Do not push directly to `main` or `dev`.

## Developer flow
1. Clone the repo.
2. Create a short-lived branch from `dev`:
   ```bash
   git checkout dev
   git pull origin dev
   git checkout -b feat/<short-name>
   ```
3. Commit your work and push your branch.
4. Open a Pull Request **into `dev`**.
5. Wait for review and approval from @micha-tech.

## Review & merge authority
- Review and merge authority: **@micha-tech**.
- PRs require approval from the code owner (@micha-tech) before merging.
- Only approved PRs should be merged into `dev`.
- Promotion from `dev` to `main` is performed/reviewed by @micha-tech.
