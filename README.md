# BNDSpace Playground

The lobby of BNDSpace: a small solar system in a sandbox, where every planet is an
app. It links to [BNDSphere](https://bndspace.cn) and the
[BBS](https://bbs.bndspace.cn), and to whatever comes next. No app depends on it.

The page arrives as a still picture with ordinary links. Browsers that can draw the
live scene draw it on top. Signing in with BNDSpace Auth is optional.

## Run it

You need Go 1.27 and Node.js 22.18 or later.

```sh
make run     # http://localhost:8080
make test    # what CI checks, except the npm audit, Semgrep and the image
make image   # builds the container
docker run --rm -p 8080:8080 bndspace-playground
```

## Add an app

1. Add an entry to `internal/apps/apps.json`. An app that isn't ready is
   `"status": "forming"` and has no `url` or `colour`. White text must be readable
   on `colour`. There is room for six planets.
2. Use a `shape` from `frontend/src/live/shapes.ts`, or write a new one there.
3. Run `cd frontend && npm run build && npm run stills` on a computer with real
   graphics, look at the four pictures in `frontend/public/stills`, and commit them.

## Sign-in

In BNDSpace Auth, register a **confidential**, **trusted** application with the
scopes `openid` and `profile` and the redirect address `ORIGIN/signin/callback`.
Then set all of these. Each can be read from a file by adding `_FILE` to its name.

| Setting | Meaning |
| --- | --- |
| `OIDC_ISSUER` | Address of BNDSpace Auth |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | From the registration |
| `ORIGIN` | This site's own address, without a path |
| `SESSION_KEY` | At least 32 random characters. Changing it signs everyone out. |

With none of them set, there is no sign-in button. Browsers accept the sign-in
cookies over HTTPS only, except on this computer (`http://127.0.0.1:8080`), where
Safari refuses them too.

`ADDR` is the address to listen on, and `DIST_DIR` is where the built page is.
`GET /healthz` answers when the server is up.

## Where things are

- `cmd/playground`, `internal/`: the server, the app list and sign-in.
- `frontend/`: the page. `src/live/` is the scene and `e2e/` has the browser tests.
- `docs/superpowers/specs/`: why it is the way it is.
