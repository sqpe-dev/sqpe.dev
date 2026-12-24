const menu = document.querySelector('.menu-toggle');
menu?.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') !== 'true';
  menu.setAttribute('aria-expanded', String(open));
  document.querySelector('.nav').classList.toggle('open', open);
});
const catalog = document.querySelector('[data-catalog]');
if (catalog) {
  const input = document.querySelector('#search'),
    year = document.querySelector('#year'),
    sort = document.querySelector('#sort'),
    chips = [...document.querySelectorAll('[data-filter]')],
    grid = document.querySelector('.catalog'),
    cards = [...grid.children];
  const extraFilters = [...document.querySelectorAll('[data-extra-filter]')];
  const defaultSort = catalog.dataset.defaultSort || 'editorial';
  let category = 'All';
  const params = new URLSearchParams(location.search);
  input.value = params.get('q') || '';
  extraFilters.forEach((f) => {
    if ([...f.options].some((o) => o.value === params.get(f.dataset.extraFilter)))
      f.value = params.get(f.dataset.extraFilter);
  });
  if ([...year.options].some((o) => o.value === params.get('year')))
    year.value = params.get('year');
  if ([...sort.options].some((o) => o.value === params.get('sort')))
    sort.value = params.get('sort');
  if (chips.some((c) => c.dataset.filter === params.get('category')))
    category = params.get('category');
  function filter(updateUrl = true) {
    const term = input.value.trim().toLowerCase();
    let count = 0;
    const ordered = [...cards].sort((a, b) =>
      sort.value === 'newest'
        ? (b.dataset.date || b.dataset.year.replace('unknown', '')).localeCompare(
            a.dataset.date || a.dataset.year.replace('unknown', ''),
          )
        : sort.value === 'name'
          ? a.querySelector('h2').textContent.localeCompare(b.querySelector('h2').textContent)
          : Number(a.dataset.editorialOrder ?? cards.indexOf(a)) -
            Number(b.dataset.editorialOrder ?? cards.indexOf(b)),
    );
    for (const card of ordered) {
      card.hidden = !(
        card.dataset.search.includes(term) &&
        (year.value === 'all' || card.dataset.year === year.value) &&
        (category === 'All' || card.dataset.category === category) &&
        extraFilters.every(
          (f) => f.value === 'all' || card.dataset[f.dataset.extraFilter] === f.value,
        )
      );
      if (!card.hidden) count++;
      grid.append(card);
    }
    chips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.filter === category)));
    document.querySelector('#result-count').textContent =
      `${count} ${count === 1 ? 'record' : 'records'}`;
    document.querySelector('.empty').hidden = count !== 0;
    if (updateUrl) {
      const p = new URLSearchParams();
      if (input.value.trim()) p.set('q', input.value.trim());
      if (year.value !== 'all') p.set('year', year.value);
      if (category !== 'All') p.set('category', category);
      if (sort.value !== defaultSort) p.set('sort', sort.value);
      extraFilters.forEach((f) => {
        if (f.value !== 'all') p.set(f.dataset.extraFilter, f.value);
      });
      history.replaceState(null, '', location.pathname + (p.size ? '?' + p : '') + location.hash);
    }
  }
  extraFilters.forEach((f) => f.addEventListener('change', () => filter()));
  input.addEventListener('input', () => filter());
  year.addEventListener('change', () => filter());
  sort.addEventListener('change', () => filter());
  chips.forEach((c) =>
    c.addEventListener('click', () => {
      category = c.dataset.filter;
      filter();
    }),
  );
  document.querySelector('#reset')?.addEventListener('click', () => {
    input.value = '';
    year.value = 'all';
    sort.value = defaultSort;
    category = 'All';
    extraFilters.forEach((f) => (f.value = 'all'));
    filter();
    input.focus();
  });
  filter(false);
  const selected = new Set(),
    checks = [...document.querySelectorAll('[data-compare]')],
    bar = document.querySelector('.compare-bar'),
    comparison = document.querySelector('#comparison');
  let data;
  function updateComparison() {
    if (!bar) return;
    bar.hidden = !selected.size;
    document.querySelector('#compare-status').textContent =
      `${selected.size} of 3 selected${selected.size === 3 ? ' · limit reached' : ''}`;
    checks.forEach((c) => {
      c.checked = selected.has(c.dataset.compare);
      c.disabled = selected.size >= 3 && !c.checked;
    });
    comparison.hidden = true;
  }
  checks.forEach((c) =>
    c.addEventListener('change', () => {
      if (c.checked && selected.size < 3) selected.add(c.dataset.compare);
      else selected.delete(c.dataset.compare);
      updateComparison();
    }),
  );
  document.querySelector('#clear-compare')?.addEventListener('click', () => {
    selected.clear();
    updateComparison();
  });
  document.querySelector('#show-compare')?.addEventListener('click', async () => {
    const button = document.querySelector('#show-compare');
    button.disabled = true;
    try {
      if (!data) {
        const response = await fetch('/profiles.json');
        if (!response.ok) throw new Error('Catalog unavailable');
        data = await response.json();
      }
      const rows = data.filter((r) => selected.has(r.id));
      const table = document.createElement('table'),
        thead = table.createTHead(),
        heading = thead.insertRow();
      for (const text of ['Documented approach', ...rows.map((r) => r.name)]) {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = text;
        heading.append(th);
      }
      const body = table.createTBody();
      for (const [key, label] of [
        ['category', 'Type'],
        ['interface', 'Interface / focus'],
        ['summary', 'Approach'],
        ['caveat', 'Limitations'],
        ['evidence', 'Evidence'],
        ['verifiedDate', 'Last checked'],
        ['url', 'Primary source'],
      ]) {
        const tr = body.insertRow();
        const th = document.createElement('th');
        th.scope = 'row';
        th.textContent = label;
        tr.append(th);
        for (const record of rows) {
          const td = tr.insertCell();
          if (key === 'url') {
            const a = document.createElement('a');
            a.href = record.url;
            a.textContent = 'Open source ↗';
            td.append(a);
          } else td.textContent = record[key];
        }
      }
      document.querySelector('#comparison-table').replaceChildren(table);
      comparison.hidden = false;
      comparison.focus();
      comparison.scrollIntoView({
        block: 'start',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    } catch {
      document.querySelector('#compare-status').textContent =
        'Could not load comparison data. Please try again.';
    } finally {
      button.disabled = false;
    }
  });
}

for (const button of document.querySelectorAll('[data-copy-bibtex]')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const feedback = button
      .closest('.bibliography-body, .survey-citation')
      .querySelector('.bibtex-feedback');
    const status = feedback.querySelector('[role="status"]');
    const label = feedback.querySelector('label');
    const textarea = feedback.querySelector('textarea');
    button.disabled = true;
    feedback.hidden = false;
    label.hidden = true;
    status.textContent = '';
    try {
      await navigator.clipboard.writeText(button.dataset.copyBibtex);
      status.textContent = 'BibTeX copied to clipboard.';
    } catch {
      status.textContent = 'Could not access the clipboard. Copy the selected entry below.';
      textarea.value = button.dataset.copyBibtex;
      label.hidden = false;
      textarea.focus();
      textarea.select();
    } finally {
      button.disabled = false;
    }
  });
}

const peopleControls = document.querySelector('[data-people-controls]');
if (peopleControls) {
  peopleControls.hidden = false;
  const search = document.querySelector('#people-search');
  const topic = document.querySelector('#people-topic');
  const scope = document.querySelector('#people-scope');
  const affiliation = document.querySelector('#people-affiliation');
  const sort = document.querySelector('#people-sort');
  const grid = document.querySelector('.people-grid');
  const cards = [...grid.children];
  const params = new URLSearchParams(location.search);
  search.value = params.get('q') || '';
  for (const [key, field] of [
    ['topic', topic],
    ['scope', scope],
    ['affiliation', affiliation],
    ['sort', sort],
  ]) {
    if ([...field.options].some((o) => o.value === params.get(key))) field.value = params.get(key);
  }
  function filterPeople(updateUrl = true) {
    const term = search.value
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .trim()
      .toLowerCase();
    let count = 0;
    const ordered = [...cards].sort((a, b) => {
      const delta =
        sort.value === 'name'
          ? 0
          : sort.value === 'latest'
            ? b.dataset.latest.localeCompare(a.dataset.latest)
            : Number(b.dataset[sort.value]) - Number(a.dataset[sort.value]);
      return delta || a.dataset.name.localeCompare(b.dataset.name);
    });
    for (const card of ordered) {
      const affiliations = JSON.parse(card.dataset.affiliations);
      card.hidden = !(
        card.dataset.search.includes(term) &&
        (scope.value === 'all' || Number(card.dataset[scope.value]) > 0) &&
        (topic.value === 'all' || JSON.parse(card.dataset.topics).includes(topic.value)) &&
        (affiliation.value === 'all' ||
          (affiliation.value === 'unknown'
            ? affiliations.length === 0
            : affiliations.includes(affiliation.value)))
      );
      if (!card.hidden) count++;
      grid.append(card);
    }
    document.querySelector('#people-count').textContent =
      `${count} of ${cards.length} contributors`;
    document.querySelector('#people-empty').hidden = count !== 0;
    if (updateUrl) {
      const p = new URLSearchParams();
      if (search.value.trim()) p.set('q', search.value.trim());
      if (topic.value !== 'all') p.set('topic', topic.value);
      if (scope.value !== 'all') p.set('scope', scope.value);
      if (affiliation.value !== 'all') p.set('affiliation', affiliation.value);
      if (sort.value !== 'core') p.set('sort', sort.value);
      history.replaceState(null, '', location.pathname + (p.size ? '?' + p : '') + location.hash);
    }
  }
  peopleControls.addEventListener('submit', (e) => e.preventDefault());
  search.addEventListener('input', () => filterPeople());
  for (const field of [topic, affiliation, scope, sort])
    field.addEventListener('change', () => filterPeople());
  peopleControls.addEventListener('reset', (e) => {
    e.preventDefault();
    search.value = '';
    topic.value = affiliation.value = scope.value = 'all';
    sort.value = 'core';
    filterPeople();
    search.focus();
  });
  // A coauthor permalink must remain reachable even when filters hide its card.
  function revealPerson() {
    const card = cards.find((c) => '#' + c.id === location.hash);
    if (!card) return;
    if (card.hidden) {
      search.value = '';
      topic.value = affiliation.value = scope.value = 'all';
      filterPeople();
    }
    card.querySelector('details').open = true;
    card.scrollIntoView({ block: 'start' });
  }
  filterPeople(false);
  window.addEventListener('hashchange', revealPerson);
  revealPerson();
}

const surveyContents = document.querySelector('.survey-contents details');
if (surveyContents && matchMedia('(max-width: 880px)').matches) {
  surveyContents.open = false;
  surveyContents.addEventListener('click', (event) => {
    if (event.target.closest('a')) surveyContents.open = false;
  });
}
