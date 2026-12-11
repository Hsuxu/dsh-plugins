// The sandbox forbids spawning the per-file test workers, so run every suite in
// this process; node:test still reports each test and sets the exit code.
import './options.test.mjs'
import './prompt.test.mjs'
import './meter.test.mjs'
import './session-fold.test.mjs'
import './host.test.mjs'
import './client.test.js'
