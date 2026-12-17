/**
 * Home page (index.html): loads news posts.
 */

document.addEventListener('DOMContentLoaded', loadNews);

async function loadNews() {
  const grid = document.getElementById('newsGrid');
  try {
    const res = await fetch('/api/public/news?limit=12');
    const data = await res.json();
    if (!res.ok || !data.success) throw new Error(data.message || 'Failed to load news.');
    renderNews(grid, data.data);
  } catch (error) {
    console.error(error);
    grid.innerHTML = '<p class="error-msg">News could not be loaded right now.</p>';
  } finally {
    grid.removeAttribute('aria-busy');
  }
}

function renderNews(grid, posts) {
  if (!posts.length) {
    grid.innerHTML = '<p class="empty-state">No news yet. Check back soon.</p>';
    return;
  }

  const isImage = (v) => /^data:image\/(jpeg|png|webp);base64,/.test(v || '');

  grid.innerHTML = posts
    .map(
      (post, i) => `
      <article class="news-card${i === 0 ? ' featured' : ''}${isImage(post.image) ? ' has-image' : ''}">
        ${isImage(post.image) ? `<img class="news-image" src="${post.image}" alt="" loading="lazy">` : ''}
        <div class="news-content">
          <time class="news-date" datetime="${escapeHTML(post.publishedAt)}">${escapeHTML(formatLongDate(post.publishedAt))}</time>
          <h3 class="news-title">${escapeHTML(post.title)}</h3>
          <p class="news-body">${escapeHTML(post.body)}</p>
          <button type="button" class="news-more" hidden>Read more</button>
        </div>
      </article>`
    )
    .join('');

  // Show "Read more" only on posts whose text is actually cut off
  grid.querySelectorAll('.news-card').forEach((card) => {
    const body = card.querySelector('.news-body');
    const more = card.querySelector('.news-more');
    if (body.scrollHeight > body.clientHeight + 2) {
      more.hidden = false;
      more.addEventListener('click', () => {
        const expanded = card.classList.toggle('expanded');
        more.textContent = expanded ? 'Show less' : 'Read more';
      });
    }
  });
}
