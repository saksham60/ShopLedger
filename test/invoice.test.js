const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

// Synthetic, in-memory fixtures only. HSN-only lines intentionally omit gstRate
// to exercise HSN lookup. The final case exercises explicit rates.
// #1001 models the workshop's requested 5% / 12% mix, not a database snapshot.
const cases = [
  {
    name: '#1001 HSN-only 5%/12% items use their GST slabs',
    order: {
      id: 1001,
      coupon: '',
      items: [
        { id: 1, name: 'Rice', hsn: '1006', price: 100, qty: 2 },
        { id: 2, name: 'Ghee', hsn: '0405', price: 250, qty: 1 }
      ]
    },
    invoice: { subtotal: 450, discount: 0, tax: 40, cgst: 20, sgst: 20, total: 490 },
    checkout: { subtotal: 450, discount: 0, tax: 40, cgst: 20, sgst: 20, total: 490 },
    // Each row pins [GST percent, gross line value, line tax].
    invoiceRows: [[5, 200, 10], [12, 250, 30]],
    checkoutRows: [[5, 200, 10], [12, 250, 30]],
    taxable: 450,
    lineDiscounts: [0, 0]
  },
  {
    name: '#1002 SAVE10 invoice applies discount before GST',
    order: {
      id: 1002,
      coupon: 'SAVE10',
      items: [
        { id: 1, name: 'Rice', hsn: '1006', price: 640, qty: 1 },
        { id: 4, name: 'Sunflower oil', hsn: '1512', price: 190, qty: 2 }
      ]
    },
    invoice: { subtotal: 1020, discount: 102, tax: 45.9, cgst: 22.95, sgst: 22.95, total: 963.9 },
    checkout: { subtotal: 1020, discount: 102, tax: 45.9, cgst: 22.95, sgst: 22.95, total: 963.9 },
    invoiceRows: [[5, 640, 28.8], [5, 380, 17.1]],
    checkoutRows: [[5, 640, 28.8], [5, 380, 17.1]],
    taxable: 918,
    lineDiscounts: [64, 38]
  },
  {
    name: '#1004 SAVE10 invoice respects the 150 rupee cap',
    order: {
      id: 1004,
      coupon: 'SAVE10',
      items: [
        { id: 5, name: 'Groundnut oil', hsn: '1508', price: 1120, qty: 2 }
      ]
    },
    invoice: { subtotal: 2240, discount: 150, tax: 104.5, cgst: 52.25, sgst: 52.25, total: 2194.5 },
    checkout: { subtotal: 2240, discount: 150, tax: 104.5, cgst: 52.25, sgst: 52.25, total: 2194.5 },
    invoiceRows: [[5, 2240, 104.5]],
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

      // Independent literal expectations pin totals and line-level GST.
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

  it('Invoice totals and per-line GST match checkout for every workshop order', function () {
    for (const fixture of cases) {
      const actualInvoice = invoice.computeInvoiceFigures(fixture.order);
      const checkout = pricing.computeTotals(fixture.order.items, fixture.order.coupon);
      assert.deepEqual(summary(actualInvoice), summary(checkout), fixture.name);
      assert.deepEqual(
        actualInvoice.rows.map(row => [row.gstPercent, row.lineTax]),
        checkout.lines.map(line => [line.gstPercent, line.tax]),
        fixture.name + ' line GST'
      );
    }
  });

  it('Mixed GST slabs receive proportional SAVE10 discounts before line tax', function () {
    const order = {
      coupon: 'SAVE10',
      items: [
        { price: 400, qty: 1, hsn: '1006' },
        { price: 300, qty: 1, hsn: '0405' }
      ]
    };
    const actual = invoice.computeInvoiceFigures(order);
    assert.deepEqual(summary(actual), {
      subtotal: 700, discount: 70, tax: 50.4, cgst: 25.2, sgst: 25.2, total: 680.4
    });
    assert.deepEqual(actual.rows.map(row => row.lineTax), [18, 32.4]);
  });

  const couponCases = [
    { name: 'normalized SAVE10', coupon: ' save10 ', price: 1000, discount: 100, tax: 45, total: 945 },
    { name: 'flat coupon', coupon: 'FLAT50', price: 300, discount: 50, tax: 12.5, total: 262.5 },
    { name: 'expired coupon', coupon: 'DIWALI20', price: 1000, discount: 0, tax: 50, total: 1050 },
    { name: 'below-minimum coupon', coupon: 'SAVE10', price: 100, discount: 0, tax: 5, total: 105 },
    { name: 'unknown coupon', coupon: 'UNKNOWN', price: 1000, discount: 0, tax: 50, total: 1050 }
  ];
  for (const fixture of couponCases) {
    it('Invoice follows checkout eligibility for ' + fixture.name, function () {
      const order = { coupon: fixture.coupon, items: [{ price: fixture.price, qty: 1, hsn: '1006' }] };
      const actual = invoice.computeInvoiceFigures(order);
      assert.deepEqual(summary(actual), summary(pricing.computeTotals(order.items, order.coupon)));
      assert.equal(actual.discount, fixture.discount);
      assert.equal(actual.tax, fixture.tax);
      assert.equal(actual.total, fixture.total);
    });
  }

  it('Explicit zero and fractional GST rates override HSN without mutating items', function () {
    const order = {
      items: [
        { name: 'Exempt', sku: 'ZERO', hsn: '0902', price: 20, qty: 1, gstRate: 0 },
        { name: 'Fractional', hsn: '0405', price: 10, qty: 1, gstRate: 0.05 }
      ]
    };
    const original = structuredClone(order);
    const actual = invoice.computeInvoiceFigures(order);
    assert.deepEqual(summary(actual), {
      subtotal: 30, discount: 0, tax: 0.5, cgst: 0.25, sgst: 0.25, total: 30.5
    });
    assert.deepEqual(actual.rows.map(row => row.gstPercent), [0, 5]);
    assert.deepEqual(actual.rows[0], {
      name: 'Exempt', sku: 'ZERO', hsn: '0902', qty: 1, price: 20, gstPercent: 0, line: 20, lineTax: 0
    });
    assert.deepEqual(order, original);
  });

  it('Unknown HSN falls back to checkout GST and preserves odd-paise CGST splitting', function () {
    const actual = invoice.computeInvoiceFigures({ items: [{ price: 0.05, qty: 1, hsn: 'unknown' }] });
    assert.deepEqual(summary(actual), {
      subtotal: 0.05, discount: 0, tax: 0.01, cgst: 0.01, sgst: 0, total: 0.06
    });
    assert.equal(actual.rows[0].gstPercent, 18);
  });

  it('Empty or missing items produce zero figures and no rows', function () {
    for (const order of [{}, { items: [], coupon: 'FLAT50' }]) {
      const actual = invoice.computeInvoiceFigures(order);
      assert.deepEqual(summary(actual), {
        subtotal: 0, discount: 0, tax: 0, cgst: 0, sgst: 0, total: 0
      });
      assert.deepEqual(actual.rows, []);
    }
  });

  it('Printable invoice keeps escaped metadata and reconciliation warnings', function () {
    const order = {
      id: 42, customer: '<script>alert(1)</script>', coupon: 'SAVE10', total: 945,
      items: [{ name: '<b>Rice</b>', price: 1000, qty: 1, hsn: '1006' }]
    };
    const html = invoice.render(order);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(html, /&lt;b&gt;Rice&lt;\/b&gt;/);
    assert.match(html, /Print Invoice/);
    assert.match(html, /₹945\.00/);
    assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
    assert.match(invoice.render({ ...order, total: 940 }), /Accountant Reconciliation Notice/);
  });
});
