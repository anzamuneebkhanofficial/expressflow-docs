import { renderApiMarkdown } from "./markdown.js";

function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderOfflineHtml(spec: unknown): string {
  const document = spec as {
    info?: { title?: string; version?: string; description?: string };
    servers?: Array<{ url: string }>;
    paths?: Record<string, Record<string, Record<string, unknown>>>;
  };
  const specJson = JSON.stringify(spec).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src http: https:; base-uri 'none'; form-action 'none'; object-src 'none'">
  <title>${escapeHtml(document.info?.title ?? "API reference")}</title>
  <style>
    :root {
      color-scheme: light dark;
      --paper: #f3f6f4;
      --surface: #ffffff;
      --ink: #172722;
      --muted: #52635c;
      --line: #d3ddd7;
      --accent: #08745d;
      --code: #eaf0ec;
      --warning: #8a5700;
    }
    @media (prefers-color-scheme: dark) {
      :root { --paper:#141b18; --surface:#1b2520; --ink:#e7f0eb; --muted:#a8b8af; --line:#35443c; --accent:#78d6b7; --code:#111714; --warning:#f2c56b; }
    }
    * { box-sizing:border-box }
    body { margin:0; background:var(--paper); color:var(--ink); font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif }
    header, main { width:min(1040px,100%); margin:0 auto; padding:24px }
    header { padding-top:48px; padding-bottom:28px; border-bottom:1px solid var(--line) }
    .topline { display:flex; align-items:center; justify-content:space-between; gap:16px; color:var(--muted); font-size:.9rem }
    h1 { margin:.25em 0; font-size:clamp(2rem,6vw,4rem); line-height:1.04; letter-spacing:-.045em }
    .intro { max-width:68ch; color:var(--muted); margin:.6rem 0 1.4rem }
    .toolbar { display:flex; gap:12px; align-items:center; flex-wrap:wrap }
    input[type=search] { width:min(440px,100%); padding:.75rem .9rem; border:1px solid var(--line); border-radius:5px; background:var(--surface); color:var(--ink); font:inherit }
    button,input,textarea { font:inherit }
    button { border:1px solid var(--line); border-radius:4px; background:var(--surface); color:var(--ink); padding:.55rem .8rem; cursor:pointer }
    button.primary { background:var(--accent); color:#fff; border-color:var(--accent) }
    button:hover { border-color:var(--accent) }
    .toolbar input[type=search] { flex:1 1 260px }
    .notice { min-height:1.5em; color:var(--accent); font-size:.9rem }
    .notice.error { color:#b42318 }
    .editor { margin-top:18px; padding:16px; border:1px solid var(--line); border-radius:5px; background:var(--surface) }
    .feature-help { margin-top:12px; color:var(--muted); font-size:.88rem }
    .feature-help summary { cursor:pointer; font-weight:650 }
    .feature-help ul { margin:.5rem 0 0; padding-left:1.3rem }
    .feature-help li { margin:.25rem 0 }
    .editor-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px }
    .field { display:grid; gap:5px; margin:9px 0 }
    .field label { font-size:.86rem; font-weight:650 }
    input[type=text],textarea { width:100%; min-width:0; border:1px solid var(--line); border-radius:4px; padding:.6rem .7rem; background:var(--surface); color:var(--ink) }
    textarea { min-height:96px; resize:vertical; font: .84rem/1.5 ui-monospace,SFMono-Regular,Consolas,monospace }
    .editor-actions { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:10px }
    .editor[hidden] { display:none }
    .count { color:var(--muted); font-size:.9rem }
    .operation { min-width:0; margin:0; border-bottom:1px solid var(--line); background:var(--surface) }
    .operation:first-child { border-top:1px solid var(--line) }
    .operation > summary { list-style:none; cursor:pointer; padding:18px 20px; display:grid; grid-template-columns:88px minmax(150px,1fr) auto; gap:16px; align-items:center }
    .operation > summary::-webkit-details-marker { display:none }
    .operation > summary::after { content:"+"; color:var(--muted); font-size:1.25rem }
    .operation[open] > summary::after { content:"−" }
    .method { font-size:.78rem; font-weight:800; letter-spacing:.06em; color:var(--accent) }
    .route { font:600 1rem/1.4 ui-monospace,SFMono-Regular,Consolas,monospace; overflow-wrap:anywhere }
    .summary-line { grid-column:2; color:var(--muted); font-size:.9rem; margin-top:-12px }
    .state { border:1px solid var(--line); border-radius:999px; padding:.2rem .65rem; font-size:.78rem; white-space:nowrap; color:var(--warning) }
    .operation-body { min-width:0; padding:0 20px 24px; display:grid; gap:22px }
    .operation-body > section,.sample-body > section,.try-fields { min-width:0 }
    h2 { font-size:1.15rem; margin:0 0 .25rem }
    h3 { font-size:.96rem; margin:0 0 .55rem }
    p { margin:.25rem 0; color:var(--muted) }
    .section-note { font-size:.88rem; color:var(--muted) }
    .evidence { display:inline-block; margin-left:.4rem; border:1px solid var(--line); border-radius:3px; padding:.05rem .35rem; font-size:.72rem; color:var(--warning) }
    .table-wrap { min-width:0; max-width:100%; overflow-x:auto; border:1px solid var(--line); border-radius:4px }
    table { width:100%; border-collapse:collapse; text-align:left; font-size:.9rem }
    th,td { padding:.55rem .7rem; border-bottom:1px solid var(--line); vertical-align:top }
    th { color:var(--muted); font-weight:600; background:var(--paper) }
    tr:last-child td { border-bottom:0 }
    code,pre { font-family:ui-monospace,SFMono-Regular,Consolas,monospace }
    code { overflow-wrap:anywhere }
    pre { overflow:auto; margin:0; padding:14px; border-radius:4px; background:var(--code); color:var(--ink); font-size:.84rem }
    .response { padding:12px 0; border-top:1px solid var(--line) }
    .response:first-of-type { border-top:0 }
    .status-code { display:inline-block; min-width:48px; font:700 .88rem ui-monospace,SFMono-Regular,Consolas,monospace; color:var(--accent) }
    details.sample { border:1px solid var(--line); border-radius:4px }
    details.sample summary { padding:9px 12px; cursor:pointer; font-size:.9rem }
    .sample-body { min-width:0; display:grid; gap:12px; padding:0 12px 12px }
    .sample-body pre { border-radius:4px }
    .try-result { min-height:2em; white-space:pre-wrap; overflow-wrap:anywhere }
    .try-fields { display:grid; gap:10px }
    .try-note { font-size:.85rem; color:var(--muted) }
    .empty { padding:28px 4px; color:var(--muted) }
    .auto-notice { margin:.8rem 0 1.2rem; padding:10px 14px; border:1px solid var(--line); border-left:4px solid var(--accent); border-radius:4px; background:var(--surface); color:var(--muted); font-size:.88rem }
    .save-badge { display:inline-block; padding:.15rem .5rem; border-radius:999px; border:1px solid var(--line); font-size:.78rem; color:var(--accent) }
    .save-badge.unsaved { color:var(--warning); border-color:var(--warning) }
    .snippet-head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:.35rem }
    .snippet-head h3 { margin:0 }
    .copy-btn { padding:.2rem .55rem; font-size:.76rem }
    .models-section { margin-top:28px; padding-top:16px; border-top:1px solid var(--line) }
    .tag-group { margin-bottom:22px }
    .tag-heading { font-size:.92rem; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); margin:18px 0 8px }
    .tag-filters { display:flex; gap:8px; flex-wrap:wrap; margin-top:12px }
    .tag-chip.active { background:var(--accent); color:#fff; border-color:var(--accent) }
    .auth-bar { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-top:10px }
    .auth-bar input { flex:1 1 240px; max-width:420px; padding:.45rem .7rem; border:1px solid var(--line); border-radius:4px; background:var(--surface); color:var(--ink); font-size:.88rem }
    .url-preview { font: .82rem/1.4 ui-monospace,SFMono-Regular,Consolas,monospace; color:var(--accent); margin:4px 0 }
    .view-toggle { display:flex; gap:6px; margin:6px 0 }
    .view-toggle button { padding:.2rem .55rem; font-size:.76rem }
    .view-toggle button.active { background:var(--accent); color:#fff; border-color:var(--accent) }
    :focus-visible { outline:3px solid var(--accent); outline-offset:3px }
    @media(max-width:600px) {
      header,main { padding:18px }
      header { padding-top:30px }
      .operation > summary { grid-template-columns:64px minmax(0,1fr) auto; gap:9px; padding:15px 12px }
      .operation-body { padding:0 12px 18px }
      .summary-line { grid-column:1 / -1; margin:0 }
      .state { grid-column:2; grid-row:2; justify-self:start }
      .editor-grid { grid-template-columns:1fr }
    }
    @media(prefers-reduced-motion:reduce) { *,*::before,*::after { scroll-behavior:auto !important; animation:none !important; transition:none !important } }
  </style>
</head>
<body>
  <header>
    <div class="topline"><span>API reference</span><span id="version"></span></div>
    <h1 id="title"></h1>
    <p class="intro" id="description"></p>
    <p class="auto-notice">Your API documentation was automatically generated by ExpressFlow Docs. Some details may be missing or need review depending on your source code. Use <strong>Edit documentation</strong> to add, update, or correct any field — edits stay in this browser until you download a permanent copy.</p>
    <div class="toolbar">
      <input id="search" type="search" placeholder="Search endpoints" aria-label="Search endpoints">
      <button id="edit-toggle" type="button">Edit documentation</button>
      <button id="restore-generated" type="button" hidden>Restore original generated version</button>
      <button id="download-html" type="button">Download offline HTML</button>
      <button id="download-spec" type="button">Download OpenAPI JSON</button>
      <button id="download-markdown" type="button">Download full Markdown</button>
      <button id="download-overrides" type="button">Export edits for regeneration</button>
      <button id="share-docs" type="button">Share offline HTML file</button>
      <span id="save-badge" class="save-badge" hidden>Saved in this browser</span>
      <span class="count" id="count"></span>
    </div>
    <details class="feature-help">
      <summary>How to use this documentation</summary>
      <ul>
        <li><strong>1. Base URL:</strong> Your API server address (for example, <code>http://localhost:3000</code>). Type it once in the bar below to update all forms and code examples.</li>
        <li><strong>2. Authentication:</strong> Paste your token (for example, <code>Bearer your-token</code>) in the Authorize box below. It stays in memory only and is added to requests automatically.</li>
        <li><strong>3. Headers:</strong> Add extra headers as JSON in <em>Try request</em> if an endpoint needs them; they merge with the Authorize token above.</li>
        <li><strong>4. Parameters:</strong> Required path parameters (like <code>id</code>) and optional query filters (like <code>page</code>, <code>limit</code>) appear above Responses and inside <em>Try request</em>.</li>
        <li><strong>5. Request body:</strong> Only POST/PUT/PATCH endpoints that accept data show a JSON body box. GET/DELETE endpoints without a body say <em>No request body is required</em>.</li>
        <li><strong>6. Send a test request:</strong> Open <em>Try request</em>, check the full URL preview, and click <strong>Send request</strong>. Local preview uses a built-in proxy so localhost calls avoid CORS errors.</li>
        <li><strong>7. Read responses &amp; errors:</strong> Status codes like <code>200</code>/<code>201</code>/<code>204</code> mean success; <code>400</code>/<code>401</code>/<code>404</code>/<code>500</code> explain validation, auth, or server errors.</li>
        <li><strong>8. Status badges:</strong> <em>Verified</em> = confirmed; <em>Auto-detected</em> = read from code (double-check); <em>Partial details</em> = basic clues only; <em>Missing response</em> = none found yet.</li>
        <li><strong>9. Edit &amp; save:</strong> Click <strong>Edit documentation</strong> to edit API info, base URL, parameters, request/response schemas, status codes, examples, or add new endpoints.</li>
        <li><strong>10. Save permanently:</strong> Browser edits stay in this browser only — use <strong>Download offline HTML</strong>, <strong>Download OpenAPI JSON</strong>, <strong>Download full Markdown</strong>, or <strong>Export edits</strong> to keep them permanently.</li>
      </ul>
    </details>
    <div class="auth-bar">
      <label for="global-base-url" class="section-note">API base URL (optional):</label>
      <input id="global-base-url" type="text" placeholder="http://localhost:3000" aria-label="Global API base URL">
      <label for="global-auth" class="section-note">Authorize header (optional, memory only):</label>
      <input id="global-auth" type="text" placeholder="Bearer your-token" aria-label="Global Authorization header">
    </div>
    <div id="tag-filters" class="tag-filters" aria-label="Filter by tag"></div>
    <p id="notice" class="notice" role="status" aria-live="polite"></p>
    <section id="info-editor" class="editor" hidden aria-label="Edit API details"></section>
  </header>
  <main id="operations" aria-live="polite"></main>
  <script id="spec-data" type="application/json">${specJson}</script>
  <script>
    const renderApiMarkdown = ${renderApiMarkdown.toString()};
    const originalSpec = JSON.parse(document.getElementById('spec-data').textContent || '{}');
    let spec = JSON.parse(JSON.stringify(originalSpec));
    const methods = ['get','post','put','patch','delete','options','head'];
    const root = document.getElementById('operations');
    const count = document.getElementById('count');
    const notice = document.getElementById('notice');
    const infoEditor = document.getElementById('info-editor');
    const storageKey = 'expressflow-docs:' + (originalSpec.info?.title || 'api') + ':' + (originalSpec.info?.version || '0');
    let editMode = false;
    let lastSearch = '';
    let activeTag = '';
    let fieldCounter = 0;
    const dirtyEditors = new Set();

    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && parsed.info && parsed.paths) {
          spec = parsed;
        } else {
          setNotice('Saved edits were not a valid API document; showing the generated version.', true);
        }
      }
    } catch (error) {
      setNotice('Saved edits could not be loaded: ' + error.message, true);
    }

    function setNotice(message, isError) {
      notice.textContent = message;
      notice.className = isError ? 'notice error' : 'notice';
    }
    function updateHeader() {
      const title = spec.info?.title || 'API reference';
      document.title = title;
      document.getElementById('title').textContent = title;
      document.getElementById('version').textContent = 'API Version ' + (spec.info?.version || 'unknown') +
        (spec.info?.['x-expressflow-generator'] ? ' · ' + spec.info['x-expressflow-generator'] : '');
      document.getElementById('description').textContent = spec.info?.description || 'Generated from static analysis. Review inferred details before relying on them.';
    }
    function saveEdits() {
      try {
        localStorage.setItem(storageKey, JSON.stringify(spec));
        const badge = document.getElementById('save-badge');
        if (badge) { badge.hidden = false; badge.textContent = 'Saved in this browser'; badge.className = 'save-badge'; }
        setNotice('Saved in this browser. Downloads and sharing use this version; export edits to keep them in your project.', false);
      } catch (error) {
        setNotice('Changes are visible now, but this browser could not save them. Reloading may discard them. ' + error.message, true);
      }
    }
    function restoreGeneratedVersion() {
      if (!window.confirm('Restore the original generated documentation and remove saved edits from this browser? This cannot be undone.')) return;
      spec = JSON.parse(JSON.stringify(originalSpec));
      dirtyEditors.clear();
      try {
        localStorage.removeItem(storageKey);
        setNotice('Restored the generated documentation.',false);
      } catch (error) {
        setNotice('Generated documentation is restored for this view, but saved edits could not be cleared: ' + error.message,true);
      }
      updateHeader();
      if (editMode) renderInfoEditor();
      draw(document.getElementById('search').value);
    }

    function fieldValue(fields, role) {
      return [...fields.querySelectorAll('[data-role]')]
        .find((field) => field.dataset.role === role);
    }
    function markUnsaved() {
      const badge = document.getElementById('save-badge');
      if (badge) { badge.hidden = false; badge.textContent = 'Unsaved changes'; badge.className = 'save-badge unsaved'; }
    }
    infoEditor.addEventListener('input',() => { dirtyEditors.add('info'); markUnsaved(); });
    root.addEventListener('input',event => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const editor = target.closest('.operation-editor');
      if (editor?.dataset.operationKey) { dirtyEditors.add(editor.dataset.operationKey); markUnsaved(); }
    });

    function element(tag, className, text) {
      const item = document.createElement(tag);
      if (className) item.className = className;
      if (text !== undefined) item.textContent = text;
      return item;
    }
    function labeledField(labelText, value, placeholder, multiline, role) {
      fieldCounter += 1;
      const fieldId = 'ef-field-' + fieldCounter;
      const label = element('label','field');
      label.htmlFor = fieldId;
      label.append(element('span','',labelText));
      const control = document.createElement(multiline ? 'textarea' : 'input');
      if (!multiline) control.type = 'text';
      control.id = fieldId;
      control.name = role || fieldId;
      control.value = value || '';
      if (placeholder) control.placeholder = placeholder;
      if (role) control.dataset.role = role;
      label.append(control);
      return label;
    }
    function exampleEntry(content) {
      for (const [mediaType, media] of Object.entries(content || {})) {
        const entries = Object.entries(media?.examples || {});
        if (entries.length) return { mediaType, key: entries[0][0], value: entries[0][1]?.value };
      }
      return null;
    }
    function ensureMediaContent(owner) {
      owner.content ||= {};
      const mediaType = Object.keys(owner.content).find((key) => key === 'application/json')
        || Object.keys(owner.content)[0]
        || 'application/json';
      owner.content[mediaType] ||= {};
      return { mediaType, media: owner.content[mediaType] };
    }
    function setExample(owner, key, value) {
      const selected = ensureMediaContent(owner);
      selected.media.examples ||= {};
      selected.media.examples[key] = {
        summary: 'Example supplied in the documentation editor',
        value
      };
    }
    function removeExample(owner, key) {
      for (const media of Object.values(owner.content || {})) {
        if (media?.examples) delete media.examples[key];
      }
    }
    function saveInfoEditor() {
      const title = infoEditor.querySelector('[data-role="info-title"]').value.trim();
      const version = infoEditor.querySelector('[data-role="info-version"]').value.trim();
      const description = infoEditor.querySelector('[data-role="info-description"]').value.trim();
      if (!title || !version) {
        setNotice('Enter both an API title and version before saving.', true);
        return;
      }
      spec.info ||= {};
      spec.info.title = title;
      spec.info.version = version;
      spec.info.description = description;
      updateHeader();
      dirtyEditors.delete('info');
      saveEdits();
      renderInfoEditor();
      draw(document.getElementById('search').value);
    }
    function renderInfoEditor() {
      infoEditor.replaceChildren();
      infoEditor.append(element('h2','','Edit API details'));
      infoEditor.append(element('p','section-note','Save API details here. Each endpoint has its own Save endpoint changes button. Exiting edit mode with unsaved fields will ask before discarding them.'));
      const fields = element('div','editor-grid');
      fields.append(
        labeledField('API title',spec.info?.title,'',false,'info-title'),
        labeledField('Version',spec.info?.version,'',false,'info-version'),
        labeledField('Base URL (servers)',spec.servers?.[0]?.url || '','http://localhost:3000',false,'info-base-url'),
        labeledField('API description',spec.info?.description,'Describe what this API is for.',true,'info-description')
      );
      const actions = element('div','editor-actions');
      const save = element('button','primary','Save API details');
      save.type = 'button';
      save.addEventListener('click', () => {
        const baseInput = infoEditor.querySelector('[data-role="info-base-url"]').value.trim();
        if (baseInput) {
          spec.servers = [{ url: baseInput.replace(/\\/+$/, '') }];
          const gBase = document.getElementById('global-base-url');
          if (gBase) gBase.value = spec.servers[0].url;
        }
        saveInfoEditor();
      });
      const addOpBtn = element('button','','+ Add endpoint');
      addOpBtn.type = 'button';
      addOpBtn.addEventListener('click', () => {
        const rawMethod = (window.prompt('HTTP method (GET, POST, PUT, PATCH, DELETE):', 'GET') || '').trim().toLowerCase();
        if (!methods.includes(rawMethod)) {
          if (rawMethod) setNotice('Unsupported HTTP method: ' + rawMethod, true);
          return;
        }
        const rawPath = (window.prompt('Endpoint path (must start with /):', '/api/v1/example') || '').trim();
        if (!rawPath.startsWith('/')) {
          if (rawPath) setNotice('Path must start with /.', true);
          return;
        }
        spec.paths ||= {};
        spec.paths[rawPath] ||= {};
        if (spec.paths[rawPath][rawMethod]) {
          setNotice(rawMethod.toUpperCase() + ' ' + rawPath + ' already exists.', true);
          return;
        }
        const tag = (window.prompt('Tag / group name:', 'General') || 'General').trim() || 'General';
        spec.paths[rawPath][rawMethod] = {
          operationId: rawMethod + rawPath.replace(/[^A-Za-z0-9]+/g, ''),
          summary: rawMethod.toUpperCase() + ' ' + rawPath,
          description: 'Added manually in Edit documentation.',
          tags: [tag],
          parameters: [],
          responses: { '200': { description: 'Successful response', 'x-expressflow-evidence': 'explicit' } },
          'x-expressflow-edited': true,
        };
        saveEdits();
        renderTagFilters();
        draw(document.getElementById('search').value);
      });
      actions.append(save, addOpBtn);
      infoEditor.append(fields,actions);
    }
    function cloneDocumentHtml() {
      const copy = document.documentElement.cloneNode(true);
      const data = copy.querySelector('#spec-data');
      data.textContent = JSON.stringify(spec).replace(/</g,String.fromCharCode(92) + 'u003c');
      copy.querySelector('#info-editor').setAttribute('hidden','');
      copy.querySelector('#restore-generated').setAttribute('hidden','');
      copy.querySelector('#edit-toggle').textContent = 'Edit documentation';
      copy.querySelector('#notice').textContent = '';
      for (const editor of copy.querySelectorAll('.operation-editor')) editor.setAttribute('hidden','');
      return '<!doctype html>\\n' + copy.outerHTML;
    }
    function downloadFile(name, text, type) {
      const blob = new Blob([text],{type});
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
    }
    function safeFileName(extension) {
      const base = (spec.info?.title || 'api-reference')
        .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'') || 'api-reference';
      return base + extension;
    }
    function downloadHtml() {
      downloadFile(safeFileName('.html'),cloneDocumentHtml(),'text/html;charset=utf-8');
      setNotice('Downloaded the current offline HTML reference.',false);
    }
    function downloadSpec() {
      downloadFile(safeFileName('.openapi.json'),JSON.stringify(spec,null,2) + '\\n','application/json;charset=utf-8');
      setNotice('Downloaded the current OpenAPI JSON.',false);
    }
    function downloadMarkdown() {
      downloadFile(safeFileName('.md'),renderApiMarkdown(spec),'text/markdown;charset=utf-8');
      setNotice('Downloaded the complete Markdown reference for this version.',false);
    }
    async function shareDocumentation() {
      const fallbackToDownload = () => {
        downloadHtml();
        setNotice('This browser cannot share files directly. The current offline HTML file was downloaded; attach it to a message or host it yourself to create a link.',false);
      };
      if (typeof File === 'undefined' || !navigator.share || !navigator.canShare) {
        fallbackToDownload();
        return;
      }
      try {
        const file = new File([cloneDocumentHtml()],safeFileName('.html'),{type:'text/html'});
        if (!navigator.canShare({files:[file]})) {
          fallbackToDownload();
          return;
        }
        await navigator.share({
          title:spec.info?.title || 'API reference',
          text:'Offline HTML API documentation. This shares a file, not a public link.',
          files:[file]
        });
        setNotice('Shared the current offline HTML file. No public link was created.',false);
      } catch (error) {
        setNotice(error.name === 'AbortError' ? 'Sharing was cancelled.' : 'Could not share the file: ' + error.message,true);
      }
    }
    function responseOverrides() {
      const operations = {};
      for (const [path,pathItem] of Object.entries(spec.paths || {})) {
        for (const [method,operation] of Object.entries(pathItem)) {
          if (!methods.includes(method) || operation['x-expressflow-edited'] !== true) continue;
          operations[method.toUpperCase() + ' ' + path] = {
            summary: operation.summary,
            description: operation.description,
            ...(operation.tags ? {tags:operation.tags} : {}),
            ...(operation.parameters ? {parameters:operation.parameters} : {}),
            ...(operation.security ? {security:operation.security} : {}),
            ...(operation.requestBody ? {requestBody:operation.requestBody} : {}),
            responses: operation.responses
          };
        }
      }
      const info = {};
      for (const key of ['title','version','description']) {
        if (spec.info?.[key] !== originalSpec.info?.[key]) info[key] = spec.info?.[key] ?? '';
      }
      return {
        ...(Object.keys(info).length ? {info} : {}),
        ...(Array.isArray(spec.servers) && spec.servers.length ? {servers:spec.servers} : {}),
        ...(spec.components ? {components:spec.components} : {}),
        operations:{...operations}
      };
    }
    function downloadOverrides() {
      downloadFile('expressflow.overrides.json',JSON.stringify(responseOverrides(),null,2) + '\\n','application/json;charset=utf-8');
      setNotice('Exported supported edits for expressflow.overrides.json. Copy the file into your project to keep changes on regeneration.',false);
    }
    function editPanel(path,method,operation) {
      const editor = element('section','editor operation-editor');
      editor.dataset.operationKey = method.toUpperCase() + ' ' + path;
      editor.hidden = !editMode;
      editor.append(element('h3','','Edit ' + method.toUpperCase() + ' ' + path));
      const fields = element('div','editor-grid');
      fields.append(
        labeledField('Endpoint title',operation.summary,'',false,'summary'),
        labeledField('Tag / group',(operation.tags && operation.tags[0]) || 'General','General',false,'tag'),
        labeledField('Endpoint description',operation.description,'',true,'description'),
        labeledField('Parameters (JSON array — path, query, header, cookie)',JSON.stringify(operation.parameters || [], null, 2),'[]',true,'parameters-json')
      );
      const requestMedia = operation.requestBody?.content ? Object.keys(operation.requestBody.content)[0] || 'application/json' : 'application/json';
      const requestSchemaObj = operation.requestBody?.content?.[requestMedia]?.schema;
      fields.append(
        labeledField('Request content type',requestMedia,'application/json',false,'request-content-type'),
        labeledField('Request schema (JSON)',requestSchemaObj ? JSON.stringify(requestSchemaObj, null, 2) : '','Leave blank if no request body is required.',true,'request-schema')
      );
      const requestEntry = exampleEntry(operation.requestBody?.content);
      const requestText = requestEntry ? JSON.stringify(requestEntry.value,null,2) : '';
      const requestField = labeledField(
        'Request body example (JSON)',
        requestText,
        'Leave blank if you do not have a confirmed example.',
        true,
        'request-example'
      );
      requestField.dataset.exampleKey = requestEntry?.key || 'userProvided';
      fields.append(requestField);
      const responseEditors = [];
      for (const [status,response] of Object.entries(operation.responses || {})) {
        if (status === '204') continue;
        const entry = exampleEntry(response?.content);
        const responseField = labeledField(
          'Response example for ' + status + ' (JSON)',
          entry ? JSON.stringify(entry.value,null,2) : '',
          'Leave blank if no confirmed response example is available.',
          true,
          'response-example'
        );
        responseField.dataset.status = status;
        responseField.dataset.exampleKey = entry?.key || 'userProvided';
        fields.append(responseField);
        responseEditors.push(responseField);
      }
      const actions = element('div','editor-actions');
      const save = element('button','primary','Save endpoint changes');
      save.type = 'button';
      save.addEventListener('click',() => {
        const bodyField = editor.querySelector('[data-role="request-example"]');
        const bodyEditor = bodyField.closest('label');
        const paramsRaw = editor.querySelector('[data-role="parameters-json"]').value.trim();
        const schemaRaw = editor.querySelector('[data-role="request-schema"]').value.trim();
        const reqContentType = editor.querySelector('[data-role="request-content-type"]').value.trim() || 'application/json';
        const parsedExamples = [];
        let parsedParams;
        let parsedReqSchema;
        try {
          if (paramsRaw) {
            parsedParams = JSON.parse(paramsRaw);
            if (!Array.isArray(parsedParams)) throw new Error('Parameters must be a JSON array.');
          }
          if (schemaRaw) parsedReqSchema = JSON.parse(schemaRaw);
          if (bodyField.value.trim()) parsedExamples.push({kind:'request',value:JSON.parse(bodyField.value.trim())});
          for (const responseField of responseEditors) {
            if (responseField.querySelector('textarea').value.trim()) {
              parsedExamples.push({
                kind:'response',
                status:responseField.dataset.status,
                value:JSON.parse(responseField.querySelector('textarea').value.trim())
              });
            }
          }
        } catch (error) {
          setNotice('Invalid JSON: ' + error.message,true);
          return;
        }
        operation.summary = editor.querySelector('[data-role="summary"]').value.trim();
        operation.description = editor.querySelector('[data-role="description"]').value.trim();
        const nextTag = editor.querySelector('[data-role="tag"]').value.trim() || 'General';
        operation.tags = [nextTag];
        if (parsedParams !== undefined) operation.parameters = parsedParams;
        if (parsedReqSchema) {
          operation.requestBody ||= { required: false, content: {} };
          operation.requestBody.content ||= {};
          operation.requestBody.content[reqContentType] ||= {};
          operation.requestBody.content[reqContentType].schema = parsedReqSchema;
          operation.requestBody['x-expressflow-evidence'] = 'explicit';
        }
        if (bodyField.value.trim()) {
          operation.requestBody ||= {content:{}};
          setExample(operation.requestBody,bodyEditor.dataset.exampleKey,parsedExamples.find((item) => item.kind === 'request').value);
        } else if (operation.requestBody) {
          removeExample(operation.requestBody,bodyEditor.dataset.exampleKey);
        }
        for (const responseField of responseEditors) {
          const response = operation.responses[responseField.dataset.status];
          const parsed = parsedExamples.find((item) => item.kind === 'response' && item.status === responseField.dataset.status);
          if (parsed) setExample(response,responseField.dataset.exampleKey,parsed.value);
          else removeExample(response,responseField.dataset.exampleKey);
        }
        operation['x-expressflow-edited'] = true;
        dirtyEditors.delete(editor.dataset.operationKey);
        saveEdits();
        renderTagFilters();
        draw(document.getElementById('search').value);
      });
      const addStatusBtn = element('button','','+ Add status code');
      addStatusBtn.type = 'button';
      addStatusBtn.addEventListener('click', () => {
        const code = (window.prompt('HTTP status code (e.g. 200, 400, 401, 404, 500):', '404') || '').trim();
        if (!/^[1-5]\d{2}$/.test(code)) {
          if (code) setNotice('Enter a valid 3-digit HTTP status code.', true);
          return;
        }
        const desc = (window.prompt('Status description:', 'Not found') || 'Response').trim();
        operation.responses ||= {};
        operation.responses[code] = { description: desc, 'x-expressflow-evidence': 'explicit' };
        operation['x-expressflow-edited'] = true;
        saveEdits();
        draw(document.getElementById('search').value);
      });
      const deleteOpBtn = element('button','','Delete endpoint');
      deleteOpBtn.type = 'button';
      deleteOpBtn.addEventListener('click', () => {
        if (!window.confirm('Delete ' + method.toUpperCase() + ' ' + path + ' from this documentation view?')) return;
        if (spec.paths?.[path]) {
          delete spec.paths[path][method];
          if (!Object.keys(spec.paths[path]).length) delete spec.paths[path];
        }
        saveEdits();
        renderTagFilters();
        draw(document.getElementById('search').value);
      });
      actions.append(save, addStatusBtn, deleteOpBtn);
      editor.append(fields,actions);
      return editor;
    }
    function schemaFields(schema) {
      if (schema?.type === 'array') return schemaFields(schema.items);
      return Object.entries(schema?.properties || {}).map(([name, value]) => ({
        name,
        type: value?.type
          ? value.type + (value.format ? ' (' + value.format + ')' : '') + (value.enum?.length ? ' — one of: ' + value.enum.join(', ') : '')
          : 'Not detected',
        required: Array.isArray(schema?.required) && schema.required.includes(name),
        description: value?.description || 'No description added yet',
        example: value?.example !== undefined ? value.example : (value?.enum?.length ? value.enum[0] : undefined)
      }));
    }
    function sampleValue(name, schema, status) {
      if (schema?.enum?.length) return schema.enum[0];
      if (schema?.example !== undefined) return schema.example;
      if (schema?.type === 'array') return [sampleValue(name, schema.items, status)];
      if (schema?.type === 'object') {
        return Object.fromEntries(Object.entries(schema.properties || {}).map(([key, value]) => [
          key,
          sampleValue(key, value, status)
        ]));
      }
      const key = String(name || '').toLowerCase();
      if (!schema?.type) return null;
      if (schema.type === 'boolean') {
        if (key === 'success' || key === 'ok') return !status || Number(status) < 400;
        return false;
      }
      if (schema.type === 'integer') {
        if (key === 'page') return 1;
        if (key === 'limit') return 20;
        if (key.includes('id')) return 123;
        return 1;
      }
      if (schema.type === 'number') return key.includes('price') || key.includes('amount') ? 19.99 : 1.5;
      if (schema.format === 'uuid') return '550e8400-e29b-41d4-a716-446655440000';
      if (schema.format === 'date-time' || key.includes('date') || key.endsWith('at')) return '2026-01-15T10:00:00Z';
      if (key.includes('email')) return 'user@example.com';
      if (key.includes('password')) return 'your-password-here';
      if (key.includes('token')) return 'your-token-here';
      if (key.includes('url') || key.includes('link')) return 'https://example.com';
      if (key.includes('phone')) return '+1-555-0100';
      if (key === 'name') return 'Example name';
      if (key === 'title') return 'Sample title';
      if (key.includes('description')) return 'Short description here';
      if (key.includes('search') || key === 'q') return 'example';
      if (key.includes('id')) return '123';
      return schema.type === 'string' ? 'example' : null;
    }
    function schemaExample(schema, name, status) {
      return sampleValue(name || '', schema, status);
    }
    function addFields(parent, schema) {
      const fields = schemaFields(schema);
      if (!fields.length) {
        parent.append(element('p', 'section-note', 'No field details found in code yet.'));
        return;
      }
      const wrap = element('div', 'table-wrap');
      const table = document.createElement('table');
      const head = document.createElement('thead');
      const headRow = document.createElement('tr');
      for (const label of ['Field','Type','Required','Description','Example']) headRow.append(element('th','',label));
      head.append(headRow);
      const body = document.createElement('tbody');
      for (const field of fields) {
        const row = document.createElement('tr');
        row.append(
          element('td','',field.name),
          element('td','',field.type),
          element('td','',field.required ? 'Yes' : 'No'),
          element('td','',field.description),
          element('td','',field.example === undefined ? '—' : JSON.stringify(field.example))
        );
        body.append(row);
      }
      table.append(head,body); wrap.append(table); parent.append(wrap);
    }
    function templateFromSchema(schema, name) {
      return sampleValue(name || '', schema);
    }
    function pathForExample(path, operation) {
      const route = path.replace(/\\{([^}]+)\\}/g, (_, name) => '<' + name + '>');
      const query = (operation.parameters || [])
        .filter((parameter) => parameter.in === 'query' && parameter.name)
        .map((parameter) => encodeURIComponent(parameter.name) + '=\u003c' + parameter.name + '\u003e');
      return route + (query.length ? '?' + query.join('&') : '');
    }
    function requestExample(operation) {
      const entry = exampleEntry(operation.requestBody?.content);
      if (entry) return entry.value;
      const content = operation.requestBody?.content || {};
      const firstMedia = Object.values(content)[0];
      return firstMedia?.schema ? templateFromSchema(firstMedia.schema) : null;
    }
    function sampleBlock(method, path, operation) {
      const sample = element('details','sample');
      sample.append(element('summary','', 'Request examples (sample values — replace with your own data)'));
      const requestBody = operation.requestBody?.content || {};
      const mediaType = Object.keys(requestBody)[0];
      const body = requestExample(operation);
      const globalBaseVal = document.getElementById('global-base-url')?.value.trim() || '';
      const globalAuthVal = document.getElementById('global-auth')?.value.trim() || '';
      const hasConfiguredBase = Boolean(globalBaseVal || spec.servers?.[0]?.url);
      const configuredBase = globalBaseVal || spec.servers?.[0]?.url || '<set API base URL>';
      const examplePath = pathForExample(path,operation);
      function buildSnippets(baseUrl, authValue) {
        const effBase = baseUrl || spec.servers?.[0]?.url || 'http://localhost:3000';
        const fullUrl = effBase + examplePath;
        const hdrs = {};
        if (body !== null) hdrs['Content-Type'] = mediaType || 'application/json';
        if (authValue) hdrs['Authorization'] = authValue;
        const quote = String.fromCharCode(39);
        const prettyBody = body !== null ? JSON.stringify(body, null, 2) : '';
        let cmd = 'curl -X ' + method.toUpperCase() + ' "' + fullUrl + '"';
        for (const [k, v] of Object.entries(hdrs)) {
          cmd += ' \\\\\\n  -H "' + k + ': ' + v + '"';
        }
        if (body !== null) cmd += ' \\\\\\n  -d ' + quote + prettyBody + quote;
        let opts = '  method: "' + method.toUpperCase() + '"';
        if (Object.keys(hdrs).length) {
          opts += ',\\n  headers: ' + JSON.stringify(hdrs, null, 2).replace(/\\n/g, '\\n  ');
        }
        if (body !== null) {
          opts += ',\\n  body: JSON.stringify(' + prettyBody.replace(/\\n/g, '\\n  ') + ')';
        }
        const noContent = Object.prototype.hasOwnProperty.call(operation.responses || {}, '204');
        const fetchStr = 'const response = await fetch(' + JSON.stringify(fullUrl) + ', {\\n' +
          opts + '\\n});\\n' +
          'const result = ' + (noContent
            ? 'response.status === 204 ? undefined : await response.json();'
            : 'await response.json();');
        const nodeStr = 'const response = await fetch(' + JSON.stringify(fullUrl) + ', {\\n' +
          opts + '\\n});\\n' +
          'console.log(response.status, await response.text());';
        const axiosCfg = ['  method: "' + method.toUpperCase() + '"', '  url: ' + JSON.stringify(fullUrl)];
        if (Object.keys(hdrs).length) axiosCfg.push('  headers: ' + JSON.stringify(hdrs, null, 2).replace(/\\n/g, '\\n  '));
        if (body !== null) axiosCfg.push('  data: ' + prettyBody.replace(/\\n/g, '\\n  '));
        const axiosStr = 'import axios from "axios";\\n\\nconst response = await axios({\\n' +
          axiosCfg.join(',\\n') + '\\n});\\nconsole.log(response.status, response.data);';
        const pyArgs = [JSON.stringify(fullUrl)];
        if (Object.keys(hdrs).length) pyArgs.push('headers=' + JSON.stringify(hdrs));
        if (body !== null) pyArgs.push('json=' + JSON.stringify(body));
        const pyStr = 'import requests\\n\\nresponse = requests.' + method.toLowerCase() + '(\\n  ' +
          pyArgs.join(',\\n  ') + '\\n)\\nprint(response.status_code, response.text)';
        return { cmd, fetchStr, axiosStr, nodeStr, pyStr };
      }
      function makeSnippetSection(label, text, key) {
        const sec = element('section', '');
        const head = element('div', 'snippet-head');
        head.append(element('h3', '', label));
        const copyBtn = element('button', 'copy-btn', 'Copy');
        copyBtn.type = 'button';
        const pre = element('pre', '');
        pre.textContent = text;
        pre.dataset.snippet = key;
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(pre.textContent || '');
            copyBtn.textContent = 'Copied!';
            setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
          } catch {
            copyBtn.textContent = 'Select & copy';
          }
        });
        head.append(copyBtn);
        sec.append(head, pre);
        return { sec, pre };
      }
      const initial = buildSnippets(configuredBase === '<set API base URL>' ? '' : configuredBase, globalAuthVal);
      const sampleBody = element('div','sample-body');
      const curl = makeSnippetSection('cURL', initial.cmd, 'curl');
      const fetchSec = makeSnippetSection('JavaScript Fetch', initial.fetchStr, 'fetch');
      const axiosSec = makeSnippetSection('Axios', initial.axiosStr, 'axios');
      const nodeSec = makeSnippetSection('Node.js (fetch)', initial.nodeStr, 'node');
      const pySec = makeSnippetSection('Python Requests', initial.pyStr, 'python');
      sample.updateSnippets = (baseUrl, authValue) => {
        const next = buildSnippets(baseUrl, authValue);
        curl.pre.textContent = next.cmd;
        fetchSec.pre.textContent = next.fetchStr;
        axiosSec.pre.textContent = next.axiosStr;
        nodeSec.pre.textContent = next.nodeStr;
        pySec.pre.textContent = next.pyStr;
      };
      sample.classList.add('sample-snippets');
      sampleBody.append(curl.sec, fetchSec.sec, axiosSec.sec, nodeSec.sec, pySec.sec);
      sample.append(sampleBody);
      return sample;
    }
    function tryRequestBlock(path,method,operation) {
      const panel = element('details','sample');
      panel.append(element('summary','','Try request'));
      const content = element('div','sample-body');
      const isPreviewHost = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
      content.append(element('p','try-note',isPreviewHost
        ? 'Enter your API Base URL (for example, http://localhost:3000). Local preview uses a built-in proxy so localhost requests avoid CORS errors.'
        : 'Enter your API Base URL (for example, http://localhost:3000 or https://api.example.com). Requests run from this browser and may require CORS access.'));
      const fields = element('div','try-fields');
      const globalBaseInput = document.getElementById('global-base-url');
      if (globalBaseInput && spec.servers?.[0]?.url && !globalBaseInput.value) {
        globalBaseInput.value = spec.servers[0].url;
      }
      fields.append(labeledField('API base URL',(globalBaseInput?.value.trim() || spec.servers?.[0]?.url || ''),'For example, http://localhost:3000',false,'base-url'));
      for (const parameter of operation.parameters || []) {
        if (parameter.in === 'path' || parameter.in === 'query') {
          const parameterField = labeledField(
            (parameter.in === 'path' ? 'Path' : 'Query') + ' parameter: ' + parameter.name,
            '',
            String(sampleValue(parameter.name, parameter.schema) ?? (parameter.required ? 'Required value' : 'Optional value')),
            false,
            'parameter-' + parameter.in + '-' + parameter.name
          );
          if (parameter.required) parameterField.querySelector('input').required = true;
          fields.append(parameterField);
        }
      }
      const needsBodySection = Boolean(operation.requestBody) || !['GET', 'HEAD', 'DELETE'].includes(method.toUpperCase());
      if (needsBodySection) {
        const bodyField = labeledField(
          operation.requestBody?.required ? 'Request body (JSON)' : 'Optional request body (JSON)',
          JSON.stringify(requestExample(operation) ?? '', null, 2).replace(/^""$/, ''),
          'Replace sample values with your own data before sending.',
          true,
          'request-body'
        );
        if (operation.requestBody?.required) bodyField.querySelector('textarea').required = true;
        fields.append(bodyField);
      } else {
        fields.append(element('p','section-note','No request body is required for this endpoint.'));
      }
      fields.append(labeledField(
        'Optional headers (JSON object — merges with top Authorize token)',
        '',
        '{"X-Custom-Header":"value"}',
        true,
        'headers'
      ));
      const actions = element('div','editor-actions');
      const urlPreview = element('p','url-preview','Will call: ' + ((globalBaseInput?.value.trim() || spec.servers?.[0]?.url || 'http://localhost:3000') + path));
      const updateUrlPreview = () => {
        const b = (fieldValue(fields,'base-url')?.value.trim() || 'http://localhost:3000').replace(/\\/+$/, '');
        const p = path.replace(/\\{([^}]+)\\}/g, (_, n) => fieldValue(fields,'parameter-path-' + n)?.value.trim() || ('{' + n + '}'));
        const q = (operation.parameters || [])
          .filter((pr) => pr.in === 'query' && pr.name)
          .map((pr) => {
            const v = fieldValue(fields,'parameter-query-' + pr.name)?.value.trim();
            return v ? encodeURIComponent(pr.name) + '=' + encodeURIComponent(v) : '';
          }).filter(Boolean);
        urlPreview.textContent = 'Will call: ' + b + p + (q.length ? '?' + q.join('&') : '');
      };
      fields.addEventListener('input', updateUrlPreview);
      const send = element('button','primary','Send request');
      send.type = 'button';
      const result = element('pre','try-result','No request sent.');
      result.setAttribute('role','status');
      result.setAttribute('aria-live','polite');
      send.addEventListener('click',async () => {
        send.disabled = true;
        result.textContent = 'Sending request…';
        try {
          const baseText = fieldValue(fields,'base-url')?.value.trim() || '';
          if (!baseText) throw new Error('Enter your API base URL first.');
          let baseUrl;
          try {
            baseUrl = new URL(baseText);
          } catch {
            throw new Error('Enter a complete API base URL, such as http://localhost:3000/api.');
          }
          if (baseUrl.protocol !== 'http:' && baseUrl.protocol !== 'https:') {
            throw new Error('The API base URL must use HTTP or HTTPS.');
          }
          if (baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
            throw new Error('Do not put credentials, a query string, or a fragment in the base URL. Add authentication in Optional headers.');
          }
          const base = baseUrl.origin + baseUrl.pathname.replace(/\\/+$/,'');
          let routePath = path.replace(/\\{([^}]+)\\}/g,(_,name) => {
            const input = fieldValue(fields,'parameter-path-' + name);
            if (!input || !input.value.trim()) throw new Error('Enter a value for path parameter ' + name + '.');
            return encodeURIComponent(input.value.trim());
          });
          const url = new URL(base + routePath);
          for (const parameter of operation.parameters || []) {
            if (parameter.in === 'query') {
              const value = fieldValue(fields,'parameter-query-' + parameter.name)?.value.trim() || '';
              if (parameter.required && !value) {
                throw new Error('Enter a value for required query parameter ' + parameter.name + '.');
              }
              if (value) url.searchParams.set(parameter.name,value);
            }
          }
          const headers = new Headers();
          const globalAuth = document.getElementById('global-auth')?.value.trim() || '';
          if (globalAuth) headers.set('Authorization', globalAuth);
          const headerText = fieldValue(fields,'headers')?.value.trim() || '';
          if (headerText) {
            let parsedHeaders;
            try {
              parsedHeaders = JSON.parse(headerText);
            } catch (error) {
              throw new Error('Optional headers must be valid JSON: ' + error.message);
            }
            if (!parsedHeaders || typeof parsedHeaders !== 'object' || Array.isArray(parsedHeaders)) {
              throw new Error('Optional headers must be a JSON object.');
            }
            for (const [name,value] of Object.entries(parsedHeaders)) {
              if (!['string','number','boolean'].includes(typeof value)) {
                throw new Error('Header values must be strings, numbers, or booleans.');
              }
              try {
                headers.set(name,String(value));
              } catch (error) {
                throw new Error('Invalid request header: ' + error.message);
              }
            }
          }
          const bodyText = fieldValue(fields,'request-body')?.value.trim() || '';
          if (!bodyText && operation.requestBody?.required) {
            throw new Error('Enter the required request body.');
          }
          const init = {method:method.toUpperCase(),headers};
          if (bodyText) {
            if (['GET','HEAD'].includes(method.toUpperCase())) {
              throw new Error(method.toUpperCase() + ' requests cannot include a request body.');
            }
            try {
              JSON.parse(bodyText);
            } catch (error) {
              throw new Error('Request body must be valid JSON: ' + error.message);
            }
            if (!headers.has('content-type')) headers.set('Content-Type','application/json');
            init.body = bodyText;
          }
          const isLoopbackPreview = (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') &&
            (url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '::1' || url.hostname === '[::1]') &&
            (window.location.protocol === 'http:' || window.location.protocol === 'https:');
          let statusLine = '';
          let responseContentType = '';
          let responseText = '';
          if (isLoopbackPreview) {
            const plainHeaders = {};
            headers.forEach((v, k) => { plainHeaders[k] = v; });
            const proxyRes = await fetch('/__expressflow-proxy', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                url: url.toString(),
                method: init.method,
                headers: plainHeaders,
                body: init.body,
              }),
            });
            const proxyData = await proxyRes.json();
            if (!proxyRes.ok || proxyData.error) {
              throw new Error(proxyData.error || ('Proxy failed with status ' + proxyRes.status));
            }
            statusLine = proxyData.status + ' ' + (proxyData.statusText || '');
            responseContentType = proxyData.contentType || '';
            responseText = proxyData.body || '';
          } else {
            const response = await fetch(url.toString(),init);
            responseText = await response.text();
            statusLine = response.status + ' ' + response.statusText;
            responseContentType = response.headers.get('content-type') || '';
          }
          result.textContent = statusLine +
            (responseContentType ? '\\nContent-Type: ' + responseContentType : '') +
            (responseText ? '\\n\\n' + responseText : '\\n\\nNo response body.');
        } catch (error) {
          const message = error instanceof TypeError
            ? 'The browser could not complete the request. Check the URL and server, and make sure its CORS policy allows this documentation origin.'
            : error.message;
          result.textContent = 'Request failed: ' + message;
        } finally {
          send.disabled = false;
        }
      });
      actions.append(send);
      content.append(fields,urlPreview,actions,result);
      panel.append(content);
      return panel;
    }
    function operationElement(path, method, operation) {
      const details = document.createElement('details');
      details.className = 'operation';
      details.dataset.operationKey = method.toUpperCase() + ' ' + path;
      const summary = document.createElement('summary');
      summary.append(element('span','method',method.toUpperCase()), element('code','route',path));
      if (Array.isArray(operation.security) && operation.security.length > 0) {
        const lock = element('span','evidence','🔒 Auth');
        lock.title = 'Authentication required';
        summary.append(lock);
      }
      const responses = operation.responses || {};
      const hasUnknown = Object.prototype.hasOwnProperty.call(responses,'default');
      const hasClue = operation.requestBody?.['x-expressflow-evidence'] === 'clue';
      const hasInferred = operation.requestBody?.['x-expressflow-evidence'] === 'inferred' ||
        Object.values(responses).some((response) => response?.['x-expressflow-evidence'] === 'inferred');
      const needsReview = hasClue || operation['x-expressflow-review'] === true ||
        Object.values(responses).some((response) => response?.['x-expressflow-evidence'] !== 'explicit');
      summary.append(element('span','state',hasUnknown ? 'Missing response' : hasInferred ? 'Auto-detected' : needsReview ? 'Partial details' : 'Verified'));
      if (operation.summary) summary.append(element('span','summary-line',operation.summary));
      details.append(summary);

      const body = element('div','operation-body');
      const overview = element('section','');
      overview.append(element('h2','',operation.summary || method.toUpperCase() + ' ' + path));
      if (operation.description) overview.append(element('p','',operation.description));
      body.append(overview);

      const parameters = operation.parameters || [];
      if (parameters.length) {
        const section = element('section','');
        const hasPath = parameters.some((parameter) => parameter.in === 'path');
        const hasQuery = parameters.some((parameter) => parameter.in === 'query');
        const parameterTitle = hasPath && hasQuery
          ? 'Path and query parameters'
          : hasQuery ? 'Query parameters' : 'Path parameters';
        section.append(element('h3','',parameterTitle));
        const tableWrap = element('div','table-wrap');
        const table = document.createElement('table');
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        for (const col of ['Name','In','Type','Required','Description']) headRow.append(element('th','',col));
        thead.append(headRow);
        const tableBody = document.createElement('tbody');
        for (const parameter of parameters) {
          const row = document.createElement('tr');
          row.append(
            element('td','',parameter.name || ''),
            element('td','',parameter.in || 'path'),
            element('td','',parameter.schema?.type || 'Not detected'),
            element('td','',parameter.required ? 'Required' : 'Optional'),
            element('td','',parameter.description || 'No description added yet')
          );
          tableBody.append(row);
        }
        table.append(thead,tableBody); tableWrap.append(table); section.append(tableWrap); body.append(section);
      }

      if (operation.requestBody) {
        const section = element('section','');
        const heading = element('h3','','Request body');
        const requestEvidence = operation.requestBody['x-expressflow-evidence'];
        heading.append(element('span','evidence',requestEvidence === 'explicit'
          ? 'Verified'
          : requestEvidence === 'inferred' ? 'Auto-detected' : 'Partial details'));
        section.append(heading);
        if (operation.requestBody.description) section.append(element('p','section-note',operation.requestBody.description));
        const mediaEntries = Object.entries(operation.requestBody.content || {});
        if (mediaEntries.length > 1) {
          const select = document.createElement('select');
          select.setAttribute('aria-label', 'Request content type');
          for (const [mt] of mediaEntries) {
            const opt = document.createElement('option'); opt.value = mt; opt.textContent = mt; select.append(opt);
          }
          section.append(select);
        }
        for (const [mediaType, media] of mediaEntries) {
          section.append(element('p','section-note','Content type: ' + mediaType));
          const schemaWrap = element('div','');
          const exWrap = element('div','');
          exWrap.hidden = true;
          addFields(schemaWrap, media?.schema);
          const exPre = element('pre','');
          exPre.textContent = JSON.stringify(requestExample(operation) ?? {}, null, 2);
          exWrap.append(exPre);
          const toggle = element('div','view-toggle');
          const schemaBtn = element('button','active','Schema');
          schemaBtn.type = 'button';
          const exBtn = element('button','','Example');
          exBtn.type = 'button';
          schemaBtn.addEventListener('click', () => { schemaWrap.hidden = false; exWrap.hidden = true; schemaBtn.classList.add('active'); exBtn.classList.remove('active'); });
          exBtn.addEventListener('click', () => { schemaWrap.hidden = true; exWrap.hidden = false; exBtn.classList.add('active'); schemaBtn.classList.remove('active'); });
          toggle.append(schemaBtn, exBtn);
          section.append(toggle, schemaWrap, exWrap);
        }
        body.append(section);
      }

      const responseSection = element('section','');
      responseSection.append(element('h3','','Responses'));
      for (const [status, response] of Object.entries(responses)) {
        const responseBlock = element('div','response');
        responseBlock.append(element('span','status-code',status), element('strong','',response?.description || 'Response'));
        if (response?.content) {
          for (const [mediaType, media] of Object.entries(response.content)) {
            responseBlock.append(element('p','section-note','Content type: ' + mediaType));
            addFields(responseBlock, media?.schema);
            for (const example of Object.values(media?.examples || {})) {
              responseBlock.append(element('p','section-note',example?.summary || 'Example response from literal code'));
              const examplePre = element('pre','');
              examplePre.textContent = JSON.stringify(example?.value, null, 2);
              responseBlock.append(examplePre);
            }
            if (!Object.keys(media?.examples || {}).length && media?.schema) {
              responseBlock.append(element('p','section-note','Response shape preview; placeholders are not literal values.'));
              const shapePre = element('pre','');
              shapePre.textContent = JSON.stringify(schemaExample(media.schema, '', status), null, 2);
              responseBlock.append(shapePre);
            }
          }
        } else if (status === '204') {
          responseBlock.append(element('p','section-note','This response has no body.'));
        } else if (status === 'default') {
          if (response?.['x-expressflow-reason']) {
            responseBlock.append(element('p','section-note','Why: ' + response['x-expressflow-reason']));
          }
          responseBlock.append(element('p','section-note',
            response?.['x-expressflow-suggestion'] || 'Add a response description and schema in expressflow.overrides.json.'));
        }
        responseSection.append(responseBlock);
      }
      body.append(
        responseSection,
        sampleBlock(method,path,operation),
        tryRequestBlock(path,method,operation),
        editPanel(path,method,operation)
      );
      details.append(body);
      return details;
    }

    function draw(query) {
      const openOperations = new Set([...root.querySelectorAll('details.operation[open]')]
        .map((item) => item.dataset.operationKey));
      root.replaceChildren();
      const found = [];
      for (const [path, pathItem] of Object.entries(spec.paths || {})) {
        for (const [method, operation] of Object.entries(pathItem)) {
          if (!methods.includes(method)) continue;
          const opTag = (operation.tags && operation.tags[0]) || 'General';
          if (activeTag && opTag !== activeTag) continue;
          const searchable = (method + ' ' + path + ' ' + opTag + ' ' + (operation.summary || '') + ' ' + (operation.description || '')).toLowerCase();
          if (!searchable.includes(query.toLowerCase())) continue;
          found.push({path,method,operation,tag:opTag});
        }
      }
      found.sort((a,b) => a.tag.localeCompare(b.tag) || a.path.localeCompare(b.path) || methods.indexOf(a.method) - methods.indexOf(b.method));
      count.textContent = found.length + (found.length === 1 ? ' endpoint' : ' endpoints');
      if (!found.length) {
        root.append(element('p','empty','No endpoints match this search.'));
        return;
      }
      const grouped = new Map();
      for (const item of found) {
        if (!grouped.has(item.tag)) grouped.set(item.tag, []);
        grouped.get(item.tag).push(item);
      }
      for (const [tag, items] of grouped) {
        const group = element('section', 'tag-group');
        group.append(element('h2', 'tag-heading', tag + ' (' + items.length + ')'));
        for (const item of items) {
          const operation = operationElement(item.path,item.method,item.operation);
          operation.open = openOperations.has(operation.dataset.operationKey);
          group.append(operation);
        }
        root.append(group);
      }
      const componentSchemas = spec.components?.schemas || {};
      const schemaNames = Object.keys(componentSchemas);
      if (schemaNames.length) {
        const modelsSection = element('section', 'models-section');
        const modelsDetails = document.createElement('details');
        modelsDetails.append(element('summary', '', 'Models / Schemas (' + schemaNames.length + ')'));
        for (const name of schemaNames.sort()) {
          const card = element('div', 'response');
          card.append(element('strong', '', name));
          addFields(card, componentSchemas[name]);
          modelsDetails.append(card);
        }
        modelsSection.append(modelsDetails);
        root.append(modelsSection);
      }
    }
    function renderTagFilters() {
      const container = document.getElementById('tag-filters');
      if (!container) return;
      container.replaceChildren();
      const tags = new Set();
      for (const pathItem of Object.values(spec.paths || {})) {
        for (const [method, operation] of Object.entries(pathItem)) {
          if (!methods.includes(method)) continue;
          tags.add((operation.tags && operation.tags[0]) || 'General');
        }
      }
      if (tags.size <= 1) return;
      const allBtn = element('button', 'tag-chip' + (!activeTag ? ' active' : ''), 'All');
      allBtn.type = 'button';
      allBtn.addEventListener('click', () => { activeTag = ''; renderTagFilters(); draw(document.getElementById('search').value); });
      container.append(allBtn);
      for (const tag of [...tags].sort()) {
        const btn = element('button', 'tag-chip' + (activeTag === tag ? ' active' : ''), tag);
        btn.type = 'button';
        btn.addEventListener('click', () => { activeTag = tag; renderTagFilters(); draw(document.getElementById('search').value); });
        container.append(btn);
      }
    }
    document.getElementById('search').addEventListener('input', event => {
      if (editMode && dirtyEditors.size) {
        event.target.value = lastSearch;
        setNotice('Save or discard your unsaved editor fields before searching.',true);
        return;
      }
      lastSearch = event.target.value;
      draw(lastSearch);
    });
    document.getElementById('edit-toggle').addEventListener('click',event => {
      if (editMode && dirtyEditors.size) {
        if (!window.confirm('Exit edit mode and discard unsaved fields? Changes you already saved will remain.')) return;
        dirtyEditors.clear();
      }
      editMode = !editMode;
      event.target.textContent = editMode ? 'Exit edit mode' : 'Edit documentation';
      infoEditor.hidden = !editMode;
      document.getElementById('restore-generated').hidden = !editMode;
      if (editMode) renderInfoEditor();
      draw(document.getElementById('search').value);
    });
    document.getElementById('restore-generated').addEventListener('click',restoreGeneratedVersion);
    document.getElementById('download-html').addEventListener('click',downloadHtml);
    document.getElementById('download-spec').addEventListener('click',downloadSpec);
    document.getElementById('download-markdown').addEventListener('click',downloadMarkdown);
    document.getElementById('download-overrides').addEventListener('click',downloadOverrides);
    document.getElementById('share-docs').addEventListener('click',shareDocumentation);
    function refreshLiveSnippets() {
      const baseValue = document.getElementById('global-base-url')?.value.trim() || '';
      const authValue = document.getElementById('global-auth')?.value.trim() || '';
      for (const panel of root.querySelectorAll('.sample-snippets')) {
        if (typeof panel.updateSnippets === 'function') panel.updateSnippets(baseValue, authValue);
      }
    }
    document.getElementById('global-base-url').addEventListener('input', event => {
      const value = event.target.value;
      for (const input of root.querySelectorAll('[data-role="base-url"]')) {
        input.value = value;
      }
      refreshLiveSnippets();
    });
    document.getElementById('global-auth').addEventListener('input', refreshLiveSnippets);
    updateHeader();
    renderTagFilters();
    draw('');
  </script>
</body>
</html>`;
}
