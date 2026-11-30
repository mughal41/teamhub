/**
 * Progressive income-tax withholding (replaces the old flat 8% of gross).
 *
 * The slabs below are the company's configured withholding table on ANNUAL taxable
 * income. They are not any specific country's law — finance should replace them with
 * the jurisdiction's official table before real use.
 */

export interface TaxSlab {
  /** Lower bound of annual taxable income for this slab */
  from: number;
  /** Rate applied to the part of income above `from` (up to the next slab) */
  rate: number;
}

export const ANNUAL_TAX_SLABS: TaxSlab[] = [
  { from: 0, rate: 0 },
  { from: 6000, rate: 0.05 },
  { from: 12000, rate: 0.1 },
  { from: 24000, rate: 0.15 },
  { from: 48000, rate: 0.2 },
];

export function annualTax(annualTaxable: number, slabs: TaxSlab[] = ANNUAL_TAX_SLABS): number {
  let tax = 0;
  for (let i = 0; i < slabs.length; i++) {
    const lower = slabs[i].from;
    const upper = i + 1 < slabs.length ? slabs[i + 1].from : Infinity;
    if (annualTaxable <= lower) break;
    tax += (Math.min(annualTaxable, upper) - lower) * slabs[i].rate;
  }
  return tax;
}

/**
 * Monthly withholding: annualise this month's taxable pay, apply the slabs, divide by 12.
 * Reimbursements (e.g. medical claims) are not income and must be excluded by the caller.
 */
export function monthlyWithholding(monthlyTaxable: number): number {
  if (monthlyTaxable <= 0) return 0;
  return Math.round(annualTax(monthlyTaxable * 12) / 12);
}

/** Effective rate, for display */
export function effectiveRate(monthlyTaxable: number): number {
  if (monthlyTaxable <= 0) return 0;
  return (monthlyWithholding(monthlyTaxable) / monthlyTaxable) * 100;
}

export const TAX_COMPONENT_ID = "comp-tax";
