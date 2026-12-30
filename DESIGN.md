# Design

One full-screen 3D scene with a few floating controls. Warm neutrals, one orange accent taken from
the servo wires, soft pill shapes, and a keyboard that looks like a real one.

## Colors

Tokens are in `app/assets/css/main.css`, in oklch.

| Token              | Light            | Dark             |
| ------------------ | ---------------- | ---------------- |
| `background`       | `0.927 0.004 75` | `0.19 0.005 60`  |
| `foreground`       | `0.23 0.01 60`   | `0.95 0.006 75`  |
| `card`             | `0.985 0.003 75` | `0.235 0.007 60` |
| `primary` (accent) | `0.75 0.15 57`   | `0.76 0.145 57`  |
| `muted`            | `0.925 0.007 75` | `0.3 0.008 60`   |
| `muted-foreground` | `0.46 0.014 65`  | `0.74 0.012 70`  |
| `border`           | `0.86 0.008 75`  | `0.35 0.008 60`  |
| `keycap`           | `0.99 0.003 75`  | `0.37 0.008 60`  |
| `keycap-side`      | `0.83 0.012 72`  | `0.17 0.005 60`  |

- Text on `primary` is dark in both themes. Orange means "on" or "held": keys, sliders, feet.
- Scene colors are in `THEMES` in `app/scene/stage.ts`. The load colors are in
  `app/scene/load-ramp.ts`, shared by the shader and the legend.

## Type

- Figtree for everything. The user turned down narrow, tall fonts (Barlow, Barlow Condensed).
- Body `text-sm`, notes `text-xs`, readouts `text-base font-semibold tabular-nums`.
- Labels are `font-medium` in sentence case. Units are `text-xs` and muted.

## Shape, borders and spacing

- Buttons, tabs and segmented controls are pills (`rounded-full`). Icon buttons are circles.
- Cards and modals: `rounded-2xl`, 1px border, no shadow. Menus: `rounded-xl`, border, no shadow.
- Keycaps are the exception: `rounded-[9px]` outside, `rounded-md` inside.
- Floating surfaces: `bg-card/95` without blur, because blur over the moving scene is slow. The
  joystick is `bg-card/85`. Card padding `p-3`, modal padding `p-4`, `sm:p-5`.
- No border inside a border, and no plate behind the keys. The user had that removed.
- Screen edge: 12px on phones, 16px from `sm`.

## Controls

- Height 36px (`h-9`): `Button size="lg"`, `IconButton`, `SegmentedControl`, `TabsList`.
- Sliders: `SettingSlider`, 16px thumb with a 44px touch area, value on the right.
- Keys: `KeyCap`, 40px with a mouse. On touch screens 52px (48px under 380px wide), with the text
  above a 16px icon. All rows share one grid with flush edges and no
  stagger, by the user's wish. A held key sinks and turns orange.
- Focus: orange ring through `focus-visible`. After a mouse press focus is dropped, so the keyboard
  goes back to the robot (`useDriveInput.ts`).

## Modals and tables

- Settings, sound and help are modals (`Dialog`). The user turned down a sidebar.
- From `sm`: centered, 9dvh from the top, `sm:max-w-3xl` (sound `sm:max-w-lg`). The user found narrow
  modals tight.
- On phones: a sheet at the bottom edge, full width with no side margins, `rounded-t-2xl`, and 56px of
  the scene left on top. The user asked for the margins to go.
- `SoundDialog`: one `SoundChannel` (switch and slider) each for music and effects, then "Mute all".
- Choices with pictures: `ChoiceCards`, 3 columns from `sm`, one column on phones, facts at the bottom.
- The overlay is `bg-black/20` with no blur, so changes to the robot stay visible.
- Tables: thin row lines, numbers right-aligned with `tabular-nums`, no outer border.
- Data that users can see has an `ExportMenu` (CSV, Excel, PDF, text) backed by `app/lib/export.ts`.

## Page structure

- Top left: name and status pill, which opens the robots. Top right: round buttons for reset (mouse
  only), sound, theme, help and settings.
- Mouse: `DriveDeck` at the bottom center, with the keyboard, the feet map and the readouts.
- Touch or under 640px (`touch:` variant): `TouchDeck`. Joystick or arrow keys on the left, 3 × 2 keys
  on the right, readouts with reset and the joystick switch above. On a phone on its side (`short:`)
  the readouts go between them. Every action of the keyboard deck must also be here.
- The camera centers the robot in the space between the header and the deck (`ViewInsets`).

## Page patterns and routes

| Route       | What it is                                                                    |
| ----------- | ----------------------------------------------------------------------------- |
| `/`         | The simulator: scene, header, drive deck, settings, sound and help modals     |
| `error.vue` | Error and not-found page: number, one sentence and a button back to the robot |

Settings has the tabs Robot (9 robots), World (6 worlds), Drive, Servos and Parts. Parts shows what to
buy for the current robot: groups in 2 columns from `sm`, amount on the left, thin row lines, no boxes.
Its data is in `app/lib/build-parts.ts`, and part names match the labels on the 3D models. New settings go in
`ControlPanel.vue`, sound settings in `SoundDialog.vue`. New live data goes in a tab next to Servos.
A new world goes in `app/sim/courses.ts`; its card map (`CourseMap`) draws itself.

## Scene

- Heavy robots start, stop and turn slowly, raise dust and shake the camera 3 to 5 px. Light ones don't.
- Puddles are thin and see-through, with ripples, drops and wet prints. Loose things stand still until
  something hits them, which `courses.test.ts` checks.
- Small parts are drawn only from close by, and the resolution drops by itself on slow devices.

## States, icons and motion

- Loading: `SimulatorSkeleton.vue`, the same size and place as the real controls. No spinners.
- No WebGL or a lost graphics connection: `StageError.vue` with a Reload button.
- Icons: Lucide, 16px, 12px on keycaps. Turning uses corner arrows, because the round arrow is reset.
- Keys move in 75ms and the camera in 700ms. `prefers-reduced-motion` makes both instant.
