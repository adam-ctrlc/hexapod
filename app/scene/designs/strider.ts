import {
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'

import type { RobotSpec } from '~/sim/robots'

import type { LimbPart } from '../limbs'
import { move, PartBuilder } from '../part-builder'
import { addScrew, box, rod, wire } from '../shapes'
import type { RobotDesign } from './design'

const UP = new Vector3(0, 1, 0)
const ALONG_X = new Matrix4().makeRotationZ(-Math.PI / 2)
const ALONG_Z = new Matrix4().makeRotationX(Math.PI / 2)
const HEAD = new Vector3(10.4, 17.4, 0)

const disc = (radius: number, length: number, sides = 32) =>
  new CylinderGeometry(radius, radius, length, sides)

function buildChassis(spec: RobotSpec): PartBuilder {
  const builder = new PartBuilder()

  // Frame between the hips, with a motor at each end.
  builder.add('print', box(9, 2.2, 6.4, 0.6), move(-0.4, 0, 0))

  for (const { z } of spec.mounts) {
    const side = Math.sign(z)
    builder.add('accent', disc(2.2, 2.6), move(0, 0, z - side * 0.7).multiply(ALONG_Z))
    builder.add('print', disc(1.6, 3), move(0, 0, z - side * 0.6).multiply(ALONG_Z))
  }

  return builder
}

function addBody(builder: PartBuilder): void {
  const shell = new Vector3(9.6, 6, 5.9)
  const center = move(-0.8, 4.1, 0)
  builder.add('shell', new SphereGeometry(1, 60, 40).scale(shell.x, shell.y, shell.z), center)

  // A light belly and a seam around the middle.
  const belly = new SphereGeometry(1.008, 60, 18, 0, Math.PI * 2, Math.PI * 0.64, Math.PI * 0.36)
  builder.add('print', belly.scale(shell.x, shell.y, shell.z), center)
  const seam = new TorusGeometry(1.004, 0.012, 6, 72).rotateX(Math.PI / 2)
  builder.add('spot', seam.scale(shell.x, 8, shell.z), center)

  for (const side of [-1, 1]) {
    // Folded wings made of three overlapping feathers.
    for (let feather = 0; feather < 3; feather += 1) {
      const wing = new SphereGeometry(1, 28, 18).scale(
        4.9 - feather * 0.8,
        2.3 - feather * 0.4,
        0.5,
      )
      const at = move(-1.6 - feather * 1.5, 5.4 - feather * 1.15, side * (5.55 + feather * 0.1))
        .multiply(new Matrix4().makeRotationX(side * -0.28))
        .multiply(new Matrix4().makeRotationZ(0.24))
      builder.add(feather === 1 ? 'accent' : 'print', wing, at)
    }

    addScrew(builder, new Vector3(1.9, 6, side * 5.85), new Vector3(0, 0.2, side).normalize())
  }

  // A hatch on the back with a fan, a light and a socket.
  builder.add('print', box(5, 0.5, 4, 0.2), move(-1.6, 9.95, 0))
  builder.add('plastic', disc(1.35, 0.2), move(-0.7, 10.2, 0))
  builder.add(
    'steel',
    new TorusGeometry(1.35, 0.1, 8, 32).rotateX(Math.PI / 2),
    move(-0.7, 10.26, 0),
  )

  for (let blade = 0; blade < 5; blade += 1) {
    const turn = new Matrix4().makeRotationY((blade * Math.PI * 2) / 5)
    builder.add(
      'capacitor',
      box(0.95, 0.06, 0.4, 0.02),
      move(-0.7, 10.32, 0)
        .multiply(turn)
        .multiply(move(0.62, 0, 0)),
    )
  }

  builder.add('glowGreen', disc(0.2, 0.14, 16), move(-3.3, 10.24, 1.1))
  builder.add('connector', box(0.8, 0.3, 0.6, 0.05), move(-3.3, 10.3, -0.7))

  for (const x of [-3.8, 0.6]) {
    for (const z of [-1.7, 1.7]) {
      addScrew(builder, new Vector3(x, 10.2, z), UP)
    }
  }

  // Tail feathers in a fan.
  for (const spread of [-0.42, 0, 0.42]) {
    const feather = new SphereGeometry(1, 24, 14).scale(4, 0.35, 1.2)
    const at = move(-9.2, 6.1, 0)
      .multiply(new Matrix4().makeRotationY(spread))
      .multiply(new Matrix4().makeRotationZ(-0.45))
      .multiply(move(-2.8, 0, 0))
    builder.add(spread === 0 ? 'accent' : 'shell', feather, at)
  }
}

/** Rings on a curved neck, then a head with two big lenses, a beak and a crest. */
function addNeck(builder: PartBuilder): void {
  const curve = new CatmullRomCurve3([
    new Vector3(5.6, 6.6, 0),
    new Vector3(8.8, 9, 0),
    new Vector3(8.4, 12.6, 0),
    HEAD,
  ])
  const rings = 14

  for (let ring = 0; ring <= rings; ring += 1) {
    const share = ring / rings
    const at = curve.getPoint(share)
    const turn = new Quaternion().setFromUnitVectors(UP, curve.getTangent(share))
    const radius = 1.45 - share * 0.4
    const segment = new CylinderGeometry(radius, radius + 0.12, 0.78, 26)
    segment.applyQuaternion(turn).translate(at.x, at.y, at.z)
    builder.add(ring % 2 === 0 ? 'print' : 'plastic', segment)
  }

  builder.add('shell', new SphereGeometry(1, 40, 28).scale(3.1, 2.8, 2.7), move(HEAD.x, HEAD.y, 0))

  const beak = new ConeGeometry(1.15, 4.4, 28).scale(1, 1, 0.8)
  builder.add('accent', beak, move(HEAD.x + 4.6, HEAD.y - 0.5, 0).multiply(ALONG_X))
  builder.add('spot', box(2.6, 0.08, 1.5, 0.03), move(HEAD.x + 3.6, HEAD.y - 0.55, 0))

  for (const side of [-1, 1]) {
    const eye = move(HEAD.x + 0.9, HEAD.y + 0.6, side * 2.1).multiply(ALONG_Z)
    builder.add('steel', disc(1.3, 0.9), eye)
    builder.add('lens', disc(1.08, 1), eye)
    builder.add('glowWarm', disc(0.5, 1.06), eye)
    builder.add('lens', disc(0.26, 1.12), eye)
  }

  for (const lean of [-0.25, 0.05, 0.35]) {
    const root = new Vector3(HEAD.x - 0.6 - lean * 2, HEAD.y + 2.4, 0)
    const tip = new Vector3(HEAD.x - 2.2 - lean * 5, HEAD.y + 5 - Math.abs(lean) * 2, 0)
    builder.add('spot', rod(root, tip, 0.11))
    builder.add('accent', new SphereGeometry(0.4, 16, 12), move(tip.x, tip.y, 0))
  }

  // A cable from the body up to the head.
  const cable = [
    new Vector3(4, 9.4, 0.8),
    new Vector3(6.4, 11.6, 1),
    new Vector3(6.8, 14.6, 1),
    new Vector3(HEAD.x - 2.5, HEAD.y - 0.6, 0.9),
  ]
  builder.add('wireBlack', wire(cable, 0.17))
}

function buildElectronics(): PartBuilder {
  const builder = new PartBuilder()
  addBody(builder)
  addNeck(builder)

  return builder
}

/** Hip, feathered thigh, thin shin and a foot with three toes in front and one behind. */
function buildLimb({ leg, footRadius }: RobotSpec): LimbPart[] {
  const hip = new PartBuilder()
  hip.add('print', box(3.6, 3, 2.4, 0.6), move(leg.coxa * 0.55, 0, 0))

  const thigh = new PartBuilder()
  const muscle = new SphereGeometry(1, 32, 22).scale(5.2, 2.3, 1.75)
  thigh.add('shell', muscle, move(3.6, 0, 0))
  thigh.add('print', disc(1.7, 3.2), ALONG_Z)
  thigh.add('steel', disc(0.7, 3.4), ALONG_Z)
  thigh.add('print', rod(new Vector3(6, 0, 0), new Vector3(leg.femur, 0, 0), 0.95))
  thigh.add('accent', disc(1.35, 2.3), move(leg.femur, 0, 0).multiply(ALONG_Z))
  thigh.add('steel', disc(0.5, 2.5), move(leg.femur, 0, 0).multiply(ALONG_Z))

  const shin = new PartBuilder()
  const ankle = new Vector3(leg.tibia, 0, 0)

  for (const side of [-1, 1]) {
    const top = new Vector3(0, 0, side * 0.75)
    shin.add('print', rod(top, ankle.clone().setZ(side * 0.42), 0.34))
    addScrew(shin, new Vector3(0, 0, side * 1.2), new Vector3(0, 0, side))
  }

  // A piston behind the shin.
  const pistonTop = new Vector3(1.4, 1, 0)
  const pistonEnd = new Vector3(leg.tibia - 1.6, 0.6, 0)
  shin.add('steel', rod(pistonTop, pistonEnd, 0.2))
  shin.add('accent', rod(pistonTop, pistonTop.clone().lerp(pistonEnd, 0.5), 0.36))

  for (const x of [3.5, 7]) {
    shin.add('accent', box(0.5, 0.7, 1.7, 0.15), move(x, 0, 0))
  }

  shin.add('accent', disc(0.75, 1.5), move(leg.tibia, 0, 0).multiply(ALONG_Z))

  // In this frame x points down and y points back.
  const foot = new PartBuilder()
  const sole = footRadius - 0.32
  const toes = [
    { y: -4.4, z: 0 },
    { y: -3.7, z: 1.9 },
    { y: -3.7, z: -1.9 },
    { y: 2.5, z: 0 },
  ]

  for (const { y, z } of toes) {
    const tip = new Vector3(sole, y, z)
    foot.add('accent', rod(new Vector3(0.05, 0, z * 0.15), tip, 0.36))
    foot.add('rubber', new SphereGeometry(0.5, 16, 12).scale(0.64, 1.1, 1), move(sole, y, z))
  }

  return [
    { builder: hip, loadAt: () => 0.5 },
    { builder: thigh, loadAt: (x) => 0.44 - 0.016 * x },
    { builder: shin, loadAt: (x) => 0.26 - 0.014 * x },
    { builder: foot, loadAt: () => 0.06 },
  ]
}

/** A teal bird with a long neck, on two legs. */
export const STRIDER_DESIGN: RobotDesign = {
  id: 'strider',
  palette: {
    print: '#e8e3d5',
    accent: '#f2992e',
    servo: '#24262b',
    battery: '#33363c',
    shell: '#1c948c',
  },
  buildChassis,
  buildElectronics,
  buildLimb,
}
