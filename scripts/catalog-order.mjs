export const catalogDate = (record) => record.publicationDate || String(record.year || '');

export function newestCatalog(records) {
  return [...records].sort((a, b) => catalogDate(b).localeCompare(catalogDate(a)));
}
