# Deployment

## Branch flow

```
work on dev  ->  push  ->  CI
                  |
        pull request  ->  main  ->  Actions tab: "Deploy production" (manual)
```

`first-dp` is a personal dev stage (`pnpm run sst:dev`). There is no shared cloud dev stage.

## First production deploy (by hand, once)

Two things only work on a second pass, so the first deploy runs from a laptop on up-to-date `main`.

1. `aws sso login --profile shuttle-connect`, then `pnpm install`.
2. In `infra/api.ts`, comment out the `routeSettings` block. On a new stage API Gateway rejects the
   route throttle before the route exists ("Unable to find Route by key").
3. **First pass:** `ALERT_EMAIL=<address> pnpm run sst:deploy --stage production`.
   A warning that `SITE_URL` is unset is expected: the site can't call the API yet. Copy the printed `web` URL.
4. Restore the `routeSettings` block (`git checkout infra/api.ts`).
5. **Second pass:**
   `SITE_URL=<web url> ALERT_EMAIL=<address> pnpm run sst:deploy --stage production`
6. Click the confirmation link in the AWS email, otherwise alarms reach nobody.
7. Courts (production has no create route, and starts empty). `seed_data/court.json` is your own,
   git-ignored list in the format of `court.sample.json`:
   ```bash
   pnpm run seed:courts:prod --dry-run
   pnpm run seed:courts:prod --confirm
   ```
   There is no delete endpoint, so read the dry run first, including the `Stage:` line. Writing to
   production is refused without `--confirm`. Don't use `pnpm run seed:courts --stage ...`: the flag
   would go to the script, and it would run on your own stage.
8. On the site: sign up, create a session, join it with a second account, approve, reschedule.

Production resources are retained and protected (`sst.config.ts`). The Cognito domain prefix
`shuttle-connect-production` must be unique across AWS. Required Cognito attributes can't be changed
later without replacing the user pool.

## Adding a throttled route to an existing stage

Deploy the route first, then add its `routeSettings` entry in `infra/api.ts` and deploy again. In one
deploy the stage is updated before the route exists, so AWS rejects it ("Unable to find Route by
key"), and SST may record the entry as applied, so a redeploy never retries. To check what AWS has:
`aws apigatewayv2 get-stage --api-id <id> --stage-name '$default' --query RouteSettings`.

## Set up GitHub deploys (once)

These change security settings in AWS and GitHub, so they are done by the account owner.

### 1. AWS: let GitHub assume a role

IAM -> Identity providers -> add an OpenID Connect provider:
URL `https://token.actions.githubusercontent.com`, audience `sts.amazonaws.com`.

Create a role with this trust policy (replace `<ACCOUNT_ID>`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:hoangtan12314@83364365/shuttle-connect@1301207784:environment:production"
        }
      }
    }
  ]
}
```

**The `sub` must match what GitHub really sends, character for character.** This repository uses
GitHub's *immutable subject* format, which puts the numeric owner and repository ids into the
claim (`repo:<owner>@<owner-id>/<repo>@<repo-id>:...`), so the plain `repo:owner/repo:...` form is
refused with "Not authorized to perform sts:AssumeRoleWithWebIdentity" (our first deploy failed
this way). To see your prefix: `gh api repos/<owner>/<repo>/actions/oidc/customization/sub`, then
append `:environment:production`. The rejected value is also in CloudTrail (event
`AssumeRoleWithWebIdentity`, region of the role, field `userName`), which is the quickest way to
compare. Replace the ids above with your own if you fork this.

SST creates many kinds of resources, including IAM roles, so the role usually needs
`AdministratorAccess`. The `sub` condition is what protects it: only a job in this repository's
`production` environment can use it. Never widen it with a wildcard. A permissions policy narrowed
to what a deploy really uses can replace `AdministratorAccess` later.

### 2. GitHub: the `production` environment

Settings -> Environments -> `production`:

- Deployment branches: `main` only.
- Required reviewers: add yourself, if your plan offers it.
- Variables: `AWS_DEPLOY_ROLE_ARN` (the role above), `SITE_URL` (the production `web` URL).
- Secret: `ALERT_EMAIL`. The workflow reads `secrets.ALERT_EMAIL`; a variable with the same name
  is ignored and only shows the address in plain text, so don't create one.

Create it **before** running the workflow: GitHub creates a missing environment automatically, with
no protection rules.

### 3. GitHub: protect `main`

Settings -> Branches (or Rulesets): require a pull request, and require the status check `checks`.

## Deploying from a laptop

`pnpm run deploy:prod:diff` previews and `pnpm run deploy:prod` deploys whatever is in your working
tree, so run them from a clean, up-to-date `main`. Both read `SITE_URL` from the git-ignored
`.env.production` and `ALERT_EMAIL` from `.env`.

## Everyday release

1. Merge `dev` into `main` through a pull request with green checks.
2. Actions -> **Deploy production** -> Run workflow on `main`.

The button appears only once the workflow file is on `main`. A deploy that dies midway can leave the
stage locked; `npx sst unlock --stage production` clears it after you're sure nothing is running.
