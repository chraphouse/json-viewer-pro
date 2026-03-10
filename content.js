// JSON Viewer Pro - Content Script
// Detects JSON in the page and renders it as a collapsible tree

(function() {
  'use strict';

  // Only act on pages that look like raw JSON
  const body = document.body;
  const pre = body?.querySelector('pre') || body;
  if (!pre) return;

  const raw = pre.textContent?.trim();
  if (!raw) return;

  // Quick check: must start with { or [
  const first = raw[0];
  if (first !== '{' && first !== '[') return;

  // Try to parse
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return;
  }

  // It's valid JSON — take over the page
  renderJsonViewer(data, raw);

  function renderJsonViewer(data, rawJson) {
    // Clear the page
    document.head.querySelectorAll('style, link[rel="stylesheet"]').forEach(el => el.remove());

    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    body.innerHTML = '';
    body.className = 'jvp-body';

    // Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'jvp-toolbar';
    toolbar.innerHTML = `
      <div class="jvp-toolbar-left">
        <span class="jvp-logo">JSON Viewer Pro</span>
        <span class="jvp-info" id="jvpInfo"></span>
      </div>
      <div class="jvp-toolbar-right">
        <input type="text" id="jvpSearch" class="jvp-search" placeholder="Search keys or values...">
        <button class="jvp-btn" id="jvpExpandAll">Expand All</button>
        <button class="jvp-btn" id="jvpCollapseAll">Collapse All</button>
        <button class="jvp-btn" id="jvpCopyAll">Copy</button>
        <button class="jvp-btn" id="jvpRaw">Raw</button>
      </div>
    `;
    body.appendChild(toolbar);

    // Content area
    const content = document.createElement('div');
    content.className = 'jvp-content';
    content.id = 'jvpContent';
    body.appendChild(content);

    // Render the tree
    const tree = renderNode(data, '', 0, true);
    content.appendChild(tree);

    // Stats
    const stats = getStats(data);
    document.getElementById('jvpInfo').textContent =
      `${stats.keys} keys · ${stats.arrays} arrays · ${formatBytes(rawJson.length)}`;

    // Event listeners
    let showingRaw = false;

    document.getElementById('jvpExpandAll').addEventListener('click', () => {
      content.querySelectorAll('.jvp-collapsible').forEach(el => {
        el.classList.remove('jvp-collapsed');
      });
    });

    document.getElementById('jvpCollapseAll').addEventListener('click', () => {
      content.querySelectorAll('.jvp-collapsible').forEach(el => {
        el.classList.add('jvp-collapsed');
      });
    });

    document.getElementById('jvpCopyAll').addEventListener('click', () => {
      navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      const btn = document.getElementById('jvpCopyAll');
      btn.textContent = 'Copied!';
      setTimeout(() => btn.textContent = 'Copy', 1500);
    });

    document.getElementById('jvpRaw').addEventListener('click', () => {
      showingRaw = !showingRaw;
      if (showingRaw) {
        content.innerHTML = `<pre class="jvp-raw">${escHtml(JSON.stringify(data, null, 2))}</pre>`;
        document.getElementById('jvpRaw').textContent = 'Tree';
      } else {
        content.innerHTML = '';
        content.appendChild(renderNode(data, '', 0, true));
        document.getElementById('jvpRaw').textContent = 'Raw';
      }
    });

    // Search
    let searchTimeout;
    document.getElementById('jvpSearch').addEventListener('input', (e) => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(() => {
        const query = e.target.value.toLowerCase().trim();
        highlightSearch(content, query);
      }, 200);
    });
  }

  function renderNode(value, key, depth, isRoot) {
    const type = getType(value);

    if (type === 'object' || type === 'array') {
      return renderCollapsible(value, key, depth, type, isRoot);
    }

    const line = document.createElement('div');
    line.className = 'jvp-line';
    line.style.paddingLeft = (depth * 20 + 12) + 'px';

    let html = '';
    if (key !== '') {
      html += `<span class="jvp-key">"${escHtml(key)}"</span><span class="jvp-colon">: </span>`;
    }
    html += renderValue(value, type);

    line.innerHTML = html;

    // Click to copy path
    line.addEventListener('click', (e) => {
      if (e.target.classList.contains('jvp-copy-path')) return;
      // Copy value
      const copyVal = typeof value === 'string' ? value : JSON.stringify(value);
      navigator.clipboard.writeText(copyVal);
      showToast('Value copied');
    });

    return line;
  }

  function renderCollapsible(value, key, depth, type, isRoot) {
    const container = document.createElement('div');
    container.className = 'jvp-collapsible' + (depth > 2 ? ' jvp-collapsed' : '');

    const header = document.createElement('div');
    header.className = 'jvp-line jvp-header';
    header.style.paddingLeft = (depth * 20 + 12) + 'px';

    const entries = type === 'array' ? value : Object.keys(value);
    const count = type === 'array' ? value.length : Object.keys(value).length;
    const bracket = type === 'array' ? ['[', ']'] : ['{', '}'];

    let headerHtml = '<span class="jvp-toggle">&#9654;</span>';
    if (key !== '' && !isRoot) {
      headerHtml += `<span class="jvp-key">"${escHtml(key)}"</span><span class="jvp-colon">: </span>`;
    }
    headerHtml += `<span class="jvp-bracket">${bracket[0]}</span>`;
    headerHtml += `<span class="jvp-count">${count} ${type === 'array' ? 'items' : 'keys'}</span>`;
    headerHtml += `<span class="jvp-preview jvp-collapsed-preview">${getPreview(value, type)}</span>`;
    headerHtml += `<span class="jvp-bracket jvp-collapsed-bracket">${bracket[1]}</span>`;

    header.innerHTML = headerHtml;
    container.appendChild(header);

    // Children container
    const children = document.createElement('div');
    children.className = 'jvp-children';

    if (type === 'array') {
      value.forEach((item, i) => {
        children.appendChild(renderNode(item, String(i), depth + 1, false));
      });
    } else {
      Object.keys(value).forEach(k => {
        children.appendChild(renderNode(value[k], k, depth + 1, false));
      });
    }

    container.appendChild(children);

    // Closing bracket
    const closer = document.createElement('div');
    closer.className = 'jvp-line jvp-closer';
    closer.style.paddingLeft = (depth * 20 + 12) + 'px';
    closer.innerHTML = `<span class="jvp-bracket">${bracket[1]}</span>`;
    container.appendChild(closer);

    // Toggle
    header.addEventListener('click', () => {
      container.classList.toggle('jvp-collapsed');
    });

    // Copy path on double-click
    header.addEventListener('dblclick', () => {
      const path = key ? (isRoot ? '$' : key) : '$';
      navigator.clipboard.writeText(path);
      showToast(`Path copied: ${path}`);
    });

    return container;
  }

  function renderValue(value, type) {
    switch (type) {
      case 'string':
        // Detect URLs
        if (/^https?:\/\/.+/.test(value)) {
          return `<span class="jvp-string">"<a href="${escHtml(value)}" class="jvp-link" target="_blank">${escHtml(truncStr(value, 500))}</a>"</span>`;
        }
        return `<span class="jvp-string">"${escHtml(truncStr(value, 500))}"</span>`;
      case 'number':
        return `<span class="jvp-number">${value}</span>`;
      case 'boolean':
        return `<span class="jvp-boolean">${value}</span>`;
      case 'null':
        return `<span class="jvp-null">null</span>`;
      default:
        return `<span>${escHtml(String(value))}</span>`;
    }
  }

  function getPreview(value, type) {
    if (type === 'array') {
      if (value.length === 0) return '';
      const items = value.slice(0, 3).map(v => {
        const t = getType(v);
        if (t === 'string') return `"${truncStr(v, 20)}"`;
        if (t === 'object') return '{...}';
        if (t === 'array') return '[...]';
        return String(v);
      });
      return escHtml(items.join(', ') + (value.length > 3 ? ', ...' : ''));
    } else {
      const keys = Object.keys(value).slice(0, 3);
      if (keys.length === 0) return '';
      return escHtml(keys.join(', ') + (Object.keys(value).length > 3 ? ', ...' : ''));
    }
  }

  function getType(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    return typeof value;
  }

  function getStats(data, stats) {
    stats = stats || { keys: 0, arrays: 0 };
    if (Array.isArray(data)) {
      stats.arrays++;
      data.forEach(item => getStats(item, stats));
    } else if (data && typeof data === 'object') {
      const keys = Object.keys(data);
      stats.keys += keys.length;
      keys.forEach(k => getStats(data[k], stats));
    }
    return stats;
  }

  function highlightSearch(container, query) {
    container.querySelectorAll('.jvp-highlight').forEach(el => {
      el.classList.remove('jvp-highlight');
    });

    if (!query) return;

    container.querySelectorAll('.jvp-key, .jvp-string, .jvp-number, .jvp-boolean').forEach(el => {
      if (el.textContent.toLowerCase().includes(query)) {
        el.classList.add('jvp-highlight');
        // Expand parent containers
        let parent = el.closest('.jvp-collapsible');
        while (parent) {
          parent.classList.remove('jvp-collapsed');
          parent = parent.parentElement?.closest('.jvp-collapsible');
        }
      }
    });
  }

  function showToast(msg) {
    let toast = document.getElementById('jvpToast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'jvpToast';
      toast.className = 'jvp-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('jvp-toast-show');
    setTimeout(() => toast.classList.remove('jvp-toast-show'), 1500);
  }

  function escHtml(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function truncStr(str, len) {
    if (str.length <= len) return str;
    return str.substring(0, len) + '...';
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  }

  const CSS = `
    .jvp-body {
      margin: 0;
      padding: 0;
      background: #0d1117;
      color: #c9d1d9;
      font-family: 'SF Mono', 'Fira Code', 'Cascadia Code', Menlo, Monaco, monospace;
      font-size: 13px;
      line-height: 1.5;
    }

    .jvp-toolbar {
      position: sticky;
      top: 0;
      z-index: 100;
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 16px;
      background: #161b22;
      border-bottom: 1px solid #30363d;
      flex-wrap: wrap;
      gap: 8px;
    }

    .jvp-toolbar-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .jvp-toolbar-right {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .jvp-logo {
      font-weight: 700;
      color: #58a6ff;
      font-size: 14px;
    }

    .jvp-info {
      color: #8b949e;
      font-size: 12px;
    }

    .jvp-search {
      padding: 4px 10px;
      background: #0d1117;
      border: 1px solid #30363d;
      border-radius: 4px;
      color: #c9d1d9;
      font-size: 12px;
      font-family: inherit;
      outline: none;
      width: 200px;
    }

    .jvp-search:focus { border-color: #58a6ff; }

    .jvp-btn {
      padding: 4px 10px;
      background: #21262d;
      border: 1px solid #30363d;
      border-radius: 4px;
      color: #c9d1d9;
      cursor: pointer;
      font-size: 12px;
      font-family: inherit;
    }

    .jvp-btn:hover { background: #30363d; }

    .jvp-content {
      padding: 12px 0;
      overflow-x: auto;
    }

    .jvp-line {
      padding: 1px 12px;
      cursor: pointer;
      white-space: nowrap;
    }

    .jvp-line:hover { background: #161b22; }

    .jvp-header {
      user-select: none;
    }

    .jvp-toggle {
      display: inline-block;
      width: 16px;
      color: #8b949e;
      font-size: 10px;
      transition: transform 0.15s;
    }

    .jvp-collapsible:not(.jvp-collapsed) > .jvp-header .jvp-toggle {
      transform: rotate(90deg);
    }

    .jvp-collapsed > .jvp-children,
    .jvp-collapsed > .jvp-closer { display: none; }

    .jvp-collapsed > .jvp-header .jvp-collapsed-preview,
    .jvp-collapsed > .jvp-header .jvp-collapsed-bracket { display: inline; }

    .jvp-collapsible:not(.jvp-collapsed) > .jvp-header .jvp-collapsed-preview,
    .jvp-collapsible:not(.jvp-collapsed) > .jvp-header .jvp-collapsed-bracket { display: none; }

    .jvp-key { color: #7ee787; }
    .jvp-colon { color: #8b949e; }
    .jvp-string { color: #a5d6ff; }
    .jvp-number { color: #d2a8ff; }
    .jvp-boolean { color: #ff7b72; }
    .jvp-null { color: #ff7b72; font-style: italic; }
    .jvp-bracket { color: #8b949e; }
    .jvp-count { color: #484f58; font-size: 11px; margin-left: 4px; }

    .jvp-preview {
      color: #484f58;
      font-size: 12px;
      margin-left: 4px;
    }

    .jvp-link {
      color: #58a6ff;
      text-decoration: none;
    }
    .jvp-link:hover { text-decoration: underline; }

    .jvp-highlight {
      background: #6e4a1e;
      border-radius: 2px;
      padding: 0 2px;
    }

    .jvp-raw {
      margin: 0;
      padding: 16px;
      color: #c9d1d9;
      font-family: inherit;
      font-size: 13px;
      line-height: 1.5;
      white-space: pre-wrap;
      word-wrap: break-word;
    }

    .jvp-toast {
      position: fixed;
      bottom: -40px;
      left: 50%;
      transform: translateX(-50%);
      padding: 6px 16px;
      background: #238636;
      color: #fff;
      border-radius: 4px;
      font-size: 12px;
      transition: bottom 0.2s;
      z-index: 200;
    }

    .jvp-toast-show { bottom: 16px; }

    ::-webkit-scrollbar { width: 8px; height: 8px; }
    ::-webkit-scrollbar-track { background: #0d1117; }
    ::-webkit-scrollbar-thumb { background: #30363d; border-radius: 4px; }
    ::-webkit-scrollbar-thumb:hover { background: #484f58; }
  `;
})();
