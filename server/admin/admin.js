(() => {
  let csrfToken = '';
  let mediaItems = [];
  const byId = (id) => document.getElementById(id);
  const message = (id, text) => { const node = byId(id); if (node) node.textContent = text || ''; };
  const request = async (url, options = {}) => {
    const headers = new Headers(options.headers || {});
    if (csrfToken && options.method && options.method !== 'GET') headers.set('X-CSRF-Token', csrfToken);
    if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const response = await fetch(url, { credentials: 'same-origin', ...options, headers });
    if (response.status === 401) { location.href = '/admin/login'; throw new Error('Please sign in again.'); }
    const data = response.status === 204 ? null : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error || 'Request failed.');
    return data;
  };
  const loadToken = async () => { const data = await request('/api/admin/csrf'); csrfToken = data.csrfToken; };
  const parseList = (value) => value.split(',').map((item) => item.trim()).filter(Boolean);
  const safe = (value) => String(value ?? '');

  async function login() {
    const form = byId('login-form');
    if (!form) return false;
    try {
      await loadToken();
      const me = await fetch('/api/admin/me', { credentials: 'same-origin' });
      if (me.ok) { location.replace('/admin'); return true; }
    } catch { /* The login form still remains usable if the session has expired. */ }
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      message('message', 'Signing in…');
      try {
        const body = { email: byId('email').value, password: byId('password').value };
        await request('/api/admin/login', { method: 'POST', body: JSON.stringify(body) });
        location.replace('/admin');
      } catch (error) { message('message', error.message); submit.disabled = false; }
    });
    return true;
  }

  function renderMedia() {
    const list = byId('media-list');
    list.replaceChildren();
    mediaItems.forEach((item, index) => {
      const li = document.createElement('li');
      const title = document.createElement('span');
      title.textContent = `${item.originalName || item.storageKey || `Image ${index + 1}`} — ${item.role}`;
      li.append(title, document.createTextNode(' '));
      const role = document.createElement('select');
      ['hero', 'thumbnail', 'feature', 'gallery', 'material'].forEach((value) => {
        const option = document.createElement('option'); option.value = value; option.textContent = value; option.selected = item.role === value; role.append(option);
      });
      role.setAttribute('aria-label', `Role for image ${index + 1}`);
      role.addEventListener('change', () => { item.role = role.value; });
      const alt = document.createElement('input'); alt.placeholder = 'Alt text'; alt.setAttribute('aria-label', `Alt text for image ${index + 1}`); alt.value = item.altText || '';
      alt.addEventListener('input', () => { item.altText = alt.value; });
      const caption = document.createElement('input'); caption.placeholder = 'Caption'; caption.setAttribute('aria-label', `Caption for image ${index + 1}`); caption.value = item.caption || '';
      caption.addEventListener('input', () => { item.caption = caption.value; });
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Remove'; remove.addEventListener('click', () => { mediaItems.splice(index, 1); renderMedia(); });
      li.append(role, alt, caption, remove);
      const image = document.createElement('img'); image.src = item.url || `/api/admin/media/${item.id}/content`; image.alt = item.altText || ''; image.width = 120; image.loading = 'lazy';
      li.prepend(image);
      list.append(li);
    });
  }

  function readForm() {
    return {
      name: byId('name').value,
      slug: byId('slug').value,
      projectType: byId('projectType').value,
      year: byId('year').value,
      location: byId('location').value,
      scope: byId('scope').value,
      shortDescription: byId('shortDescription').value,
      concept: byId('concept').value,
      projectStory: byId('projectStory').value,
      materialsDescription: byId('materialsDescription').value,
      materialTags: parseList(byId('materialTags').value),
      categories: parseList(byId('categories').value),
      services: parseList(byId('services').value),
      featured: byId('featured').checked,
      sortOrder: Number(byId('sortOrder').value || 0),
      seoTitle: byId('seoTitle').value,
      metaDescription: byId('metaDescription').value,
      media: mediaItems.map((item, index) => ({ mediaId: item.mediaId ?? item.id, role: item.role, sortOrder: index, altText: item.altText || '', caption: item.caption || '' }))
    };
  }

  function clearForm() {
    byId('project-form').reset();
    byId('project-id').value = '';
    byId('sortOrder').value = '0';
    mediaItems = [];
    renderMedia();
    byId('editor-title').textContent = 'New project';
    byId('editor-section').hidden = true;
  }

  function fillForm(project) {
    byId('project-id').value = project.id;
    ['name','slug','projectType','year','location','scope','shortDescription','concept','projectStory','materialsDescription','seoTitle','metaDescription','sortOrder'].forEach((key) => { byId(key).value = safe(project[key] ?? project[({projectType:'project_type',shortDescription:'short_description',projectStory:'project_story',materialsDescription:'materials_description',seoTitle:'seo_title',metaDescription:'meta_description',sortOrder:'sort_order'})[key]]); });
    byId('featured').checked = Boolean(project.featured);
    byId('materialTags').value = (project.materialTags || project.material_tags || []).join(', ');
    byId('categories').value = (project.categories || []).join(', ');
    byId('services').value = (project.services || []).join(', ');
    mediaItems = (project.media || []).map((item) => ({ ...item, mediaId: item.id, url: `/api/admin/media/${item.id}/content` }));
    renderMedia();
    byId('editor-title').textContent = `Edit: ${project.name}`;
    byId('editor-section').hidden = false;
    byId('editor-section').scrollIntoView({ block: 'start' });
  }

  async function loadDashboard() {
    const [stats, data, me] = await Promise.all([request('/api/admin/dashboard'), request('/api/admin/projects'), request('/api/admin/me')]);
    byId('count-total').textContent = stats.total;
    byId('count-published').textContent = stats.published;
    byId('count-drafts').textContent = stats.drafts;
    byId('count-featured').textContent = stats.featured;
    byId('admin-identity').textContent = `${me.user.email} (${me.user.role})`;
    const list = byId('project-list');
    list.replaceChildren();
    for (const project of data.projects) {
      const item = document.createElement('li');
      const heading = document.createElement('strong'); heading.textContent = project.name;
      item.append(heading, document.createTextNode(` — ${project.status} — /${project.slug} `));
      const edit = document.createElement('button'); edit.type = 'button'; edit.textContent = 'Edit'; edit.addEventListener('click', () => fillForm(project)); item.append(edit);
      const toggle = document.createElement('button'); toggle.type = 'button'; toggle.textContent = project.status === 'published' ? 'Move to draft' : 'Publish';
      toggle.addEventListener('click', async () => { try { await request(`/api/admin/projects/${project.id}/${project.status === 'published' ? 'draft' : 'publish'}`, { method: 'POST' }); await loadDashboard(); message('status-message', 'Project status updated.'); } catch (error) { message('status-message', error.message); } }); item.append(toggle);
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Delete';
      remove.addEventListener('click', async () => { if (!confirm(`Delete “${project.name}”? This cannot be undone.`)) return; try { await request(`/api/admin/projects/${project.id}`, { method: 'DELETE' }); await loadDashboard(); message('status-message', 'Project deleted.'); } catch (error) { message('status-message', error.message); } }); item.append(remove);
      list.append(item);
    }
  }

  async function dashboard() {
    if (!byId('project-list')) return;
    try { await loadToken(); await loadDashboard(); }
    catch (error) { message('status-message', error.message); }
    byId('new-project').addEventListener('click', () => { clearForm(); byId('editor-section').hidden = false; byId('name').focus(); });
    byId('refresh-projects').addEventListener('click', () => loadDashboard().catch((error) => message('status-message', error.message)));
    byId('cancel-edit').addEventListener('click', clearForm);
    byId('project-form').addEventListener('submit', (event) => { event.preventDefault(); save(false); });
    byId('save-publish').addEventListener('click', () => save(true));
    byId('upload-images').addEventListener('click', uploadImages);
    byId('logout-button').addEventListener('click', async () => { try { await request('/api/admin/logout', { method: 'POST' }); location.replace('/admin/login'); } catch (error) { message('status-message', error.message); } });
  }

  async function save(publish) {
    const form = byId('project-form');
    if (!form.reportValidity()) return;
    const id = byId('project-id').value;
    const body = readForm(); body.status = publish ? 'published' : 'draft';
    try {
      const result = await request(id ? `/api/admin/projects/${id}` : '/api/admin/projects', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) });
      message('status-message', publish ? 'Project saved and published.' : 'Draft saved.');
      clearForm(); await loadDashboard();
      if (publish && result.project?.status !== 'published') await request(`/api/admin/projects/${result.project.id}/publish`, { method: 'POST' });
    } catch (error) { message('status-message', error.message); }
  }

  async function uploadImages() {
    const files = [...byId('image-files').files];
    if (!files.length) { message('status-message', 'Choose one or more images first.'); return; }
    const button = byId('upload-images'); button.disabled = true;
    try {
      for (const file of files) {
        const body = new FormData(); body.append('image', file);
        const result = await request('/api/admin/media', { method: 'POST', body });
        mediaItems.push({ ...result.media, mediaId: result.media.id, role: mediaItems.length ? 'gallery' : 'hero', altText: '', caption: '' });
      }
      byId('image-files').value = '';
      renderMedia();
      message('status-message', 'Image upload complete. Save the project to attach them.');
    } catch (error) { message('status-message', error.message); }
    finally { button.disabled = false; }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    if (await login()) return;
    await dashboard();
  });
})();
