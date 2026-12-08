import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import logo from '../assets/images/logo.png';

const money = v =>
  Number(v || 0).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  });

export default async function generateTaxReportPDF(report) {
  const doc = new jsPDF({
    orientation: 'landscape',
  });

  const image = await new Promise(resolve => {
    const img = new Image();

    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);

    img.src = logo;
  });

  if (image) {
    try {
      doc.addImage(image, 'PNG', 14, 10, 40, 20);
    } catch (e) {
      console.warn('Logo unavailable', e);
    }
  }

  doc.setFontSize(20);

  doc.text(
    'Tax & Revenue Report',
    148.5,
    18,
    { align: 'center' }
  );

  doc.setFontSize(10);

  doc.text(
    report.period.label + ' | ' + report.jurisdiction,
    148.5,
    25,
    { align: 'center' }
  );

  doc.text(
    'K&M Sales | Invoice-based accounting report',
    283,
    12,
    { align: 'right' }
  );

  const table = (head, body, startY) =>
    doc.autoTable({
      startY,
      head: [head],
      body,

      margin: {
        top: 14,
        bottom: 18,
      },

      styles: {
        fontSize: 8,
        overflow: 'linebreak',
      },

      headStyles: {
        fillColor: [22, 28, 42],
      },

      alternateRowStyles: {
        fillColor: [247, 248, 250],
      },
    });

  const s = report.standard;
  const a = report.allegheny;
  const c = report.combined;

  /* =========================
     FINANCIAL SUMMARY
     ========================= */

  table(
    [
      'Jurisdiction',
      'Invoices',
      'Revenue before tax',
      'Invoiced tax',
      'Total due',
    ],
    [
      [
        'West Virginia',
        s.invoiceCount,
        money(s.revenueBeforeTax),
        money(s.tax),
        money(s.totalDue),
      ],
      [
        'Allegany County',
        a.invoiceCount,
        money(a.packetSales),
        money(a.gamingTax),
        money(a.totalDue),
      ],
      [
        'Combined',
        c.invoiceCount,
        money(c.revenue),
        money(c.tax),
        money(c.amountDue),
      ],
    ],
    36
  );

  /* =========================
     OPERATOR BREAKDOWN
     ========================= */

  table(
    [
      'Operator classification',
      'Invoices',
      'Packet sales',
      'Gaming gross profit',
      'Gaming tax',
    ],
    [
      [
        'For-profit',
        a.forProfit.invoiceCount,
        money(a.forProfit.packetSales),
        money(a.forProfit.grossProfit),
        money(a.forProfit.gamingTax),
      ],
      [
        'Qualified organization',
        a.qualifiedOrganization.invoiceCount,
        money(a.qualifiedOrganization.packetSales),
        money(a.qualifiedOrganization.grossProfit),
        money(a.qualifiedOrganization.gamingTax),
      ],
    ],
    doc.lastAutoTable.finalY + 8
  );

  /* =========================
     MONTHLY BREAKDOWN
     ========================= */

  table(
    [
      'Month',
      'Invoices',
      'Revenue',
      'WV tax',
      'Gaming tax',
      'Total due',
    ],
    report.monthly.map(m => [
      m.month,
      m.invoiceCount,
      money(m.revenue),
      money(m.standardTax),
      money(m.gamingTax),
      money(m.totalDue),
    ]),
    doc.lastAutoTable.finalY + 8
  );

  /* =========================
     ITEMIZED INVOICE LEDGER
     ========================= */

  doc.addPage();

  doc.setFontSize(14);

  doc.text(
    'Itemized invoice ledger',
    14,
    15
  );

  table(
    [
      'Date',
      'Invoice / ID',
      'Jurisdiction',
      'Customer / location',
      'Operator / license',
      'Revenue',
      'Gross profit',
      'Tax rate',
      'Tax',
      'Total due',
      'Discount / notes',
    ],

    report.ledger.map(i => [
      i.date,

      i.invoiceNumber,

      i.jurisdiction,

      [
        i.customerName,
        i.customerLocation,
      ]
        .filter(Boolean)
        .join('\n'),

      [
        i.operatorType,
        i.operatorLicenseNumber,
      ]
        .filter(Boolean)
        .join('\n'),

      money(i.revenue),

      i.grossProfit == null
        ? '—'
        : money(i.grossProfit),

      `${i.taxRate}%`,

      money(i.tax),

      money(i.totalDue),

      [
        i.discountValue
          ? `Historical discount: ${
              i.discountType === 'percent'
                ? i.discountValue + '%'
                : money(i.discountValue)
            }`
          : '',

        i.notes,
      ]
        .filter(Boolean)
        .join('\n'),
    ]),

    22
  );

  /* =========================
     PAGE NUMBERS AND FOOTER
     ========================= */

  const pages = doc.getNumberOfPages();

  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);

    doc.setFontSize(8);
    doc.setTextColor(90);

    doc.text(
      'Invoiced tax, not verified payments. Standard tax inferred from saved totals.',
      14,
      202
    );

    doc.text(
      `${p} / ${pages}`,
      283,
      202,
      { align: 'right' }
    );
  }

  /* =========================
     SAVE REPORT
     ========================= */

  doc.save(
    `tax-report-${report.period.label.replace(
      /[^a-z0-9-]+/gi,
      '_'
    )}-${report.jurisdiction}.pdf`
  );
}