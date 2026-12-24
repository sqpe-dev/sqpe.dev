# Hosted maintenance

Research reviews run in an account-based cloud task using its connected GitHub account. The task prepares and validates content in cloud checkouts, publishes repository commits, and dispatches `.github/workflows/maintain.yml`. That workflow builds the committed site, deploys the existing Cloudflare Worker, verifies production, and records completion. Neither stage requires a local computer or an open browser session.

## Schedule and activation

The active recurring schedule is:

| Task             | Schedule in America/New_York   | Content                                                                                                                                                                   |
| ---------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Site review      | Tuesday and Friday, 10:17 a.m. | Primary-source discovery, catalog corrections, research profiles, People contributions, the working survey, the public survey edition and pending newsletter developments |
| Newsletter check | Sunday, 10:17 a.m.             | Publish only after three substantive developments, including one directly relevant development                                                                            |

These schedules are configured in the account's hosted scheduler; this repository does not schedule research through GitHub Actions. Newsletter checks retain smaller batches without creating an issue. Publication is on the website and Atom feeds. Email delivery is not configured. Changes to layouts, executable code, editorial policy or previously published claims require separate maintenance.

Hosted maintenance was activated on November 29, 2026. The account-based cloud task published to both repositories and completed the [site review](https://github.com/sqpe-dev/sqpe.dev/actions/runs/46298521171) and [newsletter check](https://github.com/sqpe-dev/sqpe.dev/actions/runs/46298765783), each with all 64 public assets verified and completion state persisted. Both recurring schedules are enabled and inherit that same cloud environment. The desktop newsletter schedule is paused. The first unattended site review is scheduled for December 1 and the first unattended newsletter check for December 6; the completed activation checks were manual cloud runs. The separate Saturday research-report schedule remains active.

## Access and settings

The cloud task needs a working account connection with **Contents read/write** on `sqpe-dev/sqpe.dev` and `sqpe-dev/catalog`, plus **Actions read/write** on `sqpe-dev/sqpe.dev` to dispatch and monitor deployment. It uses that connection to publish both repositories. Confirm access from the cloud task itself; successful public clones do not prove write access. Do not transfer desktop login files into the cloud task.

The website repository's **Settings → Secrets and variables → Actions** needs only:

| Setting                 | Kind     | Purpose                                                                              |
| ----------------------- | -------- | ------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`  | Secret   | Edit the existing `sqpe-dev` Worker and its `sqpe.dev` routes, with zone read access |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | `a0056c52ae92c5e1f260436604aa5669`                                                   |

The deployed token expires on November 29, 2027. Replace it before expiry. Never commit secret values or put them in a chat, workflow file or log. Deployment uses its temporary repository token to record completion; the Cloudflare token remains in the deployment job. Research uses account-based cloud access and does not require a separate research API key or a catalog token stored in GitHub Actions.

## Activation

1. Connect the cloud task to both repositories and verify authenticated repository permissions and workflow access without printing credentials.
2. Run **Maintain and publish → preflight**, then **deploy**. Presence checks alone do not establish credential validity. Confirm the deployment run passes its production comparison and persists the verification state.
3. Run the [cloud maintenance procedure](CLOUD-MAINTENANCE.md) with operation **site**. Review its source report and diff, and verify publication through the hosted deployment job.
4. Run the same procedure with operation **newsletter**. Below the threshold, confirm a completed check and retained pending developments without a new issue. If an issue qualifies, confirm its page and feed on production.
5. Configure the two hosted schedules above to execute that procedure in the verified cloud environment. Preserve account connections and durable instructions across runs. Confirm the saved schedules, then pause the desktop newsletter schedule. Avoid two schedules publishing the same newsletter.

Manual deployment is available under **Actions → Maintain and publish → Run workflow**. The workflow accepts only **preflight** and **deploy**; research runs in the account-based cloud task. It runs only against `sqpe-dev/sqpe.dev` on `main` and has no public pull-request or comment trigger. Passing checks proceeds to publication under the standing maintenance authorization.

## Publication and recovery

Research produces four bounded data files, the working survey, the public article source and a structured source report. Twice-weekly site reviews maintain the survey in its existing format and academic style, preserving all changelog history and adding a dated Timeline row only for substantive updates. Each accepted site review replaces [the survey PDF](SURVEY.md) in place and synchronizes the date in the article and citation, including when the text remains unchanged. Newsletter checks preserve both survey sources and the current PDF. The publication helper commits the Markdown, the article source, the publication record and `survey/survey.pdf` alongside the other site content. A separate clean checkout imports only those proposals through `scripts/maintenance.mjs accept`. Incomplete reviews, missing source reports, policy changes, removed records, changes to previously published newsletter content, lost survey sections or historical changelog entries, and unreported survey changes fail validation. Changed records and developments must link to sources listed in the report. Every run must audit all newsletter Research items against exact catalog paper sources and reviewed People entries. The proposal includes People data; changed contributions require checked publication and author-block sources, and the report must enumerate unresolved contributor records. The build repeats the cross-collection checks before deployment. These structural checks do not independently establish the truth of summaries, full-paper review or reproduction.

Catalog validation runs before its commit. The website pins that exact upstream commit, verifies the rendering contract, runs formatting checks, builds and tests, and commits the prepared publication before deployment. Never force-push. If a remote branch advances during a run, reconcile with current content and repeat validation instead of overwriting it. Do not overlap cloud publishing tasks. GitHub serializes deployment runs.

`data/maintenance-state.json` records completed reviews and `pendingPublication`. A failed deployment leaves prepared content in Git. At the beginning of the next cloud review, recover any pending publication through **deploy** before researching new changes. Dispatch and follow the exact deployment run to completion. A queued job or an uploaded Worker is not a verified publication.

Production verification compares every generated public asset with the checked build, including pages, JavaScript, CSS, catalog exports, newsletter JSON and both feeds. The missing-page response must return the expected 404 page. Control files such as `_headers` are not public assets. Verification retries after a propagation delay. Only success advances `lastDeployedIssue`, removes covered pending IDs and records the verified commit. Failure to persist state is a failed workflow even if the site was deployed.

Review failures in the hosted task and GitHub Actions. Scheduled runs depend on valid account connections, service availability and the account's usage limits. The workflow does not send email, publish comments or create issues. To stop recurring work, pause the hosted schedules; cancel any running task or deployment separately. The site continues serving its last deployment. To recover an earlier release, restore the desired content in a new commit, run checks and use **deploy**; do not rewrite published history.
