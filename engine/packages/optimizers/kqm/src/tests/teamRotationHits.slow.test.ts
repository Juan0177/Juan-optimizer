import { slowTeams, teams } from './playedTeams'
import { rotationHitsSuite } from './teamRotationHitsSuite'

rotationHitsSuite(slowTeams.filter((t) => teams.indexOf(t) < 6))
