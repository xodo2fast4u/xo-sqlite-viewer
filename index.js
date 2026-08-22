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
      toast('failed to load sql engine, check your connection', true);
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
      db = new SQL.Database(uint8);
      dbFileName = file.name;
      dbFileSize = file.size;
      loadSchemaInfo();
      el('dropzone').style.display = 'none';
      el('workspace').classList.add('visible');
      el('headerActions').style.display = 'flex';
      renderFileInfo();
      renderTableList();
      if (tables.length) selectTable(tables[0].name);
      renderStats();
      renderSchemaView();
      renderErdView();
      renderSavedQueries();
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
      tables.push({ name, sql: createSql, columns: cols, foreignKeys: fks, rowCount: count });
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
    const res = db.exec(`SELECT * FROM "${name}"`);
    currentRows = res.length ? res[0].values : [];
    filteredRows = currentRows.slice();
    renderTableList(el('tableFilter').value);
    renderGrid();
    renderJsonView();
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
      wrap.innerHTML = `<div class="empty-state">no table selected</div>`;
      return;
    }
    if (!filteredRows.length) {
      wrap.innerHTML = `<div class="empty-state">no rows match</div>`;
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
        html += `<td class="${cls}" title="${escapeHtml(display)}">${escapeHtml(display)}</td>`;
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

    wrap.querySelectorAll('tbody tr').forEach((tr) => {
      tr.addEventListener('click', () => {
        const idx = parseInt(tr.dataset.rowidx);
        showRowDetail(rows[idx]);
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

  el('rowSearch').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    if (!q) {
      filteredRows = currentRows.slice();
    } else {
      filteredRows = currentRows.filter((row) =>
        row.some((v) => v !== null && String(v).toLowerCase().includes(q)),
      );
    }
    currentPage = 1;
    renderGrid();
  });

  el('btnCopyTable').addEventListener('click', () => {
    const csv = rowsToCsv(
      currentColumns.map((c) => c.name),
      filteredRows,
    );
    navigator.clipboard.writeText(csv).then(() => toast('csv copied to clipboard'));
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
      el('jsonWrap').innerHTML = `<div class="empty-state">no table selected</div>`;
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
      .then(() => toast('json copied to clipboard'));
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
      wrap.innerHTML = `<div class="empty-state">no tables found</div>`;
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
      wrap.innerHTML = `<div class="erd-empty">no tables found</div>`;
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
          targetIdx >= 0 && targetIdx < maxColsShown
            ? colY(to, targetIdx)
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
        const dotCls = c.pk ? 'col-dot pk' : isFk ? 'col-dot fk' : 'col-dot';
        const textCls = c.pk ? 'erd-col pk' : isFk ? 'erd-col fk' : 'erd-col';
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
      wrap.innerHTML = `<div class="empty-state">no tables found</div>`;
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
      chip.addEventListener('click', () => {
        el('sqlInput').value = q.sql;
        runQuery();
      });
      wrap.appendChild(chip);
    });
  }

  function runQuery() {
    const sql = el('sqlInput').value.trim();
    const resultWrap = el('queryResultWrap');
    if (!sql) return;
    try {
      const res = db.exec(sql);
      if (!res.length) {
        resultWrap.innerHTML = `<div class="query-hint">query ran with no result rows</div>`;
        loadSchemaInfo();
        renderTableList(el('tableFilter').value);
        renderStats();
        renderSchemaView();
        renderErdView();
        return;
      }
      const { columns, values } = res[0];
      let html = `<table class="data-grid"><thead><tr><th style="width:40px;">#</th>`;
      columns.forEach((c) => (html += `<th>${escapeHtml(c)}</th>`));
      html += `</tr></thead><tbody>`;
      values.forEach((row, ri) => {
        html += `<tr><td class="row-num">${ri + 1}</td>`;
        row.forEach((v) => {
          let cls = v === null ? 'null-val' : typeof v === 'number' ? 'num-val' : '';
          html += `<td class="${cls}">${escapeHtml(v === null ? 'null' : v)}</td>`;
        });
        html += `</tr>`;
      });
      html += `</tbody></table>`;
      resultWrap.innerHTML = html;
      toast(values.length + ' rows returned');
    } catch (err) {
      resultWrap.innerHTML = `<div class="query-error">${escapeHtml(err.message)}</div>`;
    }
  }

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
      toast('no table selected', true);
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
      toast('no table selected', true);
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
      toast('no tables found', true);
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
      toast('exported ' + tables.length + ' tables as ' + format);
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
