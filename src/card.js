// Bundled with data.mjs, the local font files, Octicons and the Linguist palette.
if (customElements.get('github-repo-card')) return;
const sidebar = document.currentScript?.dataset.sidebar;
const extras = sidebar ? async (name, discussions) => {
  const url = new URL(sidebar + name, document.baseURI);
  if (discussions) url.searchParams.set('discussions', '1');
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8500), credentials: 'omit', referrerPolicy: 'no-referrer'
  });
  if (!response.ok) throw new Error('Sidebar unavailable');
  return response.json();
} : null;
const fontsReady = Promise.all([400, 800].map(async weight => {
  const face = new FontFace('GHCardMona', 'url(data:font/woff2;base64,' + fonts[weight] + ')',
    { weight: String(weight), display: 'swap' });
  document.fonts.add(face);
  await face.load();
})).catch(() => {}); // Preserve the layout with system fonts if a blog blocks data: fonts.

const pending = new Map();
const memory = new Map();
const tmp = document.createElement('template');
tmp.innerHTML = '<style>' + styles + '</style><div class="frame">' +
  '<a target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">' +
  '<div class="heading"><span></span><i class="slash">/</i><wbr><strong></strong></div>' +
  '<div class="description" dir="auto"></div>' +
  '<div class="avatar"><img referrerpolicy="no-referrer" alt="" decoding="async"></div>' +
  '<div class="stats" lang="en"></div><div aria-hidden="true" class="mark">' +
  icons['mark-github'] + '</div><div class="languages"></div></a></div>';

function cacheKey(repo) {
  return 'gh-repo-card:v1:' + (sidebar || '') + ':' + repo.toLowerCase();
}

function cached(repo) {
  const key = cacheKey(repo);
  let data = memory.get(key);
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.updatedAt > (data?.updatedAt || 0) && saved.updatedAt <= Date.now() &&
        parseRepo(saved.name) === saved.name && saved.name && typeof saved.description === 'string') data = saved;
  } catch { /* Storage can be blocked in embedded frames. */ }
  return data;
}

function save(repo, value) {
  const key = cacheKey(repo);
  if (value) memory.set(key, value);
  else memory.delete(key);
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch { /* The in-memory copy remains available. */ }
}

function fetchCard(name, previous, force, preview) {
  const key = cacheKey(name);
  if (!pending.has(key)) {
    const listeners = new Set();
    const publish = data => listeners.forEach(listener => listener(data));
    const request = readRepo(name, previous, force, extras, publish).then(data => {
      save(name, data);
      return data;
    }).catch(error => {
      if (error.status === 404 || error.status === 451) save(name, null);
      throw error;
    }).finally(() => pending.delete(key));
    pending.set(key, { request, listeners });
  }
  const entry = pending.get(key);
  entry.listeners.add(preview);
  return entry.request;
}

function metric(icon, label, count, fixed = false) {
  const block = document.createElement('span');
  block.className = 'stat';
  block.innerHTML = icons[icon];
  const caption = document.createElement('span');
  caption.className = 'label';
  caption.textContent = label + (fixed || count === 1 ? '' : 's');
  const widths = { Issues: 72, 'Used by': 94, Stars: 60, Star: 47, Discussions: 134 };
  if (widths[caption.textContent]) caption.style.minWidth = widths[caption.textContent] + 'px';
  block.append(humanCount(count), caption);
  if (Number.isSafeInteger(count)) block.title = count.toLocaleString('en') + ' ' + caption.textContent;
  return block;
}

function languageStrip(container, languages) {
  const items = Object.entries(languages || {}).filter(([, bytes]) => Number.isFinite(bytes) && bytes > 0)
    .sort((a, b) => b[1] - a[1]);
  const total = items.reduce((sum, [, bytes]) => sum + bytes, 0);
  // The original uses a 600 CSS pixel strip at double resolution.
  let filled = 0, bytes = 0;
  container.replaceChildren(...items.map(([name, size]) => {
    const span = document.createElement('span');
    bytes += size;
    const end = Math.round(600 * bytes / total) * 2;
    span.style.width = (end - filled) + 'px';
    filled = end;
    span.style.backgroundColor = Object.hasOwn(colors, name) ? colors[name] : '#ededed';
    span.title = name + ' ' + (100 * size / total).toFixed(1) + '%';
    span.setAttribute('aria-label', span.title);
    return span;
  }));
}

class RepoCard extends HTMLElement {
  static observedAttributes = ['repo'];
  static parseRepo = parseRepo;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.append(tmp.content.cloneNode(true));
    this.$ = selector => root.querySelector(selector);
    this.$('img').onerror = event => { event.target.hidden = true; };
    this.resize = new ResizeObserver(([entry]) => this.scale(entry.contentRect.width));
    this.intersection = new IntersectionObserver(([entry]) => {
      this.inView = entry.isIntersecting;
      this.onVisibility();
    });
    this.onVisibility = () => {
      clearTimeout(this.timer);
      if (this.inView && !document.hidden) this.sync();
    };
    fontsReady.then(() => this.fit());
  }

  connectedCallback() {
    this.resize.observe(this.$('.frame'));
    this.intersection.observe(this);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('online', this.onVisibility);
    this.reset();
  }

  disconnectedCallback() {
    this.generation++;
    clearTimeout(this.timer);
    this.inView = false;
    this.resize.disconnect();
    this.intersection.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('online', this.onVisibility);
  }

  attributeChangedCallback() {
    if (this.isConnected) this.reset();
  }

  reset() {
    this.generation = (this.generation || 0) + 1;
    this.waiting = false;
    clearTimeout(this.timer);
    this.repo = parseRepo(this.getAttribute('repo'));
    this.scale(this.$('.frame').clientWidth);
    if (!this.repo) {
      this.draw({ name: 'GitHub/', description: '请输入有效的公开仓库名，例如 owner/repo。' });
      this.state('invalid');
      return;
    }
    const last = cached(this.repo);
    this.draw(last || { name: this.repo, description: '正在读取 GitHub 仓库…' });
    this.onVisibility();
  }

  scale(width) {
    this.$('a').style.transform = 'scale(' + width / 1200 + ')';
  }

  fit() {
    const title = this.$('.heading');
    // Fixed design coordinates keep line breaks consistent from a phone to 1200px.
    const sizes = this.$('strong').textContent.length > 16 ? [60, 48, 40, 32] : [80, 60, 48, 40, 32];
    for (const size of sizes) {
      title.style.fontSize = size + 'px';
      // scrollHeight includes the font's descenders beyond the line box.
      if (title.scrollHeight < size * 3) break;
    }
    this.$('.description').style.webkitLineClamp = String(
      Math.max(1, Math.floor((450 - 114 - title.offsetHeight) / 48)));
  }

  draw(data) {
    const link = this.$('a');
    const [owner, name] = data.name.split('/');
    if (name) link.href = 'https://github.com/' + data.name;
    else link.removeAttribute('href');
    link.title = data.name + (data.description ? '\n' + data.description : '');
    this.$('.heading span').textContent = owner;
    this.$('strong').textContent = name;
    this.$('.description').textContent = data.description;
    const avatar = this.$('img');
    let src = '';
    if (typeof data.avatar === 'string' && /^https:\/\/avatars\.githubusercontent\.com\//.test(data.avatar)) {
      const url = new URL(data.avatar);
      url.searchParams.set('s', '400');
      src = url.href;
    }
    if (!src) avatar.removeAttribute('src');
    else if (avatar.src !== src || avatar.hidden) {
      avatar.hidden = false;
      avatar.src = src;
    }
    this.$('.stats').replaceChildren(
      metric('people', 'Contributor', data.contributors),
      data.usedBy > (data.issues || 0) ? metric('package-dependencies', 'Used by', data.usedBy, true)
        : metric('issue-opened', 'Issue', data.issues),
      ...(data.discussions > 0 ? [metric('comment-discussion', 'Discussion', data.discussions)] : []),
      metric('star', 'Star', data.stars),
      metric('repo-forked', 'Fork', data.forks)
    );
    languageStrip(this.$('.languages'), data.languages);
    this.fit();
  }

  state(status, data) {
    this.setAttribute('aria-busy', String(status === 'loading'));
    this.dataset.status = status;
    this.dispatchEvent(new CustomEvent('card-state', {
      detail: { status, repo: this.repo, updatedAt: data?.updatedAt }
    }));
  }

  refresh() { return this.sync(true); }

  async sync(force = false) {
    if (!this.isConnected || this.waiting || !this.repo) return;
    clearTimeout(this.timer);
    const old = cached(this.repo);
    const generation = this.generation;
    let next = Date.now() + REFRESH;
    this.waiting = true;
    try {
      let data = old;
      if (force || !data || Date.now() - data.updatedAt >= REFRESH) {
        this.state('loading', old);
        data = await fetchCard(this.repo, old, force, preview => {
          if (generation === this.generation) this.draw(preview);
        });
        if (generation !== this.generation) return;
      }
      this.draw(data);
      this.state(data.partial ? 'partial' : 'ready', data);
      next = data.updatedAt + REFRESH;
    } catch (error) {
      if (generation !== this.generation) return;
      const missing = [404, 451].includes(error.status);
      const limited = [403, 429].includes(error.status);
      const message = missing ? '找不到此公开仓库，请检查仓库名。' : limited ?
        'GitHub 正在限制请求，稍后将自动重试。' : '暂时无法连接 GitHub，稍后将自动重试。';
      if (!old || missing) this.draw({ name: this.repo, description: message });
      else this.$('a').title = message + ' 当前显示上次同步的数据。';
      this.state(missing ? 'missing' : limited ? 'limited' : 'offline', missing ? null : old);
      next = error.until > Date.now() ? error.until : Date.now() + REFRESH;
    } finally {
      if (generation === this.generation) {
        this.waiting = false;
        if (this.inView && !document.hidden) {
          this.timer = setTimeout(() => this.sync(), Math.max(1000, next - Date.now()));
        }
      }
    }
  }
}

customElements.define('github-repo-card', RepoCard);
