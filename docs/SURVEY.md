# Survey maintenance

The Tuesday and Friday site reviews maintain a working survey in `references/state-of-the-art.md` and a separately edited [survey article](https://sqpe.dev/survey/) in `survey/article.json`. The active schedule reads [the publication procedure](CLOUD-MAINTENANCE.md) from current main. **Publication is paused.** Preserve the public article, publication record, PDF and citation during scheduled reviews. Continue updating the working survey. Do not push an editorial draft. To resume after the editor requests it, restore the regular review instructions and tests and lift `surveyPublicationPaused` in `scripts/maintenance.mjs`. Sunday newsletter checks preserve both sources, the PDF and its date.

## Public article

Write for a reader who understands relations and physical plans. Use the working survey to identify questions and primary evidence. Motivate each new technique with the database decision it changes. Explain its assumptions, the work it saves, and one case in which its cost or result differs from an alternative. Revisit the example from the introduction when comparing a join with a semijoin, a proxy with direct evaluation, or a set with an estimated count. Distinguish calculations on illustrative data from measurements in the literature.

Maintain the journal structure, numbered sections, equations, worked SQL and informative figures. State the inference from each figure in the text. Keep labels readable at the final column width and distinguish marks without relying on color. Preserve the editor credit. This is an independent sqpe.dev publication.

Assess new evidence against the article’s scope and selection criteria. Revise comparisons when a result changes the conditions under which a technique applies, what it costs or how it can be evaluated. Keep the running example consistent across sections. Attribute empirical findings, state the evidence inspected and distinguish the article’s own examples from published results. Retain the exact titles of cited works. Update `aiDisclosure` to reflect actual AI contributions and `disclosure` for editorial interests. The PDF places the credit and AI disclosure in a small first-page footnote. Check that no site address appears in the PDF text, links or metadata. The web citation retains the stable URL.

The article source contains the title, ordered editors, abstract, keywords, sections and disclosures. Section blocks are paragraphs, subheadings, code listings, three-column tables, figures or equations. Cite papers in paragraphs or table cells with `[@catalog-id]`, for example `[@lotus]`. Numbering follows first mention. The foundational references in `survey/sources.json` supplement the catalog. Its checked URLs identify individual versions verified for this article. Drawings and equations in `scripts/survey-figures.mjs` supply both the web view and LaTeX. For a new citation, check the primary source, the catalog record and the paper’s complete byline in People. Preserve existing section IDs and references during routine reviews. Changes to the editor list or title require a separate editorial revision. Each editor has `given` and `family` fields and an optional `personId` for the People link.

Every proposal includes the article and a separate `report.article` with `status` (`updated` or `unchanged`), `summary` and `sources`. For revisions, use checked primary URLs from the main source report and include the source of each new citation. Leave the source unchanged when the evidence warrants no revision. The article’s last-updated date identifies the edition. When the text and bibliography are unchanged, the page and PDF also give the date of the last revision.

## Publishing one PDF

Use the [file history](https://github.com/sqpe-dev/sqpe.dev/commits/main/survey/survey.pdf) to retrieve earlier versions. Commit exactly one PDF at `survey/survey.pdf`. Never add dates to filenames or maintain a second archive. The stable public paths are `/survey/survey.pdf` and `/survey/survey.bib`. The BibTeX lists the editors and records the full last-updated date.

For publication, use Node.js 22 or later and [Tectonic](https://tectonic-typesetting.github.io/book/latest/installation/index.html) on PATH. The current layout was tested with Tectonic 0.17.0. Check with `tectonic --version`. If needed, install the official prebuilt executable for the runner in a temporary directory on PATH. On Linux x86-64, the following uses the release’s published checksum and installs without administrator privileges.

```sh
texdir="$(mktemp -d)"
release="$(gh api repos/tectonic-typesetting/tectonic/releases/latest --jq .tag_name)"
asset="$(gh api "repos/tectonic-typesetting/tectonic/releases/tags/$release" --jq '.assets[].name | select(endswith("-x86_64-unknown-linux-gnu.tar.gz"))')"
gh release download "$release" --repo tectonic-typesetting/tectonic --pattern "$asset" --dir "$texdir"
digest="$(gh api "repos/tectonic-typesetting/tectonic/releases/tags/$release" --jq ".assets[] | select(.name == \"$asset\") | .digest")"
printf '%s  %s\n' "${digest#sha256:}" "$texdir/$asset" | sha256sum --check - &&
  tar -xzf "$texdir/$asset" -C "$texdir" tectonic &&
  export PATH="$texdir:$PATH"
tectonic --version
```

The first compilation needs the TeX bundle for `acmart`, TikZ, listings and tables. Keep standard network and certificate settings. With a populated cache, `SURVEY_TEX_OFFLINE=1` limits compilation to cached resources. Ordinary builds, tests and deployment use the committed PDF and require no TeX installation. If typesetting or review fails, retain the previous publication and report the failure. Never substitute a generic document.

When automatic publication is enabled, `scripts/maintenance.mjs accept` runs the LaTeX renderer after validating the proposal. It uses the accepted article and checked bylines. Proposals cannot supply a PDF or publication record. The date is the review date in America/New_York. Identical same-day retries reuse the file. Earlier dates are rejected. An editorial correction can replace the file on the same day. Git retains the earlier revision.

For a local draft or an authorized editorial release, edit `survey/article.json` and run `npm run survey:publish -- YYYY-MM-DD` using the actual date. Format the article and `survey/publication.json` with Prettier. Run `npm run check`. The build compares the article, references, LaTeX source and PDF against the publication record. It generates the web article and BibTeX using that same record.

Review the PDF before committing. Render all pages at reading size, for example with `pdftoppm -scale-to 1450 -png survey/survey.pdf "$texdir/page"`. Inspect both columns, floats, diagram labels, captions, section breaks, mathematical symbols, links, references and the balance of the last page. Recompute worked examples. Check the page on a phone-sized viewport and a desktop, including the contents, navigation, figures, citation and file history. Confirm that editor names and dates agree in all three formats. Commit the sources, publication record and single PDF together. Production verification compares the deployed bytes with the checked build.

## Working survey

Read the entire relevant section before editing. Use the document's established academic voice, scope, heading hierarchy, prose, comparison tables, inline citations, Mermaid diagrams and SQL examples. Integrate verified developments into the appropriate discussion and reference categories; do not append an unrelated news digest, replace the document wholesale, or mechanically copy catalog summaries. Update comparisons and diagrams only when the evidence changes them. Preserve existing sections and reference entries. Report a correction that requires removing historical content for separate review.

Review gaps between the survey, catalog, published newsletters and pending developments on every site run. Open primary evidence before introducing or changing factual claims. Describe evidence at the depth actually inspected. An abstract supports a publication-scope summary, not detailed claims about proofs, implementation behavior or reproduced results. Keep discovery dates separate from publication dates, and identify older omissions accurately.

For a substantive update, keep the existing `_Last updated: Month D, YYYY. See the [Changelog](#changelog)._` format and add a row to `### Timeline` within the final `## Changelog` section. Preserve all previous rows and the historical notes that follow the table. The new row records the review date, themes or sources added, and the depth of evidence checked. A no-change review leaves the document and date untouched and explains the result in `report.survey`. Do not manufacture changes to make the document appear recently reviewed.

Every proposal includes the Markdown file, even when unchanged, and `report.survey` with `status` (`updated` or `unchanged`), `summary`, and `sources` (primary URLs also present in the run's main source report). New links require checked evidence. Validation rejects missing sections or table headers, lost code/diagram fences, altered historical changelog content, missing dated update notes, date-only changes, and changed documents reported as unchanged. Structural checks cannot determine prose quality or establish factual correctness; diff and source review remain required.

The importer derives the citation inventory from the survey's `## References` section. It preserves existing citation text, record IDs and import-time line numbers; it does not renumber historical provenance when preceding prose grows. A new reference must start with a Markdown link to an exact catalog primary URL or verified alias. The importer adds a matching inventory row and provenance entry without advancing an existing record's verification date for a citation-only change. It rejects unresolved references. Add the verified catalog record or alias first; never invent a placeholder source to make validation pass.

`node scripts/maintenance.mjs sync-survey` previews this synchronization in sibling site/catalog checkouts. `accept` performs it automatically before validating and publishing the proposal. Catalog changes are committed first, then the site pins that revision and commits the survey with its other content. The build checks that the document's references match the pinned inventory. The survey remains excluded from Prettier so its layout is preserved. The working document remains on GitHub. The public route renders the separately edited article.

If evidence, validation or publication fails, report the blocker and preserve the last published document. Each successful review commits and pushes its changes through the existing workflow. Successful scheduled operation depends on the cloud environment and source availability; the cadence is not a guarantee of exhaustive literature coverage.
