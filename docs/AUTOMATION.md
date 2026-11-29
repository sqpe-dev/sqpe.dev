# Hosted maintenance

`.github/workflows/maintain.yml` runs on GitHub-hosted Linux machines. Its research, validation, publication and production checks do not require a local computer or browser session. Scheduled execution is gated by the repository variable `AUTOPILOT_ENABLED=true`; adding the workflow alone does not activate it.

## Schedule and scope

| Task             | Schedule                      | Content                                                                                                                      |
| ---------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Site review      | Tuesday and Friday, 15:17 UTC | Primary-source discovery, catalog corrections, research profiles and pending newsletter developments                         |
| Newsletter check | Sunday, 15:17 UTC             | Publish to the website and Atom feeds only after three substantive developments, including one directly relevant development |

These correspond to 10:17 a.m. Eastern Standard Time and 11:17 a.m. Eastern Daylight Time. GitHub may delay scheduled jobs during periods of load; these are intended run times, not publication deadlines. Manual runs are available under **Actions → Maintain and publish → Run workflow**.

The newsletter is checked weekly and published on the website and Atom feed when its threshold is met. Quiet weeks retain verified developments in the pending queue without creating an issue. Email delivery is not configured. Scheduled site reviews update research data and the profiles rendered from it. Changes to layouts, executable code, editorial policy or previously published newsletter claims require separate maintenance.

## Required settings

Configure these in the website repository's **Settings → Secrets and variables → Actions**. Never commit secret values or put them in a chat, workflow file or log.

| Setting                 | Kind     | Purpose                                                                                             |
| ----------------------- | -------- | --------------------------------------------------------------------------------------------------- |
| `OPENAI_API_KEY`        | Secret   | Research API access, billed to its API project                                                      |
| `CLOUDFLARE_API_TOKEN`  | Secret   | Deploy the existing `sqpe-dev` Worker; restrict to its account and required Worker/zone permissions |
| `CATALOG_PUSH_TOKEN`    | Secret   | Fine-grained repository token with Contents read/write access to `sqpe-dev/catalog` only            |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | `a0056c52ae92c5e1f260436604aa5669`                                                                  |
| `RESEARCH_MODEL`        | Variable | A model available to the research API project                                                       |
| `AUTOPILOT_ENABLED`     | Variable | Set to `true` only after a successful live run                                                      |

The website uses the job's temporary repository token for its own commits. The catalog needs a separate token because it is a different repository. Neither publishing token nor the Cloudflare token is supplied to the research job. Check API budget settings and token expiration dates during setup. The research job has a 45-minute timeout; this limits runtime, not API spend.

## Activation

1. Merge the workflow and supporting scripts onto `main` and configure the settings above, leaving `AUTOPILOT_ENABLED` unset or `false`.
2. Run operation **preflight**. It checks that all required settings are present without printing values. Presence alone does not establish that the credentials work.
3. Run operation **site**. It must complete research, upstream catalog publication if changed, website validation, deployment and production verification. Read its source report and diff.
4. Run **newsletter** to verify the weekly review. Below the publication threshold, confirm that the completed check and pending developments are retained without a new issue. If the threshold is met, confirm the issue and feed on production. Existing issues for that date are preserved.
5. Enable `AUTOPILOT_ENABLED=true` and pause the previous desktop newsletter schedule. Retain the desktop schedule until the hosted replacement has passed its live checks; do not allow both to publish concurrently.

To verify deployment separately during setup, configure `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then run **deploy**. Deployment and recovery of a prepared publication require only these two settings. They do not invoke the research service or establish that scheduled research works; the full **preflight**, **site** and **newsletter** checks remain necessary before activation.

The workflow only runs against `sqpe-dev/sqpe.dev` on `main`. It has no pull-request, issue-comment or other public trigger. Repository write access is required for manual runs. No deployment approval gate is configured; passing checks proceeds to publication under the standing maintenance authorization.

## Publication and recovery

Research produces a bounded set of JSON data files and a structured primary-source report. A fresh publishing runner imports only those data files. The workflow's executable code and validation rules come from the checked repository revision. Incomplete reviews, missing source reports, policy changes, removed records and changes to previously published newsletter content fail validation. Changed records and developments must link to sources listed in the review report. These structural checks do not independently verify the truth of the summaries or establish full-paper review or reproduction.

Catalog validation runs before publishing its commit. The website pins that exact upstream commit, verifies the rendering contract, runs formatting checks, builds and tests, and commits the prepared publication before deployment. It never force-pushes. If either remote branch changes during a run, publication fails instead of overwriting concurrent edits. The workflow serializes its own runs.

`data/maintenance-state.json` records completed reviews and `pendingPublication`. A failed deployment leaves prepared content in Git. The next scheduled run finishes that publication before starting new research. Manual operation **deploy** retries the current prepared build without paying for another research run. After a recovered publication, manually rerun the missed review if needed.

Production verification compares every generated public asset with the checked build, including pages, JavaScript, CSS, catalog exports, newsletter JSON and both feeds. The missing-page response must return the expected 404 page. Control files such as `_headers` are not public assets. Verification retries twice after a short propagation delay. Only successful verification advances `lastDeployedIssue`, removes covered pending IDs and records the verified commit. A failed state push is a failed workflow even if the site was deployed.

GitHub's workflow result and step logs identify failures; configure Actions notifications for failed runs in the maintainer's GitHub account. This workflow does not send email, publish comments or create issues. Successful review-state commits provide normal repository activity; GitHub can disable public repository schedules after 60 days without activity. An extended outage still requires checking and re-enabling the schedule. Unattended operation depends on GitHub, the research service, Cloudflare and valid credentials.

Set `AUTOPILOT_ENABLED=false` to stop future scheduled runs. Existing runs must be cancelled separately. The production site continues serving its last deployment. To recover an earlier release, restore the desired content in a new commit, run checks, and use **deploy**; do not rewrite published history.
