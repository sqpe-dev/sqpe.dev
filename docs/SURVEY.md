# Survey maintenance

The Tuesday and Friday site reviews maintain a working survey in `references/state-of-the-art.md` and a separately edited [survey article](https://sqpe.dev/survey/) in `survey/article.json`. The active schedule reads [the publication procedure](CLOUD-MAINTENANCE.md) from current main. A completed site review produces one dated PDF even if the article is unchanged. Sunday newsletter checks preserve both sources and the entire archive.

## Public article

Assess new evidence against the article’s scope and selection criteria. Revise comparisons when a result changes the conditions under which a technique applies, what it costs or how it can be evaluated. Keep the running example consistent across sections. Attribute empirical findings, state the evidence inspected and distinguish the article’s own examples from published results. Retain the exact titles of cited works. Update the disclosure when appropriate.

The article source contains the title, ordered editors, abstract, keywords, sections and disclosure. Section blocks are paragraphs, subheadings, code listings or three-column tables. Cite papers in paragraphs with `[@catalog-id]`, for example `[@lotus]`. Numbering follows first mention. For a new citation, check the primary source, the catalog record and the paper’s complete byline in People. Preserve existing section IDs and references during routine reviews. Changes to the editor list or title require a separate editorial revision. Each editor has `given` and `family` fields and an optional `personId` for the People link.

Every proposal includes the article and a separate `report.article` with `status` (`updated` or `unchanged`), `summary` and `sources`. For revisions, use checked primary URLs from the main source report and include the source of each new citation. Leave the source unchanged when the evidence warrants no revision. The article’s last-updated date identifies the edition. When the text and bibliography are unchanged, the page and PDF also give the date of the last revision.

## Edition archive

Only publication needs Python. In the clean publication checkout, use Python 3 with the pinned ReportLab version. An existing interpreter with that version can be selected via `SURVEY_PYTHON`. Otherwise prepare a temporary environment in the same shell.

```sh
survey_env="$(mktemp -d)"
python3 -m venv "$survey_env"
export SURVEY_PYTHON="$survey_env/bin/python"
"$SURVEY_PYTHON" -m pip install -r scripts/survey-requirements.txt
```

For a scheduled site review, `scripts/maintenance.mjs accept` renders the edition after validation. It reads the accepted source and verified bylines, writes `survey/editions/YYYY-MM-DD.pdf` and updates `survey/publication.json` with the title, editors, hashes and current reference list. Publication takes the review date in America/New_York. The importer ignores any proposed PDFs or publication record. An identical same-day retry reuses the PDF. Earlier dates and changes to an existing edition are rejected.

For an editorial release outside scheduled maintenance, use `npm run survey:publish -- YYYY-MM-DD` with the actual publication date after editing the source. Run `npx prettier --write survey/article.json survey/publication.json` and `npm run check`. Inspect the article and rendered PDF before committing both JSON files and the new dated PDF together. Publish corrections in a subsequent edition.

Ordinary builds verify the archived PDFs, check that the current article and frozen references match the latest edition, and generate the HTML and BibTeX without Python or network access. Each edition has permanent paths `/survey/editions/YYYY-MM-DD.pdf` and `/survey/editions/YYYY-MM-DD.bib`. The current citation is also available at `/survey/survey.bib`. Git preserves the source and bibliography for each publication. The deployment check compares the complete archive and the current article with production.

## Working survey

Read the entire relevant section before editing. Use the document's established academic voice, scope, heading hierarchy, prose, comparison tables, inline citations, Mermaid diagrams and SQL examples. Integrate verified developments into the appropriate discussion and reference categories; do not append an unrelated news digest, replace the document wholesale, or mechanically copy catalog summaries. Update comparisons and diagrams only when the evidence changes them. Preserve existing sections and reference entries. Report a correction that requires removing historical content for separate review.

Review gaps between the survey, catalog, published newsletters and pending developments on every site run. Open primary evidence before introducing or changing factual claims. Describe evidence at the depth actually inspected. An abstract supports a publication-scope summary, not detailed claims about proofs, implementation behavior or reproduced results. Keep discovery dates separate from publication dates, and identify older omissions accurately.

For a substantive update, keep the existing `_Last updated: Month D, YYYY. See the [Changelog](#changelog)._` format and add a row to `### Timeline` within the final `## Changelog` section. Preserve all previous rows and the historical notes that follow the table. The new row records the review date, themes or sources added, and the depth of evidence checked. A no-change review leaves the document and date untouched and explains the result in `report.survey`. Do not manufacture changes to make the document appear recently reviewed.

Every proposal includes the Markdown file, even when unchanged, and `report.survey` with `status` (`updated` or `unchanged`), `summary`, and `sources` (primary URLs also present in the run's main source report). New links require checked evidence. Validation rejects missing sections or table headers, lost code/diagram fences, altered historical changelog content, missing dated update notes, date-only changes, and changed documents reported as unchanged. Structural checks cannot determine prose quality or establish factual correctness; diff and source review remain required.

The importer derives the citation inventory from the survey's `## References` section. It preserves existing citation text, record IDs and import-time line numbers; it does not renumber historical provenance when preceding prose grows. A new reference must start with a Markdown link to an exact catalog primary URL or verified alias. The importer adds a matching inventory row and provenance entry without advancing an existing record's verification date for a citation-only change. It rejects unresolved references. Add the verified catalog record or alias first; never invent a placeholder source to make validation pass.

`node scripts/maintenance.mjs sync-survey` previews this synchronization in sibling site/catalog checkouts. `accept` performs it automatically before validating and publishing the proposal. Catalog changes are committed first, then the site pins that revision and commits the survey with its other content. The build checks that the document's references match the pinned inventory. The survey remains excluded from Prettier so its layout is preserved. The working document remains on GitHub. The public route renders the separately edited article.

If evidence, validation or publication fails, report the blocker and preserve the last published document. Each successful review commits and pushes its changes through the existing workflow. Successful scheduled operation depends on the cloud environment and source availability; the cadence is not a guarantee of exhaustive literature coverage.
