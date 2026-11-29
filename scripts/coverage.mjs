import assert from 'node:assert/strict';
import { validatePeopleCoverage } from './people.mjs';

const sourceIdentity = (url) => {
  const u = new URL(url);
  if (u.hostname === 'arxiv.org')
    return (
      'arxiv:' + u.pathname.replace(/^\/(?:abs|html|pdf)\//, '').replace(/(?:v\d+)?(?:\.pdf)?$/, '')
    );
  return u.href.replace(/\/$/, '');
};

export function auditCoverage(newsletter, records, people, lock) {
  validatePeopleCoverage(people, records, lock);
  const research = newsletter.items.filter((item) => item.kind === 'Research');
  for (const item of research) {
    const papers = item.recordIds
      .map((id) => records.find((r) => r.id === id))
      .filter((r) => r?.sourceType === 'Research paper');
    assert.ok(papers.length, `Newsletter research lacks a paper record: ${item.id}`);
    for (const paper of papers) {
      const identities = [paper.url, ...paper.aliases].filter(Boolean).map(sourceIdentity);
      assert.ok(
        item.sources.some((s) => identities.includes(sourceIdentity(s.url))),
        `Newsletter paper source does not match catalog: ${item.id} / ${paper.id}`,
      );
      assert.equal(
        people.coverage.find((row) => row.catalogId === paper.id)?.status,
        'included',
        `Newsletter paper lacks reviewed People metadata: ${item.id} / ${paper.id}`,
      );
    }
  }
  return {
    newsletterResearchItemIds: research.map((item) => item.id).sort(),
    peoplePendingCatalogIds: people.coverage
      .filter((row) => row.status === 'pending')
      .map((row) => row.catalogId)
      .sort(),
  };
}
