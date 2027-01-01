# Sign-in flows: how Amplify behaves and how the app handles it

A reading guide for the login, sign-up, verify and forgot-password screens. It covers what each
Amplify helper does, every flow the screens go through, and why the code handles each one the way it
does.

**How this was checked.** The Amplify rows were read from the installed source
(`@aws-amplify/auth` 6.21.2, `aws-amplify` 6.22.2), not from memory. Anything that was not checked is
marked **(not verified)**. Nothing here has been exercised against the real pool except what the
"Tested" notes say.

---

## 1. The three layers

```
Page      decides WHERE TO GO            LoginPage, SignUpPage, VerifyEmailPage, ForgotPasswordPage
  │ passes onDone down
Form      fields + error text            SignInForm, SignUpForm, ConfirmSignUpForm, ResetPasswordForm
  │ calls
Submit    talks to Cognito, returns      submitSignIn, submitSignUp, submitCode, requestResetCode
function  a short OUTCOME, or throws
  │
Amplify (aws-amplify/auth) ──► Cognito
```

The submit function turns Cognito's many possible answers into a few words. The form shows errors.
The page chooses the next screen. A form never knows which page comes next.

---

## 2. What each Amplify helper does

### `signIn({ username, password })`
Returns `{ isSignedIn, nextStep }`. It does **not** throw for the two "account problem" cases below:
Amplify catches those errors itself and returns them as a step (`getSignInResultFromError`).

| Answer | Meaning |
|---|---|
| `isSignedIn: true` | Logged in, tokens saved, `signedIn` Hub event sent |
| `nextStep: CONFIRM_SIGN_UP` | The email was never verified (Cognito's `UserNotConfirmedException`) |
| `nextStep: RESET_PASSWORD` | Cognito requires a password reset (`PasswordResetRequiredException`), e.g. an admin reset the account |
| other steps (MFA, new password required, ...) | Not used by this pool; the app treats them as unsupported |

It **throws** for everything else: `NotAuthorizedException` (wrong password; with
`preventUserExistenceErrors` an unknown email looks the same), too many attempts, network errors, and
`UserAlreadyAuthenticatedException` when this browser already holds a session.

### `signUp({ username, password, options })`
Creates the account (unconfirmed) and makes Cognito email a code. With `autoSignIn: true` Amplify also
keeps, **in memory only** (a plain JavaScript variable, gone on reload), the username, Cognito's
session and the credentials needed to log in later.
Throws `UsernameExistsException` if the email is taken, by a finished **or** an unfinished account.

### `confirmSignUp({ username, confirmationCode })`
Checks the code. Returns a `nextStep`:

| `signUpStep` | Meaning |
|---|---|
| `COMPLETE_AUTO_SIGN_IN` | Code is right, **and** Amplify still remembers this sign-up (same page load, same username string): call `autoSignIn()` to finish |
| `DONE` | Code is right, nothing to resume (page was reloaded, or the sign-up started elsewhere) |

Throws `CodeMismatchException`, `ExpiredCodeException`, and for an account that is already confirmed a
`NotAuthorizedException` whose message says it is confirmed.

### `autoSignIn()`
Logs the user in using what `signUp` remembered. Throws `AutoSignInException` if the flow was never
started, or was cancelled or completed. It is a bonus: the email is verified either way.

### `resendSignUpCode({ username })`
Asks Cognito to email a new confirmation code. Works only for an account that was never confirmed;
for a confirmed one Cognito refuses. **(not verified: the exact error name; the app does not depend on
it, any failure counts as "refused")**. It can also fail for sending too often.
**Tested on dev (2026-12-04): a new code replaces the old one, only the latest code works.** So every
re-send (login of an unverified account, the resend button) cancels the previous email.
CloudTrail showed two `ConfirmSignUp` calls failing with `CodeMismatchException` (the older codes),
then one succeeding with the newest.

### `resetPassword({ username })` and `confirmResetPassword({ username, confirmationCode, newPassword })`
`resetPassword` emails a code and returns `nextStep.resetPasswordStep:
'CONFIRM_RESET_PASSWORD_WITH_CODE'` (the app ignores it, because the form moves to step two itself).
`confirmResetPassword` sets the new password. Throws `CodeMismatchException`, `ExpiredCodeException`,
`InvalidPasswordException`, `LimitExceededException`.

### `fetchAuthSession()`
Returns the stored tokens, **refreshing them first if the ID or access token has expired**.

| Situation | Result |
|---|---|
| Valid or refreshable tokens | `tokens.idToken` is present |
| Nothing stored | no tokens |
| Refresh token expired, revoked, or user gone (`NotAuthorizedException` and similar) | Amplify **clears the stored tokens**, sends `tokenRefresh_failure`, and returns no tokens |
| Temporary failure (offline, service error, rate limit) | **Throws**, and the stored tokens are kept |

### `signOut()`
Clears the tokens and sends the `signedOut` Hub event.

### Hub `auth` events the app listens to
`signedIn`, `signedOut`, `tokenRefresh_failure`. On any of them `AuthSync` calls `refreshAuth()`.
(`tokenRefresh`, a successful refresh, is ignored: the status doesn't change.)

---

## 3. The shared state

| Where | What | Written by | Read by |
|---|---|---|---|
| Amplify's `localStorage` | The real tokens | Amplify | `fetchAuthSession()` (API client sends the ID token) |
| `useAuthStore` | `status`: `loading` / `authenticated` / `anonymous` | `refreshAuth()` only | `useAuthUser()` and so the header, route gates, pages |
| `usePendingEmailStore` (`sessionStorage`) | The email moving between login, sign-up, verify and reset | pages | `LoginPage` (prefill), `VerifyEmailPage` |

`refreshAuth()` asks Amplify (which refreshes if needed) and copies the yes/no answer into
`useAuthStore`. It runs on page load, on the Hub events above, and is awaited after a login. The status
starts as `loading` so a logged-in user doesn't see the "please sign in" prompt flash on reload.

---

## 4. The flows

### 4.1 Log in (`/login`)
```
submitSignIn(email, password)
 ├─ signIn answers
 │    ├─ isSignedIn ................ 'signed-in'
 │    ├─ CONFIRM_SIGN_UP ........... new code sent, 'needs-confirmation'
 │    ├─ RESET_PASSWORD ............ 'needs-reset'
 │    └─ any other step ............ throws "Unsupported sign-in step" -> generic message
 └─ signIn throws
      ├─ UserAlreadyAuthenticated .. 'signed-in'
      ├─ UserNotConfirmed .......... new code sent, 'needs-confirmation'
      └─ everything else ........... rethrown; the form shows the matching message
```
Page, given the outcome:

| Outcome | Page does |
|---|---|
| `signed-in` | Clears the pending email, `await refreshAuth()`; the page then sees `authenticated` and redirects to the `redirect` search param (default `/`) |
| `needs-confirmation` | Saves the email, goes to `/verify` |
| `needs-reset` | Saves the email, goes to `/forgot-password` |

Why it is written this way:
- The outcome words describe **what to do next**, so the page needs no knowledge of Cognito.
- The `UserNotConfirmedException` branch in the `catch` is a second safety net: Amplify already turns
  that error into the `CONFIRM_SIGN_UP` step, so with the SRP flow used here it is probably never
  reached. **CloudTrail (dev, 2026-12-04):** Cognito did raise `UserNotConfirmedException`, on the
  `RespondToAuthChallenge` (password check) call, and a `ResendConfirmationCode` followed in the same
  second. CloudTrail can't show whether Amplify's conversion or our `catch` triggered it; a
  breakpoint in `submitSignIn` would.
- `UserAlreadyAuthenticatedException` is "success": the browser has a session, so refresh the status.
- When the resend of the code fails (usually: asked too recently) it is ignored; the user still goes to
  `/verify`, which has its own resend button.
- `RESET_PASSWORD` has no trigger in this app today (no admin tooling, no imports). It is a safety net
  so that a console-reset account isn't stuck on a generic error.

### 4.2 Sign up (`/signup`)
```
submitSignUp(name, email, password)
 ├─ signUp works ........................ go to /verify
 └─ signUp throws
      ├─ not UsernameExists ............. rethrown (weak password, network, ...)
      └─ UsernameExists
           ├─ POST /auth/discard-unfinished-sign-up {email}
           │     server: status is UNCONFIRMED? delete it. Otherwise nothing. Same answer either way
           └─ signUp again, once
                 ├─ works ................ go to /verify (a new account with THIS password)
                 └─ UsernameExists ....... a finished account: "email already used"
```
**Why delete:** Cognito keeps the password and name typed at an unverified sign-up, which may be
someone else's (they signed up with your email and could never verify it). If that account were
merely resumed, verifying it would confirm an account holding THEIR password. Replacing it means the
account holds the password of the **latest** sign-up. That is not always the email owner's (see the
accepted risk below).

**Accepted risk (2026-12-30): a second sign-up while the owner is verifying.** Someone who signs up
with your email after you, and before you enter your code, replaces your pending account with one
holding their password; the new code is emailed to you. If you enter it, you confirm their account:
your password fails, theirs works. Accepted because it needs your email, a window of minutes and you
entering the new code, and the prize is an empty account that forgot-password takes back. Revisit
before real users: send a `confirmed` result through forgot-password, or verify the email before any
password is set.

**The endpoint** (`auth-handler` Lambda) is public, because the caller has no account yet. It deletes
only an `UNCONFIRMED` user, never says what it found, and never sees a password. Two limits bound
abuse: 3 per hour per email (a DynamoDB counter keyed by a hash of the email), and its own route
throttle in `infra/api.ts` (added by a second deploy, see DEPLOYMENT.md). A 429 shows as "too many attempts" and a network failure as such; any other failure of
the call shows "email already used". The Lambda has only
`AdminGetUser` and `AdminDeleteUser` on this pool; it does not `link` the pool, which would grant
every Cognito action.

Sign-up does reveal that an email exists; that is a normal trade-off, since the user must be told.
Only sign-in and forgot-password hide it.

### 4.3 Verify (`/verify`)
The page needs the pending email; with none it redirects to `/login` (a logged-in unfinished account
gets back here by logging in).

```
submitCode(email, code)
 ├─ confirmSignUp throws
 │    ├─ "already confirmed" ....... 'confirmed'
 │    └─ anything else ............. rethrown (wrong/expired code, too many attempts, ...)
 ├─ confirmSignUp returns DONE ...... 'confirmed'
 └─ confirmSignUp returns COMPLETE_AUTO_SIGN_IN
      └─ autoSignIn()
           ├─ isSignedIn ............ 'signed-in'
           └─ not signed in / throws  'confirmed'
```
`'confirmed'` here means **verified, but not logged in** (name is confusing; see section 6).

| Outcome | Page does |
|---|---|
| `signed-in` | Clears the pending email, `await refreshAuth()`, the page redirects to `/` |
| `confirmed` | Toast "verified, please log in", goes to `/login` with the email prefilled |

The resend button is disabled for 45 seconds after a send (`useCountdown`) and while a send is in
flight.

### 4.4 Forgot password (`/forgot-password`)
One page, two steps, tracked by a local `useState(email)` in `ResetPasswordForm` (so no store is needed
between the steps).

```
Step 1  requestResetCode(email)
          resetPassword works ............... go to step 2
          UserNotFoundException ............. treated as success (go to step 2): the page
                                              can't be used to find out who has an account
          anything else ..................... error message
Step 2  confirmResetPassword(email, code, newPassword)
          works ............................. onDone(email)
          CodeMismatch / Expired / weak ..... error message
```
The email field starts with the pending email, when there is one (after a `needs-reset` from login), so the user doesn't retype it.
Page, on success: saves the pending email, toast, goes to `/login` (email prefilled).
Step 2 has "Resend" (45 s countdown) and "Change email" (back to step 1).

### 4.5 The sign-in prompt and the page you wanted
A signed-out visitor can reach the prompt two ways:
```
a locked page (/activity, ...)   root route sends them to "/" and opens the prompt,
                                 passing the page they asked for: open('/activity?tab=hosted')
a 401 while using a page         query-client opens the prompt with no page; the prompt uses the
                                 page it is shown on
"Log in" in the prompt           /login?redirect=<that page>   (checked by safeRedirect)
after signing in                 LoginPage sends them to that page
```
`safeRedirect` allows only a path inside the app: it refuses other sites, `//host`, backslashes, and
any whitespace or control character (browsers delete tabs and newlines from a URL, so `/\t/evil.example`
would otherwise become `//evil.example`).
The root route opens the prompt **once per lock** (a ref flag): while it redirects to "/", the router
has renders where the address is already "/" but the locked page still counts as active, and opening
again then overwrote the wanted page with "/" (found in the live test).
"Create account" in the prompt does not carry the page along: after sign-up and verifying, the
user lands on `/`.

### 4.6 Page load, reload, token expiry and sign-out
```
page load ......... status = 'loading'
AuthSync mounts ... refreshAuth() -> fetchAuthSession()
                      tokens present (refreshed if needed) -> 'authenticated'
                      no tokens, or the refresh token is dead -> 'anonymous'
                      throws (offline, service error) -> 'anonymous' (see edge cases)
later ............. Hub: signedIn / signedOut / tokenRefresh_failure -> refreshAuth() again
sign out .......... startSigningOut, Amplify signOut(), window.location.assign('/')
                    (a full page load, so nothing cached for the old user survives)
API calls ......... shared/api/client.ts asks fetchAuthSession() for the ID token each time
```

---

## 5. Edge cases worth knowing

| Case | What happens | Status |
|---|---|---|
| User reloads `/verify` | Pending email survives (`sessionStorage`); auto-login is lost, so the result is `confirmed` and they log in by hand | By design |
| User closes the tab on the code screen | Pending email is gone; logging in again sends a new code | By design |
| Confirming in two tabs | The second gets "already confirmed", handled as `confirmed` | By design |
| Sign-up for an email that exists | See 4.2: an unfinished account is replaced, a finished one is reported | By design |
| Repeat sign-up with a different password, or after someone else used your email | The old unfinished account is deleted; the new password and name are the ones kept | Handled by 4.2, tested live on dev |
| Someone signs up with your email while your own sign-up is waiting for its code | Yours is replaced and your code stops working. Entering the NEW code confirms THEIR account and password | Accepted risk, see 4.2 |
| The owner types the code in the instant between the server's status check and its delete | The just-confirmed, still empty account is deleted; sign up again | Accepted, the window is milliseconds |
| `fetchAuthSession()` **throws** on page load (offline, service error) | `refreshAuth()` sets `anonymous` even though Amplify kept the tokens; a reload fixes it | Known limitation, not fixed |
| Auto sign-in matching | `confirmSignUp` compares the username as an exact string; the app passes the same string it signed up with | OK today |
| Existing users from the hosted-UI days | Must sign in again; old `oidc.*` storage keys are deleted at startup | Backlog (item 5) |

---

## 6. Naming and clarity ideas (not applied)

| Now | Idea |
|---|---|
| `'confirmed'` (verify outcome) | `'needs-login'`: "verified, but not logged in" |
| `onDone` | `onResult` |
| `refreshAuth` | `syncAuthStatus` |
| `submitCode` | Split into `confirmCode` (checks the code) and `tryAutoSignIn` (the bonus login) |
