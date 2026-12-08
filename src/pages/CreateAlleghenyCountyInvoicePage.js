import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { serverTimestamp } from 'firebase/firestore';
import { useInvoices } from '../context/InvoicesContext';
import './CreateAlleghenyCountyInvoicePage.css';

/* =========================
   OPERATOR CLASSIFICATIONS
   ========================= */

const OPERATOR_TYPES = {
  FOR_PROFIT: 'for-profit',
  QUALIFIED_ORGANIZATION: 'qualified-organization',
};

const TAX_RATES = {
  [OPERATOR_TYPES.FOR_PROFIT]: 40,
  [OPERATOR_TYPES.QUALIFIED_ORGANIZATION]: 10,
};

/* =========================
   INVOICE NUMBER GENERATOR
   ========================= */

const generateInvoiceNumber = (existingInvoices = []) => {
  const usedNumbers = new Set(
    existingInvoices.map((invoice) =>
      String(invoice.invoiceNumber || '').trim()
    )
  );

  const startingNumber =
    Math.floor(10000 + Math.random() * 90000);

  for (let offset = 0; offset < 90000; offset++) {
    const number = String(
      10000 + ((startingNumber - 10000 + offset) % 90000)
    );

    if (!usedNumbers.has(number)) {
      return number;
    }
  }

  return '';
};

const createRowId = () => {
  if (
    typeof crypto !== 'undefined' &&
    crypto.randomUUID
  ) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random()
    .toString(16)
    .slice(2)}`;
};

const getLocalDate = () => {
  const today = new Date();
  const offset = today.getTimezoneOffset() * 60000;

  return new Date(today.getTime() - offset)
    .toISOString()
    .slice(0, 10);
};

/* =========================
   INITIAL FORM DATA
   ========================= */

const createEmptyPacket = () => ({
  id: createRowId(),
  name: '',
  manufacturer: '',
  stickerNumber: '',
  serialNumber: '',
  grossProfit: '',
  productPrice: '',
});

const createInitialFormData = (
  existingInvoices = []
) => ({
  invoiceNumber:
    generateInvoiceNumber(existingInvoices),

  date: getLocalDate(),
  wholesalerName: '',
  wholesalerLicenseNumber: '',
  customerName: '',
  operatorLicenseNumber: '',
  customerLocation: '',
  operatorType: OPERATOR_TYPES.FOR_PROFIT,
  products: [createEmptyPacket()],
  notes: '',
});

/* =========================
   CURRENCY HELPERS
   ========================= */

const toAmount = (value) => {
  const amount = Number(value);

  return Number.isFinite(amount)
    ? amount
    : 0;
};

const roundCurrency = (value) =>
  Math.round(
    (toAmount(value) + Number.EPSILON) * 100
  ) / 100;

const formatCurrency = (value) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(toAmount(value));

/* =========================
   PACKET NORMALIZATION
   ========================= */

const normalizePacket = (packet, taxRate) => {
  const grossProfit = roundCurrency(
    packet.grossProfit
  );

  const productPrice = roundCurrency(
    packet.productPrice
  );

  const gamingTax = roundCurrency(
    grossProfit * (taxRate / 100)
  );

  return {
    ...packet,

    name: packet.name.trim(),
    manufacturer: packet.manufacturer.trim(),
    stickerNumber: packet.stickerNumber.trim(),
    serialNumber: packet.serialNumber.trim(),

    quantity: 1,

    grossProfit,
    productPrice,
    gamingTax,

    // Compatibility with older PDF code.
    taxableProfit: gamingTax,
  };
};

/* =========================
   CREATE GAMING INVOICE
   ========================= */

const CreateAlleghenyCountyInvoicePage = () => {
  const {
    addInvoice,
    alleghenyCountyInvoices = [],
  } = useInvoices();

  const [formData, setFormData] = useState(
    () => createInitialFormData(
      alleghenyCountyInvoices
    )
  );

  const [submitStatus, setSubmitStatus] =
    useState('idle');

  const [message, setMessage] = useState('');

  const isSubmitting =
    submitStatus === 'submitting';

  const taxRate =
    TAX_RATES[formData.operatorType];

  /* =========================
     CALCULATE PACKET TOTALS
     ========================= */

  const normalizedProducts = useMemo(
    () =>
      formData.products.map((packet) =>
        normalizePacket(packet, taxRate)
      ),
    [formData.products, taxRate]
  );

  const totals = useMemo(() => {
    const productPrice = roundCurrency(
      normalizedProducts.reduce(
        (sum, packet) =>
          sum + packet.productPrice,
        0
      )
    );

    const grossProfit = roundCurrency(
      normalizedProducts.reduce(
        (sum, packet) =>
          sum + packet.grossProfit,
        0
      )
    );

    const gamingTax = roundCurrency(
      normalizedProducts.reduce(
        (sum, packet) =>
          sum + packet.gamingTax,
        0
      )
    );

    return {
      productPrice,
      grossProfit,
      gamingTax,

      totalDue: roundCurrency(
        productPrice + gamingTax
      ),

      packetCount: normalizedProducts.length,
    };
  }, [normalizedProducts]);

  /* =========================
     FORM HANDLERS
     ========================= */

  const handleChange = ({
    target: { name, value },
  }) => {
    if (isSubmitting) return;

    setFormData((currentData) => ({
      ...currentData,
      [name]: value,
    }));
  };

  const handlePacketChange = (
    packetId,
    field,
    value
  ) => {
    if (isSubmitting) return;

    setFormData((currentData) => ({
      ...currentData,

      products: currentData.products.map(
        (packet) =>
          packet.id === packetId
            ? {
                ...packet,
                [field]: value,
              }
            : packet
      ),
    }));
  };

  const handleAddPacket = () => {
    if (isSubmitting) return;

    setFormData((currentData) => ({
      ...currentData,

      products: [
        ...currentData.products,
        createEmptyPacket(),
      ],
    }));
  };

  const handleDeletePacket = (packetId) => {
    if (isSubmitting) return;

    setFormData((currentData) => {
      if (currentData.products.length <= 1) {
        return currentData;
      }

      return {
        ...currentData,

        products: currentData.products.filter(
          (packet) => packet.id !== packetId
        ),
      };
    });
  };

  /* =========================
     VALIDATION
     ========================= */

  const validateInvoice = () => {
    const requiredFields = [
      'date',
      'wholesalerName',
      'wholesalerLicenseNumber',
      'customerName',
      'operatorLicenseNumber',
      'customerLocation',
    ];

    const missingFields = requiredFields.some(
      (field) =>
        !String(formData[field] || '').trim()
    );

    if (missingFields) {
      return 'Complete all required invoice details.';
    }

    if (!Number.isFinite(taxRate)) {
      return 'Select a valid operator classification.';
    }

    if (!formData.products.length) {
      return 'Add at least one gaming packet.';
    }

    for (const packet of formData.products) {
      const requiredPacketFields = [
        packet.name,
        packet.manufacturer,
        packet.stickerNumber,
        packet.serialNumber,
      ];

      if (
        requiredPacketFields.some(
          (value) => !value.trim()
        )
      ) {
        return 'Complete all required packet details.';
      }

      const validAmounts = [
        packet.grossProfit,
        packet.productPrice,
      ].every(
        (value) =>
          String(value).trim() !== '' &&
          Number.isFinite(Number(value)) &&
          Number(value) >= 0
      );

      if (!validAmounts) {
        return 'Enter valid non-negative packet prices and gross profit amounts.';
      }
    }

    const stickerNumbers =
      formData.products.map((packet) =>
        packet.stickerNumber
          .trim()
          .toUpperCase()
      );

    const serialNumbers =
      formData.products.map((packet) =>
        packet.serialNumber
          .trim()
          .toUpperCase()
      );

    const duplicateStickers =
      new Set(stickerNumbers).size !==
      stickerNumbers.length;

    const duplicateSerials =
      new Set(serialNumbers).size !==
      serialNumbers.length;

    if (
      duplicateStickers ||
      duplicateSerials
    ) {
      return 'Each packet must have a unique county sticker number and packet serial number.';
    }

    return '';
  };

  /* =========================
     SAVE INVOICE
     ========================= */

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSubmitting) return;

    setMessage('');

    const validationError = validateInvoice();

    if (validationError) {
      setSubmitStatus('error');
      setMessage(validationError);
      return;
    }

    setSubmitStatus('submitting');

    /*
     * Check the generated invoice number
     * against currently loaded county invoices.
     */

    let invoiceNumber = formData.invoiceNumber;

    const numberAlreadyExists =
      alleghenyCountyInvoices.some(
        (invoice) =>
          String(invoice.invoiceNumber || '').trim() ===
          invoiceNumber
      );

    if (
      !/^\d{5}$/.test(invoiceNumber) ||
      numberAlreadyExists
    ) {
      invoiceNumber = generateInvoiceNumber(
        alleghenyCountyInvoices
      );
    }

    if (!invoiceNumber) {
      setSubmitStatus('error');

      setMessage(
        'No available five-digit invoice numbers could be generated.'
      );

      return;
    }

    setFormData((currentData) => ({
      ...currentData,
      invoiceNumber,
    }));

    const invoice = {
      invoiceNumber,

      date: formData.date,

      wholesalerName:
        formData.wholesalerName.trim(),

      wholesalerLicenseNumber:
        formData.wholesalerLicenseNumber.trim(),

      customerName:
        formData.customerName.trim(),

      operatorLicenseNumber:
        formData.operatorLicenseNumber.trim(),

      customerLocation:
        formData.customerLocation.trim(),

      operatorType: formData.operatorType,

      reportingJurisdiction:
        'Allegany County, Maryland',

      products: normalizedProducts,

      // Financial reporting fields.
      taxRate,
      gamingTaxRate: taxRate,

      subTotal: totals.productPrice,
      totalGrossProfit: totals.grossProfit,
      totalGamingTax: totals.gamingTax,
      total: totals.totalDue,

      packetCount: totals.packetCount,

      // Compatibility with older invoice code.
      salesTax: taxRate,

      notes: formData.notes.trim(),

      fulfilled: false,

      createdAt: serverTimestamp(),
    };

    try {
      // true identifies the alleghenyInvoices collection.
      await addInvoice(invoice, true);

      /*
       * Generate a new number for the next invoice.
       * Include the invoice just saved so its number
       * cannot immediately be reused.
       */

      setFormData(
        createInitialFormData([
          ...alleghenyCountyInvoices,
          invoice,
        ])
      );

      setSubmitStatus('success');

      setMessage(
        `Gaming invoice #${invoiceNumber} created successfully.`
      );
    } catch (error) {
      console.error(
        'Unable to create paper gaming invoice:',
        error
      );

      setSubmitStatus('error');

      setMessage(
        'The invoice could not be saved. Please review it and try again.'
      );
    }
  };

  return (
    <main className="create-allegheny-county-invoice-page">

      {/* PAGE HEADER */}

      <header className="page-header">
        <p className="eyebrow">
          K&M Sales / Allegany County
        </p>

        <h1>Create Gaming Invoice</h1>

        <p className="page-introduction">
          Record paper gaming packets, licensed
          operators, sale prices and applicable
          gaming taxes.
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        className="invoice-form"
        aria-busy={isSubmitting}
      >
        {message && (
          <div
            className={
              submitStatus === 'error'
                ? 'error-message'
                : 'success-message'
            }
            role={
              submitStatus === 'error'
                ? 'alert'
                : 'status'
            }
          >
            {message}
          </div>
        )}

        <fieldset
          className="invoice-fields"
          disabled={isSubmitting}
        >

          {/* INVOICE DETAILS */}

          <section
            className="form-section"
            aria-labelledby="invoice-details-heading"
          >
            <div className="section-heading">
              <span>01</span>

              <div>
                <h2 id="invoice-details-heading">
                  Invoice Details
                </h2>

                <p>
                  Identify the transaction and
                  licensed parties.
                </p>
              </div>
            </div>

            <div className="form-grid">

              {/* AUTOMATIC INVOICE NUMBER */}

              <div className="form-group">
                <label htmlFor="invoiceNumber">
                  Invoice Number
                </label>

                <div className="generated-number-wrapper">
                  <input
                    id="invoiceNumber"
                    name="invoiceNumber"
                    type="text"
                    value={formData.invoiceNumber}
                    className="auto-generated-input"
                    aria-describedby="invoice-number-help"
                    readOnly
                  />

                  <span
                    className="generated-number-label"
                    aria-hidden="true"
                  >
                    AUTO
                  </span>
                </div>

                <small
                  id="invoice-number-help"
                  className="field-help"
                >
                  Automatically generated five-digit
                  invoice number.
                </small>
              </div>

              <div className="form-group">
                <label htmlFor="date">
                  Sale Date
                </label>

                <input
                  id="date"
                  name="date"
                  type="date"
                  value={formData.date}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="wholesalerName">
                  Wholesaler Licensee Name
                </label>

                <input
                  id="wholesalerName"
                  name="wholesalerName"
                  type="text"
                  value={formData.wholesalerName}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="wholesalerLicenseNumber">
                  Wholesaler License Number
                </label>

                <input
                  id="wholesalerLicenseNumber"
                  name="wholesalerLicenseNumber"
                  type="text"
                  value={
                    formData.wholesalerLicenseNumber
                  }
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="customerName">
                  Paper Gaming Operator Name
                </label>

                <input
                  id="customerName"
                  name="customerName"
                  type="text"
                  value={formData.customerName}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="operatorLicenseNumber">
                  Operator License Number
                </label>

                <input
                  id="operatorLicenseNumber"
                  name="operatorLicenseNumber"
                  type="text"
                  value={
                    formData.operatorLicenseNumber
                  }
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group form-group-wide">
                <label htmlFor="customerLocation">
                  Licensed Premises / Operator Address
                </label>

                <input
                  id="customerLocation"
                  name="customerLocation"
                  type="text"
                  value={formData.customerLocation}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="form-group form-group-wide">
                <label htmlFor="operatorType">
                  Operator Classification
                </label>

                <select
                  id="operatorType"
                  name="operatorType"
                  value={formData.operatorType}
                  onChange={handleChange}
                  required
                >
                  <option
                    value={OPERATOR_TYPES.FOR_PROFIT}
                  >
                    For-profit business — 40% gaming tax
                  </option>

                  <option
                    value={
                      OPERATOR_TYPES.QUALIFIED_ORGANIZATION
                    }
                  >
                    Qualified organization — 10% gaming tax
                  </option>
                </select>
              </div>

              <div className="tax-information form-group-wide">
                <div>
                  <span>Reporting Jurisdiction</span>

                  <strong>
                    Allegany County, Maryland
                  </strong>
                </div>

                <div>
                  <span>Applicable Gaming Tax</span>

                  <strong>{taxRate}%</strong>
                </div>
              </div>

            </div>
          </section>

          {/* PAPER GAMING PACKETS */}

          <section
            className="form-section"
            aria-labelledby="packets-heading"
          >
            <div className="section-heading section-heading-with-action">
              <span>02</span>

              <div>
                <h2 id="packets-heading">
                  Paper Gaming Packets
                </h2>

                <p>
                  Record each packet separately
                  using its unique sticker and
                  serial number.
                </p>
              </div>

              <button
                type="button"
                className="add-product"
                onClick={handleAddPacket}
              >
                + Add Packet
              </button>
            </div>

            <div className="packet-list">

              {formData.products.map(
                (packet, index) => (
                  <fieldset
                    key={packet.id}
                    className="product-group"
                  >
                    <legend>
                      Packet {index + 1}
                    </legend>

                    <div className="form-grid packet-grid">

                      <div className="form-group">
                        <label
                          htmlFor={`name-${packet.id}`}
                        >
                          Game Description
                        </label>

                        <input
                          id={`name-${packet.id}`}
                          type="text"
                          value={packet.name}
                          onChange={(event) =>
                            handlePacketChange(
                              packet.id,
                              'name',
                              event.target.value
                            )
                          }
                          required
                        />
                      </div>

                      <div className="form-group">
                        <label
                          htmlFor={`manufacturer-${packet.id}`}
                        >
                          Manufacturer
                        </label>

                        <input
                          id={`manufacturer-${packet.id}`}
                          type="text"
                          value={packet.manufacturer}
                          onChange={(event) =>
                            handlePacketChange(
                              packet.id,
                              'manufacturer',
                              event.target.value
                            )
                          }
                          required
                        />
                      </div>

                      <div className="form-group">
                        <label
                          htmlFor={`sticker-${packet.id}`}
                        >
                          County Gaming Sticker Number
                        </label>

                        <input
                          id={`sticker-${packet.id}`}
                          type="text"
                          value={packet.stickerNumber}
                          onChange={(event) =>
                            handlePacketChange(
                              packet.id,
                              'stickerNumber',
                              event.target.value
                            )
                          }
                          required
                        />
                      </div>

                      <div className="form-group">
                        <label
                          htmlFor={`serial-${packet.id}`}
                        >
                          Packet Serial Number
                        </label>

                        <input
                          id={`serial-${packet.id}`}
                          type="text"
                          value={packet.serialNumber}
                          onChange={(event) =>
                            handlePacketChange(
                              packet.id,
                              'serialNumber',
                              event.target.value
                            )
                          }
                          required
                        />
                      </div>

                      <div className="form-group">
                        <label
                          htmlFor={`gross-profit-${packet.id}`}
                        >
                          Gross Profit
                        </label>

                        <div className="currency-input">
                          <span>$</span>

                          <input
                            id={`gross-profit-${packet.id}`}
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={packet.grossProfit}
                            onChange={(event) =>
                              handlePacketChange(
                                packet.id,
                                'grossProfit',
                                event.target.value
                              )
                            }
                            required
                          />
                        </div>
                      </div>

                      <div className="form-group">
                        <label
                          htmlFor={`price-${packet.id}`}
                        >
                          Packet Sale Price
                        </label>

                        <div className="currency-input">
                          <span>$</span>

                          <input
                            id={`price-${packet.id}`}
                            type="number"
                            min="0"
                            step="0.01"
                            inputMode="decimal"
                            value={packet.productPrice}
                            onChange={(event) =>
                              handlePacketChange(
                                packet.id,
                                'productPrice',
                                event.target.value
                              )
                            }
                            required
                          />
                        </div>
                      </div>

                    </div>

                    <div className="packet-summary">

                      <div>
                        <span>Packet Gaming Tax</span>

                        <strong>
                          {formatCurrency(
                            normalizedProducts[index]
                              .gamingTax
                          )}
                        </strong>
                      </div>

                      <div>
                        <span>Packet Total</span>

                        <strong>
                          {formatCurrency(
                            normalizedProducts[index]
                              .productPrice +
                            normalizedProducts[index]
                              .gamingTax
                          )}
                        </strong>
                      </div>

                    </div>

                    {formData.products.length > 1 && (
                      <button
                        type="button"
                        className="delete-product"
                        onClick={() =>
                          handleDeletePacket(packet.id)
                        }
                        aria-label={`Delete packet ${index + 1}`}
                      >
                        Delete Packet
                      </button>
                    )}

                  </fieldset>
                )
              )}

            </div>

            <button
              type="button"
              className="add-product add-packet-bottom"
              onClick={handleAddPacket}
            >
              + Add Another Packet
            </button>

          </section>

          {/* INVOICE TOTALS */}

          <section
            className="form-section totals-section"
            aria-labelledby="totals-heading"
          >
            <div className="section-heading">
              <span>03</span>

              <div>
                <h2 id="totals-heading">
                  Invoice Totals
                </h2>

                <p>
                  Gaming tax is calculated from
                  packet gross profit, not the
                  packet sale price.
                </p>
              </div>
            </div>

            <div className="packet-count-summary">
              <span>Total Gaming Packets</span>

              <strong>
                {totals.packetCount}
              </strong>
            </div>

            <dl
              className="totals-grid"
              aria-live="polite"
            >

              <div>
                <dt>Packet Sales</dt>

                <dd>
                  {formatCurrency(
                    totals.productPrice
                  )}
                </dd>
              </div>

              <div>
                <dt>Total Gross Profit</dt>

                <dd>
                  {formatCurrency(
                    totals.grossProfit
                  )}
                </dd>
              </div>

              <div>
                <dt>Gaming Tax ({taxRate}%)</dt>

                <dd>
                  {formatCurrency(
                    totals.gamingTax
                  )}
                </dd>
              </div>

              <div className="grand-total">
                <dt>Total Amount Due</dt>

                <dd>
                  {formatCurrency(
                    totals.totalDue
                  )}
                </dd>
              </div>

            </dl>

            <div className="reporting-notice">
              <strong>
                Revenue & Tax Reporting
              </strong>

              <p>
                Packet sales and gaming tax will
                be recorded separately in the
                revenue dashboard and tax reports.
                Gaming tax represents invoiced tax,
                not verified payment.
              </p>
            </div>

            <div className="form-group notes-group">

              <label htmlFor="notes">
                Invoice Notes (Optional)
              </label>

              <textarea
                id="notes"
                name="notes"
                rows={4}
                value={formData.notes}
                onChange={handleChange}
                placeholder="Enter any special pricing, discounts, delivery instructions, or additional invoice notes..."
                aria-describedby="notes-help"
              />

              <small
                id="notes-help"
                className="field-help"
              >
                Notes may appear on invoices and
                tax reports. They do not change
                the invoice totals or gaming tax.
                Enter any special pricing directly
                in the packet sale price.
              </small>

            </div>
          </section>

        </fieldset>

        {/* FORM ACTIONS */}

        <div className="form-actions">

          <Link
            to="/create-invoice"
            className="back-button"
          >
            Back to Invoice Types
          </Link>

          <button
            type="submit"
            className="invoice-button"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? 'Saving Invoice…'
              : 'Create Gaming Invoice'}
          </button>

        </div>
      </form>
    </main>
  );
};

export default CreateAlleghenyCountyInvoicePage;