import React, { useMemo, useState } from 'react';
import { useInvoices } from '../context/InvoicesContext';
import { Line } from 'react-chartjs-2';
import 'chart.js/auto';

import {
  getQuarterlyReport,
  getAnnualReport,
  getDateRangeReport,
} from '../services/RevenueReporting';

import './RevenuePage.css';

function downloadReport(report) {
  const rows = [
    ['Period', report.period.label],
    ['Metric', 'West Virginia', 'Allegany County'],
    ['Invoices', report.standard.invoiceCount, report.allegheny.invoiceCount],
    ['Revenue', report.standard.revenueBeforeTax, report.allegheny.packetSales],
    ['Tax', report.standard.tax, report.allegheny.gamingTax],
    ['Total Due', report.standard.totalDue, report.allegheny.totalDue],
    [],
    ['Jurisdiction', 'Invoice', 'Date', 'Customer', 'Location', 'Operator Type',
      'Operator License', 'Revenue', 'Gross Profit', 'Tax', 'Total Due'],
    ...[...report.transactions.standard, ...report.transactions.allegheny].map((invoice) => [
      invoice.jurisdiction, invoice.invoiceNumber, invoice.date, invoice.customerName,
      invoice.customerLocation, invoice.operatorType, invoice.operatorLicenseNumber,
      invoice.revenueBeforeTax ?? invoice.packetSales, invoice.grossProfit,
      invoice.taxAmount ?? invoice.gamingTax, invoice.totalDue,
    ]),
  ];
  const csv = rows.map((row) => row.map((value) => {
    const cell = String(value ?? '');
    const safe = typeof value === 'string' && /^[\s]*[=+@-]|^[\t\r\n]/.test(cell)
      ? "'" + cell
      : cell;
    return '"' + safe.replace(/"/g, '""') + '"';
  }).join(',')).join('\r\n');

  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'revenue-' + report.period.label.replace(/[^a-z0-9-]+/gi, '_') + '.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const RevenuePage = () => {
  const {
    invoices = [],
    alleghenyCountyInvoices = [],
  } = useInvoices();

  const currentYear = new Date().getFullYear();

  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedPeriod, setSelectedPeriod] = useState('year');

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [dateRange, setDateRange] = useState(null);
  const custom = selectedPeriod === 'date-range';

  function generateReport(event) {
    event.preventDefault();
    setDateRange({ startDate, endDate: endDate || startDate });
  }

  const formatCurrency = (value) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(Number(value) || 0);

  /*
   * -------------------------------------------------------
   * AVAILABLE YEARS
   * -------------------------------------------------------
   */

  const availableYears = useMemo(() => {
    const years = new Set([currentYear]);

    [...invoices, ...alleghenyCountyInvoices].forEach((invoice) => {
      if (!invoice.date) return;

      const year = Number(String(invoice.date).split('-')[0]);

      if (Number.isFinite(year)) {
        years.add(year);
      }
    });

    return [...years].sort((a, b) => b - a);
  }, [invoices, alleghenyCountyInvoices, currentYear]);

  /*
   * -------------------------------------------------------
   * SELECTED REPORT
   * -------------------------------------------------------
   */

  const report = useMemo(() => {
    if (custom) {
      return dateRange && getDateRangeReport({
        invoices, alleghenyCountyInvoices, ...dateRange,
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

  /*
   * -------------------------------------------------------
   * CHART DATA
   * -------------------------------------------------------
   */

  const chartData = useMemo(() => {
    if (!report) return null;

    const { period, transactions } = report;
    const firstMonth = custom
      ? period.startDate.slice(0, 7)
      : `${selectedYear}-${String(period.quarter ? period.quarter * 3 - 2 : 1).padStart(2, '0')}`;
    const lastMonth = custom
      ? period.endDate.slice(0, 7)
      : `${selectedYear}-${String(period.quarter ? period.quarter * 3 : 12).padStart(2, '0')}`;
    const buckets = new Map();
    let [year, month] = firstMonth.split('-').map(Number);

    for (let key = firstMonth; key <= lastMonth;) {
      buckets.set(key, { standard: 0, allegheny: 0 });
      month += 1;
      if (month === 13) {
        year += 1;
        month = 1;
      }
      key = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
      if (year > 9999) break;
    }

    transactions.standard.forEach(({ date, revenueBeforeTax }) => {
      const bucket = buckets.get(date.slice(0, 7));
      if (bucket) bucket.standard += revenueBeforeTax;
    });

    transactions.allegheny.forEach(({ date, packetSales }) => {
      const bucket = buckets.get(date.slice(0, 7));
      if (bucket) bucket.allegheny += packetSales;
    });

    const values = [...buckets.values()];
    const standardRevenue = values.map(({ standard }) => standard);
    const alleghenyRevenue = values.map(({ allegheny }) => allegheny);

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
  }, [report, custom, selectedYear]);

  /*
   * -------------------------------------------------------
   * DISPLAY VALUES
   * -------------------------------------------------------
   */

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
            Review revenue, gaming tax, and invoice activity
            for a year, quarter, or custom date range.
          </p>
        </div>
      </header>

      {/* REPORT CONTROLS */}

      <form className="report-controls" onSubmit={generateReport}>

        {!custom && <div className="control-group">
          <label htmlFor="report-year">
            Reporting Year
          </label>

          <select
            id="report-year"
            value={selectedYear}
            onChange={(event) =>
              setSelectedYear(Number(event.target.value))
            }
          >
            {availableYears.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </div>}

        <div className="control-group">
          <label htmlFor="report-period">
            Reporting Period
          </label>

          <select
            id="report-period"
            value={selectedPeriod}
            onChange={(event) =>
              setSelectedPeriod(event.target.value)
            }
          >
            <option value="date-range">Custom Date Range</option>
            <option value="year">Full Year</option>
            <option value="1">Q1 — Jan–Mar</option>
            <option value="2">Q2 — Apr–Jun</option>
            <option value="3">Q3 — Jul–Sep</option>
            <option value="4">Q4 — Oct–Dec</option>
          </select>
        </div>

        {custom && <>
          <div className="control-group">
            <label htmlFor="report-start">Start Date</label>
            <input id="report-start" type="date" required value={startDate}
              min="0001-01-01" max={endDate || '9999-12-31'}
              onChange={(event) => setStartDate(event.target.value)} />
          </div>
          <div className="control-group">
            <label htmlFor="report-end">End Date (optional)</label>
            <input id="report-end" type="date" value={endDate}
              min={startDate || '0001-01-01'} max="9999-12-31"
              onChange={(event) => setEndDate(event.target.value)} />
          </div>
          <button type="submit" className="export-button">Generate Report</button>
        </>}
        <div className="selected-period" role="status">
          <span>Current Report</span>
          <strong>{report?.period.label || "Choose a date"}</strong>
        </div>

      </form>

      {report && <>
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

        {/* WV */}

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
                {formatCurrency(report.standard.tax)}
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

        {/* ALLEGANY */}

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

      {/* ALLEGANY TAX BREAKDOWN */}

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

      {/* CHART */}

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
                    label: (context) =>
                      `${context.dataset.label}: ${formatCurrency(
                        context.raw
                      )}`,
                  },
                },
              },

              scales: {
                y: {
                  beginAtZero: true,

                  ticks: {
                    callback: (value) =>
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
            Generate a detailed spreadsheet containing the
            selected period's summary and transaction records.
          </p>
        </div>

        <button
          type="button"
          className="export-button"
          onClick={() => downloadReport(report)}
        >
          Download CSV
        </button>

      </section>
      </>}

    </main>
  );
};

export default RevenuePage;
