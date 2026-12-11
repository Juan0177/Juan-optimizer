/**
 * What holds for every built-in rotation, whatever its kits: a play is the same every time, its
 * hits and windows are well formed, and a slower swap never makes it shorter. A sample of the
 * templates here; invariants.slow.test.ts runs every one.
 */
import { rotationTemplates } from '../../templates'
import { templateInvariants } from './invariantsSuite'

templateInvariants(rotationTemplates.filter((_, i) => i % 8 === 0))
