import { describe, expect, it } from 'vitest'

import { createSheet, toCsv, toText } from './export'

interface Part {
  name: string
  angle: number
}

const sheet = createSheet<Part>(
  'Parts',
  'parts',
  [
    { header: 'Name', value: (part) => part.name, width: 12 },
    { header: 'Angle', value: (part) => part.angle, width: 8, format: '0.0' },
  ],
  [
    { name: '=SUM(A1)', angle: -12.5 },
    { name: 'Knee, "left"', angle: 4 },
  ],
)

describe('export', () => {
  it('names the file with the date', () => {
    expect(sheet.filename).toMatch(/^parts-\d{4}-\d{2}-\d{2}$/)
  })

  it('writes CSV that Excel reads safely', () => {
    expect(toCsv(sheet)).toBe('\uFEFFName,Angle\r\n\'=SUM(A1),-12.5\r\n"Knee, ""left""",4\r\n')
  })

  it('lines up the columns of a text file', () => {
    expect(toText(sheet)).toBe(
      'Parts\n\nName          Angle\n=SUM(A1)      -12.5\nKnee, "left"      4\n',
    )
  })
})
