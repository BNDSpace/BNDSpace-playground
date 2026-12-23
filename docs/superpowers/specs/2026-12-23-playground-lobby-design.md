# BNDSpace Playground: lobby design

Status: approved.
designer, not requested, and are open to change.

## What it is and why

BNDSpace is growing into several apps. BNDSphere is for management and looks
plain on purpose. The playground is the opposite: an inviting lobby that shows
every app together, so people discover what exists and enjoy arriving.

It is a lobby, not a gate. BNDSphere stays at `bndspace.cn` and every other app
can also be opened directly. Nothing depends on the playground being up.

## Goals

- Anyone who lands here understands at once that this is the BNDSpace
  playground and can open any app in one action.
- It is worth looking at, and playful before anything is clicked.
- Adding an app is a small change in this repo, wherever the app's code lives.
- It works on phones, in light and dark, and on devices that can't run the
  live scene.

## Not in the first version

- News or activity from the apps, notifications, search, analytics.
- Seeing other visitors.
- Changes to BNDSphere, the BBS or BNDSpace Auth.
- Club sites, the first app in this repo. It gets its own design.

## What would make it a failure

- Someone can't find or open an app because of the visuals.
- It feels like a generic space website: black sky and glossy balls.
- It drains or overheats a phone.
- Apps shown as words, or student figures. Both were rejected. The raised
  "Playground" title is different: it names the place, and was approved in the
  mockup.

## The scene

A solar system built in a playground sandbox. `playground-lobby/mockup.html`
is the visual reference for look, colour, motion and proportions; the pictures
beside it show day, night and phone. The mockup is throwaway code: match what
it looks like, not how it is written.

- **Sun:** the only strong light. Planets and the title cast shadows away from it.
- **Orbits:** grooves raked into the sand. Planets move slowly along them.
- **Planets:** one per app, shaped for what the app does. BNDSphere is a globe
  of stacked coloured layers. BBS is a speech bubble with a moon. The next app
  is pebbles gathering around a core, labelled 下一颗 / 还在成形.
- **Title:** "Playground" in raised letters along the front orbit.
- **Labels:** each planet's name and one line about it. A label moves above its
  planet when the planet passes in front of the title.

| Action | Result |
| --- | --- |
| Point at or focus a planet | It hops; all orbits pause |
| Open a planet | The view flies in for under a second, then goes to the app in the same tab |
| Open with the keyboard | Goes straight there, no flight |
| Open the forming planet | It hops and goes nowhere |
| Move over or drag on the sand | Leaves a mark that fades in about 20 seconds |
| Press the sun | Switches day and night |

Coming back with the browser's Back button must show the normal lobby, not the
end of the flight.

## Day and night

Both are the same scene under different light.

- **Night:** deep blue sand, golden light, star-like glints, yellow title.
- **Day:** pale sand, lavender shadows, blue title, dark text.

The first visit follows the device setting, and keeps following it until the
visitor presses the sun. After that the choice is remembered in the browser.
The right theme must be there from the first paint, with no flash.

## Phones

Portrait screens get their own framing: the view is from higher up and the
scene sits in the upper part of the screen. Planet labels show the name only.

Planets drift, so they are poor touch targets. On every touch-first device, in
either direction and including tablets, each open app also has a fixed button.
Upright, they sit in a row at the bottom: two fit across a phone, and the row
scrolls sideways when there are more. On wide screens they stack in the bottom
right corner, beside the title. The buttons and the planets do the same thing.

Phones on their side use the desktop view without the hint text.

## Speed and battery

- Desktop aims for 60 frames per second.
- Phones draw at half rate after 1.5 seconds without interaction.
- If frames stay slow, resolution drops in steps. If it is still slow at the
  lowest step, the page switches to the still version.
- Drawing stops when the tab is hidden.
- The page, without still pictures, stays under 300 KB compressed **(my call)**.

## The still version

This is the base of the page, not an error screen. The page always arrives as
a still picture of the lobby plus ordinary links. The live scene is drawn on
top once its first frame succeeds. The still version therefore stays in place
when:

- the browser has no WebGL2, or the scene fails to start;
- the graphics connection is lost and does not recover;
- the scene is too slow even at the lowest resolution;
- the visitor asks for reduced motion or reduced data;
- JavaScript is off or fails to load.

There are four pictures: day and night, each wide and tall. They contain no
labels. The fixed app buttons appear on every screen size here, and a
plain day/night button in the header replaces the sun. That button needs
JavaScript; without it, the page follows the device setting.

A script renders the four pictures from the live scene, so they can be redone
whenever a planet is added. They are committed to the repo.

## Apps

One file in the repo lists the apps. Each entry has: an id, name, one-line
description, status (`open` or `forming`), planet shape and orbit. Open apps
also have an address and a button colour. A forming app has neither. Names and
descriptions are in Chinese and English.

To add an app: add an entry, choose an existing shape or write a new one, rerun
the pictures. Automated checks reject a missing translation, an open app without
an HTTPS address, a duplicate id or orbit, or an unknown shape.

Every app has a planet. The scene has room for six, counting forming ones
**(my call)**, and speed is checked with six, not three. The automated checks
reject a seventh, because fitting more is a design decision: probably a second
ring system or smaller worlds.

BNDSphere's address is `https://bndspace.cn` and the BBS is at
`https://bbs.bndspace.cn`.

## Sign-in

Looking around and opening apps never requires an account.

Signing in goes through BNDSpace Auth using OpenID Connect, following
`docs/oidc.md` in that repo. Once signed in, the header shows the username
instead of 登录. The practical benefit is that the visitor now has a BNDSpace
Auth session, so other apps that use it can skip the password.

BNDSphere has its own login today, so it will still ask. The page must not
claim otherwise.

- BNDSpace Auth does not allow token requests from browser pages, so a small
  server in this repo handles the exchange.
- The playground is registered as a confidential client with the scopes
  `openid profile`. It never requests real names, email or student details.
- It is marked as trusted in BNDSpace Auth **(my call)**, so people are not
  asked to approve BNDSpace's own lobby.
- The session is a signed, HTTP-only cookie holding the subject and username.
  It lasts one hour and there are no refresh tokens and no database
  **(my call)**. After an hour, pressing 登录 returns immediately if the
  BNDSpace Auth session is still alive. This also meets Auth's rule to recheck
  access at least hourly.
- The username opens a small menu: the BNDSpace account page, and sign out.
  Signing out ends only the playground session.
- Before leaving the lobby, the server checks that BNDSpace Auth answers, with a
  short time limit. If it doesn't, the visitor stays in the lobby and sees a
  short message.
- If Auth sends back an error, or the exchange afterwards fails, the visitor
  returns to a working lobby with a message and can try again.
- A failure on Auth's own pages shows Auth's error page; the playground can't
  change that. Auth's sign-in page has no cancel button, so leaving it means
  going back in the browser. That must return to a working lobby.

## How it is built

- `frontend/`: Vite and TypeScript, with plain WebGL2 and no UI framework
  **(my call)**: it is one page. It provides the npm scripts CI already expects.
- One Go program at the repo root (`cmd/playground`, `internal/`) serves the
  built page and the sign-in routes, laid out like BNDSpace-auth. The first app,
  club sites, joins the same program later under its own design and brings
  Postgres with it. The lobby itself needs no database. The session signing key,
  client secret, issuer and public address come from the environment or secret
  files.
- CI gains two things: a Go job (formatting, tidy, vet and tests with race
  detection), skipped until `go.mod` exists; and
  a browser with software WebGL2 in the frontend job, to compile the scene.
- One container image runs the whole thing. Release and deployment are set up
  once there is a host to deploy to.
- Suggested address: `play.bndspace.cn`.

## Language and access

- Chinese and English **(my call)**, chosen from the browser setting, with a
  switch in the header. The choice is remembered.
- Every app can be reached by keyboard and screen reader through real links.
  The scene itself is hidden from screen readers.
- Text meets WCAG AA contrast in both themes, including over sand.
- The title font is Bagel Fat One (SIL Open Font License), bundled with only the
  letters it needs. All other text uses the device's own fonts.
- The logo is the one BNDSpace-auth uses, copied with its licence file as that
  repo does.

## Checks before release

- The app list rules, theme choice and still-version triggers have tests.
- Sign-in is tested against a stand-in issuer: success, issuer unreachable,
  error returned, wrong state, wrong nonce, mismatched subject, expired session.
- The scene's graphics code is compiled in a real browser in CI.
- It is tried on a real iPhone and a real mid-range Android phone for speed,
  heat and touch, with six planets. This has not been done yet.

## Approaches considered

| Approach | For | Against |
| --- | --- | --- |
| **One live scene, with a still version underneath (chosen)** | Every screen and theme stays in step; an app is added once | Needs care on weak devices |
| Live on desktop, still pictures on phones | Lightest for phones | Phones lose the play; more pictures per app |
| Ready-made 3D models | Easier for a 3D artist to extend | Larger download; the sand must be rebuilt |

## Left to the builder

Code structure, library versions, exact timings and thresholds within the
limits above, picture format and sizes, and the wording of small messages.
