// CI stand-in for `orca/testing`, which only Orca's CLI ships (`orca plugin test` resolves it to
// Orca's own file). Covers the plain checks: `assert` is node:assert/strict (as Orca documents)
// and `test` / `afterEach` are node:test's. mockHost / mountWorker need the real kit, so the
// worker-mount tests stay out of CI (see .github/workflows/ci.yml).
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

export { afterEach, assert, test }
