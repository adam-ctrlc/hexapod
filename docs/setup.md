# Setup

You need [Node.js](https://nodejs.org) and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm dev
```

Then open http://localhost:3000.

| Command          | What it does                             |
| ---------------- | ---------------------------------------- |
| `pnpm dev`       | Starts the app and reloads on changes    |
| `pnpm generate`  | Builds a static site in `.output/public` |
| `pnpm test`      | Runs the tests                           |
| `pnpm typecheck` | Checks all types                         |
| `pnpm format`    | Formats `app` with Prettier              |

## Where things are

- `app/sim` moves the robots and knows nothing about the page. Worlds are in `courses.ts` and robot
  sizes in `robots.ts`.
- `app/scene` draws everything with three.js. Every part is made in code, so there are no model files.
- `app/audio` plays the sounds in `public/sounds`, which `tools/make_sounds.py` makes.
- `app/composables` connects these to the keyboard, the settings and the page.
- `app/components` holds the interface. `app/components/ui` comes from shadcn-vue.
- `app/lib/build-parts.ts` lists the parts for building each robot.
