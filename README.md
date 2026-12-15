# Cool Chat!

A realtime chat room built with React and Firebase (Google sign-in and
Cloud Firestore), bundled with [Vite](https://vite.dev).

Live at [coolchat.krishwu.com](https://coolchat.krishwu.com).

## Requirements

Node.js 24 (24.15 or newer) or Node.js 26 or newer. Some of the
dependencies do not support Node.js 22 or 25.

## Scripts

### `npm start`

Starts the dev server at [http://localhost:3000](http://localhost:3000)
with hot reload.

### `npm run build`

Builds the production site into the `build` folder, which is the folder
Firebase Hosting serves (see `firebase.json`).

### `npm run preview`

Serves the contents of `build` locally, to check a production build
before it ships.

### `npm test`

Runs the tests once with [Vitest](https://vitest.dev). Firebase is
replaced by a stand-in, so they need no network or sign-in.
`npx vitest` runs them in watch mode instead.

## Deployment

GitHub Actions builds and deploys to Firebase Hosting:

- every push to `main` goes live;
- every pull request opened from a branch of this repository gets its
  own preview URL, posted as a comment on the pull request. A preview
  expires after 7 days. Pull requests from forks and from Dependabot get
  no preview.
