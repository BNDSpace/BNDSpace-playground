# Connect BNDSphere to BNDSpace Auth

Status: draft for the owners of BNDSphere and BNDSpace Auth. The playground
owner has decided the direction: connect the two, then phase out BNDSphere's
own login. Items marked **(proposed)** still need the owners' agreement.

**Not ready to share.** The lobby comes first. An independent review found gaps
to close before this goes to the owners:

- A temporary password issued by an admin counts as proof of owning an account,
  so whoever holds it could connect that account for good.
- At stage 3, sessions started with the old login keep working, and changing a
  password starts a new one.
- New accounts would stop at BNDSphere's checks for a password, a verified email
  and its own agreements.
- Alumni who aren't in Auth can't register there, so stages 3 and 4 lock them
  out. So does deleting an Auth account and registering again.
- Turning the setting back does not restore changed names and student IDs, or
  give accounts created through Auth another way in.
- While Auth is down, private pages stay readable for the whole session.
- Auth's first request for ongoing access needs `prompt=consent`.
- Also unsettled: a connection finishing after a ban or password reset, disputed
  student IDs, a refresh token lost midway, old edit requests overwriting Auth's
  details, and leadership changing between the check and the publish.

## Why

- One account across BNDSpace. The playground, BNDSphere and later apps share
  one sign-in.
- Club sites, the first playground app, needs to know who leads each club.
  BNDSphere knows; BNDSpace Auth does not.
- BNDSphere accepts student IDs without checking them
  ([issue #205](https://github.com/colinxu2020/BNDSphere/issues/205)), so
  someone can claim another student's ID. Auth checks IDs against the school
  roster.

## What stays the same

BNDSphere keeps its own users, roles, bans, clubs and memberships. Auth says who
someone is; BNDSphere still decides what they may do. Auth's own administration
roles are never copied.

## Before anything ships

BNDSpace Auth has to be running in production: a public address, the school
roster imported, real email, backups and its agreements approved. No address
for it was found under `bndspace.cn` on 2026-12-23. From the moment BNDSphere
depends on it, Auth being down means nobody can newly sign in to BNDSphere.

BNDSphere is registered in Auth as a trusted confidential client with the
scopes `openid profile real_name identity enrollment education student_id
offline_access`.

## Connecting accounts

BNDSphere stores Auth's permanent subject (`sub`) on the user, unique, empty
until connected. The issuer is fixed by configuration, and a token from any other
issuer is rejected. Changing issuer later is a migration.

| Situation | What happens |
| --- | --- |
| Signed in to BNDSphere the old way | "Connect BNDSpace account" asks for the BNDSphere password again, then goes to Auth. On return, the two are connected. |
| Signs in through Auth, already connected | Signed in to the connected BNDSphere account. |
| Signs in through Auth, not connected | Asked: "Do you already have a BNDSphere account?" Yes: enter its username and password to connect. No: a new account is created from Auth's details. |
| That BNDSphere account or that `sub` is already connected | Refused with an explanation. An admin can disconnect a wrong link, and the action is recorded. |

**Accounts are never connected automatically**, not by student ID, email, name or
username. BNDSphere's student IDs are unverified, so matching on them would hand
an account, and possibly a club, to whoever typed the ID first. Connecting always
requires proving control of both accounts.

Someone who forgot the old password uses the existing reset, or asks an admin.

### Details from Auth

- On connecting and on each sign-in, real name, student ID and grade come from
  Auth and can no longer be edited in BNDSphere.
- **A verified student ID wins.** If another, unconnected account holds that ID,
  the ID is removed from that account, which is notified and must connect or
  correct it. If a connected account holds it, sign-in stops and an admin is
  told, because Auth should never verify one ID for two people.
- Staff have no student ID or grade. BNDSphere's "complete your profile" step
  must not block them.
- Grade: Auth's grade 7 to 12 maps to BNDSphere's grade, and division 国际部 to
  the `inter_` values **(proposed; confirm the meaning of `inter_`)**.
- A new account takes Auth's username. If BNDSphere already has it, the person
  picks another. Existing usernames don't change.

## Sessions

- After Auth confirms the person, BNDSphere issues its own session cookie
  exactly as it does today.
- Auth requires apps to recheck access at least hourly. BNDSphere keeps a refresh
  token for each session, encrypted, and rechecks when a session is used more
  than an hour after its last check **(proposed)**. Auth replaces the token
  every time it is used, so only one worker may refresh a session at once.
- If Auth says access has ended, the BNDSphere session ends.
- If Auth can't be reached, reading continues but changes are refused until the
  check succeeds.
- Auth asks each person once to approve this ongoing access, even for a trusted
  app.
- Signing out of BNDSphere ends only that BNDSphere session.
- Bans in BNDSphere work as they do now, whichever way someone signs in.

## Telling the playground who leads a club

One private, read-only endpoint:

`GET /api/v1/integrations/auth-subjects/{sub}/led-clubs`

It returns `club_id`, `name` and `membership` (`president` or `vice_president`)
for every club with status `normal` that the connected user leads.

- An unknown, unconnected or banned person gets an empty list. The caller can't
  tell which.
- Being a BNDSphere `admin` or `dev` does not count as leading a club.
- It requires a separate secret held only by the playground's server, compared
  in constant time and replaceable without downtime. Browser sessions are not
  accepted.
- It returns no other personal details.

The playground asks when a leader opens club sites and again before each publish.
If BNDSphere can't be reached, publishing waits, and sites already published
stay online.

## Phasing out the old login

| Stage | What people see | Move on when |
| --- | --- | --- |
| 0. Ready | Nothing. Code is in place behind a setting. | Auth is live; test accounts pass every case above |
| 1. Leaders and staff | "Sign in with BNDSpace" beside the old login. Club leaders and staff are asked to connect. | All club leaders and staff who are active have connected |
| 2. Everyone | Everyone is prompted. New accounts can only be created through Auth. A closing date is announced at least four weeks ahead **(proposed)**. | The date arrives and at least 95% of accounts used in the last 60 days are connected **(proposed)** |
| 3. Auth only | The old password can only be used to connect an account. | One school term has passed **(proposed)** |
| 4. Removed | Passwords, registration, email codes and reset are deleted from BNDSphere. | |

Stages 1 to 3 can be reversed with the setting. Stage 4 can't, so it needs a
fresh backup. A command run on the server can open a session for one named `dev`
account, for the case where Auth is down and BNDSphere needs fixing.

Draft [PR #216](https://github.com/colinxu2020/BNDSphere/pull/216) adds email
codes and passkeys to the login being removed. Proposal: pause it. If passkeys
are still wanted, they belong in Auth, where every app benefits.

## Checks

- Every row of the connection table, and each one attempted twice at once.
- A stolen or replayed return from Auth: wrong state, nonce, issuer, audience or
  subject.
- Someone who claimed another student's ID cannot reach that student's account
  or clubs at any stage.
- Two workers rechecking one session at the same moment.
- Auth down at each point: sign-in, return, recheck.
- A president who is replaced or banned gets an empty list on the next request.

## Approaches considered

| Approach | For | Against |
| --- | --- | --- |
| **Prove both accounts once (chosen)** | Safe with unverified data | Everyone has one extra step |
| Match by student ID | No step for most people | Lets an impostor take over an account |
| Match by verified email | Fewer steps | Many accounts have no verified email, and shared or reused addresses would connect the wrong person |

## Questions for the owners

**BNDSphere**
1. Do you agree to phase out the built-in login, on roughly these stages?
2. Do the `inter_` grades mean 国际部?
3. Who uses BNDSphere but would not be on the school roster or be invited as
   staff? They would lose access at stage 3.

**BNDSpace Auth**
1. When and where can it run in production?
2. Is hourly rechecking with refresh tokens what you intend for an app with
   sessions lasting days?
3. Can BNDSphere and the playground both be registered as trusted?
