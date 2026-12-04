// Trial lesson requests (0.3.0). Students ask a listing's provider for a trial lesson on the listing page;
// providers accept or decline in their account, and students see the answer in theirs.
import { node } from './catalog-view.js';

const statusLabels = { pending: 'Waiting for a reply', accepted: 'Accepted', declined: 'Declined' };
const statusTones = { pending: 'pending', accepted: 'approved', declined: 'rejected' };
let sequence = 0;

async function api(path, body) {
  const response = await fetch(path, body === undefined ? { credentials: 'same-origin' } : {
    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || 'Please try again.'), { status: response.status });
  return result;
}

// What people typed (emails, times, messages) is shown as written and never run through the translator.
function typed(tag, text, className) {
  const element = node(tag, text, className);
  element.dataset.noI18n = '';
  return element;
}

// i18n.js remembers the key it translated an element's text from; forget it so a new message is looked up afresh.
function say(element, text) {
  element.removeAttribute('data-i18n-auto-key');
  element.textContent = text;
}

function statusLine() {
  const status = node('p', '', 'status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  return status;
}

function field(form, label, name, kind, max, hint) {
  const id = `trial-field-${++sequence}`;
  const wrapper = node('div', '', 'verification-field');
  const caption = node('label', label);
  caption.htmlFor = id;
  const input = node(kind);
  input.id = id;
  input.name = name;
  input.maxLength = max;
  if (kind === 'textarea') input.rows = 3;
  wrapper.append(caption, input);
  if (hint) {
    const help = node('p', hint, 'field-hint');
    help.id = `${id}-hint`;
    input.setAttribute('aria-describedby', help.id);
    wrapper.append(help);
  }
  form.append(wrapper);
  return input;
}

function requestedOn(time) {
  const line = node('p', '', 'field-hint');
  const date = new Date(time).toLocaleDateString(document.documentElement.lang || 'en', { day: 'numeric', month: 'short', year: 'numeric' });
  line.append(node('span', 'Requested'), document.createTextNode(' '), typed('span', date));
  return line;
}

function details(rows) {
  const list = node('div', '', 'trial-details');
  for (const [label, value] of rows) if (value) list.append(node('p', label, 'field-label'), typed('p', value, 'submitted-text'));
  return list;
}

const badge = (status) => node('span', statusLabels[status], `status-badge status-${statusTones[status]}`);

// Listing page: the request form for students, a sign-in prompt for guests, a note for other accounts.
export async function trialPanel(listing) {
  const panel = node('section', '', 'panel stack trial-panel');
  panel.append(node('h2', 'Request a trial lesson'));
  let user = null;
  try { user = (await api('/api/auth/session')).user; } catch { /* 401 while signed out */ }
  if (!user) {
    const login = node('a', 'Log in', 'btn btn-primary');
    login.href = '/login/student';
    panel.append(node('p', 'Sign in with a student account to ask this provider for a trial lesson.', 'muted'), login);
    return panel;
  }
  if (user.role !== 'student') {
    panel.append(node('p', 'Trial lessons are requested from student accounts.', 'muted'));
    return panel;
  }
  const form = node('form', '', 'stack trial-form');
  const time = field(form, 'Preferred time', 'preferredTime', 'input', 120, 'For example: weekdays after 17:00, or Saturday morning.');
  time.required = true;
  const message = field(form, 'Message (optional)', 'message', 'textarea', 500);
  const submit = node('button', 'Send request', 'btn btn-primary');
  submit.type = 'submit';
  const actions = node('div', '', 'review-actions');
  actions.append(submit);
  const status = statusLine();
  form.append(node('p', 'The provider will see your email address so they can reply.', 'field-hint'), actions, status);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await api('/api/trials/request', { listingId: listing.id, preferredTime: time.value, message: message.value });
      const link = node('a', 'See your trial lessons', 'btn');
      link.href = '/account';
      const done = node('div', '', 'stack');
      done.append(node('p', 'Request sent. The provider will accept or decline it, and you will see the answer in your account.'), link);
      form.replaceWith(done);
    } catch (error) {
      say(status, error.message);
      submit.disabled = false;
    }
  });
  panel.append(node('p', 'Ask for a first lesson before you commit. Choose a time that suits you.', 'muted'), form);
  return panel;
}

function studentItem(item) {
  const card = node('article', '', 'trial-item');
  const heading = node('h4');
  const link = typed('a', item.providerName || item.listingTitle);
  link.href = `/listing?id=${encodeURIComponent(item.listingId)}`;
  heading.append(link);
  card.append(heading, badge(item.status), typed('p', item.listingTitle, 'muted'),
    details([['Preferred time', item.preferredTime], ['Your message', item.message], ['Reply from the provider', item.responseNote]]),
    requestedOn(item.createdAt));
  return card;
}

function providerItem(item) {
  const card = node('article', '', 'trial-item');
  card.append(typed('h4', item.studentEmail), badge(item.status), typed('p', item.listingTitle, 'muted'),
    details([['Preferred time', item.preferredTime], ['Message', item.message], ['Your reply', item.responseNote]]));
  if (item.status === 'pending') {
    const form = node('form', '', 'stack');
    const note = field(form, 'Reply (optional)', 'note', 'textarea', 300, 'For example: the time and address of the lesson.');
    const decline = node('button', 'Decline', 'btn');
    const accept = node('button', 'Accept', 'btn btn-primary');
    decline.type = accept.type = 'submit';
    decline.value = 'declined';
    accept.value = 'accepted';
    const actions = node('div', '', 'review-actions');
    actions.append(decline, accept);
    const status = statusLine();
    form.append(actions, status);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const decision = event.submitter?.value;
      if (!decision) return;
      accept.disabled = decline.disabled = true;
      try {
        const { request } = await api('/api/trials/respond', { id: item.id, decision, note: note.value });
        card.replaceWith(providerItem(request));
      } catch (error) {
        say(status, error.message);
        accept.disabled = decline.disabled = false;
      }
    });
    card.append(form);
  }
  card.append(requestedOn(item.createdAt));
  return card;
}

// Account page: a student's own requests, or the requests sent to a representative's listings.
export async function loadTrials(container, role) {
  const student = role === 'student';
  const section = node('section', '', 'panel stack trial-list');
  section.append(node('h3', student ? 'Your trial lessons' : 'Trial lesson requests'));
  container.replaceChildren(section);
  try {
    const { requests } = await api(student ? '/api/trials/mine' : '/api/trials/incoming');
    if (!requests.length) {
      section.append(node('p', student ? 'No trial lessons yet. Open a tutor or center to request one.'
        : 'No requests yet. Students can ask for a trial lesson from your published listings.', 'muted'));
    }
    for (const item of requests) section.append(student ? studentItem(item) : providerItem(item));
  } catch {
    section.append(node('p', 'Could not load trial lessons. Select Refresh status to try again.', 'muted'));
  }
}

export const clearTrials = (container) => container.replaceChildren();
