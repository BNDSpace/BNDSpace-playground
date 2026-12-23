# BNDSpace-playground

Playground for BNDSpace, separate from but related to BNDSphere.

CI uses the same checks as BNDSphere and starts once a project exists:

- `backend/pyproject.toml`: uv with a committed `uv.lock`, code in `backend/app`; runs Ruff and mypy, plus an Alembic head check if `backend/alembic.ini` exists.
- `frontend/package.json`: npm with a committed `package-lock.json`; needs the scripts `format:check`, `lint`, `typecheck`, `test` and `build`.
