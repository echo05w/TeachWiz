// /saved: the listings saved with the Save button, newest first.
import { listingCard } from './catalog-view.js';
import { savedIds, setSaved } from './saved-listings.js';

const list = document.getElementById('saved-list');
const empty = document.getElementById('saved-empty');
const status = document.getElementById('saved-status');
const showEmptyState = () => { empty.hidden = list.childElementCount > 0; };
// i18n.js remembers which locale key a text node was translated from; forget it so a new message is
// looked up afresh instead of being replaced by the previous message's translation.
const say = (text) => { status.removeAttribute('data-i18n-auto-key'); status.textContent = text; };

// null: the listing is no longer published (edited back to review, rejected or removed).
async function load(id) {
  const response = await fetch(`/api/catalog/listing?id=${encodeURIComponent(id)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Could not load a saved listing.');
  return (await response.json()).listing;
}

async function render() {
  const ids = savedIds();
  if (!ids.length) return showEmptyState();
  empty.hidden = true;
  list.setAttribute('aria-busy', 'true');
  say('Loading saved listings…');
  try {
    const listings = await Promise.all(ids.map(load));
    const gone = ids.filter((id, index) => listings[index] === null);
    for (const id of gone) setSaved(id, false);
    list.replaceChildren(...listings.filter(Boolean).map(listingCard));
    say(gone.length ? 'Some saved listings are no longer published, so they were removed from your list.' : '');
    showEmptyState();
  } catch {
    say('Could not connect. Please try again.');
  } finally {
    list.removeAttribute('aria-busy');
  }
}

// Unsaving here takes the card off the page straight away.
list.addEventListener('teachwiz:saved', (event) => {
  if (event.detail.saved) return;
  event.target.closest('.catalog-card')?.remove();
  showEmptyState();
});

render();
