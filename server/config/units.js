/**
 * Central, extensible configuration for Units of Measurement (UoM).
 */
export const UNITS_OF_MEASUREMENT = Object.freeze([
  { code: 'PCS', label: 'Pieces', allowDecimal: false },
  { code: 'KG', label: 'Kilograms', allowDecimal: true },
  { code: 'G', label: 'Grams', allowDecimal: true },
  { code: 'LTR', label: 'Litres', allowDecimal: true },
  { code: 'ML', label: 'Millilitres', allowDecimal: true },
  { code: 'MTR', label: 'Metres', allowDecimal: true },
  { code: 'SQM', label: 'Square metres', allowDecimal: true },
  { code: 'CUM', label: 'Cubic metres', allowDecimal: true },
  { code: 'BOX', label: 'Boxes', allowDecimal: false },
  { code: 'SET', label: 'Sets', allowDecimal: false },
  { code: 'ROLL', label: 'Rolls', allowDecimal: false },
  { code: 'PACK', label: 'Packs', allowDecimal: false },
]);

export const UNIT_CODES = Object.freeze(UNITS_OF_MEASUREMENT.map((unit) => unit.code));

export function getUnitDefinition(code) {
  return UNITS_OF_MEASUREMENT.find((unit) => unit.code === code) || null;
}
