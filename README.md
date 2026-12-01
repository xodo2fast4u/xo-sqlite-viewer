<h1 align="center">Xo sqlite viewer</h1>

<p align="center">A browser based sqlite database explorer. Everything runs in the browser and nothing is uploaded.</p>

<p align="center">
  <a href="https://xodo2fast4u.github.io/xo-sqlite-viewer/">
    <img src="https://img.shields.io/badge/live%20demo-open%20viewer-4F46E5?style=for-the-badge" alt="Live demo" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-2E8B57?style=for-the-badge" alt="License: MIT" />
  </a>
  <a href="https://github.com/sql-js/sql.js">
    <img src="https://img.shields.io/badge/sql.js-1.10.3-0C4B33?logo=sqlite&style=for-the-badge" alt="Powered by sql.js 1.10.3" />
  </a>
  <a href="#privacy">
    <img src="https://img.shields.io/badge/privacy-local%20only-2563EB?style=for-the-badge" alt="Privacy: local only" />
  </a>
  <a href="https://github.com/GIScience/badges#active">
    <img src="https://img.shields.io/badge/status-active-2ECC71?style=for-the-badge" alt="Status: active" />
  </a>
</p>

<p align="center"> <img src="xo-sqlite-viewer.webp" alt="Xo SQLite Viewer" /> </p>

Xo sqlite viewer is a single page tool for opening and exploring sqlite database files in the browser. Drop in a `.db`, `.sqlite`, `.sqlite3` or `.db3` file to browse tables, inspect the schema, view relationships, run raw SQL and export data. It does not need a backend and the file never leaves the tab.

## Why this exists

Opening a sqlite file usually means installing a desktop client, using a terminal or uploading the data to a website. Xo sqlite viewer avoids all three. It loads sql.js, a WebAssembly build of sqlite, directly in the page. Reads and queries run locally in memory.

## Features

### Data exploration

- Sidebar table list with row counts and a live filter box
- Sortable, paginated data grid with adjustable page size and column type labels
- Row search across every column in the current table
- Row detail modal for inspecting all values in a single row. Open it by clicking the row number
- Copy as CSV for the currently filtered table
- Export the current table as a standalone `.csv` or `.json` file
- Export every table as separate `.csv` or `.json` files

### Editing data

- Double click a cell to edit it. Press enter or click away to save. Press escape to cancel
- Type `NULL` in any casing to store a null value. Leave the text unchanged to keep the current value
- Edits are applied to the in memory database. The grid, JSON view, stats and query results reflect them and Export as `.db` includes them
- Rows are matched by rowid or by the primary key for `WITHOUT ROWID` tables. Tables with neither are read only
- Binary values are shown but cannot be edited

### Query library

- Named saved queries that remain across sessions. Load a saved query into the editor, run it or delete it
- Query history of the last 100 statements, including the time, database name and outcome. Re running an entry moves it to the top
- Draft restore that keeps the query editor text after a reload
- Clear history from the history tab

### Schema and structure

- Schema tab listing every column, its type and its primary key or not null flags for each table
- Relationship map rendered as an interactive entity relationship diagram. Primary keys, foreign keys and their connections use different colors
- Stats tab with table count, total rows, total columns, foreign key count, file size and a bar chart of rows per table

### Querying and export

- Raw SQL query editor with a run button and a `cmd or ctrl + enter` shortcut
- Saved query chips, including a list tables shortcut and an automatically generated peek query for each table
- JSON tab for viewing the current table as formatted, syntax highlighted JSON
- Export as `.db` to download the working database, including changes made through the query editor

### Multiple databases

- Open several files at once, with each file in its own tab. Opening another file from the header adds a tab. Repeated file names get numbered labels
- Each tab keeps its own state: selected table, sidebar filter, grid sort and page, row search, query editor text and query results
- Close a tab with the x on it. Closing the last tab returns to the drop zone
- Exports, `.db` downloads and query runs act on the tab you are viewing

### Interface

- Responsive layout with a collapsible sidebar on smaller screens
- Toast notifications for load, query and export feedback
- Drag and drop or click to browse file loading
- Light, dark or system color theme, remembered between visits

## How it works

The app loads [sql.js](https://github.com/sql-js/sql.js) from a CDN, which compiles sqlite to WebAssembly. When you drop or select a file, the File API reads its bytes into memory and passes them to sql.js to open as a database. Plain JavaScript runs `PRAGMA` and `SELECT` statements against that in memory database to create the table list, grid, schema view, relationship map and query results, then renders them directly in the DOM. Cell edits run parameterized `UPDATE` statements against the same in memory database, so nothing changes the original file until you export it.

Closing or refreshing the page discards the loaded database unless you export it first.

## Getting started

This is a static site with no build step or server side code.

### Run it locally

```bash
git clone https://github.com/xodo2fast4u/xo-sqlite-viewer.git
cd xo-sqlite-viewer
```

Open `index.html` directly in a browser or serve the folder with any static file server, for example:

```bash
npx serve .
```

### Use it

1. Open the page
2. Drag a `.db`, `.sqlite`, `.sqlite3` or `.db3` file onto the drop zone or click choose a file
3. Browse tables from the sidebar and double click a cell to edit it
4. Switch between the data, JSON, schema, relationship map, stats and query tabs
5. At any point, export the database with Export `.db` in the header

## Project structure

| Path         | Purpose                                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------------------- |
| `index.html` | Page markup, layout structure and tab panels                                                                |
| `style.css`  | Styling, including the color system, shadows, spacing and responsive rules                                  |
| `index.js`   | File loading, schema introspection, database tabs, grid rendering, cell editing, query execution and export |

There is no backend, build tooling or package manager. The only external dependency is the sql.js library, loaded from a CDN in `index.html`.

## Browser support

Modern browsers with WebAssembly and the File API work with Xo sqlite viewer. This includes current versions of Chrome, Firefox, Safari and Edge. The whole file is loaded and parsed in memory, so available tab memory limits very large database files.

## Privacy

No file, query or row of data is sent to a server. Parsing the database and running SQL queries happens inside sql.js in the browser tab. Closing the tab discards the loaded database unless you export it first.

Saved queries, query history and the query editor draft are stored in the browser's localStorage on this device only. Clearing the site's data for the page removes them.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your change and test it against several sqlite files
4. Submit a pull request

## License

This project uses the [MIT License](./LICENSE)
