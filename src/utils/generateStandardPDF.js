import { jsPDF } from 'jspdf';
import 'jspdf-autotable';
import logo from '../assets/images/logo.png';

/* =========================
   INVOICE NUMBER
   ========================= */

const generateInvoiceNumber = () => {
  const minimum = 10000;
  const range = 90000;

  if (window.crypto?.getRandomValues) {
    const randomValues = new Uint32Array(1);
    window.crypto.getRandomValues(randomValues);

    return minimum + (randomValues[0] % range);
  }

  return Math.floor(minimum + Math.random() * range);
};

/* =========================
   FORMATTING HELPERS
   ========================= */

const formatCurrency = (value) => {
  const numericValue = Number(value);

  if (!Number.isFinite(numericValue)) {
    return 'N/A';
  }

  return `$${numericValue.toFixed(2)}`;
};

const sanitizeFileName = (value) => {
  return String(value || 'customer')
    .trim()
    .replace(/[^a-z0-9-_]+/gi, '_')
    .replace(/^_+|_+$/g, '');
};

/* =========================
   PAGE SPACE MANAGEMENT
   ========================= */

const ensurePageSpace = (
  doc,
  currentY,
  requiredHeight
) => {
  const pageHeight =
    doc.internal.pageSize.getHeight();

  const bottomMargin = 15;

  if (
    currentY + requiredHeight >
    pageHeight - bottomMargin
  ) {
    doc.addPage();

    return 15;
  }

  return currentY;
};

/* =========================
   OPTIONAL INVOICE NOTES
   ========================= */

const renderInvoiceNotes = (
  doc,
  invoice,
  startY
) => {
  const notes =
    typeof invoice.notes === 'string'
      ? invoice.notes.trim()
      : '';

  // Do not display an empty notes section.
  if (!notes) {
    return startY;
  }

  const pageWidth =
    doc.internal.pageSize.getWidth();

  const margin = 14;
  const padding = 5;
  const boxWidth = pageWidth - margin * 2;
  const textWidth = boxWidth - padding * 2;

  const lineHeight = 4.8;
  const headingHeight = 8;
  const bottomMargin = 15;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);

  // Preserve manually entered line breaks.
  const wrappedLines = notes
    .split(/\r?\n/)
    .flatMap((paragraph) =>
      paragraph.length > 0
        ? doc.splitTextToSize(
            paragraph,
            textWidth
          )
        : ['']
    );

  let currentY = startY;
  let lineIndex = 0;
  let isContinuation = false;

  while (lineIndex < wrappedLines.length) {
    currentY = ensurePageSpace(
      doc,
      currentY,
      padding * 2 + headingHeight + lineHeight
    );

    const pageHeight =
      doc.internal.pageSize.getHeight();

    const availableHeight =
      pageHeight - bottomMargin - currentY;

    const availableLines = Math.max(
      1,
      Math.floor(
        (
          availableHeight -
          padding * 2 -
          headingHeight
        ) / lineHeight
      )
    );

    const pageLines = wrappedLines.slice(
      lineIndex,
      lineIndex + availableLines
    );

    const boxHeight =
      padding * 2 +
      headingHeight +
      pageLines.length * lineHeight;

    // Muted background and subtle border.
    doc.setFillColor(247, 248, 250);
    doc.setDrawColor(223, 227, 232);
    doc.setLineWidth(0.2);

    doc.roundedRect(
      margin,
      currentY,
      boxWidth,
      boxHeight,
      2,
      2,
      'FD'
    );

    // Gold accent on the left.
    doc.setFillColor(216, 169, 40);

    doc.rect(
      margin,
      currentY + 2,
      1.2,
      boxHeight - 4,
      'F'
    );

    // Notes heading.
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(75, 57, 10);

    doc.text(
      isContinuation
        ? 'Invoice Notes (Continued)'
        : 'Invoice Notes',
      margin + padding,
      currentY + padding + 3
    );

    // Notes body.
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(55, 65, 81);

    /*
     * Use a regular for loop instead of forEach
     * to avoid the ESLint no-loop-func warning.
     */

    for (
      let index = 0;
      index < pageLines.length;
      index++
    ) {
      doc.text(
        pageLines[index],
        margin + padding,
        currentY +
          padding +
          headingHeight +
          3 +
          index * lineHeight
      );
    }

    lineIndex += pageLines.length;
    currentY += boxHeight;

    if (lineIndex < wrappedLines.length) {
      doc.addPage();

      currentY = 15;
      isContinuation = true;
    }
  }

  return currentY;
};

/* =========================
   CREATE INVOICE PDF
   ========================= */

const createInvoicePDF = (
  doc,
  invoice,
  invoiceNumber,
  logoBase64 = null
) => {
  const pageWidth =
    doc.internal.pageSize.getWidth();

  const centerX = pageWidth / 2;

  /* =========================
     COMPANY LOGO
     ========================= */

  if (logoBase64) {
    doc.addImage(
      logoBase64,
      'PNG',
      10,
      10,
      40,
      20
    );
  }

  /* =========================
     BUSINESS INFORMATION
     ========================= */

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(45, 45, 45);

  doc.text(
    '365 Sunset Place',
    pageWidth - 10,
    10,
    {
      align: 'right',
    }
  );

  doc.text(
    'Keyser, WV 26726',
    pageWidth - 10,
    15,
    {
      align: 'right',
    }
  );

  doc.text(
    '(304) 788-5310',
    pageWidth - 10,
    20,
    {
      align: 'right',
    }
  );

  /* =========================
     INVOICE HEADING
     ========================= */

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(20, 20, 20);

  doc.text('Invoice', centerX, 25, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(90, 90, 90);

  doc.text(
    `Invoice #${invoiceNumber}`,
    centerX,
    31,
    {
      align: 'center',
    }
  );

  /* =========================
     CUSTOMER INFORMATION
     ========================= */

  doc.setFontSize(11);
  doc.setTextColor(30, 30, 30);

  doc.text(
    `Customer Name: ${
      invoice.customerName || 'N/A'
    }`,
    10,
    43
  );

  doc.text(
    `Date: ${invoice.date || 'N/A'}`,
    10,
    52
  );

  doc.text(
    `Customer Location: ${
      invoice.customerLocation || 'N/A'
    }`,
    10,
    61
  );

  /* =========================
     PRODUCT TABLE
     ========================= */

  const columns = [
    'Product',
    'Quantity',
    'Serial Numbers',
    'Unit Price',
  ];

  const products = Array.isArray(
    invoice.products
  )
    ? invoice.products
    : [];

  const rows = products.map((product) => [
    product.name || 'N/A',

    product.quantity ?? 0,

    Array.isArray(product.serialNumbers) &&
    product.serialNumbers.length > 0
      ? product.serialNumbers.join('\n')
      : 'N/A',

    formatCurrency(product.unitPrice),
  ]);

  /* =========================
     TAX
     ========================= */

  rows.push([
    {
      content: 'Tax',
      colSpan: 3,
      styles: {
        halign: 'right',
        fontStyle: 'bold',
      },
    },

    `${Number(invoice.tax) || 0}%`,
  ]);

  /* =========================
     HISTORICAL DISCOUNTS
     ========================= */

  const historicalDiscount =
    Number(invoice.discountValue) || 0;

  // New invoices do not display a discount row.
  // Older invoices retain their original discount
  // information when a discount was applied.

  if (historicalDiscount !== 0) {
    rows.push([
      {
        content: 'Discount',
        colSpan: 3,
        styles: {
          halign: 'right',
          fontStyle: 'bold',
        },
      },

      invoice.discountType === 'percent'
        ? `${historicalDiscount}%`
        : formatCurrency(historicalDiscount),
    ]);
  }

  /* =========================
     TOTAL PRICE
     ========================= */

  rows.push([
    {
      content: 'Total Price',
      colSpan: 3,
      styles: {
        halign: 'right',
        fontStyle: 'bold',
      },
    },

    {
      content: formatCurrency(
        invoice.totalPrice
      ),
      styles: {
        fontStyle: 'bold',
      },
    },
  ]);

  /* =========================
     RENDER TABLE
     ========================= */

  doc.autoTable({
    startY: 70,

    head: [columns],
    body: rows,

    theme: 'grid',

    margin: {
      top: 15,
      right: 14,
      bottom: 15,
      left: 14,
    },

    styles: {
      fontSize: 9,
      cellPadding: 3,
      textColor: [42, 48, 59],
      lineColor: [223, 227, 232],
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },

    headStyles: {
      fillColor: [22, 28, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },

    alternateRowStyles: {
      fillColor: [247, 248, 250],
    },

    columnStyles: {
      0: {
        cellWidth: 47,
      },

      1: {
        cellWidth: 24,
        halign: 'center',
      },

      2: {
        cellWidth: 76,
      },

      3: {
        cellWidth: 35,
        halign: 'right',
      },
    },

    didParseCell: (data) => {
      const isTotalRow =
        data.section === 'body' &&
        data.row.index === rows.length - 1;

      if (isTotalRow) {
        data.cell.styles.fillColor = [
          250, 245, 229,
        ];

        data.cell.styles.textColor = [
          75, 57, 10,
        ];
      }
    },
  });

  /* =========================
     INVOICE NOTES
     ========================= */

  const finalTableY =
    doc.lastAutoTable?.finalY ||
    doc.autoTable?.previous?.finalY ||
    70;

  let currentY = finalTableY + 10;

  currentY = renderInvoiceNotes(
    doc,
    invoice,
    currentY
  );

  /* =========================
     INVOICE FOOTER
     ========================= */

  const footerY = ensurePageSpace(
    doc,
    currentY + 12,
    12
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 90, 90);

  doc.text(
    'All claims and returned goods must be accompanied by this bill.',
    centerX,
    footerY,
    {
      align: 'center',
    }
  );

  doc.setFontSize(10);
  doc.setTextColor(30, 30, 30);

  doc.text(
    'Thank you',
    centerX,
    footerY + 8,
    {
      align: 'center',
    }
  );

  /* =========================
     SAVE PDF
     ========================= */

  const safeCustomerName =
    sanitizeFileName(invoice.customerName);

  const safeDate = sanitizeFileName(
    invoice.date || 'undated'
  );

  doc.save(
    `invoice_${invoiceNumber}_${safeCustomerName}_${safeDate}.pdf`
  );

  return invoiceNumber;
};

/* =========================
   GENERATE STANDARD PDF
   ========================= */

const generateStandardPDF = (invoice) => {
  if (!invoice) {
    console.error(
      'A valid invoice is required to generate a PDF.'
    );

    return;
  }

  const invoiceNumber =
    generateInvoiceNumber();

  const image = new Image();

  image.onload = () => {
    let logoBase64 = null;

    try {
      const canvas =
        document.createElement('canvas');

      const context =
        canvas.getContext('2d');

      if (context) {
        canvas.width =
          image.naturalWidth || image.width;

        canvas.height =
          image.naturalHeight || image.height;

        context.drawImage(image, 0, 0);

        logoBase64 =
          canvas.toDataURL('image/png');
      }
    } catch (error) {
      console.error(
        'Unable to prepare the invoice logo:',
        error
      );
    }

    createInvoicePDF(
      new jsPDF(),
      invoice,
      invoiceNumber,
      logoBase64
    );
  };

  image.onerror = () => {
    console.error(
      'The invoice logo could not be loaded. Generating the PDF without it.'
    );

    createInvoicePDF(
      new jsPDF(),
      invoice,
      invoiceNumber
    );
  };

  image.src = logo;
};

export default generateStandardPDF;