# kg

`kg` edits and previews Japanese novels in vertical writing. It reads `.txt` manuscripts,
including Kakuyomu and pixiv notation, typesets them into pages, and points out
common writing mistakes.

> [!TIP]
> `kg` means `karigumi` and `kaguya`.

## Preview your manuscripts

```sh
go install github.com/sushichan044/kg@latest
kg path/to/novel.txt
```

Your browser opens the manuscript next to its preview. Pass a folder to work on every
episode in it, such as `kg .`. You can add a manuscript from the file list, and rename
the open one by clicking its name. What you write there is saved
to the file, and what you save in another editor shows up there too. If both changed,
kg asks which one to keep. The server
keeps running in the background. Stop it with `kg --shutdown`. Run `kg --help` for
all options.

## Use it in your app

- [`@sushichan044/kg-viewer`](./packages/viewer/README.md): React components for the
  preview. Start here to show manuscripts in a web app.
- [`@sushichan044/kg-core`](./packages/core/README.md): parsing, typesetting, and
  proofreading without a browser or React.

## Development

```sh
pnpm install
vp run build
vp run test
vp run knip
```

Frontend-only development uses a local mock catalog and update stream:

```sh
vp run --filter kg-frontend dev:mock
```

Open <http://localhost:5174> and edit the sample manuscripts under
[`internal/frontend/mock/manuscripts`](./internal/frontend/mock/manuscripts).
See the [mock environment guide](./internal/frontend/mock/README.md) for details.

Full-stack frontend development uses the Go server on port 6280:

```sh
go run . --foreground --no-open
vp run --filter kg-frontend dev
```

## License

MIT
