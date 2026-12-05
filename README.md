# Sanj's Planner

A personal weekly planner — college classes, work shifts, routine, and meals.
Static site, no build step, no dependencies. Data is saved in the browser via
`localStorage`, so it's per-device/browser (clearing browser data clears it).

## Deploy to Vercel

This repo is connected to Vercel via GitHub. Pushes to `main` deploy to
production (sanjsplanner.vercel.app); pushes to other branches get their
own preview URL automatically. No framework preset needed ("Other" /
static works fine).

## After deploying

Bookmark the URL, or on mobile use "Add to Home Screen" for quick access —
it behaves like a small app.

## Leave-now card tests

The Home tab's "Leave now" card gets its numbers from `leave-now.js` (plain
script, loaded by `index.html`). Its tests use Node's built-in runner, so there
is nothing to install:

```
node --test tests/*.test.js
```

The walk, ride and buffer minutes at the top of `leave-now.js` are placeholders
until measured.
