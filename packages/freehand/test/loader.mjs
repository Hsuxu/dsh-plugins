import { register } from 'node:module'

// Map the two bare specifiers the Host module imports onto syntax-free stubs so
// `lib/index.js` can be driven by a hand-built Cordis context in this process.
register('./hooks.mjs', import.meta.url)
