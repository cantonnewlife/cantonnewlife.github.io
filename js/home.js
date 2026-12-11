/**
 * Home / About page enhancement: loads the 3 most recent sermons
 * from the local CMS-generated data/sermons-index.json.
 */

(function () {
  async function loadLatestSermons() {
    const grid = document.getElementById('latest-sermons-grid');
    if (!grid) return;

    try {
      const res = await fetch('./data/sermons-index.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error('Sermons index fetch failed');
      const index = await res.json();
      const now = new Date();
      const latest = (index.sermons || [])
        .filter((s) => {
          if (!s.publishAt) return true;
          const pub = new Date(s.publishAt);
          return Number.isNaN(pub.getTime()) || now >= pub;
        })
        .slice(0, 3);

      if (!latest.length) {
        grid.innerHTML = `<p style="color: var(--color-ink-secondary);">No sermons published yet. Visit the <a href="./sermons.html">Sermons page</a>.</p>`;
        return;
      }

      grid.innerHTML = latest
        .map((sermon) => {
          const dateStr = window.ChurchSite.formatDateLong(`${sermon.date}T12:00:00`);
          const books = (sermon.books || [])
            .map((b) => `<span class="book-pill">${window.ChurchSite.escapeHtml(b)}</span>`)
            .join('');
          const href = `./sermons.html?sermon=${encodeURIComponent(sermon.slug)}`;

          return `
            <article class="sermon-card">
              <div class="sermon-card-top">
                <div class="sermon-books">${books || '<span class="book-pill">Sermon</span>'}</div>
                <time class="sermon-date" datetime="${window.ChurchSite.escapeHtml(sermon.date)}">${window.ChurchSite.escapeHtml(dateStr)}</time>
              </div>
              <h3 class="sermon-title">
                <a href="${href}" style="text-decoration: none; color: inherit;">
                  ${window.ChurchSite.escapeHtml(sermon.title)}
                </a>
              </h3>
              <p class="sermon-excerpt">${window.ChurchSite.escapeHtml(sermon.excerpt)}</p>
              <div class="sermon-card-footer">
                <span class="read-time">${sermon.readMins || 5} min read</span>
                <a class="read-link" href="${href}" style="text-decoration: none;">
                  Read Sermon →
                </a>
              </div>
            </article>
          `;
        })
        .join('');
    } catch (err) {
      grid.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1; padding: 32px;">
          <h3>Sermons Archive</h3>
          <p>Browse sermons by Bible book, keyword, or date range on our Sermons page.</p>
          <a class="btn btn-primary" href="./sermons.html">Go to Sermons</a>
        </div>
      `;
    }
  }

  document.addEventListener('DOMContentLoaded', loadLatestSermons);
})();
