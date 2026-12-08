import React, { useMemo, useState } from 'react';
import { useInvoices } from '../context/InvoicesContext';
import { Line } from 'react-chartjs-2';
import 'chart.js/auto';

import {
  getQuarterlyReport,
  getAnnualReport,
  getDateRangeReport,
} from '../services/RevenueReporting';

import generateTaxReportPDF from '../utils/generateTaxReportPDF';

import './RevenuePage.css';

/* =========================
   CSV EXPORT
   ========================= */

function downloadReport(report) {
  const rows = [
    [
      'Period',
      report.period.label,
      'Jurisdiction',
      report.jurisdiction,
    ],
    [
      'Metric',
      'West Virginia',
      'Allegany County',
      'Combined',
    ],
    [
      'Invoices',
      report.standard.invoiceCount,
      report.allegheny.invoiceCount,
      report.combined.invoiceCount,
    ],
    [
      'Revenue',
      report.standard.revenueBeforeTax,
      report.allegheny.packetSales,
      report.combined.revenue,
    ],
    [
      'Invoiced tax',
      report.standard.tax,
      report.allegheny.gamingTax,
      report.combined.tax,
    ],
    [
      'Total due',
      report.standard.totalDue,
      report.allegheny.totalDue,
      report.combined.amountDue,
    ],
    [
      'Month',
      'Invoices',
      'Revenue',
      'WV tax',
      'Gaming tax',
      'Total due',
    ],

    ...report.monthly.map(m => [
      m.month,
      m.invoiceCount,
      m.revenue,
      m.standardTax,
      m.gamingTax,
      m.totalDue,
    ]),

    [],

    [
      'Date',
      'Invoice',
      'Jurisdiction',
      'Customer',
      'Location',
      'Operator',
      'License',
      'Revenue',
      'Gross profit',
      'Tax rate (%)',
      'Invoiced tax',
      'Total due',
      'Discount type',
      'Discount value',
      'Notes',
    ],

    ...report.ledger.map(i => [
      i.date,
      i.invoiceNumber,
      i.jurisdiction,
      i.customerName,
      i.customerLocation,
      i.operatorType,
      i.operatorLicenseNumber,
      i.revenue,
      i.grossProfit,
      i.taxRate,
      i.tax,
      i.totalDue,
      i.discountType,
      i.discountValue,
      i.notes,
    ]),
  ];

  const csv = rows
    .map(row =>
      row
        .map(value => {
          const cell = String(value ?? '');

          const safe =
            typeof value === 'string' &&
            /^[\s]*[=+@-]|^[\t\r\n]/.test(cell)
              ? "'" + cell
              : cell;

          return '"' +
            safe.replace(/"/g, '""') +
            '"';
        })
        .join(',')
    )
    .join('\r\n');

  const url = URL.createObjectURL(
    new Blob(['\uFEFF', csv], {
      type: 'text/csv;charset=utf-8',
    })
  );

  const link = document.createElement('a');

  link.href = url;

  link.download =
    'tax-report-' +
    report.jurisdiction +
    '-' +
    report.period.label.replace(
      /[^a-z0-9-]+/gi,
      '_'
    ) +
    '.csv';

  document.body.appendChild(link);

  link.click();
  link.remove();

  setTimeout(
    () => URL.revokeObjectURL(url),
    1000
  );
}

/* =========================
   REVENUE PAGE
   ========================= */

const RevenuePage = () => {
  const {
    invoices = [],
    alleghenyCountyInvoices = [],
  } = useInvoices();

  const currentYear = new Date().getFullYear();

  const [selectedYear, setSelectedYear] =
    useState(currentYear);

  const [selectedPeriod, setSelectedPeriod] =
    useState('year');

  const [startDate, setStartDate] =
    useState('');

  const [endDate, setEndDate] =
    useState('');

  const [dateRange, setDateRange] =
    useState(null);

  const custom =
    selectedPeriod === 'date-range';

  /* =========================
     EXPORT MODAL STATE
     ========================= */

  const [exportOpen, setExportOpen] =
    useState(false);

  const [exportPeriod, setExportPeriod] =
    useState('year');

  const [exportYear, setExportYear] =
    useState(currentYear);

  const [exportStart, setExportStart] =
    useState('');

  const [exportEnd, setExportEnd] =
    useState('');

  const [jurisdiction, setJurisdiction] =
    useState('all');

  const [exportFormat, setExportFormat] =
    useState('pdf');

  const [exportBusy, setExportBusy] =
    useState(false);

  const [exportError, setExportError] =
    useState('');

  /* =========================
     OPEN EXPORT MODAL
     ========================= */

  const openExport = () => {
    setExportPeriod(selectedPeriod);
    setExportYear(selectedYear);

    setExportStart(
      dateRange?.startDate || ''
    );

    setExportEnd(
      dateRange?.endDate || ''
    );

    setExportError('');
    setExportOpen(true);
  };

  /* =========================
     GENERATE TAX REPORT
     ========================= */

  const exportTaxReport = async e => {
    e.preventDefault();

    if (exportBusy) return;

    setExportBusy(true);
    setExportError('');

    try {
      const options = {
        invoices,
        alleghenyCountyInvoices,
        jurisdiction,
        year: exportYear,
      };

      const result =
        exportPeriod === 'date-range'
          ? getDateRangeReport({
              ...options,
              startDate: exportStart,
              endDate: exportEnd || exportStart,
            })
          : exportPeriod === 'year'
            ? getAnnualReport(options)
            : getQuarterlyReport({
                ...options,
                quarter: Number(exportPeriod),
              });

      if (exportFormat !== 'csv') {
        await generateTaxReportPDF(result);
      }

      if (exportFormat !== 'pdf') {
        downloadReport(result);
      }

      setExportOpen(false);
    } catch (error) {
      setExportError(
        error.message ||
        'Unable to generate report.'
      );
    } finally {
      setExportBusy(false);
    }
  };

  function generateReport(event) {
    event.preventDefault();

    setDateRange({
      startDate,
      endDate: endDate || startDate,
    });
  }

  const formatCurrency = value =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(Number(value) || 0);

  /* =========================
     AVAILABLE YEARS
     ========================= */

  const availableYears = useMemo(() => {
    const years = new Set([currentYear]);

    [
      ...invoices,
      ...alleghenyCountyInvoices,
    ].forEach(invoice => {
      if (!invoice.date) return;

      const year = Number(
        String(invoice.date).split('-')[0]
      );

      if (Number.isFinite(year)) {
        years.add(year);
      }
    });

    return [...years].sort(
      (a, b) => b - a
    );
  }, [
    invoices,
    alleghenyCountyInvoices,
    currentYear,
  ]);

  /* =========================
     SELECTED REPORT
     ========================= */

  const report = useMemo(() => {
    if (custom) {
      return dateRange &&
        getDateRangeReport({
          invoices,
          alleghenyCountyInvoices,
          ...dateRange,
        });
    }

    if (selectedPeriod === 'year') {
      return getAnnualReport({
        invoices,
        alleghenyCountyInvoices,
        year: selectedYear,
      });
    }

    return getQuarterlyReport({
      invoices,
      alleghenyCountyInvoices,
      year: selectedYear,
      quarter: Number(selectedPeriod),
    });
  }, [
    invoices,
    alleghenyCountyInvoices,
    selectedYear,
    selectedPeriod,
    custom,
    dateRange,
  ]);

  /* =========================
     CHART DATA
     ========================= */

  const chartData = useMemo(() => {
    if (!report) return null;

    const { period, transactions } = report;

    const firstMonth = custom
      ? period.startDate.slice(0, 7)
      : `${selectedYear}-${String(
          period.quarter
            ? period.quarter * 3 - 2
            : 1
        ).padStart(2, '0')}`;

    const lastMonth = custom
      ? period.endDate.slice(0, 7)
      : `${selectedYear}-${String(
          period.quarter
            ? period.quarter * 3
            : 12
        ).padStart(2, '0')}`;

    const buckets = new Map();

    let [year, month] =
      firstMonth.split('-').map(Number);

    for (
      let key = firstMonth;
      key <= lastMonth;
    ) {
      buckets.set(key, {
        standard: 0,
        allegheny: 0,
      });

      month += 1;

      if (month === 13) {
        year += 1;
        month = 1;
      }

      key =
        `${String(year).padStart(4, '0')}-` +
        `${String(month).padStart(2, '0')}`;

      if (year > 9999) break;
    }

    transactions.standard.forEach(
      ({ date, revenueBeforeTax }) => {
        const bucket = buckets.get(
          date.slice(0, 7)
        );

        if (bucket) {
          bucket.standard += revenueBeforeTax;
        }
      }
    );

    transactions.allegheny.forEach(
      ({ date, packetSales }) => {
        const bucket = buckets.get(
          date.slice(0, 7)
        );

        if (bucket) {
          bucket.allegheny += packetSales;
        }
      }
    );

    const values = [...buckets.values()];

    const standardRevenue = values.map(
      ({ standard }) => standard
    );

    const alleghenyRevenue = values.map(
      ({ allegheny }) => allegheny
    );

    return {
      labels: [...buckets.keys()],

      datasets: [
        {
          label: 'WV Revenue',
          data: standardRevenue,
          borderColor: 'rgba(54, 162, 235, 1)',
          backgroundColor: 'rgba(54, 162, 235, 0.15)',
          tension: 0.25,
          fill: false,
        },
        {
          label: 'Allegany County Revenue',
          data: alleghenyRevenue,
          borderColor: 'rgba(255, 159, 64, 1)',
          backgroundColor: 'rgba(255, 159, 64, 0.15)',
          tension: 0.25,
          fill: false,
        },
      ],
    };
  }, [
    report,
    custom,
    selectedYear,
  ]);

  /* =========================
     DISPLAY VALUES
     ========================= */

  const totalBaseRevenue =
    (report?.standard.revenueBeforeTax ?? 0) +
    (report?.allegheny.packetSales ?? 0);

  const totalTaxes =
    (report?.standard.tax ?? 0) +
    (report?.allegheny.gamingTax ?? 0);

  const totalAmountDue =
    (report?.standard.totalDue ?? 0) +
    (report?.allegheny.totalDue ?? 0);

  return (
    <main className="revenue-page">

      {/* HEADER */}

      <header className="revenue-header">
        <div>
          <p className="revenue-eyebrow">
            K&M Sales
          </p>

          <h1>Revenue & Tax Reporting</h1>

          <p className="revenue-description">
            Review revenue, gaming tax, and invoice
            activity for a year, quarter, or custom
            date range.
          </p>
        </div>
      </header>

      {/* REPORT CONTROLS */}

      <form
        className="report-controls"
        onSubmit={generateReport}
      >
        {!custom && (
          <div className="control-group">
            <label htmlFor="report-year">
              Reporting Year
            </label>

            <select
              id="report-year"
              value={selectedYear}
              onChange={event =>
                setSelectedYear(
                  Number(event.target.value)
                )
              }
            >
              {availableYears.map(year => (
                <option
                  key={year}
                  value={year}
                >
                  {year}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="control-group">
          <label htmlFor="report-period">
            Reporting Period
          </label>

          <select
            id="report-period"
            value={selectedPeriod}
            onChange={event =>
              setSelectedPeriod(
                event.target.value
              )
            }
          >
            <option value="date-range">
              Custom Date Range
            </option>

            <option value="year">
              Full Year
            </option>

            <option value="1">
              Q1 — Jan–Mar
            </option>

            <option value="2">
              Q2 — Apr–Jun
            </option>

            <option value="3">
              Q3 — Jul–Sep
            </option>

            <option value="4">
              Q4 — Oct–Dec
            </option>
          </select>
        </div>

        {custom && (
          <>
            <div className="control-group">
              <label htmlFor="report-start">
                Start Date
              </label>

              <input
                id="report-start"
                type="date"
                required
                value={startDate}
                min="0001-01-01"
                max={endDate || '9999-12-31'}
                onChange={event =>
                  setStartDate(
                    event.target.value
                  )
                }
              />
            </div>

            <div className="control-group">
              <label htmlFor="report-end">
                End Date (optional)
              </label>

              <input
                id="report-end"
                type="date"
                value={endDate}
                min={startDate || '0001-01-01'}
                max="9999-12-31"
                onChange={event =>
                  setEndDate(
                    event.target.value
                  )
                }
              />
            </div>

            <button
              type="submit"
              className="export-button"
            >
              Generate Report
            </button>
          </>
        )}

        <div
          className="selected-period"
          role="status"
        >
          <span>Current Report</span>

          <strong>
            {report?.period.label ||
              'Choose a date'}
          </strong>
        </div>
      </form>

      {report && (
        <>
          {/* TOP SUMMARY */}

          <section className="summary-grid">

            <article className="summary-card">
              <span>Total Revenue</span>

              <strong>
                {formatCurrency(totalBaseRevenue)}
              </strong>

              <small>
                Before applicable taxes
              </small>
            </article>

            <article className="summary-card">
              <span>Total Tax</span>

              <strong>
                {formatCurrency(totalTaxes)}
              </strong>

              <small>
                WV tax + Allegany gaming tax
              </small>
            </article>

            <article className="summary-card">
              <span>Total Amount Due</span>

              <strong>
                {formatCurrency(totalAmountDue)}
              </strong>

              <small>
                Revenue plus applicable tax
              </small>
            </article>

            <article className="summary-card">
              <span>Invoices</span>

              <strong>
                {report.combined.invoiceCount}
              </strong>

              <small>
                All jurisdictions
              </small>
            </article>

          </section>

          {/* JURISDICTION REPORTS */}

          <section className="jurisdiction-grid">

            {/* WEST VIRGINIA */}

            <article className="report-card">

              <div className="report-card-header">
                <div>
                  <span className="jurisdiction-label">
                    West Virginia
                  </span>

                  <h2>Standard Revenue</h2>
                </div>

                <span className="invoice-count">
                  {report.standard.invoiceCount} invoices
                </span>
              </div>

              <dl className="report-values">
                <div>
                  <dt>Revenue Before Tax</dt>

                  <dd>
                    {formatCurrency(
                      report.standard.revenueBeforeTax
                    )}
                  </dd>
                </div>

                <div>
                  <dt>Tax</dt>

                  <dd>
                    {formatCurrency(
                      report.standard.tax
                    )}
                  </dd>
                </div>

                <div className="report-total">
                  <dt>Total Amount Due</dt>

                  <dd>
                    {formatCurrency(
                      report.standard.totalDue
                    )}
                  </dd>
                </div>
              </dl>

            </article>

            {/* ALLEGANY COUNTY */}

            <article className="report-card">

              <div className="report-card-header">
                <div>
                  <span className="jurisdiction-label">
                    Allegany County, Maryland
                  </span>

                  <h2>Paper Gaming</h2>
                </div>

                <span className="invoice-count">
                  {report.allegheny.invoiceCount} invoices
                </span>
              </div>

              <dl className="report-values">

                <div>
                  <dt>Packet Sales</dt>

                  <dd>
                    {formatCurrency(
                      report.allegheny.packetSales
                    )}
                  </dd>
                </div>

                <div>
                  <dt>Total Gross Profit</dt>

                  <dd>
                    {formatCurrency(
                      report.allegheny.grossProfit
                    )}
                  </dd>
                </div>

                <div>
                  <dt>Gaming Tax</dt>

                  <dd>
                    {formatCurrency(
                      report.allegheny.gamingTax
                    )}
                  </dd>
                </div>

                <div>
                  <dt>Packets</dt>

                  <dd>
                    {report.allegheny.packetCount}
                  </dd>
                </div>

                <div className="report-total">
                  <dt>Total Amount Due</dt>

                  <dd>
                    {formatCurrency(
                      report.allegheny.totalDue
                    )}
                  </dd>
                </div>

              </dl>

            </article>

          </section>

          {/* OPERATOR TAX BREAKDOWN */}

          <section className="breakdown-section">

            <div className="section-title">
              <div>
                <span className="jurisdiction-label">
                  Allegany County
                </span>

                <h2>Operator Tax Breakdown</h2>
              </div>
            </div>

            <div className="breakdown-grid">

              <article className="breakdown-card">

                <h3>For-Profit Operators</h3>

                <dl>

                  <div>
                    <dt>Invoices</dt>

                    <dd>
                      {
                        report.allegheny.forProfit
                          .invoiceCount
                      }
                    </dd>
                  </div>

                  <div>
                    <dt>Packet Sales</dt>

                    <dd>
                      {formatCurrency(
                        report.allegheny.forProfit
                          .packetSales
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt>Gross Profit</dt>

                    <dd>
                      {formatCurrency(
                        report.allegheny.forProfit
                          .grossProfit
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt>Gaming Tax</dt>

                    <dd>
                      {formatCurrency(
                        report.allegheny.forProfit
                          .gamingTax
                      )}
                    </dd>
                  </div>

                </dl>

              </article>

              <article className="breakdown-card">

                <h3>Qualified Organizations</h3>

                <dl>

                  <div>
                    <dt>Invoices</dt>

                    <dd>
                      {
                        report.allegheny
                          .qualifiedOrganization
                          .invoiceCount
                      }
                    </dd>
                  </div>

                  <div>
                    <dt>Packet Sales</dt>

                    <dd>
                      {formatCurrency(
                        report.allegheny
                          .qualifiedOrganization
                          .packetSales
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt>Gross Profit</dt>

                    <dd>
                      {formatCurrency(
                        report.allegheny
                          .qualifiedOrganization
                          .grossProfit
                      )}
                    </dd>
                  </div>

                  <div>
                    <dt>Gaming Tax</dt>

                    <dd>
                      {formatCurrency(
                        report.allegheny
                          .qualifiedOrganization
                          .gamingTax
                      )}
                    </dd>
                  </div>

                </dl>

              </article>

            </div>

          </section>

          {/* REVENUE CHART */}

          <section className="chart-section">

            <div className="section-title">
              <div>
                <span className="jurisdiction-label">
                  {report.period.label}
                </span>

                <h2>Revenue Trend</h2>
              </div>
            </div>

            <div className="chart-container">
              <Line
                data={chartData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,

                  interaction: {
                    mode: 'index',
                    intersect: false,
                  },

                  plugins: {
                    legend: {
                      position: 'bottom',
                    },

                    tooltip: {
                      callbacks: {
                        label: context =>
                          `${context.dataset.label}: ${
                            formatCurrency(context.raw)
                          }`,
                      },
                    },
                  },

                  scales: {
                    y: {
                      beginAtZero: true,

                      ticks: {
                        callback: value =>
                          `$${Number(value).toLocaleString()}`,
                      },
                    },
                  },
                }}
              />
            </div>

          </section>

          {/* REPORT ACTIONS */}

          <section className="report-actions">

            <div>
              <h2>Accountant Report</h2>

              <p>
                Generate a detailed tax report
                containing the selected period's
                summary and transaction records.
              </p>
            </div>

            <button
              type="button"
              className="export-button"
              onClick={openExport}
            >
              Generate Tax Report
            </button>

          </section>
        </>
      )}

      {/* TAX REPORT MODAL */}

      {exportOpen && (
        <div
          className="tax-report-overlay"
          onKeyDown={e => {
            if (
              e.key === 'Escape' &&
              !exportBusy
            ) {
              setExportOpen(false);
            }
          }}
        >
          <form
            className="tax-report-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tax-report-title"
            onSubmit={exportTaxReport}
          >
            <h2 id="tax-report-title">
              Generate Tax Report
            </h2>

            <p>
              Choose the reporting period,
              jurisdiction and export format.
              Tax figures are invoiced, not
              verified payments.
            </p>

            <fieldset disabled={exportBusy}>

              <label>
                Reporting period

                <select
                  autoFocus
                  value={exportPeriod}
                  onChange={e =>
                    setExportPeriod(
                      e.target.value
                    )
                  }
                >
                  <option value="year">
                    Full year
                  </option>

                  {[1, 2, 3, 4].map(q => (
                    <option
                      key={q}
                      value={q}
                    >
                      Q{q}
                    </option>
                  ))}

                  <option value="date-range">
                    Custom date range
                  </option>
                </select>
              </label>

              {exportPeriod === 'date-range' ? (
                <>
                  <label>
                    Start date

                    <input
                      type="date"
                      required
                      value={exportStart}
                      onChange={e =>
                        setExportStart(
                          e.target.value
                        )
                      }
                    />
                  </label>

                  <label>
                    End date

                    <input
                      type="date"
                      min={exportStart}
                      value={exportEnd}
                      onChange={e =>
                        setExportEnd(
                          e.target.value
                        )
                      }
                    />
                  </label>
                </>
              ) : (
                <label>
                  Year

                  <select
                    value={exportYear}
                    onChange={e =>
                      setExportYear(
                        Number(e.target.value)
                      )
                    }
                  >
                    {availableYears.map(y => (
                      <option key={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label>
                Jurisdiction

                <select
                  value={jurisdiction}
                  onChange={e =>
                    setJurisdiction(
                      e.target.value
                    )
                  }
                >
                  <option value="all">
                    All jurisdictions
                  </option>

                  <option value="standard">
                    West Virginia
                  </option>

                  <option value="allegheny">
                    Allegany County, Maryland
                  </option>
                </select>
              </label>

              <label>
                Format

                <select
                  value={exportFormat}
                  onChange={e =>
                    setExportFormat(
                      e.target.value
                    )
                  }
                >
                  <option value="pdf">
                    PDF
                  </option>

                  <option value="csv">
                    CSV
                  </option>

                  <option value="both">
                    PDF and CSV
                  </option>
                </select>
              </label>

            </fieldset>

            {exportError && (
              <p role="alert">
                {exportError}
              </p>
            )}

            <div className="tax-report-buttons">

              <button
                type="button"
                disabled={exportBusy}
                onClick={() =>
                  setExportOpen(false)
                }
              >
                Cancel
              </button>

              <button
                className="export-button"
                type="submit"
                disabled={exportBusy}
              >
                {exportBusy
                  ? 'Generating…'
                  : 'Generate Tax Report'}
              </button>

            </div>
          </form>
        </div>
      )}

    </main>
  );
};

export default RevenuePage;