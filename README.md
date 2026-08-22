<h1 align="center">Xo sqlite viewer</h1>

<p align="center">A browser based sqlite database explorer, everything runs client side, nothing is ever uploaded anywhere.</p>

<p align="center"> <img src="xo-sqlite-viewer.webp" alt="Sonic-bot" /> </p>

<p align="center">
  <a href="https://github.com/xodo2fast4u/xo-sqlite-viewer/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-2E8B57?style=for-the-badge" alt="License: MIT" />
  </a>
  <a href="#">
    <img src="https://img.shields.io/badge/webassembly-sql.js-654FF0?style=for-the-badge" alt="Powered by sql.js" />
  </a>
  <a href="#">
    <img src="https://img.shields.io/badge/dependencies-zero%20server-2ECC71?style=for-the-badge" alt="Zero server dependencies" />
  </a>
</p>

Xo sqlite viewer is a single page tool for opening and exploring sqlite database files directly in the browser. Drop in a `.db`, `.sqlite`, `.sqlite3` or `.db3` file and immediately browse tables, inspect the schema, visualize relationships, run raw sql and export data, all without a backend and without the file ever leaving the tab.

## Why this exists

Looking at a sqlite file usually means installing a desktop client, opening a terminal, or trusting a website to upload your data somewhere. Xo sqlite viewer avoids all three. It loads sql.js, a WebAssembly build of sqlite, straight into the page and does every read and query locally in memory.

## Features

### Data exploration

- **Sidebar table list** with row counts and a live filter box
- **Sortable, paginated data grid** with adjustable page size and per column type labels
- **Row search** that filters across every column in the current table
- **Row detail modal** for inspecting a single row's full values
- **Copy as csv** for the currently filtered table view
- **Export the current table** as a standalone `.csv` or `.json` file
- **Export every table at once** as individual `.csv` or `.json` files

### Schema and structure

- **Schema tab** listing every column, its type, and primary key or not null flags per table
- **Relationship map** rendered as an interactive entity relationship diagram, primary keys, foreign keys and their connections are all color coded
- **Stats tab** with table counts, total rows, total columns, foreign key counts, file size, and a bar chart of rows per table

### Querying and export

- **Raw sql query editor** with a run button and a `cmd or ctrl + enter` shortcut
- **Saved query chips** including a list tables shortcut and a peek query auto generated for each table
- **Json tab** for viewing the current table as formatted, syntax highlighted json
- **Export as `.db`** to download the working database back out, including any changes made through the query editor

### Interface

- Fully responsive layout with a collapsible sidebar on smaller screens
- Toast notifications for load, query and export feedback
- Drag and drop or click to browse file loading

## How it works

The app loads [sql.js](https://github.com/sql-js/sql.js) from a CDN, which compiles sqlite to WebAssembly. When a file is dropped or selected, its bytes are read into memory with the File API and handed to sql.js to open as a database. From there, every table list, grid, schema view, relationship map and query result is produced by running `PRAGMA` and `SELECT` statements against that in memory database using plain JavaScript, with the results rendered directly to the DOM.

Because the entire flow happens in the browser tab, closing or refreshing the page discards the loaded database unless it is exported first.

## Getting started

This is a static site with no build step and no server side code.

### Run it locally

```bash
git clone https://github.com/xodo2fast4u/xo-sqlite-viewer.git
cd xo-sqlite-viewer
```

Open `index.html` directly in a browser, or serve the folder with any static file server, for example:

```bash
npx serve .
```

### Use it

1. Open the page
2. Drag a `.db`, `.sqlite`, `.sqlite3` or `.db3` file onto the drop zone, or click choose a file
3. Browse tables from the sidebar
4. Switch between the data, json, schema, relationship map, stats and query tabs
5. Export the database at any point with export `.db` in the header

## Project structure

| Path         | Purpose                                                                        |
| ------------ | ------------------------------------------------------------------------------ |
| `index.html` | Page markup, layout structure and tab panels                                   |
| `style.css`  | All styling, including the color system, shadows, spacing and responsive rules |
| `index.js`   | File loading, schema introspection, grid rendering, query execution and export |

There is no backend, no build tooling and no package manager involved. The only external dependency is the sql.js library, loaded from a CDN in `index.html`.

## Browser support

Any modern browser with WebAssembly and the File API works. This includes current versions of Chrome, Firefox, Safari and Edge. Very large database files are limited by available memory in the tab, since the whole file is loaded and parsed in memory.

## Privacy

No file, query or row of data is ever sent to a server. Everything from parsing the database to running sql queries happens inside sql.js running as WebAssembly in the browser tab. Closing the tab is enough to discard everything unless you export first.

## Roadmap ideas

- Multiple database tabs open at once
- Editable cells with write back to the in memory database
- Query history and saved query persistence across sessions

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your change and test it against a few different sqlite files
4. Submit a pull request

## License

This project is under the [MIT License](./LICENSE)
