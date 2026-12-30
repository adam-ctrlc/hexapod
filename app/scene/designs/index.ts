import type { RobotId } from '~/sim/robots'

import { BUGGY_DESIGN } from './buggy'
import type { RobotDesign } from './design'
import { MEGA_DESIGN } from './mega'
import { ORBIT_DESIGN } from './orbit'
import { PICO_DESIGN } from './pico'
import { PINCH_DESIGN } from './pinch'
import { REX_DESIGN } from './rex'
import { SCOUT_DESIGN } from './scout'
import { STRIDER_DESIGN } from './strider'
import { TITAN_DESIGN } from './titan'

export const ROBOT_DESIGNS: Readonly<Record<RobotId, RobotDesign>> = {
  mega: MEGA_DESIGN,
  orbit: ORBIT_DESIGN,
  scout: SCOUT_DESIGN,
  rex: REX_DESIGN,
  strider: STRIDER_DESIGN,
  buggy: BUGGY_DESIGN,
  titan: TITAN_DESIGN,
  pinch: PINCH_DESIGN,
  pico: PICO_DESIGN,
}
