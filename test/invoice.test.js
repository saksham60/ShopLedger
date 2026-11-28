const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

// Synthetic, in-memory fixtures only. HSN-only lines intentionally omit gstRate
// to characterize the invoice fallback. The final case exercises explicit rates.
// #1001 models the workshop's requested 5% / 12% mix, not a database snapshot.
const cases = [
  {
    name: 'CURRENT BEHAVIOUR: #1001 HSN-only 5%/12% items invoice at 18%',
    order: {
      id: 1001,
      coupon: '',
      items: [
        { id: 1, name: 'Rice', hsn: '1006', price: 100, qty: 2 },
        { id: 2, name: 'Ghee', hsn: '0405', price: 250, qty: 1 }
      ]
    },
    invoice: { subtotal: 450, discount: 0, tax: 81, cgst: 40.5, sgst: 40.5, total: 531 },
    checkout: { subtotal: 450, discount: 0, tax: 40, cgst: 20, sgst: 20, total: 490 },
    // Each row pins [GST percent, gross line value, line tax].
    invoiceRows: [[18, 200, 36], [18, 250, 45]],
    checkoutRows: [[5, 200, 10], [12, 250, 30]],
    taxable: 450,
    lineDiscounts: [0, 0]
  },
  {
    name: 'CURRENT BEHAVIOUR: #1002 SAVE10 invoice discounts after tax',
    order: {
      id: 1002,
      coupon: 'SAVE10',
      items: [
        { id: 1, name: 'Rice', hsn: '1006', price: 640, qty: 1 },
        { id: 4, name: 'Sunflower oil', hsn: '1512', price: 190, qty: 2 }
      ]
    },
    invoice: { subtotal: 1020, discount: 120.36, tax: 183.6, cgst: 91.8, sgst: 91.8, total: 1083.24 },
    checkout: { subtotal: 1020, discount: 102, tax: 45.9, cgst: 22.95, sgst: 22.95, total: 963.9 },
    invoiceRows: [[18, 640, 115.2], [18, 380, 68.4]],
    checkoutRows: [[5, 640, 28.8], [5, 380, 17.1]],
    taxable: 918,
    lineDiscounts: [64, 38]
  },
  {
    name: 'CURRENT BEHAVIOUR: #1004 SAVE10 invoice ignores the 150 rupee cap',
    order: {
      id: 1004,
      coupon: 'SAVE10',
      items: [
        { id: 5, name: 'Groundnut oil', hsn: '1508', price: 1120, qty: 2 }
      ]
    },
    invoice: { subtotal: 2240, discount: 264.32, tax: 403.2, cgst: 201.6, sgst: 201.6, total: 2378.88 },
    checkout: { subtotal: 2240, discount: 150, tax: 104.5, cgst: 52.25, sgst: 52.25, total: 2194.5 },
    invoiceRows: [[18, 2240, 403.2]],
    checkoutRows: [[5, 2240, 104.5]],
    taxable: 2090,
    lineDiscounts: [150]
  },
  {
    name: 'CURRENT BEHAVIOUR: #1008 all-18% items without coupon agree',
    order: {
      id: 1008,
      coupon: '',
      items: [
        { id: 8, name: 'Tea', hsn: '0902', price: 140, qty: 1 },
        { id: 12, name: 'Sherbet', hsn: '2106', price: 180, qty: 2 }
      ]
    },
    invoice: { subtotal: 500, discount: 0, tax: 90, cgst: 45, sgst: 45, total: 590 },
    checkout: { subtotal: 500, discount: 0, tax: 90, cgst: 45, sgst: 45, total: 590 },
    invoiceRows: [[18, 140, 25.2], [18, 360, 64.8]],
    checkoutRows: [[18, 140, 25.2], [18, 360, 64.8]],
    taxable: 500,
    lineDiscounts: [0, 0]
  },
  {
    name: 'CURRENT BEHAVIOUR: explicit 5%/12% gstRate values without coupon agree',
    order: {
      coupon: '',
      items: [
        { id: 1, name: 'Rice', hsn: '1006', gstRate: 5, price: 100, qty: 2 },
        { id: 2, name: 'Ghee', hsn: '0405', gstRate: 12, price: 250, qty: 1 }
      ]
    },
    invoice: { subtotal: 450, discount: 0, tax: 40, cgst: 20, sgst: 20, total: 490 },
    checkout: { subtotal: 450, discount: 0, tax: 40, cgst: 20, sgst: 20, total: 490 },
    invoiceRows: [[5, 200, 10], [12, 250, 30]],
    checkoutRows: [[5, 200, 10], [12, 250, 30]],
    taxable: 450,
    lineDiscounts: [0, 0]
  }
];

function summary(figures) {
  return {
    subtotal: figures.subtotal,
    discount: figures.discount,
    tax: figures.tax,
    cgst: figures.cgst,
    sgst: figures.sgst,
    total: figures.total
  };
}

describe('test/invoice.test.js', function () {
  for (const fixture of cases) {
    it(fixture.name, function () {
      const actualInvoice = invoice.computeInvoiceFigures(fixture.order);
      const checkout = pricing.computeTotals(fixture.order.items, fixture.order.coupon);

      // Independent literal expectations preserve today's discrepancies.
      assert.deepEqual(summary(actualInvoice), fixture.invoice, 'invoice figures');
      assert.deepEqual(summary(checkout), fixture.checkout, 'checkout figures');
      assert.deepEqual(
        actualInvoice.rows.map(row => [row.gstPercent, row.line, row.lineTax]),
        fixture.invoiceRows,
        'invoice GST breakdown'
      );
      assert.deepEqual(
        checkout.lines.map(line => [line.gstPercent, line.gross, line.tax]),
        fixture.checkoutRows,
        'checkout GST breakdown'
      );
      assert.equal(checkout.taxable, fixture.taxable, 'checkout taxable amount');
      assert.deepEqual(
        checkout.lines.map(line => line.discount),
        fixture.lineDiscounts,
        'checkout discount allocation'
      );
    });
  }
});
