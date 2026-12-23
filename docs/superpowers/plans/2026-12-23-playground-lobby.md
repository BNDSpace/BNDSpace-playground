# Playground Lobby Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the BNDSpace Playground lobby: a live sandbox solar system that opens every app, with a still version underneath and optional sign-in.

**Architecture:** One Go program renders the page from an embedded app list, so links, language, theme and username are right before any script runs. A small TypeScript bundle draws the WebGL2 scene over the still picture when the device can run it. Sign-in is a server-side OpenID Connect flow with a signed one-hour cookie and no database.

**Tech Stack:** Go 1.27 (`net/http`, `html/template`), `github.com/coreos/go-oidc/v3` v3.22, `golang.org/x/oauth2` v0.38; Vite 8, TypeScript ~5.8, plain WebGL2, `node --test`; Playwright for browser checks.

**Spec:** `docs/superpowers/specs/2026-12-23-playground-lobby-design.md`. Visual reference: `docs/superpowers/specs/playground-lobby/mockup.html` (called "the mockup" below; port its look, not its structure).

## Global Constraints

- App addresses: BNDSphere `https://bndspace.cn`, BBS `https://bbs.bndspace.cn`. Suggested own address: `https://play.bndspace.cn`.
- At most six planets, forming ones included.
- Page without still pictures stays under 300 KB compressed.
- Every visible string exists in `zh-CN` and `en`.
- No requests to other sites from the page. Only the title font is bundled; other text uses system fonts.
- Scopes are exactly `openid profile`. Session lasts one hour. No refresh tokens, no database.
- With `OIDC_ISSUER` unset, the page shows no sign-in button.
- Never mention AI tools in commits, comments or PRs. Work on a branch, not `master`.
- npm script names CI already runs: `format:check`, `lint`, `typecheck`, `test`, `build`.

## Review Focus

1. Back button after flying into an app: the lobby is back to normal, not zoomed in (Task 6).
2. Cmd/Ctrl/middle-click on a planet: opens a new tab, with no flight in this one (Task 6).
3. Extremely slow graphics, over 200 ms a frame: reaches the still version instead of being ignored as an outlier (Task 4).
4. A 32-character username: the header doesn't overflow at 320 px wide (Task 3).
5. Storage and cookies blocked: the lobby still loads and the theme still switches for that visit (Task 6).

## Changes after review

These replace the matching text below.

- Button colours come from a generated `/apps.css`, and Vite inlines nothing, because the security policy refuses inline styles and `data:` files.
- Before leaving for Auth, the server also checks `/healthz` there: discovery comes from Hydra and can work while Auth's own pages are down.
- Orbits: planets, including the bubble's moon, never touch each other or the sun, and the grooves stay inside the title. A planet may pass in front of the title, as in the mockup. `layout` goes by order, so gaps in orbit numbers are fine.
- The governor also measures idle phones, halving the time because every other frame is skipped, and ignores only a single long gap, not a run of them.
- Tests turn off the governor with a script that runs before the page, not with `?quality=fixed`, so nobody can link to it.
- Scene tests read the canvas pixels, not a screenshot, which could show the still picture underneath.
- The Back test runs with the browser's page cache switched on, and checks that it was used.
- Browser tests run the built page through the Go program, so the finished template is always covered.
- Task 8 adds a sign-in round trip over HTTPS in Safari, against a test instance of Auth.

## File Structure

```
go.mod                          module bndspace-playground
cmd/playground/main.go          config from environment, HTTP server, shutdown
internal/apps/apps.go, apps.json    the app list and its rules
internal/web/server.go          routes, headers, static files
internal/web/page.go            page data, language and theme
internal/web/messages.go        zh-CN and en strings
internal/signin/session.go      signed cookies
internal/signin/oidc.go         start, callback, sign out
frontend/index.html             page template, processed by Vite then by Go
frontend/src/style.css
frontend/src/main.ts            picks live or still, wires the page
frontend/src/theme.ts
frontend/src/live/support.ts    can this device run the scene?
frontend/src/live/governor.ts   frame-time watcher
frontend/src/live/orbits.ts     positions, hop, pause
frontend/src/live/camera.ts     framing, project, unproject
frontend/src/live/sand.ts       drawn marks
frontend/src/live/shapes.ts     planet shapes in GLSL
frontend/src/live/shader.ts     builds the scene shader
frontend/src/live/renderer.ts   WebGL2 only
frontend/src/live/lobby.ts      interaction loop
frontend/e2e/*.spec.ts, frontend/scripts/{stills,size}.ts
frontend/public/stills/{day,night}-{wide,tall}.jpg
Dockerfile, Makefile, README.md, .github/workflows/conventional-checks.yml
```

---

### Task 1: App list and server skeleton

**Files:** Create `go.mod`, `cmd/playground/main.go`, `internal/apps/{apps.go,apps.json,apps_test.go}`, `internal/web/{server.go,server_test.go}`. Modify `.github/workflows/conventional-checks.yml`, `.gitignore`.

**Interfaces (produces):**
```go
package apps
type Text struct { Zh string `json:"zh"`; En string `json:"en"` }
type App struct {
  ID string; Name, Description Text
  Status string        // "open" | "forming"
  URL, Colour string   // open apps only; Colour is "#rrggbb"
  Shape string         // key in frontend SHAPES
  Orbit int            // 1..6, 1 is nearest the sun
}
func Parse(b []byte) ([]App, error)  // sorted by Orbit
func Default() ([]App, error)        // embedded apps.json

package web
type Config struct { Dist fs.FS; Apps []apps.App; SignIn *signin.Service /* nil = off */ }
func New(c Config) (http.Handler, error)
```
JSON keys are lower case. Until Task 3, leave `SignIn` out of `Config`.

- [ ] **Step 1: Write failing tests** in `apps_test.go`. `TestDefault`: `Default()` returns BBS orbit 1 shape `bubble` colour `#c23a2b`, BNDSphere orbit 2 shape `layers` colour `#0b56b8`, and `next` orbit 3 shape `pebbles` status `forming`. `TestParseRejects`, one case each: missing `en` or `zh` in name or description; open app with `http://`, empty or hostless URL; open app without a valid colour; forming app with a URL or colour; duplicate id; duplicate orbit; orbit 0 and 7; empty shape; unknown status; unknown JSON field; seven apps.
- [ ] **Step 2:** `go test ./internal/apps` fails to compile.
- [ ] **Step 3: Implement** `Parse` and `Default`. Copy: BNDSphere 社团和活动 / Clubs and activities; BBS 发帖和闲聊 / Posts and chat; 下一颗 还在成形 / Next one, Still forming.
- [ ] **Step 4:** the same command passes.
- [ ] **Step 5: Write failing test** `TestHeaders` in `server_test.go`: `GET /healthz` is 200, and every response has `Content-Security-Policy: default-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`. `GET /assets/x-abc.js` from a `fstest.MapFS` is `public, max-age=31536000, immutable`; `/stills/*` is `max-age=86400`; an unknown path is 404; `POST /healthz` with `Sec-Fetch-Site: cross-site` is 403.
- [ ] **Step 6: Implement** `web.New` with `http.ServeMux` and `http.CrossOriginProtection`. `main.go` reads `ADDR` (default `:8080`), `DIST_DIR` (default `frontend/dist`) and optional `APPS_FILE` (replaces the embedded list; used for the six-planet check), sets read, write and idle timeouts, and shuts down cleanly on SIGTERM.
- [ ] **Step 7:** `go test -race ./...` passes.
- [ ] **Step 8: CI.** In `detect`, add output `go` when `go.mod` exists. Add job `go` ("Go checks"), gated like the others: checkout, `actions/setup-go` pinned to the SHA in BNDSpace-auth's `ci.yml` with `go-version-file: go.mod`, then its gofmt, `go mod tidy -diff`, `go vet ./...` and `go test -race ./...` steps. No sqlc.
- [ ] **Step 9: Commit** `feat: add app list and server skeleton`.

### Task 2: The still page

A complete, usable lobby with no JavaScript.

**Files:** Create `frontend/{package.json,vite.config.ts,tsconfig.json,eslint.config.js,index.html}`, `frontend/src/{main.ts,style.css}`, `frontend/src/assets/` (title font and its OFL text from the spec folder; `LOGO_FULL.webp` and `BNDSpace-LICENSE` from BNDSpace-auth `internal/web`), `internal/web/{page.go,messages.go,page_test.go}`, `frontend/scripts/size.ts`. Modify `internal/web/server.go`.

**Interfaces (produces):** the page's DOM contract, used by all later tasks:
```html
<html lang="zh-CN|en" data-theme="|day|night" data-mode="still">
<div id="scene" aria-hidden="true"></div>        <!-- still picture as CSS background -->
<nav id="planets" hidden> <a class="planet" data-id data-shape data-orbit data-colour href> <!-- forming: <button> -->
<button id="sun" hidden>
<nav id="dock"> <a data-id href>                  <!-- open apps only -->
<button id="theme" hidden>
```
`main.ts` removes `hidden` from `#theme` (still mode) or `#sun` (live mode), so neither shows without JavaScript.
```go
func language(r *http.Request) string // cookie "lang", then Accept-Language, then "zh-CN"
func theme(r *http.Request) string    // cookie "theme": "day", "night" or ""
```

- [ ] **Step 1: Write failing tests** in `page_test.go`, parsing the real `frontend/index.html`. `TestPage`: default render has `lang="zh-CN"`, one `h1` "BNDSpace Playground", a dock link to `https://bndspace.cn` and one to `https://bbs.bndspace.cn`, and no dock entry for `next`. `TestLanguage`: `Accept-Language: en-GB,en` gives `lang="en"` and "Clubs and activities"; cookie `lang=zh-CN` beats it; `fr` gives `zh-CN`; `GET /?lang=en` sets the cookie for a year and redirects 303 to `/`; `?lang=xx` is ignored. `TestTheme`: cookie `theme=day` gives `data-theme="day"`; `theme=x"onload` gives `data-theme=""`. `TestMessages`: both languages have the same keys and no empty values. `TestPageCache`: `Cache-Control: private, no-cache` and `Vary: Cookie, Accept-Language`.
- [ ] **Step 2:** `go test ./internal/web` fails.
- [ ] **Step 3: Implement** the page. `index.html` is Go template source; Vite only rewrites its script and style links. Keep template actions inside text and quoted attribute values, so Vite's HTML parser leaves them alone; `TestPage` also runs against `frontend/dist/index.html` when it exists. `GET /{$}` renders `Dist/index.html`. Hint text, zh: BNDSpace 的大厅。选一颗星球出发，在沙子上画两笔，或者点点太阳。 en: "The BNDSpace lobby. Pick a planet, draw in the sand, or tap the sun." In still mode show only the first two sentences without drawing or sun: 选一颗星球出发。 / "Pick a planet."
- [ ] **Step 4: Styles.** Copy the mockup's colours for `night` and `day`. `[data-theme=day]` and `[data-theme=night]` win; otherwise `prefers-color-scheme` decides. The still picture is `/stills/{day,night}-{wide,tall}.jpg` as a CSS background, `tall` when `max-aspect-ratio: 4/5`, with the theme's flat sand colour behind it. The dock is visible at every size while `data-mode="still"`.
- [ ] **Step 5: Tooling.** Versions follow BNDSphere's `frontend/package.json` where it has them. `test` is `node --test "src/**/*.test.ts"`; set `allowImportingTsExtensions` and `erasableSyntaxOnly`. `build` is `vite build && node scripts/size.ts`; `size.ts` sums gzip sizes of everything in `dist` except `stills/` and exits 1 at 300 000 bytes or more. Add `src/apps.test.ts`: every `shape` in `../internal/apps/apps.json` is one of `bubble`, `layers`, `pebbles` (Task 5 changes this to `SHAPES`).
- [ ] **Step 6:** `go test ./...`, then in `frontend`: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`. All pass.
- [ ] **Step 7: Look at it.** `go run ./cmd/playground` with JavaScript disabled at 1440×900 and 390×844: both apps open, both languages work.
- [ ] **Step 8: Commit** `feat: render the lobby as a plain page`.

### Task 3: Sign-in

**Files:** Create `internal/signin/{session.go,oidc.go,session_test.go,oidc_test.go}`. Modify `internal/web/{server.go,page.go,messages.go,page_test.go}`, `cmd/playground/main.go`, `frontend/index.html`, `frontend/src/style.css`.

**Interfaces (produces):**
```go
type Config struct { Issuer, ClientID, ClientSecret, Origin string; Key []byte }
type User struct { Subject, Name string }
func New(c Config) (*Service, error)              // Key at least 32 bytes; Origin https, or http on localhost
func (s *Service) User(r *http.Request) (User, bool)
func (s *Service) Start(w http.ResponseWriter, r *http.Request)     // GET /signin
func (s *Service) Callback(w http.ResponseWriter, r *http.Request)  // GET /signin/callback
func (s *Service) SignOut(w http.ResponseWriter, r *http.Request)   // POST /signout
func (s *Service) AccountURL() string             // Issuer + "/account"
```
Environment: `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET[_FILE]`, `SESSION_KEY[_FILE]`, `ORIGIN`. All unset: sign-in off. Some unset: the program refuses to start and names the missing one.

- [ ] **Step 1: Write failing tests** in `session_test.go`: a cookie round-trips; one changed byte, another key, or 3601 seconds later gives no user; a sign-in-attempt cookie is not accepted as a session (each signature covers the cookie's name). Cookies are `__Host-session` (3600 s) and `__Host-signin` (600 s), both `HttpOnly; Secure; SameSite=Lax; Path=/`.
- [ ] **Step 2: Implement** `session.go`: base64url JSON plus HMAC-SHA256, compared with `hmac.Equal`, expiry inside the signed value.
- [ ] **Step 3: Write failing tests** in `oidc_test.go` against an `httptest` issuer that serves discovery, JWKS, token and UserInfo and signs ID tokens with a test RSA key:

| Case | Result |
| --- | --- |
| Start | 303 to the issuer with `code`, `S256`, scope `openid profile`, `state` and `nonce` |
| Issuer closed, or silent for longer than 2 s | 303 `/?notice=signin-unavailable`, under 3 s |
| Success | session for the UserInfo `preferred_username`; 303 `/`; attempt cookie cleared |
| `error=access_denied` with valid state | 303 `/?notice=signin-cancelled` |
| Wrong state, no attempt cookie, wrong nonce, wrong audience, wrong issuer, UserInfo subject differs, token endpoint 500 | 303 `/?notice=signin-failed`, no session |
| Sign out | session cleared, 303 `/`; cross-site POST is 403 |

- [ ] **Step 4: Implement** `oidc.go`. `Start` and `Callback` each call `oidc.NewProvider` with a 2 s context: this is also the check that Auth answers. Use `oauth2.GenerateVerifier`, `S256ChallengeOption`, `VerifierOption` and `Endpoint.AuthStyle = oauth2.AuthStyleInHeader`. The library checks neither the nonce nor that UserInfo's subject matches, so compare both. Limit the callback to 10 s in total. Log the kind of failure, never codes, tokens or claims.
- [ ] **Step 5: Page tests, then code.** Off: no sign-in element. Signed out: link 登录 / Sign in to `/signin`. Signed in: `<details>` with the escaped username, a link to `AccountURL()` labelled 账号 / Account, and a sign-out form. The three `notice` values show a message with `role="status"`; any other value shows nothing. Messages: 暂时连不上登录服务，稍后再试。/ Sign-in is unavailable right now. Try again later. · 登录已取消。/ Sign-in was cancelled. · 登录没有成功，请再试一次。/ Sign-in didn't work. Try again.
- [ ] **Step 6:** A 32-character username is cut with an ellipsis; at 320 px wide `document.documentElement.scrollWidth` equals `innerWidth`.
- [ ] **Step 7:** `go test -race ./...` passes. Then run against BNDSpace-auth locally (`make up` there), registering a trusted confidential client with redirect `http://localhost:8080/signin/callback`: sign in, sign out, and use the browser's Back button from Auth's sign-in page. Use Chrome or Firefox: Safari drops `Secure` cookies on `http://localhost`.
- [ ] **Step 8: Commit** `feat: sign in with BNDSpace Auth`.

### Task 4: Scene logic without graphics

**Files:** Create `frontend/src/live/{support,governor,orbits,camera}.ts` and a `.test.ts` for each.

**Interfaces (produces):**
```ts
type Vec3 = [number, number, number]
// support.ts
liveAllowed(e: {webgl2: boolean; reducedMotion: boolean; saveData: boolean}): boolean
// governor.ts
createGovernor(): { scale: number; frame(ms: number): "ok" | "lower" | "stop" }
// orbits.ts
layout(orbits: number[]): { radius: number[]; angle: number[]; size: number }
createOrbits(orbits: number[]): { step(dt: number, paused: boolean): void; hop(i: number): void; positions(): Vec3[]; settled(): boolean }
// camera.ts
type View = { width: number; height: number; dock: number }   // CSS px; dock = height covered by buttons
type Camera = { pos: Vec3; right: Vec3; up: Vec3; forward: Vec3; fov: number; shiftY: number }
frameCamera(v: View, flight: { target: Vec3; size: number; t: number } | null): Camera
project(c: Camera, v: View, p: Vec3): { x: number; y: number; scale: number }
unproject(c: Camera, v: View, x: number, y: number): [number, number] | null   // point on the sand
```

- [ ] **Step 1: Write failing tests.**
  - support: true only when WebGL2 is there and both preferences are off.
  - governor: 600 frames of 16 ms stay `ok` at scale 1. Sustained 30 ms gives `lower` through scales 1, .82, .67, .55, then stays `ok`. Sustained 50 ms ends in `stop`. **Sustained 400 ms ends in `stop` within 200 frames.** One 3000 ms gap changes nothing.
  - orbits: for every count from 1 to 6, over 2000 one-second steps, no two planets come closer than `2.1 * size`, and none reaches the title's inner edge (radius 6.7). `paused` freezes the angles but not a hop. A hop returns to rest within 2 s.
  - camera: `unproject(project(p))` is within 0.001 of sand points at 1440×900, 390×844 and 844×390. At 1440×900, 1024×640, 390×844, 320×568 and 844×390 with a 92 px dock, the title's arc (radius 7.45, half-width 0.9, ±38° around the front) and all six orbits lie inside the view and above the dock.
- [ ] **Step 2:** `npm test` fails.
- [ ] **Step 3: Implement.** Up to three planets: radii 2.85, 4.45, 5.95 and size 1.06, as in the mockup. Four to six: radii evenly from 2.4 to 6.0 with a smaller size that satisfies the test. All planets share one angular speed (0.02 rad/s) and start evenly spread, so they can never collide. Take camera positions from the mockup's `camera()`, then adjust until the framing test passes. Governor: a frame over 22 ms counts +1, a faster one −1; at 30 step down; at the lowest scale only frames over 40 ms count; ignore single gaps over 1000 ms.
- [ ] **Step 4:** `npm test` passes.
- [ ] **Step 5: Commit** `feat: add orbit, camera and speed logic`.

### Task 5: The scene

**Files:** Create `frontend/src/live/{shapes,shader,renderer,sand}.ts`, `frontend/src/live/shader.test.ts`, `frontend/playwright.config.ts`, `frontend/e2e/scene.spec.ts`. Modify `frontend/src/main.ts`, `src/apps.test.ts`, `package.json`, CI workflow.

**Interfaces (produces):**
```ts
// shapes.ts: GLSL body of `vec2 shape_NAME(vec3 p, float t, float hot)`, returning distance and colour id, in a unit sphere
export const SHAPES: Record<"bubble" | "layers" | "pebbles", string>
// shader.ts
fragmentSource(shapes: (keyof typeof SHAPES)[]): string
// renderer.ts
type Frame = { camera: Camera; time: number; day: number; planets: { p: Vec3; hot: number }[]; size: number; radius: number[] }
createRenderer(canvas: HTMLCanvasElement, shapes: string[], title: FontFace): Promise<Renderer | null>
type Renderer = { resize(w: number, h: number): void; marks(c: HTMLCanvasElement): void; draw(f: Frame): void; dispose(): void }
// sand.ts
createSand(): { canvas: HTMLCanvasElement; mark(x: number, z: number, wide: boolean): void; lift(): void; step(dt: number): boolean }  // true = changed
```

- [ ] **Step 1: Write failing tests** in `shader.test.ts`: for 1, 3 and 6 planets the source declares arrays of that length and includes only the shapes in use, each once.
- [ ] **Step 2: Implement** by porting the mockup's shader and splitting `world()` into `SHAPES`. Loops, `P`, `hot` and orbit radii use the planet count. `day` blends night and day as in the mockup. `createRenderer` returns `null` when WebGL2, compiling or linking fails, and logs the shader log. Compile without blocking the page (`KHR_parallel_shader_compile` where available).
- [ ] **Step 3: Playwright.** `webServer` runs the Go program on the built page. Chromium flags: `--use-angle=swiftshader --enable-unsafe-swiftshader`. Script `e2e`: `playwright test`. The page accepts `?quality=fixed`, which turns the governor off, because software drawing is slow.
- [ ] **Step 4: Write failing browser tests** in `scene.spec.ts`: with `?quality=fixed`, `data-mode` becomes `live` with no console errors; the canvas isn't one flat colour; night and day differ. Repeat with an `APPS_FILE` of six apps.
- [ ] **Step 5:** Wire `main.ts`: if `liveAllowed`, create the renderer, draw one frame, then set `data-mode="live"` and fade the canvas in over 400 ms. On any failure leave the page as it is.
- [ ] **Step 6: CI.** Add job `e2e` ("Browser checks"), needing `detect` and both `go` and `frontend`: set up Go and Node, `npm ci`, `npm run build`, `npx playwright install --with-deps chromium`, `npm run e2e`; upload traces on failure.
- [ ] **Step 7:** `npm test && npm run build && npm run e2e` pass. Compare with `day.jpg`, `night.jpg` and `phones.jpg` in the spec folder side by side; differences should come only from the camera and orbit changes in Task 4.
- [ ] **Step 8: Commit** `feat: draw the live sandbox scene`.

### Task 6: Playing with it

**Files:** Create `frontend/src/live/lobby.ts`, `frontend/src/theme.ts`, `frontend/src/theme.test.ts`, `frontend/e2e/lobby.spec.ts`. Modify `frontend/src/{main.ts,style.css}`.

**Interfaces (produces):** `startLobby(renderer: Renderer, onStop: () => void): () => void` (returns cleanup). `theme.ts`: `current(): "day" | "night"`, `toggle(): void`, `onChange(f): void`; writes cookie `theme` for a year with `SameSite=Lax; Path=/`.

- [ ] **Step 1: Write failing browser tests:**
  - Pointing at or focusing a planet makes it hop and pauses the orbits; leaving resumes them.
  - A click opens the address in the same tab within 1 s; Enter opens it without a flight; Cmd/Ctrl-click opens a new tab and this page stays still.
  - The forming planet hops and the address doesn't change.
  - **Back after opening an app shows the normal view**, both when the page was kept in memory (`pageshow` with `persisted`) and when it was reloaded.
  - Dragging on sand leaves a mark that is gone after 25 s of simulated time.
  - The sun switches the theme; a reload keeps it with the right `data-theme` in the HTML itself; with cookies blocked it still switches. With no choice made, changing the device setting changes the scene.
  - `hasTouch`: the dock shows in portrait, landscape and tablet sizes; planets are `aria-hidden` and out of the tab order there, so each app is announced once. Without touch the dock is hidden and planets are in the tab order.
  - Labels move above planets that pass in front of the title. Portrait phones show names only; phones on their side hide the hint.
  - Hiding the tab stops drawing.
- [ ] **Step 2: Implement.** Take motion values from the mockup (`step`, `hot`, `mark`, the fly-in), with the flight at 700 ms. Touch layout uses `(pointer: coarse)`. On touch-first devices draw every second frame after 1.5 s without input and give the governor only full-rate frames. Move elements with `transform` only.
- [ ] **Step 3: Contrast.** With axe-core in Playwright, no violations in still mode, both themes and languages. For text over the scene, sample the pixels behind each label at eight orbit positions and require 4.5:1 against the text's halo or the sand, whichever touches the glyph.
- [ ] **Step 4:** `npm run e2e` passes.
- [ ] **Step 5: Commit** `feat: make the lobby playable`.

### Task 7: Falling back

**Files:** Create `frontend/scripts/stills.ts`, `frontend/public/stills/*.jpg`, `frontend/e2e/still.spec.ts`. Modify `frontend/src/main.ts`, `lobby.ts`, `package.json`.

**Interfaces:** Consumes `onStop` from Task 6. `main.ts` adds `showStill(): void`, the only way back to still mode: cleanup, `data-mode="still"`, dock and `#theme` shown, focus kept on the same app.

- [ ] **Step 1: Write failing browser tests.** The page is in still mode, both apps open and the theme button works when: JavaScript is off (no theme button); WebGL2 is unavailable; the shader fails to compile; reduced motion is on; `navigator.connection.saveData` is true; the governor says `stop`; the graphics context is lost and not restored within 3 s. A context restored within 3 s returns to live. Turning reduced motion on while live switches to still.
- [ ] **Step 2: Implement** `showStill` and the triggers.
- [ ] **Step 3: Stills.** `npm run stills` opens the live page with `?quality=fixed` on the machine's real graphics, hides everything but the canvas, and saves the first frame for day and night at 1920×1200 and 1080×2340, JPEG quality 82. Each file is under 500 KB.
- [ ] **Step 4:** Run it, look at all four, commit them. Loading the live page over the still shows no visible jump at 1440×900 and 390×844.
- [ ] **Step 5:** `npm run e2e` passes.
- [ ] **Step 6: Commit** `feat: fall back to still pictures`.

### Task 8: Ready to run

**Files:** Create `Dockerfile`, `.dockerignore`, `Makefile`, `.env.example`. Modify `README.md`.

- [ ] **Step 1:** `Dockerfile`: build the page with Node, build a static Go binary, and copy both into `gcr.io/distroless/static-debian12:nonroot` with `DIST_DIR=/dist`. CI's Go job runs `docker build`.
- [ ] **Step 2:** `make run` builds the page and starts the program; `make test` runs every check CI runs.
- [ ] **Step 3:** Rewrite `README.md`: run it, add an app (entry, shape, `npm run stills`), every environment variable, registering the client in BNDSpace Auth.
- [ ] **Step 4:** Run the image: page loads, `/healthz` is 200, it runs as non-root, and stops within 5 s.
- [ ] **Step 5: Real devices, with the owner.** An iPhone and a mid-range Android phone, with three and with six planets: note frame rate, warmth after five minutes, touch, and both directions. Nothing is released until this passes.
- [ ] **Step 6: Commit** `docs: explain how to run and extend the lobby`.
