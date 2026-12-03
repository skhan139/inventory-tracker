const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const roundCurrency = (value) =>
  Math.round((toNumber(value) + Number.EPSILON) * 100) / 100;

const getDateParts = (value) => {
  if (!value) return null;
  const [year, month, day] = String(value).split('-').map(Number);
  return year && month && day ? { year, month, day } : null;
};

export const getQuarterFromMonth = (month) => Math.ceil(month / 3);

export const invoiceIsInYear = (invoice, year) =>
  getDateParts(invoice.date)?.year === Number(year);

export const invoiceIsInQuarter = (invoice, year, quarter) => {
  const date = getDateParts(invoice.date);
  return Boolean(date && date.year === Number(year) &&
    getQuarterFromMonth(date.month) === Number(quarter));
};

const invoiceDetails = (invoice) => ({
  id: invoice.id,
  invoiceNumber: invoice.invoiceNumber || '',
  date: invoice.date || '',
  customerName: invoice.customerName || '',
  customerLocation: invoice.customerLocation || '',
  products: invoice.products || [],
});

export const normalizeStandardInvoice = (invoice) => {
  const totalDue = roundCurrency(invoice.totalPrice);
  const taxRate = toNumber(invoice.tax);
  // Historical standard invoice totals already include tax.
  const revenueBeforeTax = taxRate > 0
    ? roundCurrency(totalDue / (1 + taxRate / 100))
    : totalDue;

  return {
    ...invoiceDetails(invoice),
    jurisdiction: 'West Virginia',
    revenueBeforeTax,
    taxRate,
    taxAmount: roundCurrency(totalDue - revenueBeforeTax),
    totalDue,
  };
};

export const normalizeAlleghenyInvoice = (invoice) => {
  const details = invoiceDetails(invoice);
  const productTotal = (key) =>
    details.products.reduce((sum, product) => sum + toNumber(product[key]), 0);
  const packetSales = roundCurrency(invoice.subTotal ?? productTotal('productPrice'));
  const grossProfit = roundCurrency(invoice.totalGrossProfit ?? productTotal('grossProfit'));
  const gamingTax = roundCurrency(invoice.totalGamingTax ?? productTotal('gamingTax'));

  return {
    ...details,
    operatorType: invoice.operatorType || '',
    operatorLicenseNumber: invoice.operatorLicenseNumber || '',
    jurisdiction: invoice.reportingJurisdiction || 'Allegany County, Maryland',
    taxRate: toNumber(invoice.taxRate ?? invoice.gamingTaxRate ?? invoice.salesTax),
    packetSales,
    grossProfit,
    gamingTax,
    totalDue: roundCurrency(invoice.total ?? packetSales + gamingTax),
  };
};

const operatorTotals = () => ({ packetSales: 0, grossProfit: 0, gamingTax: 0, invoiceCount: 0 });

const addOperatorTotals = (summary, invoice) => {
  summary.packetSales += invoice.packetSales;
  summary.grossProfit += invoice.grossProfit;
  summary.gamingTax += invoice.gamingTax;
  summary.invoiceCount += 1;
};

const roundSummary = (summary) => Object.fromEntries(
  Object.entries(summary).map(([key, value]) => [
    key, typeof value === 'number' ? roundCurrency(value) : roundSummary(value),
  ]),
);

function buildReport({ invoices = [], alleghenyCountyInvoices = [] }, matches, period) {
  const standardTransactions = invoices.filter(matches).map(normalizeStandardInvoice);
  const alleghenyTransactions = alleghenyCountyInvoices.filter(matches).map(normalizeAlleghenyInvoice);

  const standard = { revenueBeforeTax: 0, tax: 0, totalDue: 0, invoiceCount: standardTransactions.length };
  standardTransactions.forEach((invoice) => {
    standard.revenueBeforeTax += invoice.revenueBeforeTax;
    standard.tax += invoice.taxAmount;
    standard.totalDue += invoice.totalDue;
  });

  const allegheny = {
    ...operatorTotals(),
    totalDue: 0,
    packetCount: 0,
    forProfit: operatorTotals(),
    qualifiedOrganization: operatorTotals(),
  };
  alleghenyTransactions.forEach((invoice) => {
    addOperatorTotals(allegheny, invoice);
    allegheny.totalDue += invoice.totalDue;
    allegheny.packetCount += invoice.products.length;
    if (invoice.operatorType === 'for-profit') addOperatorTotals(allegheny.forProfit, invoice);
    if (invoice.operatorType === 'qualified-organization') {
      addOperatorTotals(allegheny.qualifiedOrganization, invoice);
    }
  });

  return {
    period,
    standard: roundSummary(standard),
    allegheny: roundSummary(allegheny),
    combined: {
      invoiceCount: standard.invoiceCount + allegheny.invoiceCount,
      amountDue: roundCurrency(standard.totalDue + allegheny.totalDue),
    },
    transactions: { standard: standardTransactions, allegheny: alleghenyTransactions },
  };
}

export const getAnnualReport = (options) => {
  const { year } = options;
  return buildReport(options, (invoice) => invoiceIsInYear(invoice, year), {
    type: 'year', year: Number(year), label: String(year),
  });
};

export const getQuarterlyReport = (options) => {
  const { year, quarter } = options;
  return buildReport(options, (invoice) => invoiceIsInQuarter(invoice, year, quarter), {
    type: 'quarter', year: Number(year), quarter: Number(quarter), label: `Q${quarter} ${year}`,
  });
};

const isReportDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (value.startsWith('0000-')) return false;

  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

export const getDateRangeReport = (options) => {
  const { startDate, endDate = startDate } = options;
  if (!isReportDate(startDate) || !isReportDate(endDate) || startDate > endDate) {
    throw new RangeError('Choose valid dates with the end date on or after the start date.');
  }

  return buildReport(options, ({ date }) =>
    isReportDate(date) && date >= startDate && date <= endDate, {
    type: 'date-range',
    startDate,
    endDate,
    label: startDate === endDate ? startDate : `${startDate} – ${endDate}`,
  });
};

