(function () {
  'use strict';

  let SQL = null;
  let db = null;
  let dbFileName = '';
  let dbFileSize = 0;
  let tables = [];
  let currentTable = null;
  let currentColumns = [];
  let currentRows = [];
  let filteredRows = [];
  let sortCol = null;
  let sortDir = 1;
  let currentPage = 1;
  let pageSize = 50;
  let rowKeys = new WeakMap();

  const el = (id) => document.getElementById(id);

  function toast(msg, isDanger) {
    const t = el('toast');
    t.textContent = msg;
    t.className = 'toast visible' + (isDanger ? ' danger' : '');
    setTimeout(() => {
      t.className = 'toast';
    }, 2400);
  }

  function showLoading(text) {
    el('loadingText').textContent = text || 'working...';
    el('loadingOverlay').classList.add('visible');
  }
  function hideLoading() {
    el('loadingOverlay').classList.remove('visible');
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  let sqlReady = initSqlJs({
    locateFile: (file) => `https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/${file}`,
  })
    .then((res) => {
      SQL = res;
      return res;
    })
    .catch((err) => {
      toast('failed to load sql engine. check your connection.', true);
      console.error(err);
    });

  const dropCard = el('dropCard');
  const fileInput = el('fileInput');

  ['dragenter', 'dragover'].forEach((evt) => {
    dropCard.addEventListener(evt, (e) => {
      e.preventDefault();
      dropCard.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((evt) => {
    dropCard.addEventListener(evt, (e) => {
      e.preventDefault();
      dropCard.classList.remove('dragover');
    });
  });
  dropCard.addEventListener('drop', (e) => {
    const file = e.dataTransfer.files[0];
    if (file) loadFile(file);
  });
  dropCard.addEventListener('click', () => fileInput.click());
  el('btnBrowse').addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });
  fileInput.addEventListener('change', (e) => {
    if (e.target.files[0]) loadFile(e.target.files[0]);
  });
  el('btnNewFile').addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });

  el('menuToggle').addEventListener('click', () => {
    el('sidebar').classList.add('open');
    el('sidebarBackdrop').classList.add('visible');
  });
  el('sidebarBackdrop').addEventListener('click', closeSidebar);
  function closeSidebar() {
    el('sidebar').classList.remove('open');
    el('sidebarBackdrop').classList.remove('visible');
  }

  const EMPTY_QUERY_RESULT =
    '<div class="query-hint">write a sql query and press run or cmd/ctrl + enter</div>';
  const sessions = [];
  let activeSessionId = null;
  let nextSessionId = 1;

  function findSession(id) {
    return sessions.find((s) => s.id === id) || null;
  }

  function uniqueSessionName(name) {
    const taken = sessions.map((s) => s.name);
    if (!taken.includes(name)) return name;
    let n = 2;
    while (taken.includes(name + ' (' + n + ')')) n++;
    return name + ' (' + n + ')';
  }

  function captureViewState() {
    return {
      db,
      dbFileName,
      dbFileSize,
      tables,
      currentTable,
      currentColumns,
      currentRows,
      filteredRows,
      sortCol,
      sortDir,
      currentPage,
      rowKeys,
      sql: el('sqlInput').value,
      queryResult: el('queryResultWrap').innerHTML,
      tableFilter: el('tableFilter').value,
      rowSearch: el('rowSearch').value,
    };
  }

  function applyViewState(state) {
    db = state.db;
    dbFileName = state.dbFileName;
    dbFileSize = state.dbFileSize;
    tables = state.tables;
    currentTable = state.currentTable;
    currentColumns = state.currentColumns;
    currentRows = state.currentRows;
    filteredRows = state.filteredRows;
    sortCol = state.sortCol;
    sortDir = state.sortDir;
    currentPage = state.currentPage;
    rowKeys = state.rowKeys;
    el('sqlInput').value = state.sql;
    el('queryResultWrap').innerHTML = state.queryResult;
    el('tableFilter').value = state.tableFilter;
    el('rowSearch').value = state.rowSearch;
    saveDraft(state.sql);
  }

  function resetViewState(freshDb, name, size) {
    db = freshDb;
    dbFileName = name;
    dbFileSize = size;
    tables = [];
    currentTable = null;
    currentColumns = [];
    currentRows = [];
    filteredRows = [];
    sortCol = null;
    sortDir = 1;
    currentPage = 1;
    rowKeys = new WeakMap();
    el('sqlInput').value = '';
    el('queryResultWrap').innerHTML = EMPTY_QUERY_RESULT;
    el('tableFilter').value = '';
    el('rowSearch').value = '';
    saveDraft('');
  }

  function saveActiveSession() {
    const session = findSession(activeSessionId);
    if (session) session.state = captureViewState();
  }

  function showWorkspace() {
    el('dropzone').style.display = 'none';
    el('workspace').classList.add('visible');
    el('headerActions').style.display = 'flex';
  }

  function showEmptyWorkspace() {
    el('dropzone').style.display = '';
    el('workspace').classList.remove('visible');
    el('headerActions').style.display = 'none';
    el('fileInfo').innerHTML = '';
    tables = [];
    currentTable = null;
    currentColumns = [];
    currentRows = [];
    filteredRows = [];
    db = null;
    renderTabBar();
  }

  function renderActiveSession() {
    renderFileInfo();
    renderTableList(el('tableFilter').value);
    renderGrid();
    renderJsonView();
    renderStats();
    renderSchemaView();
    renderErdView();
    renderSavedQueries();
    renderTabBar();
  }

  function activateSession(id) {
    if (id === activeSessionId) return;
    const target = findSession(id);
    if (!target || !target.state) return;
    saveActiveSession();
    activeSessionId = id;
    applyViewState(target.state);
    target.state = null;
    renderActiveSession();
  }

  function closeSession(id) {
    const index = sessions.findIndex((s) => s.id === id);
    if (index === -1) return;
    const wasActive = id === activeSessionId;
    const [removed] = sessions.splice(index, 1);
    if (wasActive) {
      db.close();
      activeSessionId = null;
    } else if (removed.state) {
      removed.state.db.close();
    }
    if (!sessions.length) {
      activeSessionId = null;
      showEmptyWorkspace();
      return;
    }
    if (wasActive) {
      activateSession(sessions[Math.min(index, sessions.length - 1)].id);
    } else {
      renderTabBar();
    }
  }

  function renderTabBar() {
    const bar = el('dbTabs');
    bar.innerHTML = '';
    bar.style.display = sessions.length ? 'flex' : 'none';
    sessions.forEach((s) => {
      const tab = document.createElement('div');
      tab.className = 'db-tab' + (s.id === activeSessionId ? ' active' : '');
      tab.title = s.name;
      tab.addEventListener('click', () => activateSession(s.id));
      const label = document.createElement('span');
      label.className = 'db-tab-name';
      label.textContent = s.name;
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'db-tab-close';
      close.textContent = 'x';
      close.setAttribute('aria-label', 'close ' + s.name);
      close.addEventListener('click', (e) => {
        e.stopPropagation();
        closeSession(s.id);
      });
      tab.append(label, close);
      bar.appendChild(tab);
    });
  }

  async function loadFile(file) {
    showLoading('reading file...');
    await sqlReady;
    if (!SQL) {
      hideLoading();
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      const uint8 = new Uint8Array(buf);
      showLoading('parsing database...');
      const freshDb = new SQL.Database(uint8);
      saveActiveSession();
      resetViewState(freshDb, file.name, file.size);
      loadSchemaInfo();
      const session = { id: nextSessionId++, name: uniqueSessionName(file.name), state: null };
      sessions.push(session);
      activeSessionId = session.id;
      showWorkspace();
      if (tables.length) selectTable(tables[0].name);
      renderActiveSession();
      hideLoading();
      toast('loaded ' + file.name);
    } catch (err) {
      hideLoading();
      console.error(err);
      toast('could not read this file as sqlite: ' + err.message, true);
    }
  }

  function renderFileInfo() {
    el('fileInfo').innerHTML = `
      <span><b>${escapeHtml(dbFileName)}</b></span>
      <span>${formatBytes(dbFileSize)}</span>
      <span>${tables.length} tables</span>
    `;
  }

  function escapeHtml(s) {
    if (s === null || s === undefined) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadSchemaInfo() {
    tables = [];
    const res = db.exec(
      "SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    );
    if (!res.length) return;
    const rows = res[0].values;
    rows.forEach((r) => {
      const name = r[0];
      const createSql = r[1];
      const cols = getColumns(name);
      const fks = getForeignKeys(name);
      const countRes = db.exec(`SELECT COUNT(*) FROM "${name}"`);
      const count = countRes.length ? countRes[0].values[0][0] : 0;
      const keyColumns = cols
        .filter((c) => c.pk)
        .sort((a, b) => a.pk - b.pk)
        .map((c) => c.name);
      const withoutRowid = /\bWITHOUT\s+ROWID\b/i.test(createSql || '');
      const identity =
        !withoutRowid ? 'rowid'
        : keyColumns.length ? 'pk'
        : 'none';
      tables.push({
        name,
        sql: createSql,
        columns: cols,
        foreignKeys: fks,
        rowCount: count,
        identity,
        keyColumns,
      });
    });
  }

  function getColumns(tableName) {
    const res = db.exec(`PRAGMA table_info("${tableName}")`);
    if (!res.length) return [];
    return res[0].values.map((v) => ({
      cid: v[0],
      name: v[1],
      type: v[2] || 'TEXT',
      notnull: v[3],
      dflt: v[4],
      pk: v[5],
    }));
  }

  function getForeignKeys(tableName) {
    const res = db.exec(`PRAGMA foreign_key_list("${tableName}")`);
    if (!res.length) return [];
    return res[0].values.map((v) => ({
      from: v[3],
      table: v[2],
      to: v[4],
    }));
  }

  function renderTableList(filter) {
    const listEl = el('tableList');
    listEl.innerHTML = '';
    const f = (filter || '').toLowerCase();
    const shown = tables.filter((t) => t.name.toLowerCase().includes(f));
    el('tableCountLabel').textContent = shown.length + '/' + tables.length;
    shown.forEach((t) => {
      const item = document.createElement('div');
      item.className = 'table-item' + (t.name === currentTable ? ' active' : '');
      item.innerHTML = `
        <svg class="table-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M3 5a9 3 0 0018 0 9 3 0 00-18 0zM3 5v14a9 3 0 0018 0V5"></path>
        </svg>
        <span>${escapeHtml(t.name)}</span>
        <span class="row-count">${t.rowCount}</span>
      `;
      item.addEventListener('click', () => {
        selectTable(t.name);
        closeSidebar();
      });
      listEl.appendChild(item);
    });
  }

  el('tableFilter').addEventListener('input', (e) => renderTableList(e.target.value));

  function selectTable(name) {
    currentTable = name;
    sortCol = null;
    sortDir = 1;
    currentPage = 1;
    el('rowSearch').value = '';
    const t = tables.find((x) => x.name === name);
    currentColumns = t.columns;
    loadCurrentRows(t);
    filteredRows = currentRows.slice();
    renderTableList(el('tableFilter').value);
    renderGrid();
    renderJsonView();
  }

  function quoteIdent(name) {
    return '"' + String(name).replace(/"/g, '""') + '"';
  }

  function currentTableMeta() {
    return tables.find((t) => t.name === currentTable) || null;
  }

  function buildRowKey(names, values) {
    return {
      clause: names.map((n) => quoteIdent(n) + ' IS ?').join(' AND '),
      params: values,
      valid: values.every((v) => v !== null),
    };
  }

  function loadCurrentRows(t) {
    rowKeys = new WeakMap();
    currentRows = [];
    if (t.identity === 'rowid') {
      const res = db.exec(`SELECT rowid AS __rowid, * FROM ${quoteIdent(t.name)}`);
      if (res.length) {
        res[0].values.forEach((values) => {
          const row = values.slice(1);
          rowKeys.set(row, buildRowKey(['rowid'], [values[0]]));
          currentRows.push(row);
        });
      }
      return;
    }
    const res = db.exec(`SELECT * FROM ${quoteIdent(t.name)}`);
    if (!res.length) return;
    const keyIndexes = t.keyColumns.map((n) => t.columns.findIndex((c) => c.name === n));
    res[0].values.forEach((row) => {
      if (t.identity === 'pk') {
        rowKeys.set(
          row,
          buildRowKey(
            t.keyColumns,
            keyIndexes.map((i) => row[i]),
          ),
        );
      }
      currentRows.push(row);
    });
  }

  function applyRowFilter() {
    const q = el('rowSearch').value.toLowerCase();
    filteredRows =
      q ?
        currentRows.filter((row) =>
          row.some((v) => v !== null && String(v).toLowerCase().includes(q)),
        )
      : currentRows.slice();
  }

  function reloadCurrentTable() {
    if (!currentTable) return;
    const meta = currentTableMeta();
    if (!meta) {
      currentTable = null;
      currentColumns = [];
      currentRows = [];
      filteredRows = [];
      renderTableList(el('tableFilter').value);
      renderGrid();
      renderJsonView();
      return;
    }
    currentColumns = meta.columns;
    loadCurrentRows(meta);
    applyRowFilter();
    renderGrid();
    renderJsonView();
  }

  function parseCellInput(text) {
    return /^null$/i.test(text) ? null : text;
  }

  function startCellEdit(td, row, colIdx) {
    const meta = currentTableMeta();
    if (!meta || !row) return;
    if (meta.identity === 'none') {
      toast('this table has no rowid or primary key, so cells cannot be edited.', true);
      return;
    }
    const key = rowKeys.get(row);
    if (!key || !key.valid) {
      toast('this row has no usable key, so it cannot be edited.', true);
      return;
    }
    if (row[colIdx] instanceof Uint8Array) {
      toast('binary values cannot be edited here.', true);
      return;
    }
    const original = row[colIdx];
    const initial = original === null ? '' : String(original);
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'cell-input';
    input.value = initial;
    input.placeholder = 'NULL';
    td.classList.add('cell-editing');
    td.textContent = '';
    td.appendChild(input);
    input.focus();
    input.select();

    let settled = false;
    const finish = (save) => {
      if (settled) return;
      settled = true;
      if (save && input.value !== initial) {
        saveCell(row, colIdx, parseCellInput(input.value));
      } else {
        renderGrid();
      }
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
  }

  function saveCell(row, colIdx, value) {
    const meta = currentTableMeta();
    const key = rowKeys.get(row);
    const column = meta.columns[colIdx];
    try {
      const matched = db.exec(
        `SELECT COUNT(*) FROM ${quoteIdent(meta.name)} WHERE ${key.clause}`,
        key.params,
      );
      const count = matched.length ? matched[0].values[0][0] : 0;
      if (count !== 1) {
        toast('row matched ' + count + ' records, so nothing was changed.', true);
      } else {
        db.run(
          `UPDATE ${quoteIdent(meta.name)} SET ${quoteIdent(column.name)} = ? WHERE ${key.clause}`,
          [value, ...key.params],
        );
        toast('updated ' + column.name);
      }
    } catch (err) {
      toast('update failed: ' + err.message, true);
    }
    reloadCurrentTable();
  }

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      tab.classList.add('active');
      el('panel' + capitalize(tab.dataset.tab)).classList.add('active');
      if (tab.dataset.tab === 'json') renderJsonView();
      if (tab.dataset.tab === 'stats') renderStats();
      if (tab.dataset.tab === 'map') renderErdView();
      if (tab.dataset.tab === 'schema') renderSchemaView();
    });
  });
  function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function pkColumnIndex() {
    return currentColumns.findIndex((c) => c.pk);
  }

  function renderGrid() {
    const wrap = el('gridWrap');
    if (!currentTable) {
      wrap.innerHTML = `<div class="empty-state">no table selected.</div>`;
      return;
    }
    if (!filteredRows.length) {
      wrap.innerHTML = `<div class="empty-state">no rows match.</div>`;
      renderPagination();
      return;
    }

    let rows = filteredRows;
    if (sortCol !== null) {
      rows = rows.slice().sort((a, b) => {
        const av = a[sortCol],
          bv = b[sortCol];
        if (av === null) return 1;
        if (bv === null) return -1;
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sortDir;
        return String(av).localeCompare(String(bv)) * sortDir;
      });
    }

    const start = (currentPage - 1) * pageSize;
    const pageRows = rows.slice(start, start + pageSize);
    const pkIdx = pkColumnIndex();

    let html = `<table class="data-grid"><thead><tr><th style="width:40px;">#</th>`;
    currentColumns.forEach((c, i) => {
      const arrow =
        sortCol === i ? `<span class="sort-arrow">${sortDir === 1 ? 'asc' : 'desc'}</span>` : '';
      html += `<th data-col="${i}">${escapeHtml(c.name)}<span class="col-type">${escapeHtml(c.type)}</span>${arrow}</th>`;
    });
    html += `</tr></thead><tbody>`;

    pageRows.forEach((row, ri) => {
      html += `<tr data-rowidx="${start + ri}">`;
      html += `<td class="row-num">${start + ri + 1}</td>`;
      row.forEach((val, ci) => {
        let cls = '';
        let display = val;
        if (val === null) {
          cls = 'null-val';
          display = 'null';
        } else if (typeof val === 'number') {
          cls = 'num-val';
        } else if (ci === pkIdx) {
          cls = 'pk-val';
        }
        html += `<td class="${cls}" data-col="${ci}" title="${escapeHtml(display)}">${escapeHtml(display)}</td>`;
      });
      html += `</tr>`;
    });
    html += `</tbody></table>`;
    wrap.innerHTML = html;

    wrap.querySelectorAll('thead th[data-col]').forEach((th) => {
      th.addEventListener('click', () => {
        const col = parseInt(th.dataset.col);
        if (sortCol === col) sortDir *= -1;
        else {
          sortCol = col;
          sortDir = 1;
        }
        renderGrid();
      });
    });

    wrap.querySelectorAll('tbody td.row-num').forEach((td) => {
      td.addEventListener('click', () => {
        const idx = parseInt(td.parentElement.dataset.rowidx);
        showRowDetail(rows[idx]);
      });
    });

    wrap.querySelectorAll('tbody td[data-col]').forEach((td) => {
      td.addEventListener('dblclick', () => {
        const idx = parseInt(td.parentElement.dataset.rowidx);
        startCellEdit(td, rows[idx], parseInt(td.dataset.col));
      });
    });

    renderPagination(rows.length);
  }

  function renderPagination(total) {
    total = total !== undefined ? total : filteredRows.length;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    if (currentPage > pages) currentPage = pages;
    el('pagination').innerHTML = `
      <button class="ghost small" id="pgFirst">first</button>
      <button class="ghost small" id="pgPrev">prev</button>
      <span>page <input type="text" id="pgInput" value="${currentPage}"> of ${pages}</span>
      <button class="ghost small" id="pgNext">next</button>
      <button class="ghost small" id="pgLast">last</button>
      <div class="spacer"></div>
      <span>${total} rows total</span>
    `;
    el('pgFirst').addEventListener('click', () => {
      currentPage = 1;
      renderGrid();
    });
    el('pgPrev').addEventListener('click', () => {
      currentPage = Math.max(1, currentPage - 1);
      renderGrid();
    });
    el('pgNext').addEventListener('click', () => {
      currentPage = Math.min(pages, currentPage + 1);
      renderGrid();
    });
    el('pgLast').addEventListener('click', () => {
      currentPage = pages;
      renderGrid();
    });
    el('pgInput').addEventListener('change', (e) => {
      let v = parseInt(e.target.value) || 1;
      currentPage = Math.min(Math.max(1, v), pages);
      renderGrid();
    });
  }

  el('pageSizeSelect').addEventListener('change', (e) => {
    pageSize = parseInt(e.target.value);
    currentPage = 1;
    renderGrid();
  });

  el('rowSearch').addEventListener('input', () => {
    applyRowFilter();
    currentPage = 1;
    renderGrid();
  });

  el('btnCopyTable').addEventListener('click', () => {
    const csv = rowsToCsv(
      currentColumns.map((c) => c.name),
      filteredRows,
    );
    navigator.clipboard.writeText(csv).then(() => toast('csv copied to clipboard.'));
  });

  function rowsToCsv(headers, rows) {
    const esc = (v) => {
      if (v === null || v === undefined) return '';
      const s = String(v);
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    };
    let out = headers.map(esc).join(',') + '\n';
    rows.forEach((r) => {
      out += r.map(esc).join(',') + '\n';
    });
    return out;
  }

  function showRowDetail(row) {
    let html = '';
    currentColumns.forEach((c, i) => {
      let val = row[i];
      if (val === null) val = 'null';
      html += `<div class="detail-row"><div class="detail-key">${escapeHtml(c.name)}</div><div class="detail-val">${escapeHtml(val)}</div></div>`;
    });
    el('modalBody').innerHTML = html;
    el('modalOverlay').classList.add('visible');
  }
  el('btnCloseModal').addEventListener('click', () =>
    el('modalOverlay').classList.remove('visible'),
  );
  el('modalOverlay').addEventListener('click', (e) => {
    if (e.target.id === 'modalOverlay') el('modalOverlay').classList.remove('visible');
  });

  function renderJsonView() {
    if (!currentTable) {
      el('jsonWrap').innerHTML = `<div class="empty-state">no table selected.</div>`;
      return;
    }
    const objs = filteredRows.map((row) => {
      const obj = {};
      currentColumns.forEach((c, i) => {
        obj[c.name] = row[i];
      });
      return obj;
    });
    el('jsonRowInfo').textContent = currentTable + ': ' + objs.length + ' rows as json';
    const jsonStr = JSON.stringify(objs, null, 2);
    el('jsonWrap').innerHTML = syntaxHighlightJson(jsonStr);
  }

  function syntaxHighlightJson(json) {
    json = json.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return json.replace(
      /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g,
      function (match) {
        let cls = 'json-num';
        if (/^"/.test(match)) {
          cls = /:$/.test(match) ? 'json-key' : 'json-string';
        } else if (/true|false/.test(match)) {
          cls = 'json-bool';
        } else if (/null/.test(match)) {
          cls = 'json-null';
        }
        return '<span class="' + cls + '">' + match + '</span>';
      },
    );
  }

  el('btnCopyJson').addEventListener('click', () => {
    const objs = filteredRows.map((row) => {
      const obj = {};
      currentColumns.forEach((c, i) => {
        obj[c.name] = row[i];
      });
      return obj;
    });
    navigator.clipboard
      .writeText(JSON.stringify(objs, null, 2))
      .then(() => toast('json copied to clipboard.'));
  });

  el('btnDownloadJson').addEventListener('click', () => {
    const objs = filteredRows.map((row) => {
      const obj = {};
      currentColumns.forEach((c, i) => {
        obj[c.name] = row[i];
      });
      return obj;
    });
    downloadBlob(
      JSON.stringify(objs, null, 2),
      (currentTable || 'data') + '.json',
      'application/json',
    );
  });

  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderSchemaView() {
    const wrap = el('schemaWrap');
    if (!tables.length) {
      wrap.innerHTML = `<div class="empty-state">no tables found.</div>`;
      return;
    }
    let html = '';
    tables.forEach((t) => {
      html += `<div class="schema-card">
        <div class="schema-card-header">
          <span>${escapeHtml(t.name)}</span>
          <span class="row-count">${t.rowCount} rows, ${t.columns.length} columns</span>
        </div>
        <div class="schema-table-scroll">
        <table class="schema-table">
          <thead><tr><th>column</th><th>type</th><th>constraints</th><th>default</th></tr></thead>
          <tbody>`;
      t.columns.forEach((c) => {
        const fk = t.foreignKeys.find((f) => f.from === c.name);
        let badges = '';
        if (c.pk) badges += `<span class="badge pk">primary key</span>`;
        if (c.notnull) badges += `<span class="badge notnull">not null</span>`;
        if (fk)
          badges += `<span class="badge fk">fk to ${escapeHtml(fk.table)}.${escapeHtml(fk.to)}</span>`;
        html += `<tr><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.type)}</td><td>${badges || '—'}</td><td>${c.dflt !== null ? escapeHtml(c.dflt) : '—'}</td></tr>`;
      });
      html += `</tbody></table></div></div>`;
    });
    wrap.innerHTML = html;
  }

  function renderErdView() {
    const wrap = el('erdWrap');
    if (!tables.length) {
      wrap.innerHTML = `<div class="erd-empty">no tables found.</div>`;
      return;
    }

    const nodeWidth = 220;
    const rowHeight = 21;
    const headerHeight = 38;
    const bodyPadTop = 10;
    const bodyPadBottom = 12;
    const hGap = 100;
    const vGap = 50;
    const maxColsShown = 12;
    const availableWidth = wrap.clientWidth || window.innerWidth - 300;
    const perRow = Math.max(1, Math.floor((availableWidth - 40) / (nodeWidth + hGap)));

    const positions = {};
    let x = 20,
      y = 20,
      col = 0,
      rowMaxHeight = 0;

    tables.forEach((t) => {
      const shownCols = Math.min(t.columns.length, maxColsShown);
      const overflowRow = t.columns.length > maxColsShown ? 1 : 0;
      const bodyRows = shownCols + overflowRow;
      const h = headerHeight + bodyPadTop + bodyRows * rowHeight + bodyPadBottom;
      positions[t.name] = {
        x,
        y,
        w: nodeWidth,
        h,
        cols: t.columns.slice(0, maxColsShown),
        overflowCount: t.columns.length - maxColsShown,
      };
      rowMaxHeight = Math.max(rowMaxHeight, h);
      col++;
      if (col >= perRow) {
        col = 0;
        x = 20;
        y += rowMaxHeight + vGap;
        rowMaxHeight = 0;
      } else {
        x += nodeWidth + hGap;
      }
    });

    const totalHeight = y + rowMaxHeight + 40;
    const totalWidth = Math.max(availableWidth, perRow * (nodeWidth + hGap) + 40);

    let svg = `<svg width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}">`;

    function colY(p, i) {
      return p.y + headerHeight + bodyPadTop + i * rowHeight + rowHeight / 2 + 3;
    }

    tables.forEach((t) => {
      t.foreignKeys.forEach((fk) => {
        const from = positions[t.name];
        const to = positions[fk.table];
        if (!from || !to) return;
        const colIdx = t.columns.findIndex((c) => c.name === fk.from);
        const targetIdx = tables
          .find((tt) => tt.name === fk.table)
          .columns.findIndex((c) => c.name === fk.to);
        const y1 =
          colIdx >= 0 && colIdx < maxColsShown ? colY(from, colIdx) : from.y + headerHeight / 2 + 4;
        const y2 =
          targetIdx >= 0 && targetIdx < maxColsShown ?
            colY(to, targetIdx)
          : to.y + headerHeight / 2 + 4;
        const fromRight = from.x + from.w;
        const toLeft = to.x;
        let x1, x2, midX;
        if (fromRight <= toLeft) {
          x1 = fromRight;
          x2 = toLeft;
          midX = (x1 + x2) / 2;
        } else if (to.x + to.w <= from.x) {
          x1 = from.x;
          x2 = to.x + to.w;
          midX = (x1 + x2) / 2;
        } else {
          x1 = fromRight;
          x2 = toLeft;
          midX = (x1 + x2) / 2;
        }
        svg += `<path class="erd-link" d="M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}"><title>${escapeHtml(t.name)}.${escapeHtml(fk.from)} to ${escapeHtml(fk.table)}.${escapeHtml(fk.to)}</title></path>`;
        svg += `<circle class="erd-link-dot" cx="${x1}" cy="${y1}" r="3"></circle>`;
        svg += `<circle class="erd-link-dot" cx="${x2}" cy="${y2}" r="3"></circle>`;
      });
    });

    tables.forEach((t) => {
      const p = positions[t.name];
      svg += `<g class="erd-node">`;
      svg += `<rect class="erd-body" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="10"></rect>`;
      svg += `<path class="erd-header-bg" d="M ${p.x} ${p.y + 10} A 10 10 0 0 1 ${p.x + 10} ${p.y} L ${p.x + p.w - 10} ${p.y} A 10 10 0 0 1 ${p.x + p.w} ${p.y + 10} L ${p.x + p.w} ${p.y + headerHeight} L ${p.x} ${p.y + headerHeight} Z"></path>`;
      svg += `<text class="erd-title" x="${p.x + 14}" y="${p.y + 24}">${escapeHtml(t.name)}</text>`;
      svg += `<text class="erd-title-count" x="${p.x + p.w - 14}" y="${p.y + 24}" text-anchor="end">${t.rowCount} rows</text>`;

      p.cols.forEach((c, i) => {
        const isFk = t.foreignKeys.some((f) => f.from === c.name);
        const cy = colY(p, i);
        const dotCls =
          c.pk ? 'col-dot pk'
          : isFk ? 'col-dot fk'
          : 'col-dot';
        const textCls =
          c.pk ? 'erd-col pk'
          : isFk ? 'erd-col fk'
          : 'erd-col';
        svg += `<circle class="${dotCls}" cx="${p.x + 16}" cy="${cy - 4}" r="3"></circle>`;
        svg += `<text class="${textCls}" x="${p.x + 26}" y="${cy}">${escapeHtml(c.name)}</text>`;
      });

      if (p.overflowCount > 0) {
        const cy = colY(p, p.cols.length);
        svg += `<text class="erd-col" x="${p.x + 26}" y="${cy}">+ ${p.overflowCount} more columns</text>`;
      }
      svg += `</g>`;
    });

    svg += `</svg>`;
    wrap.innerHTML = svg;
  }

  function renderStats() {
    const wrap = el('statsWrap');
    if (!tables.length) {
      wrap.innerHTML = `<div class="empty-state">no tables found.</div>`;
      return;
    }
    const totalRows = tables.reduce((sum, t) => sum + t.rowCount, 0);
    const totalCols = tables.reduce((sum, t) => sum + t.columns.length, 0);
    const totalFks = tables.reduce((sum, t) => sum + t.foreignKeys.length, 0);
    const biggest = tables.slice().sort((a, b) => b.rowCount - a.rowCount)[0];

    let html = `<div class="stats-grid">
      <div class="stat-box"><div class="stat-label">tables</div><div class="stat-value">${tables.length}</div></div>
      <div class="stat-box"><div class="stat-label">total rows</div><div class="stat-value">${totalRows.toLocaleString()}</div></div>
      <div class="stat-box"><div class="stat-label">total columns</div><div class="stat-value">${totalCols}</div></div>
      <div class="stat-box"><div class="stat-label">foreign keys</div><div class="stat-value">${totalFks}</div></div>
      <div class="stat-box"><div class="stat-label">file size</div><div class="stat-value">${formatBytes(dbFileSize)}</div></div>
      <div class="stat-box"><div class="stat-label">largest table</div><div class="stat-value" style="font-size:16px;">${escapeHtml(biggest ? biggest.name : '—')}</div></div>
    </div>`;

    const maxRows = Math.max(...tables.map((t) => t.rowCount), 1);
    html += `<div class="sidebar-header" style="padding-left:0;">rows per table</div><div class="bar-chart">`;
    tables
      .slice()
      .sort((a, b) => b.rowCount - a.rowCount)
      .forEach((t) => {
        const pct = (t.rowCount / maxRows) * 100;
        html += `<div class="bar-row">
        <div class="bar-label">${escapeHtml(t.name)}</div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        <div class="bar-count">${t.rowCount}</div>
      </div>`;
      });
    html += `</div>`;
    wrap.innerHTML = html;
  }

  function renderSavedQueries() {
    const wrap = el('savedQueries');
    wrap.innerHTML = '';
    const queries = [
      {
        label: 'list tables',
        sql: "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;",
      },
    ];
    tables.slice(0, 6).forEach((t) => {
      queries.push({ label: 'peek ' + t.name, sql: `SELECT * FROM "${t.name}" LIMIT 20;` });
    });
    queries.forEach((q) => {
      const chip = document.createElement('div');
      chip.className = 'saved-query-chip';
      chip.textContent = q.label;
      chip.addEventListener('click', () => runSavedSql(q.sql));
      wrap.appendChild(chip);
    });
  }

  function runQuery() {
    const sql = el('sqlInput').value.trim();
    const resultWrap = el('queryResultWrap');
    if (!sql) return;
    try {
      const res = db.exec(sql);
      recordHistory(sql, { ok: true, rows: res.length ? res[0].values.length : null });
      if (!res.length) {
        resultWrap.innerHTML = `<div class="query-hint">query ran with no result rows.</div>`;
        loadSchemaInfo();
        renderTableList(el('tableFilter').value);
        renderStats();
        renderSchemaView();
        renderErdView();
        reloadCurrentTable();
        return;
      }
      const { columns, values } = res[0];
      let html = `<table class="data-grid"><thead><tr><th style="width:40px;">#</th>`;
      columns.forEach((c) => (html += `<th>${escapeHtml(c)}</th>`));
      html += `</tr></thead><tbody>`;
      values.forEach((row, ri) => {
        html += `<tr><td class="row-num">${ri + 1}</td>`;
        row.forEach((v) => {
          let cls =
            v === null ? 'null-val'
            : typeof v === 'number' ? 'num-val'
            : '';
          html += `<td class="${cls}">${escapeHtml(v === null ? 'null' : v)}</td>`;
        });
        html += `</tr>`;
      });
      html += `</tbody></table>`;
      resultWrap.innerHTML = html;
      toast(values.length + ' rows returned.');
    } catch (err) {
      recordHistory(sql, { ok: false, error: err.message });
      resultWrap.innerHTML = `<div class="query-error">${escapeHtml(err.message)}</div>`;
    }
  }

  const QUERY_LIBRARY_KEY = 'xo-sqlite-viewer:query-library';
  const QUERY_DRAFT_KEY = 'xo-sqlite-viewer:query-draft';
  const HISTORY_LIMIT = 100;

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (err) {
      console.error(err);
    }
  }

  const THEME_KEY = 'xo-sqlite-viewer:theme';
  const systemThemeQuery = window.matchMedia('(prefers-color-scheme: light)');

  function storedThemePreference() {
    const value = readStorage(THEME_KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  }

  function resolveTheme(preference) {
    if (preference === 'system') return systemThemeQuery.matches ? 'light' : 'dark';
    return preference;
  }

  function applyThemePreference(preference) {
    document.documentElement.dataset.theme = resolveTheme(preference);
    el('themeSwitch')
      .querySelectorAll('[data-theme-option]')
      .forEach((option) => {
        option.setAttribute('aria-pressed', String(option.dataset.themeOption === preference));
      });
  }

  el('themeSwitch').addEventListener('click', (e) => {
    const option = e.target.closest('[data-theme-option]');
    if (!option) return;
    writeStorage(THEME_KEY, option.dataset.themeOption);
    applyThemePreference(option.dataset.themeOption);
  });

  systemThemeQuery.addEventListener('change', () => {
    if (storedThemePreference() === 'system') applyThemePreference('system');
  });

  applyThemePreference(storedThemePreference());

  function isSavedQuery(q) {
    return !!q && typeof q.name === 'string' && typeof q.sql === 'string';
  }

  function isHistoryEntry(h) {
    return !!h && typeof h.sql === 'string' && typeof h.at === 'number';
  }

  function loadQueryLibrary() {
    const empty = { saved: [], history: [] };
    try {
      const parsed = JSON.parse(readStorage(QUERY_LIBRARY_KEY) || 'null');
      if (!parsed || typeof parsed !== 'object') return empty;
      return {
        saved: Array.isArray(parsed.saved) ? parsed.saved.filter(isSavedQuery) : [],
        history: Array.isArray(parsed.history) ? parsed.history.filter(isHistoryEntry) : [],
      };
    } catch (err) {
      return empty;
    }
  }

  let library = loadQueryLibrary();

  function persistQueryLibrary() {
    writeStorage(QUERY_LIBRARY_KEY, JSON.stringify(library));
  }

  function saveDraft(sql) {
    writeStorage(QUERY_DRAFT_KEY, sql);
  }

  function loadIntoEditor(sql) {
    el('sqlInput').value = sql;
    saveDraft(sql);
    el('sqlInput').focus();
  }

  function runSavedSql(sql) {
    loadIntoEditor(sql);
    runQuery();
  }

  function recordHistory(sql, outcome) {
    library.history = [
      { sql, at: Date.now(), db: dbFileName, ...outcome },
      ...library.history.filter((h) => h.sql !== sql),
    ].slice(0, HISTORY_LIMIT);
    persistQueryLibrary();
    renderHistoryList();
  }

  function saveCurrentQuery() {
    const sql = el('sqlInput').value.trim();
    if (!sql) {
      toast('write a query before saving it.', true);
      return;
    }
    const typedName = el('saveQueryName').value.trim();
    const name = typedName || sql.replace(/\s+/g, ' ').slice(0, 48);
    const existing = library.saved.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (existing) existing.sql = sql;
    else library.saved.push({ name, sql });
    el('saveQueryName').value = '';
    persistQueryLibrary();
    renderSavedList();
    toast((existing ? 'updated ' : 'saved ') + name);
  }

  function buildLibraryItem(primary, secondary, actions, extraClass) {
    const item = document.createElement('div');
    item.className = 'library-item' + (extraClass ? ' ' + extraClass : '');
    const body = document.createElement('div');
    body.className = 'library-item-body';
    const title = document.createElement('div');
    title.className = 'library-item-title';
    title.textContent = primary;
    const sub = document.createElement('div');
    sub.className = 'library-item-sub';
    sub.textContent = secondary;
    body.append(title, sub);
    const buttons = document.createElement('div');
    buttons.className = 'library-item-actions';
    actions.forEach(([label, handler]) => {
      const btn = document.createElement('button');
      btn.className = 'ghost small';
      btn.textContent = label;
      btn.addEventListener('click', handler);
      buttons.appendChild(btn);
    });
    item.append(body, buttons);
    return item;
  }

  function renderSavedList() {
    const list = el('savedList');
    el('savedCount').textContent = library.saved.length;
    list.innerHTML = '';
    if (!library.saved.length) {
      list.innerHTML = '<div class="library-empty">no saved queries yet.</div>';
      return;
    }
    library.saved.forEach((q) => {
      list.appendChild(
        buildLibraryItem(q.name, q.sql, [
          ['load', () => loadIntoEditor(q.sql)],
          ['run', () => runSavedSql(q.sql)],
          [
            'delete',
            () => {
              library.saved = library.saved.filter((s) => s !== q);
              persistQueryLibrary();
              renderSavedList();
            },
          ],
        ]),
      );
    });
  }

  function describeOutcome(h) {
    if (h.ok === false) return h.error || 'query failed';
    if (h.rows === null || h.rows === undefined) return 'ran with no result rows';
    return h.rows + ' rows returned';
  }

  function renderHistoryList() {
    const list = el('historyList');
    el('historyCount').textContent = library.history.length;
    list.innerHTML = '';
    if (!library.history.length) {
      list.innerHTML = '<div class="library-empty">queries you run will appear here.</div>';
      return;
    }
    library.history.forEach((h) => {
      const when = new Date(h.at).toLocaleString();
      const where = h.db ? ' on ' + h.db : '';
      list.appendChild(
        buildLibraryItem(
          h.sql,
          when + where + ' | ' + describeOutcome(h),
          [
            ['load', () => loadIntoEditor(h.sql)],
            ['run', () => runSavedSql(h.sql)],
          ],
          h.ok === false ? 'failed' : '',
        ),
      );
    });
  }

  el('btnSaveQuery').addEventListener('click', saveCurrentQuery);
  el('saveQueryName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveCurrentQuery();
    }
  });
  el('btnClearHistory').addEventListener('click', () => {
    if (!library.history.length) return;
    if (!window.confirm('clear all query history?')) return;
    library.history = [];
    persistQueryLibrary();
    renderHistoryList();
    toast('query history cleared.');
  });
  el('sqlInput').addEventListener('input', (e) => saveDraft(e.target.value));
  document.querySelectorAll('.library-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document
        .querySelectorAll('.library-tab')
        .forEach((t) => t.classList.toggle('active', t === tab));
      document
        .querySelectorAll('.library-panel')
        .forEach((p) =>
          p.classList.toggle('active', p.id === 'lib' + capitalize(tab.dataset.library)),
        );
    });
  });
  el('sqlInput').value = readStorage(QUERY_DRAFT_KEY) || '';
  renderSavedList();
  renderHistoryList();

  el('btnRunQuery').addEventListener('click', runQuery);
  el('sqlInput').addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      runQuery();
    }
  });

  function tableRowsAsObjects(t) {
    const res = db.exec(`SELECT * FROM "${t.name}"`);
    const rows = res.length ? res[0].values : [];
    return rows.map((row) => {
      const obj = {};
      t.columns.forEach((c, i) => {
        obj[c.name] = row[i];
      });
      return obj;
    });
  }

  function tableRowsAsArrays(t) {
    const res = db.exec(`SELECT * FROM "${t.name}"`);
    return res.length ? res[0].values : [];
  }

  el('btnExportCurrentCsv').addEventListener('click', () => {
    if (!currentTable) {
      toast('no table selected.', true);
      return;
    }
    const csv = rowsToCsv(
      currentColumns.map((c) => c.name),
      filteredRows,
    );
    downloadBlob(csv, currentTable + '.csv', 'text/csv');
    toast('exported ' + currentTable + '.csv');
    closeExportMenu();
  });

  el('btnExportCurrentJson').addEventListener('click', () => {
    if (!currentTable) {
      toast('no table selected.', true);
      return;
    }
    const objs = filteredRows.map((row) => {
      const obj = {};
      currentColumns.forEach((c, i) => {
        obj[c.name] = row[i];
      });
      return obj;
    });
    downloadBlob(JSON.stringify(objs, null, 2), currentTable + '.json', 'application/json');
    toast('exported ' + currentTable + '.json');
    closeExportMenu();
  });

  async function exportAllTables(format) {
    if (!tables.length) {
      toast('no tables found.', true);
      return;
    }
    closeExportMenu();
    showLoading('preparing export...');
    try {
      for (let i = 0; i < tables.length; i++) {
        const t = tables[i];
        if (format === 'csv') {
          const rows = tableRowsAsArrays(t);
          const csv = rowsToCsv(
            t.columns.map((c) => c.name),
            rows,
          );
          downloadBlob(csv, t.name + '.csv', 'text/csv');
        } else {
          const objs = tableRowsAsObjects(t);
          downloadBlob(JSON.stringify(objs, null, 2), t.name + '.json', 'application/json');
        }
        await new Promise((r) => setTimeout(r, 180));
      }
      toast('exported ' + tables.length + ' tables as ' + format + '.');
    } finally {
      hideLoading();
    }
  }

  el('btnExportAllCsv').addEventListener('click', () => exportAllTables('csv'));
  el('btnExportAllJson').addEventListener('click', () => exportAllTables('json'));

  function closeExportMenu() {
    el('exportMenuWrap').classList.remove('open');
  }
  el('btnExportMenu').addEventListener('click', (e) => {
    e.stopPropagation();
    el('exportMenuWrap').classList.toggle('open');
  });
  document.addEventListener('click', (e) => {
    if (!el('exportMenuWrap').contains(e.target)) closeExportMenu();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeExportMenu();
  });

  el('btnExportDb').addEventListener('click', () => {
    if (!db) return;
    const data = db.export();
    const blob = new Blob([data], { type: 'application/x-sqlite3' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = dbFileName || 'database.db';
    a.click();
    URL.revokeObjectURL(url);
    toast('exported ' + (dbFileName || 'database.db'));
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') el('modalOverlay').classList.remove('visible');
  });

  window.addEventListener('resize', () => {
    if (el('panelMap').classList.contains('active')) renderErdView();
  });
})();
