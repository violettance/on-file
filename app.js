(() => {
  'use strict';

  const data = window.ON_FILE_CATALOG;
  const search = document.getElementById('search');
  const navigation = document.getElementById('topics');
  const heading = document.getElementById('results-heading');
  const count = document.getElementById('results-count');
  const grid = document.getElementById('resources');
  const empty = document.getElementById('empty');
  const more = document.getElementById('more');
  const sort = document.getElementById('sort');

  if (!data) {
    empty.textContent = 'The library could not be loaded. Reload the page to try again.';
    empty.hidden = false;
    return;
  }

  const pageSize = 24;
  const topics = new Map(data.topics.map((topic) => [topic.id, topic]));
  const allTopic = 'all';
  const suggestions = document.querySelector('.suggestions');
  const parameters = new URLSearchParams(window.location.search);
  const initialTopic = parameters.get('topic');
  const state = {
    topic: topics.has(initialTopic) ? initialTopic : allTopic,
    query: parameters.get('q') || '',
    order: parameters.get('sort') === 'oldest' ? 'oldest' : 'newest',
    limit: pageSize,
  };

  const ignoredWords = new Set([
    'a', 'an', 'and', 'for', 'how', 'i', 'in', 'is', 'me', 'need', 'or', 'the', 'to', 'with',
    'arac', 'araci', 'bana', 'bir', 'icin', 'mi', 'nasil', 'var', 've',
  ]);
  const synonyms = [
    ['app store optimization', 'app store', 'aso'],
    ['offline search', 'local search', 'search notes', 'kisisel not arama'],
    ['character animation', 'mascot animation', 'maskot animasyonu'],
    ['motion graphics', 'motion design', 'hareket tasarimi'],
    ['video editing', 'video production', 'video uretimi', 'video kurgu'],
    ['monetization', 'subscription pricing', 'abonelik fiyatlandirma'],
  ];
  const topicTones = {
    video: 'pink', aso: 'yellow', motion: 'pink', ui: 'cyan', agents: 'cyan',
    growth: 'pink', knowledge: 'yellow', data: 'cyan', mobile: 'yellow', web: 'cyan',
    workflow: 'cyan', ai: 'pink', culture: 'pink', business: 'yellow',
  };
  const dateFormat = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
  const wordForms = [
    [/^maskot\w*$/, 'mascot'],
    [/^animasyon\w*$/, 'animation'],
    [/^canlandir\w*$/, 'animate'],
    [/^yerel$/, 'local'],
    [/^notlar?\w*$/, 'notes'],
    [/^arama\w*$/, 'search'],
    [/^ureti\w*$/, 'production'],
    [/^kurg\w*$/, 'editing'],
  ];

  function normalize(value) {
    return String(value)
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replaceAll('ı', 'i')
      .replace(/[^a-z0-9+#\s]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function wordVariants(word) {
    const form = wordForms.find(([pattern]) => pattern.test(word));
    const base = form ? form[1] : word;
    return base.length > 4 && base.endsWith('s') ? base.slice(0, -1) : base;
  }

  function cardFormat(item) {
    const format = item.format?.trim() || (item.source === 'GitHub' ? 'Repository' : 'Post');
    if (format === 'GIF') return format;
    return format.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (initial) => initial.toUpperCase());
  }

  const indexed = data.items.map((item, index) => {
    const names = item.topics.map((id) => topics.get(id)?.label || '');
    const aliases = item.topics.flatMap((id) => topics.get(id)?.aliases || []);
    return {
      item,
      index,
      title: normalize(item.title),
      detail: normalize([item.owner, item.description, item.use, cardFormat(item), ...item.tags, ...names].join(' ')),
      related: normalize(aliases.join(' ')),
    };
  });

  function contains(text, value) {
    if (value.length < 3) return text.split(' ').includes(value);
    return text.includes(value);
  }

  function compareMatches(a, b) {
    const aDate = a.entry.item.date;
    const bDate = b.entry.item.date;
    if (!aDate && bDate) return 1;
    if (aDate && !bDate) return -1;
    const byDate = (aDate || '').localeCompare(bDate || '');
    const dateOrder = state.order === 'oldest' ? byDate : -byDate;
    return dateOrder || b.score - a.score || a.entry.index - b.entry.index;
  }

  function lookup(rawQuery) {
    const query = normalize(rawQuery);
    const matchedSynonyms = synonyms.find((group) => group.includes(query)) || [];
    const terms = [...new Set(query.split(' ').filter((word) => word && !ignoredWords.has(word)).map(wordVariants))];

    return indexed
      .filter(({ item }) => state.topic === allTopic || item.topics.includes(state.topic))
      .map((entry) => {
        if (!terms.length) return { entry, score: 0 };
        const { title, detail, related } = entry;
        const eachTerm = terms.map((term) => {
          if (contains(title, term)) return 6;
          if (contains(detail, term)) return 3;
          return contains(related, term) ? 1 : 0;
        });
        const phrase = matchedSynonyms.some((alias) => contains(title, alias) || contains(detail, alias));
        if (eachTerm.some((weight) => !weight) && !phrase) return null;
        const exact = contains(title, query) ? 12 : 0;
        return { entry, score: eachTerm.reduce((sum, weight) => sum + weight, exact) + (phrase ? 4 : 0) };
      })
      .filter(Boolean)
      .sort(compareMatches)
      .map(({ entry }) => entry.item);
  }

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  }

  function cardDetail(kind, label, value) {
    const field = makeElement('div', `card-field card-field-${kind}`, '');
    const labelClass = kind === 'summary' ? 'sr-only' : 'card-field-label';
    field.append(makeElement('dt', labelClass, label), makeElement('dd', 'card-field-text', value));
    return field;
  }

  function makeCard(item) {
    const card = makeElement('a', 'resource-card', '');
    card.href = item.url;
    card.target = '_blank';
    card.rel = 'noopener noreferrer';

    const cardTopics = makeElement('span', 'card-topics', '');
    const namedTopics = [...new Set([state.topic, ...item.topics])]
      .filter((id) => topics.has(id));
    for (const id of namedTopics.slice(0, 2)) {
      const chip = makeElement('span', 'topic-chip', topics.get(id).label);
      chip.dataset.tone = topicTones[id] || 'cyan';
      cardTopics.append(chip);
    }

    const credit = makeElement('span', 'card-credit', '');
    credit.append(makeElement('span', 'card-source', item.source));
    if (item.owner) credit.append(makeElement('span', 'card-owner', item.owner));
    if (item.archived) credit.append(makeElement('span', 'card-status', 'Archived'));

    const footer = makeElement('div', 'card-footer', '');
    footer.append(makeElement('span', 'format-chip', cardFormat(item)), credit);
    if (item.date) {
      const dateText = dateFormat.format(new Date(`${item.date}T00:00:00Z`));
      const time = makeElement('time', 'card-date', `${item.date_kind} ${dateText}`);
      time.dateTime = item.date;
      footer.append(time);
    } else {
      footer.append(makeElement('span', 'card-date', 'Date unavailable'));
    }

    const details = makeElement('dl', 'card-details', '');
    details.append(
      cardDetail('summary', 'What it is', item.description),
      cardDetail('use', 'Use it for', item.use),
    );
    card.append(makeElement('h3', 'card-title', item.title), details);
    if (cardTopics.childElementCount) card.append(cardTopics);
    card.append(footer);
    return card;
  }

  function render(persist) {
    for (const button of navigation.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.topic === state.topic));
    }

    const matches = lookup(state.query);
    const visible = matches.slice(0, state.limit);
    const total = matches.length;
    heading.textContent = state.topic !== allTopic
      ? topics.get(state.topic).label
      : state.query.trim() ? 'Search results' : 'Explore the library';
    count.textContent = total > visible.length
      ? `Showing ${visible.length} of ${total} resources`
      : `${total} ${total === 1 ? 'resource' : 'resources'}`;
    grid.replaceChildren(...visible.map(makeCard));
    empty.hidden = total > 0;
    more.hidden = total <= visible.length;
    more.textContent = `Show ${Math.min(pageSize, total - visible.length)} more`;

    if (persist && window.location.protocol !== 'file:') {
      const next = new URL(window.location.href);
      if (state.topic === allTopic) next.searchParams.delete('topic');
      else next.searchParams.set('topic', state.topic);
      if (state.query.trim()) next.searchParams.set('q', state.query.trim());
      else next.searchParams.delete('q');
      if (state.order === 'oldest') next.searchParams.set('sort', 'oldest');
      else next.searchParams.delete('sort');
      if (next.href !== window.location.href) history.replaceState(null, '', next);
    }
  }

  const availableTopics = new Set(data.items.flatMap((item) => item.topics));
  for (const [id, label] of [[allTopic, 'All topics'], ...data.topics
    .filter((topic) => availableTopics.has(topic.id))
    .map((topic) => [topic.id, topic.label])]) {
    const button = makeElement('button', 'topic', label);
    button.type = 'button';
    button.dataset.topic = id;
    navigation.append(button);
  }

  search.value = state.query;
  sort.value = state.order;
  search.addEventListener('input', () => {
    state.query = search.value;
    state.limit = pageSize;
    render(true);
  });
  sort.addEventListener('change', () => {
    state.order = sort.value;
    state.limit = pageSize;
    render(true);
  });
  navigation.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-topic]');
    if (!button) return;
    state.topic = button.dataset.topic;
    state.limit = pageSize;
    render(true);
  });
  suggestions.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-suggestion]');
    if (!button) return;
    state.topic = allTopic;
    state.query = button.dataset.suggestion;
    state.limit = pageSize;
    search.value = state.query;
    render(true);
    search.focus();
  });
  more.addEventListener('click', () => {
    const index = state.limit;
    state.limit += pageSize;
    render(false);
    grid.children[index]?.focus();
  });

  render(false);
})();
