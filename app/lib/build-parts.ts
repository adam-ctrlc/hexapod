import type { RobotId } from '../sim/robots'

export interface BuildPart {
  readonly name: string
  readonly count: number
  /** What it does, or what to look for when buying it. */
  readonly note?: string
  /** What a servo can hold at the voltage of this build, in kg·cm. */
  readonly torque?: number
}

export interface PartGroup {
  readonly title: 'Electronics' | 'Motion' | 'Sensors and lights' | 'Power' | 'Frame'
  readonly parts: readonly BuildPart[]
}

const part = (name: string, count = 1, note?: string): BuildPart => ({ name, count, note })

const servo = (name: string, count: number, torque: number, volts: number, use: string) => ({
  ...part(name, count, `${use}. Holds ${torque} kg·cm at ${volts} V`),
  torque,
})

const SERVO_DRIVERS = part(
  'PCA9685 servo driver, 16 channels',
  2,
  'One board alone has too few plugs',
)
const BLUETOOTH = part('HC-05 Bluetooth module', 1, 'To drive it from a phone')
const BLUETOOTH_PAD = part('Bluetooth gamepad')
const BALANCE = part('MPU-6050 motion sensor', 1, 'Measures how far the body leans')
const HORNS = (count: number) => part('Metal servo horn, 25 teeth', count)
const LONG_LEADS = part('Servo extension lead, 30 cm', 6, 'For the servos at the knees')
const LIPO_CHARGER = part('LiPo balance charger')
const SWITCH = part('Main switch, 30 A')
const FUSE = part('Fuse with holder, 30 A', 1, 'Next to the battery')
const M3_SCREWS = part('M3 screw, nut and standoff set')

/** What it takes to build one of each robot. The names match the labels on the 3D models. */
export const BUILD_PARTS: Readonly<Record<RobotId, readonly PartGroup[]>> = {
  mega: [
    {
      title: 'Electronics',
      parts: [
        part(
          'Arduino Mega 2560 R3',
          1,
          'Or an Uno with two PCA9685 drivers, because an Uno alone runs 12 servos at most',
        ),
        part('Servo shield for the Mega', 1, 'Gives every servo its own plug'),
        part('PS2 wireless gamepad with receiver'),
      ],
    },
    {
      title: 'Motion',
      parts: [servo('MG996R servo', 18, 11, 6, 'Three per leg'), HORNS(18), LONG_LEADS],
    },
    {
      title: 'Power',
      parts: [
        part('LiPo battery, 3S 11.1 V 5000 mAh'),
        part('Step-down converter, 6 V 20 A', 1, 'For the servos only'),
        SWITCH,
        FUSE,
        LIPO_CHARGER,
      ],
    },
    {
      title: 'Frame',
      parts: [part('Black PETG filament, 1 kg'), M3_SCREWS, part('Rubber foot tip', 6)],
    },
  ],
  orbit: [
    {
      title: 'Electronics',
      parts: [
        part('Raspberry Pi 4 Model B', 1, 'With 4 GB of memory'),
        part('microSD card, 32 GB'),
        SERVO_DRIVERS,
        BLUETOOTH_PAD,
      ],
    },
    {
      title: 'Motion',
      parts: [servo('DS3218 servo', 18, 19, 5, 'Three per leg'), HORNS(18), LONG_LEADS],
    },
    {
      title: 'Sensors and lights',
      parts: [
        part('RPLIDAR A1 laser scanner', 1, 'The spinning drum on top'),
        part('Raspberry Pi HQ camera with lens'),
      ],
    },
    {
      title: 'Power',
      parts: [
        part('18650 battery cell, 20 A', 4, 'Two pairs in series, 7.4 V'),
        part('Holder and protection board for 2S cells'),
        part('Step-down converter, 5 V 20 A', 1, 'For the servos only'),
        part('Step-down converter, 5 V 3 A', 1, 'For the Raspberry Pi'),
        SWITCH,
        FUSE,
        part('Charger for 2S lithium cells, 8.4 V'),
      ],
    },
    {
      title: 'Frame',
      parts: [
        part('White PETG filament, 1 kg'),
        part('Orange PETG filament, 250 g'),
        M3_SCREWS,
        part('Rubber foot tip', 6),
      ],
    },
  ],
  scout: [
    { title: 'Electronics', parts: [part('Arduino Nano'), SERVO_DRIVERS, BLUETOOTH] },
    { title: 'Motion', parts: [servo('MG90S micro servo', 18, 1.8, 4.8, 'Three per leg')] },
    {
      title: 'Sensors and lights',
      parts: [
        part('HC-SR04 ultrasonic sensor', 1, 'The two eyes'),
        part('White LED, 5 mm', 2, 'Each with a 220 Ω resistor'),
      ],
    },
    {
      title: 'Power',
      parts: [
        part('Li-ion battery, 2S 7.4 V 1500 mAh'),
        part('Step-down converter, 5 V 10 A', 1, 'For the servos only'),
        part('USB charging board for 2S, 8.4 V'),
        part('Small slide switch, 10 A'),
      ],
    },
    {
      title: 'Frame',
      parts: [
        part('Red PLA filament, 250 g'),
        part('Black PLA filament, 250 g'),
        part('M2 screw and nut set'),
      ],
    },
  ],
  rex: [
    {
      title: 'Electronics',
      parts: [
        part('STM32H743 development board'),
        part('PCA9685 servo driver, 16 channels', 1, 'Enough for all 13 servos'),
        BLUETOOTH,
      ],
    },
    {
      title: 'Motion',
      parts: [
        servo('DS3218 servo', 12, 19, 5, 'Three per leg'),
        part('SG90 micro servo', 1, 'Wags the tail'),
        HORNS(12),
      ],
    },
    { title: 'Sensors and lights', parts: [BALANCE, part('White LED, 5 mm', 2, 'The eyes')] },
    {
      title: 'Power',
      parts: [
        part('LiPo battery, 3S 11.1 V 5000 mAh'),
        part('Step-down converter, 5 V 20 A', 1, 'For the servos only'),
        SWITCH,
        FUSE,
        LIPO_CHARGER,
      ],
    },
    {
      title: 'Frame',
      parts: [
        part('Yellow PETG filament, 1 kg'),
        part('Black PETG filament, 1 kg'),
        M3_SCREWS,
        part('Rubber ball, 18 mm', 4, 'The feet'),
      ],
    },
  ],
  strider: [
    {
      title: 'Electronics',
      parts: [
        part('Arduino Uno R3', 1, 'Enough here, because there are only 6 servos'),
        part('Servo shield for the Uno', 1, 'Gives every servo its own plug'),
        BLUETOOTH,
      ],
    },
    {
      title: 'Motion',
      parts: [servo('DS3218 servo', 6, 19, 5, 'Three per leg'), HORNS(6)],
    },
    { title: 'Sensors and lights', parts: [BALANCE] },
    {
      title: 'Power',
      parts: [
        part('LiPo battery, 2S 7.4 V 2200 mAh'),
        part('Step-down converter, 5 V 10 A', 1, 'For the servos only'),
        SWITCH,
        FUSE,
        LIPO_CHARGER,
      ],
    },
    {
      title: 'Frame',
      parts: [
        part('Teal PLA filament, 1 kg'),
        part('White PLA filament, 250 g'),
        part('Orange PLA filament, 250 g'),
        M3_SCREWS,
        part('Rubber sheet, 2 mm', 1, 'Glued under the toes'),
      ],
    },
  ],
  buggy: [
    {
      title: 'Electronics',
      parts: [
        part('Arduino Uno R3', 1, 'Steers the four wheels together'),
        part('2.4 GHz radio with receiver'),
      ],
    },
    {
      title: 'Motion',
      parts: [
        part('MG996R servo', 4, 'One steers each wheel'),
        part('Brushless motor, 3650 size'),
        part('Brushless speed controller, 60 A'),
        part('Gear differential', 2, 'Front and rear'),
        part('Drive shaft with universal joints', 4),
      ],
    },
    { title: 'Sensors and lights', parts: [part('White LED, 5 mm', 4, 'On the roof')] },
    {
      title: 'Power',
      parts: [
        part('LiPo battery, 2S 7.4 V 5200 mAh', 1, 'With a hard case'),
        part('Step-down converter, 5 V 10 A', 1, 'For the servos only'),
        LIPO_CHARGER,
      ],
    },
    {
      title: 'Frame',
      parts: [
        part('Wheel with knobbly tire, 88 mm', 4),
        part('Shock absorber with spring', 4),
        part('Ball bearing for a wheel', 8, 'Two per wheel'),
        part('Blue PETG filament, 1 kg'),
        part('Black PETG filament, 1 kg'),
        M3_SCREWS,
      ],
    },
  ],
  titan: [
    {
      title: 'Electronics',
      parts: [
        part('Arduino Mega 2560 R3', 1, 'Runs all 19 servos itself'),
        part('Power board for servos, 60 A', 1, 'A servo shield cannot carry this much current'),
        part('PS2 wireless gamepad with receiver'),
      ],
    },
    {
      title: 'Motion',
      parts: [
        servo('DS5160 servo', 18, 58, 6, 'Three per leg'),
        part('Continuous rotation micro servo', 1, 'Turns the radar'),
        part('Metal servo horn for the DS5160', 18),
      ],
    },
    { title: 'Sensors and lights', parts: [part('White LED, 5 mm', 4, 'The cabin lamps')] },
    {
      title: 'Power',
      parts: [
        part('LiPo battery, 6S 22.2 V 5000 mAh'),
        part('Step-down converter, 6 V 20 A', 3, 'One for every two legs'),
        part('Main switch, 60 A'),
        part('Fuse with holder, 60 A', 1, 'Next to the battery'),
        LIPO_CHARGER,
      ],
    },
    {
      title: 'Frame',
      parts: [
        part('Olive PETG filament, 1 kg', 3),
        part('Black PETG filament, 1 kg'),
        part('Aluminum plate, 3 mm', 2, 'The two decks'),
        part('M4 screw, nut and standoff set'),
        part('Rubber foot pad', 6),
      ],
    },
  ],
  pinch: [
    {
      title: 'Electronics',
      parts: [part('Raspberry Pi Pico 2 W'), SERVO_DRIVERS, BLUETOOTH_PAD],
    },
    {
      title: 'Motion',
      parts: [
        servo('MG996R servo', 18, 9.4, 4.8, 'Three per leg'),
        part('MG90S micro servo', 2, 'One opens each claw'),
        HORNS(18),
        LONG_LEADS,
      ],
    },
    { title: 'Sensors and lights', parts: [BALANCE] },
    {
      title: 'Power',
      parts: [
        part('LiPo battery, 2S 7.4 V 3000 mAh'),
        part('Step-down converter, 5 V 20 A', 1, 'For the servos only'),
        SWITCH,
        FUSE,
        LIPO_CHARGER,
      ],
    },
    {
      title: 'Frame',
      parts: [
        part('Coral PLA filament, 1 kg'),
        part('Black PETG filament, 1 kg'),
        M3_SCREWS,
        part('Rubber foot tip', 6),
      ],
    },
  ],
  pico: [
    {
      title: 'Electronics',
      parts: [
        part('Custom circuit board with an ESP32', 1, 'It is also the body'),
        part('PCA9685 chip', 2, 'On the board, for 16 servos each'),
      ],
    },
    { title: 'Motion', parts: [servo('3.7 g micro servo', 18, 0.4, 5, 'Three per leg')] },
    {
      title: 'Sensors and lights',
      parts: [
        part('OLED screen, 0.96 inch', 1, 'Shows the eyes'),
        part('WS2812 color LED', 8),
        part('Buzzer'),
        part('Push button'),
      ],
    },
    {
      title: 'Power',
      parts: [
        part('LiPo battery, 1S 3.7 V 600 mAh'),
        part('Step-up converter, 5 V 5 A', 1, 'For the servos only'),
        part('TP4056 charging board, USB-C'),
      ],
    },
    { title: 'Frame', parts: [part('Lime green PLA filament, 250 g'), part('M1.6 screw set')] },
  ],
}
