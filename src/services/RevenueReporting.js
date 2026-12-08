const num = v =>
  Number.isFinite(Number(v)) ? Number(v) : 0;

const round = v =>
  Math.round((num(v) + Number.EPSILON) * 100) / 100;

const valid = v =>
  typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  !v.startsWith('0000-') &&
  Number.isFinite(Date.parse(v + 'T00:00:00Z')) &&
  new Date(v + 'T00:00:00Z')
    .toISOString()
    .slice(0, 10) === v;

export const getQuarterFromMonth = m =>
  Math.ceil(m / 3);

export const invoiceIsInYear = (i, y) =>
  valid(i.date) &&
  Number(i.date.slice(0, 4)) === Number(y);

export const invoiceIsInQuarter = (i, y, q) =>
  invoiceIsInYear(i, y) &&
  getQuarterFromMonth(
    Number(i.date.slice(5, 7))
  ) === Number(q);

const details = i => ({
  id: i.id,
  invoiceNumber: i.invoiceNumber || i.id || '',
  date: i.date || '',
  customerName: i.customerName || '',
  customerLocation: i.customerLocation || '',
  products: Array.isArray(i.products)
    ? i.products
    : [],
  notes: typeof i.notes === 'string'
    ? i.notes
    : '',
  discountType: i.discountType || '',
  discountValue: num(i.discountValue),
});

export const normalizeStandardInvoice = i => {
  const totalDue = round(i.totalPrice);
  const taxRate = num(i.tax);

  const revenueBeforeTax = taxRate > 0
    ? round(totalDue / (1 + taxRate / 100))
    : totalDue;

  return {
    ...details(i),
    jurisdiction: 'West Virginia',
    revenueBeforeTax,
    taxRate,
    taxAmount: round(totalDue - revenueBeforeTax),
    totalDue,
  };
};

export const normalizeAlleghenyInvoice = i => {
  const d = details(i);

  const sum = k =>
    d.products.reduce(
      (s, p) => s + num(p[k]),
      0
    );

  const packetSales = round(
    i.subTotal ?? sum('productPrice')
  );

  const grossProfit = round(
    i.totalGrossProfit ?? sum('grossProfit')
  );

  const gamingTax = round(
    i.totalGamingTax ?? sum('gamingTax')
  );

  return {
    ...d,
    operatorType: i.operatorType || '',
    operatorLicenseNumber:
      i.operatorLicenseNumber || '',
    jurisdiction:
      i.reportingJurisdiction ||
      'Allegany County, Maryland',
    taxRate: num(
      i.taxRate ??
      i.gamingTaxRate ??
      i.salesTax
    ),
    packetSales,
    grossProfit,
    gamingTax,
    totalDue: round(
      i.total ?? packetSales + gamingTax
    ),
  };
};

const operator = () => ({
  packetSales: 0,
  grossProfit: 0,
  gamingTax: 0,
  invoiceCount: 0,
});

const add = (s, i) => {
  s.packetSales += i.packetSales;
  s.grossProfit += i.grossProfit;
  s.gamingTax += i.gamingTax;
  s.invoiceCount++;
};

const rounded = s =>
  Object.fromEntries(
    Object.entries(s).map(([k, v]) => [
      k,
      typeof v === 'number'
        ? round(v)
        : rounded(v),
    ])
  );

function buildReport(
  {
    invoices = [],
    alleghenyCountyInvoices = [],
    jurisdiction = 'all',
  },
  matches,
  period
) {
  const standardTransactions = (
    jurisdiction === 'allegheny'
      ? []
      : invoices
  )
    .filter(matches)
    .map(normalizeStandardInvoice)
    .sort((a, b) => a.date.localeCompare(b.date));

  const alleghenyTransactions = (
    jurisdiction === 'standard'
      ? []
      : alleghenyCountyInvoices
  )
    .filter(matches)
    .map(normalizeAlleghenyInvoice)
    .sort((a, b) => a.date.localeCompare(b.date));

  const standard = {
    revenueBeforeTax: 0,
    tax: 0,
    totalDue: 0,
    invoiceCount: standardTransactions.length,
  };

  standardTransactions.forEach(i => {
    standard.revenueBeforeTax += i.revenueBeforeTax;
    standard.tax += i.taxAmount;
    standard.totalDue += i.totalDue;
  });

  const allegheny = {
    ...operator(),
    totalDue: 0,
    packetCount: 0,
    forProfit: operator(),
    qualifiedOrganization: operator(),
  };

  alleghenyTransactions.forEach(i => {
    add(allegheny, i);

    allegheny.totalDue += i.totalDue;
    allegheny.packetCount += i.products.length;

    if (i.operatorType === 'for-profit') {
      add(allegheny.forProfit, i);
    }

    if (i.operatorType === 'qualified-organization') {
      add(allegheny.qualifiedOrganization, i);
    }
  });

  const ledger = [
    ...standardTransactions.map(i => ({
      ...i,
      source: 'standard',
      revenue: i.revenueBeforeTax,
      tax: i.taxAmount,
    })),

    ...alleghenyTransactions.map(i => ({
      ...i,
      source: 'allegheny',
      revenue: i.packetSales,
      tax: i.gamingTax,
    })),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const months = {};

  ledger.forEach(i => {
    const m = i.date.slice(0, 7);

    const s = months[m] ?? (
      months[m] = {
        revenue: 0,
        standardTax: 0,
        gamingTax: 0,
        totalDue: 0,
        invoiceCount: 0,
      }
    );

    s.revenue += i.revenue;

    s[
      i.source === 'standard'
        ? 'standardTax'
        : 'gamingTax'
    ] += i.tax;

    s.totalDue += i.totalDue;
    s.invoiceCount++;
  });

  return {
    period,
    jurisdiction,
    standard: rounded(standard),
    allegheny: rounded(allegheny),

    combined: {
      invoiceCount: ledger.length,

      amountDue: round(
        standard.totalDue +
        allegheny.totalDue
      ),

      revenue: round(
        standard.revenueBeforeTax +
        allegheny.packetSales
      ),

      tax: round(
        standard.tax +
        allegheny.gamingTax
      ),
    },

    transactions: {
      standard: standardTransactions,
      allegheny: alleghenyTransactions,
    },

    ledger,

    monthly: Object.entries(months).map(
      ([month, s]) => ({
        month,
        ...rounded(s),
      })
    ),
  };
}

export const getAnnualReport = o =>
  buildReport(
    o,
    i => invoiceIsInYear(i, o.year),
    {
      type: 'year',
      year: Number(o.year),
      label: String(o.year),
    }
  );

export const getQuarterlyReport = o =>
  buildReport(
    o,
    i => invoiceIsInQuarter(
      i,
      o.year,
      o.quarter
    ),
    {
      type: 'quarter',
      year: Number(o.year),
      quarter: Number(o.quarter),
      label: `Q${o.quarter} ${o.year}`,
    }
  );

export const getDateRangeReport = o => {
  const {
    startDate,
    endDate = startDate,
  } = o;

  if (
    !valid(startDate) ||
    !valid(endDate) ||
    startDate > endDate
  ) {
    throw new RangeError(
      'Choose valid dates in chronological order.'
    );
  }

  return buildReport(
    o,
    i =>
      valid(i.date) &&
      i.date >= startDate &&
      i.date <= endDate,
    {
      type: 'date-range',
      startDate,
      endDate,
      label: `${startDate} – ${endDate}`,
    }
  );
};