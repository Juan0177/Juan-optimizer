import { rotationTemplates } from '../../templates'
import { templateInvariants } from './invariantsSuite'

templateInvariants(rotationTemplates.filter((_, i) => i % 8 !== 0))
