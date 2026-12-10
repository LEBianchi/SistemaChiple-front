import { describe, expect, it } from 'vitest'
import { formatBulks, formatMoney } from './utils'
import { isValidGs1, normalizeBarcode, parseDecimal } from './validation'

describe('códigos de barras (mismo algoritmo que el backend)', () => {
  it.each([
    ['7790040113428', true],
    ['4006381333931', true],
    ['73513537', true],
    ['17790040113425', true],
    ['036000291452', true],
    ['7790040113420', false],
    ['77900401134a8', false],
    ['1234567', false],
  ])('%s => %s', (code, expected) => expect(isValidGs1(code)).toBe(expected))

  it('saca espacios y guiones', () => expect(normalizeBarcode(' 779-0040 113428 ')).toBe('7790040113428'))
})

describe('números como los tipea la gente', () => {
  it.each([
    ['18500', 18500],
    ['18.500,50', 18500.5],
    ['18500,5', 18500.5],
    ['18500.5', 18500.5],
    ['', NaN],
    ['abc', NaN],
  ])('"%s" => %s', (raw, expected) => expect(parseDecimal(raw)).toBe(expected))

  it('formatea plata y bultos', () => {
    expect(formatMoney(18500.5).replace(/\s/g, ' ')).toBe('$ 18.500,50')
    expect(formatBulks(1)).toBe('1 bulto')
    expect(formatBulks(12, 3)).toBe('12 bultos + 3 u.')
  })
})

describe('parseDecimal (formato argentino)', () => {
  it('punto de miles sin coma = miles, no decimales', () => {
    expect(parseDecimal('12.500')).toBe(12_500)
    expect(parseDecimal('1.250.000')).toBe(1_250_000)
    expect(parseDecimal('18.500,50')).toBe(18_500.5)
    expect(parseDecimal('18500,5')).toBe(18_500.5)
    expect(parseDecimal('12.5')).toBe(12.5)
    expect(parseDecimal('12.50')).toBe(12.5)
    expect(parseDecimal('abc')).toBeNaN()
  })
})
