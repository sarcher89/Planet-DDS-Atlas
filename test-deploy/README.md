# TESTING DEPLOYMENT: not part of the main project

> **This folder is a one-time set-up for trying the wiki with real people and the real AI on a free host.**
> It is not part of the wiki itself and is not the way the wiki will be deployed for real. The wiki is still developed in the
> main project (the files outside this folder, which are not changed by anything here). Delete this folder, the Render service
> and the backup repository when the testing is over. The real move (Docker image, company sign-in, backups) is described in
> `HANDOFF.md`, "For the move to IT's hosting".

## What it is

The normal wiki, plus two small things in front of and behind it:

- **A sign-in door** (`proxy.mjs`): everyone is asked for a name and password. The wiki then knows who they are through its own
  "trusted sign-in header" mode. A header a visitor makes up is thrown away. Too many wrong passwords are slowed down.
- **A backup to GitHub** (`git-sync.mjs`): a free host forgets its files when it sleeps or restarts. Every minute, any changed
  pages are copied to a **private** GitHub repository, and when the host starts they are copied back first.

`start.mjs` runs the three together, `Dockerfile` builds them, and `.env.example` lists the settings.

## Set-up (about 20 minutes, all free except the AI calls)

### 1. A private repository for the saved pages
1. On GitHub, create a new **private** repository, for example `wiki-test-data` (empty: no README).
2. Create a token: GitHub, Settings, Developer settings, Personal access tokens, Fine-grained tokens, Generate new token.
   Repository access: **Only select repositories**, choose `wiki-test-data`. Permissions: **Contents: Read and write**. Copy the token.

### 2. The Anthropic key
Create an API key in the Anthropic console and **set a monthly spend limit** there. The AI calls are the only part that costs money.

### 3. Who can sign in
Choose a password for each tester. Write them as `email:password` separated by commas, for example
`sarcher@planetdds.com:blue-river-12,mrubart@planetdds.com:green-hill-34`.
The email must be on the team roster to be treated as that person (their role and whether they are the team lead).
The roster is in `teams/legwork-web-team.json` (the lead can also change it on the wiki's **Team and roles** screen).
Someone who is not on the roster can sign in but is only a reader.

### 4. Render
1. Create a free account at render.com and connect your GitHub account.
2. **New, Web Service**, choose the repository `sarcher89/Planet-DDS-Atlas` and the branch `main` (the wiki is `main` there; the earlier Next.js app is kept on the branch `portal-template`).
3. Settings:
   - **Language:** Docker
   - **Dockerfile Path:** `./test-deploy/Dockerfile`
   - **Docker Build Context Directory:** `.`
   - **Instance Type:** Free
   - **Health Check Path:** `/__health`
4. **Environment variables** (the Environment tab):

   | Name | Value |
   |---|---|
   | `TEST_USERS` | the list from step 3 |
   | `ANTHROPIC_API_KEY` | the key from step 2 |
   | `DATA_REPO` | `your-github-name/wiki-test-data` |
   | `DATA_REPO_TOKEN` | the token from step 1 |

5. **Create Web Service.** The first build takes a few minutes. Open the address Render gives you, sign in, and the wiki opens.

### 5. Check it is saving
Create a page, wait a minute, and look at the `wiki-test-data` repository: a commit "Saved pages" with your page's file should appear.
Then, in Render, choose **Manual Deploy, Restart**: after it comes back, the page is still there.

## Day to day

- **Sleep:** the free plan stops the app after about 15 minutes with nobody using it. The first visit afterwards takes up to a minute
  while it wakes up and restores the pages. Pages are never lost by sleeping, because they are in the repository.
- **Updating:** push changes to the branch and Render redeploys by itself. Saved pages come back from the repository.
- **Run one copy only** (the free plan does). Two copies would overwrite each other's backups.
- **Starting over:** delete the files in the `wiki-test-data` repository (or the repository), then restart the service.
- **Looking at the data:** the pages are plain files in the repository, handy when something looks wrong.
- **The last minute of changes** can be lost if the host crashes; a normal restart saves first.
- **When testing is over:** delete the Render service, delete the repository, revoke the GitHub token and the Anthropic key.

## Limits (it is a test set-up)

- The sign-in is a shared name and password, not the company's sign-in. Do not use it for real company documents.
- The free host is slow to wake and small. Email is only queued, never sent.
- Only one team is supported on the wiki's server for now (see `HANDOFF.md`).

## Try it on your own computer (optional)

```
TEST_USERS='sarcher@planetdds.com:pw1,mrubart@planetdds.com:pw2' PORT=10555 INNER_PORT=3555 DATA_DIR=/tmp/wiki-test node test-deploy/start.mjs
```
Then open http://localhost:10555 and sign in. Leave `DATA_REPO` out and nothing is backed up.

## Tests for these files

```
node --test test-deploy/test/proxy.test.mjs test-deploy/test/git-sync.test.mjs
```
They are separate from the main project's `npm test`.
