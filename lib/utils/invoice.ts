import type { InvoiceItem, InvoiceType } from '@/lib/api/invoiceApi'
import { calculateInvoiceTotals } from './gst'

const numberOr = (value: unknown, fallback: number): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

const round2 = (value: number) => Math.round(value * 100) / 100

export function normalizeInvoiceItems(rawItems: unknown): InvoiceItem[] {
  if (!Array.isArray(rawItems)) return []

  return rawItems.map((raw: any) => {
    const quantity = numberOr(raw?.quantity, 0)
    const rate = numberOr(raw?.rate, 0)
    const discount = numberOr(raw?.discount, 0)
    const discountType: 'percentage' | 'flat' =
      raw?.discountType === 'flat' ? 'flat' : 'percentage'
    const taxRate = numberOr(raw?.taxRate, 0)
    const gross = quantity * rate
    const discountAmount =
      discountType === 'percentage' ? gross * (discount / 100) : discount
    const taxable = Math.max(0, gross - discountAmount)
    const taxAmount = numberOr(
      raw?.taxAmount,
      round2((taxable * taxRate) / 100)
    )

    return {
      ...raw,
      name: raw?.name ?? '',
      quantity,
      unit: raw?.unit ?? '',
      rate,
      discount,
      discountType,
      taxRate,
      taxAmount,
      amount: numberOr(raw?.amount, round2(taxable + taxAmount)),
    }
  })
}

/**
 * Older invoice list responses (and older records) may omit tax fields and
 * line items. Fill in every missing number — deriving totals from the line
 * items when they are available — so invoice screens never receive
 * `undefined` for an amount field.
 */
export function normalizeInvoice(invoice: InvoiceType): InvoiceType {
  if (!invoice) return invoice

  const items = normalizeInvoiceItems((invoice as any).items)
  const computed = items.length
    ? calculateInvoiceTotals(items, Boolean(invoice.isInterState))
    : null

  const grandTotalInput = numberOr(invoice.grandTotal, Number.NaN)
  const subtotal = numberOr(invoice.subtotal, computed?.subtotal ?? 0)
  const totalDiscount = numberOr(
    invoice.totalDiscount,
    computed?.totalDiscount ?? 0
  )
  const taxableAmount = numberOr(
    invoice.taxableAmount,
    computed?.taxableAmount ??
      (subtotal > 0
        ? Math.max(0, round2(subtotal - totalDiscount))
        : Number.isFinite(grandTotalInput)
          ? grandTotalInput
          : 0)
  )
  const cgst = numberOr(invoice.cgst, computed?.cgst ?? 0)
  const sgst = numberOr(invoice.sgst, computed?.sgst ?? 0)
  const igst = numberOr(invoice.igst, computed?.igst ?? 0)
  const totalTax = numberOr(
    invoice.totalTax,
    computed?.totalTax ?? round2(cgst + sgst + igst)
  )
  const roundOff = numberOr(invoice.roundOff, computed?.roundOff ?? 0)
  const grandTotal = Number.isFinite(grandTotalInput)
    ? grandTotalInput
    : (computed?.grandTotal ?? Math.round(taxableAmount + totalTax + roundOff))
  const amountPaid = numberOr(invoice.amountPaid, 0)
  const amountDue = numberOr(
    invoice.amountDue,
    Math.max(0, round2(grandTotal - amountPaid))
  )

  return {
    ...invoice,
    status: invoice.status ?? 'draft',
    items,
    subtotal,
    totalDiscount,
    taxableAmount,
    cgst,
    sgst,
    igst,
    totalTax,
    roundOff,
    grandTotal,
    amountPaid,
    amountDue,
  }
}
