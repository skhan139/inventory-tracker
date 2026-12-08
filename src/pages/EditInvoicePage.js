import React, { useState, useEffect, useMemo } from 'react';
import {
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';

import {
  collection,
  getDocs,
  doc,
  getDoc,
} from 'firebase/firestore';

import { db } from '../firebase';
import { useInvoices } from '../context/InvoicesContext';

import './CreateInvoicePage.css';
import './EditInvoicePage.css';

const createEmptyProduct = () => ({
  name: '',
  quantity: 1,
  serialNumbers: [''],
  unitPrice: 0,
});

const EditInvoicePage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const { updateInvoice } = useInvoices();

  const [customerName, setCustomerName] = useState('');
  const [date, setDate] = useState('');
  const [customerLocation, setCustomerLocation] = useState('');

  const [products, setProducts] = useState([
    createEmptyProduct(),
  ]);

  const [tax, setTax] = useState(0);
  const [notes, setNotes] = useState('');

  const [availableProducts, setAvailableProducts] = useState([]);

  const [isAllegheny, setIsAllegheny] = useState(false);

  const [legacyDiscountType, setLegacyDiscountType] =
    useState('percent');

  const [legacyDiscountValue, setLegacyDiscountValue] =
    useState(0);

  const [originalPricing, setOriginalPricing] =
    useState(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const requestedType = searchParams.get('type');

  /* =========================
     FETCH INVOICE AND PRODUCTS
     ========================= */

  useEffect(() => {
    let isActive = true;

    const fetchData = async () => {
      setIsLoading(true);
      setErrorMessage('');
      setSuccessMessage('');

      try {
        const productsSnapshot = await getDocs(
          collection(db, 'products')
        );

        const productsList = productsSnapshot.docs.map(
          (document) => document.data()
        );

        let invoiceSnapshot;
        let countyInvoice = false;

        if (requestedType === 'allegheny') {
          invoiceSnapshot = await getDoc(
            doc(db, 'alleghenyInvoices', id)
          );

          countyInvoice = true;
        } else {
          invoiceSnapshot = await getDoc(
            doc(db, 'invoices', id)
          );

          // Support older edit links without a type.
          if (
            !invoiceSnapshot.exists() &&
            requestedType !== 'standard'
          ) {
            invoiceSnapshot = await getDoc(
              doc(db, 'alleghenyInvoices', id)
            );

            countyInvoice = true;
          }
        }

        if (!isActive) {
          return;
        }

        setAvailableProducts(productsList);

        if (!invoiceSnapshot.exists()) {
          setErrorMessage('Invoice could not be found.');
          return;
        }

        const invoiceData = invoiceSnapshot.data();

        const loadedProducts = Array.isArray(
          invoiceData.products
        )
          ? invoiceData.products.map((product) => ({
              ...product,
              name: product.name || '',
              quantity: Math.max(
                1,
                Math.floor(Number(product.quantity) || 1)
              ),
              unitPrice: Number(product.unitPrice) || 0,
              serialNumbers: Array.from(
                {
                  length: Math.max(
                    1,
                    Math.floor(Number(product.quantity) || 1)
                  ),
                },
                (_, index) =>
                  product.serialNumbers?.[index] || ''
              ),
            }))
          : [];

        const loadedTax = Number(invoiceData.tax) || 0;

        setCustomerName(invoiceData.customerName || '');
        setDate(invoiceData.date || '');
        setCustomerLocation(
          invoiceData.customerLocation || ''
        );

        setProducts(loadedProducts);
        setTax(loadedTax);

        setNotes(
          typeof invoiceData.notes === 'string'
            ? invoiceData.notes
            : ''
        );

        setIsAllegheny(countyInvoice);

        // Preserve discounts on historical invoices.
        // These values are no longer editable.
        setLegacyDiscountType(
          invoiceData.discountType || 'percent'
        );

        setLegacyDiscountValue(
          Number(invoiceData.discountValue) || 0
        );

        // Preserve the original saved total when pricing
        // has not been changed.
        setOriginalPricing({
          products: loadedProducts,
          tax: loadedTax,
          totalPrice:
            typeof invoiceData.totalPrice === 'number' &&
            Number.isFinite(invoiceData.totalPrice)
              ? invoiceData.totalPrice
              : null,
        });
      } catch (error) {
        console.error('Error loading invoice:', error);

        if (isActive) {
          setErrorMessage(
            'Unable to load the invoice. Please try again.'
          );
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      isActive = false;
    };
  }, [id, requestedType]);

  /* =========================
     PRICE CALCULATION
     ========================= */

  const subtotal = useMemo(() => {
    return products.reduce((total, product) => {
      const quantity = Number(product.quantity) || 0;
      const unitPrice = Number(product.unitPrice) || 0;

      return total + quantity * unitPrice;
    }, 0);
  }, [products]);

  const totalPrice = useMemo(() => {
    const pricingUnchanged =
      originalPricing &&
      Number(tax) === originalPricing.tax &&
      products.length === originalPricing.products.length &&
      products.every((product, index) => {
        const originalProduct =
          originalPricing.products[index];

        return (
          Number(product.quantity) ===
            Number(originalProduct.quantity) &&
          Number(product.unitPrice) ===
            Number(originalProduct.unitPrice)
        );
      });

    // Editing notes or customer details should not
    // unexpectedly change an existing invoice total.
    if (
      pricingUnchanged &&
      originalPricing.totalPrice !== null
    ) {
      return originalPricing.totalPrice;
    }

    const taxAmount =
      subtotal * ((Number(tax) || 0) / 100);

    const totalWithTax = subtotal + taxAmount;

    let finalTotal = totalWithTax;

    // Maintain the original discount calculation
    // for invoices created before discounts were removed.
    if (legacyDiscountValue !== 0) {
      if (legacyDiscountType === 'percent') {
        finalTotal -=
          totalWithTax * (legacyDiscountValue / 100);
      } else if (legacyDiscountType === 'dollar') {
        finalTotal -= legacyDiscountValue;
      }
    }

    return Math.round(finalTotal * 100) / 100;
  }, [
    subtotal,
    tax,
    products,
    originalPricing,
    legacyDiscountType,
    legacyDiscountValue,
  ]);

  /* =========================
     PRODUCT CHANGES
     ========================= */

  const handleProductChange = (index, field, value) => {
    setProducts((previousProducts) =>
      previousProducts.map((product, productIndex) => {
        if (productIndex !== index) {
          return product;
        }

        const updatedProduct = {
          ...product,
          [field]: value,
        };

        if (field === 'name') {
          const selectedProduct = availableProducts.find(
            (availableProduct) =>
              availableProduct.name === value
          );

          if (selectedProduct) {
            updatedProduct.unitPrice =
              Number(selectedProduct.unitPrice) || 0;
          }
        }

        return updatedProduct;
      })
    );
  };

  /* =========================
     SERIAL NUMBERS
     ========================= */

  const handleSerialNumberChange = (
    productIndex,
    serialIndex,
    value
  ) => {
    setProducts((previousProducts) =>
      previousProducts.map((product, index) => {
        if (index !== productIndex) {
          return product;
        }

        return {
          ...product,
          serialNumbers: product.serialNumbers.map(
            (serialNumber, currentSerialIndex) =>
              currentSerialIndex === serialIndex
                ? value
                : serialNumber
          ),
        };
      })
    );
  };

  /* =========================
     QUANTITY CONTROLS
     ========================= */

  const handleIncreaseQuantity = (index) => {
    setProducts((previousProducts) =>
      previousProducts.map((product, productIndex) =>
        productIndex === index
          ? {
              ...product,
              quantity: product.quantity + 1,
              serialNumbers: [
                ...product.serialNumbers,
                '',
              ],
            }
          : product
      )
    );
  };

  const handleDecreaseQuantity = (index) => {
    setProducts((previousProducts) =>
      previousProducts.map((product, productIndex) => {
        if (
          productIndex !== index ||
          product.quantity <= 1
        ) {
          return product;
        }

        return {
          ...product,
          quantity: product.quantity - 1,
          serialNumbers: product.serialNumbers.slice(0, -1),
        };
      })
    );
  };

  /* =========================
     ADD AND REMOVE PRODUCTS
     ========================= */

  const handleAddProduct = () => {
    setProducts((previousProducts) => [
      ...previousProducts,
      createEmptyProduct(),
    ]);
  };

  const handleDeleteProduct = (index) => {
    setProducts((previousProducts) =>
      previousProducts.filter(
        (_, productIndex) => productIndex !== index
      )
    );
  };

  /* =========================
     SAVE INVOICE
     ========================= */

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSaving || isLoading || !originalPricing) {
      return;
    }

    setErrorMessage('');
    setSuccessMessage('');

    if (products.length === 0) {
      setErrorMessage(
        'Please add at least one product to the invoice.'
      );
      return;
    }

    const hasInvalidProducts = products.some(
      (product) =>
        !product.name.trim() ||
        product.unitPrice === '' ||
        !Number.isFinite(Number(product.unitPrice)) ||
        Number(product.unitPrice) < 0 ||
        product.quantity < 1 ||
        product.serialNumbers.some(
          (serialNumber) => !String(serialNumber).trim()
        )
    );

    if (hasInvalidProducts) {
      setErrorMessage(
        'Please complete all product details before saving.'
      );
      return;
    }

    setIsSaving(true);

    try {
      const invoice = {
        customerName: customerName.trim(),
        date,
        customerLocation: customerLocation.trim(),

        products: products.map((product) => ({
          ...product,
          name: product.name.trim(),
          quantity: Number(product.quantity),
          unitPrice: Number(product.unitPrice) || 0,
          serialNumbers: product.serialNumbers.map(
            (serialNumber) => String(serialNumber).trim()
          ),
        })),

        tax: Number(tax) || 0,
        totalPrice,
        notes: notes.trim(),
      };

      // The context merges these fields into the
      // existing invoice, preserving historical data.
      await updateInvoice(id, invoice, isAllegheny);

      setSuccessMessage(
        'Invoice updated successfully!'
      );

      navigate('/view-invoices');
    } catch (error) {
      console.error('Error updating invoice:', error);

      setErrorMessage(
        'The invoice could not be updated. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  /* =========================
     RENDER
     ========================= */

  return (
    <div className="create-invoice-page edit-invoice-page">
      <button
        type="button"
        className="back-to-create-invoice"
        onClick={() => navigate('/view-invoices')}
        disabled={isSaving}
      >
        Back to Invoices
      </button>

      <h1>Edit Invoice</h1>

      {isLoading && (
        <div
          className="edit-invoice-loading"
          role="status"
        >
          <span className="edit-invoice-spinner" />

          <p>Loading invoice details...</p>
        </div>
      )}

      {errorMessage && (
        <div
          className="edit-invoice-error"
          role="alert"
        >
          {errorMessage}
        </div>
      )}

      {successMessage && (
        <div
          className="success-message"
          role="status"
        >
          {successMessage}
        </div>
      )}

      {!isLoading && originalPricing && (
        <form
          onSubmit={handleSubmit}
          className="invoice-form"
          aria-busy={isSaving}
        >
          {/* Invoice Type */}

          <div className="edit-invoice-type">
            <span>Editing invoice</span>

            <strong>
              {isAllegheny
                ? 'Allegheny County Invoice'
                : 'Standard Invoice'}
            </strong>
          </div>

          {/* Customer Name */}

          <div className="form-group">
            <label htmlFor="customerName">
              Customer Name
            </label>

            <input
              type="text"
              id="customerName"
              value={customerName}
              onChange={(event) =>
                setCustomerName(event.target.value)
              }
              disabled={isSaving}
              required
            />
          </div>

          {/* Date */}

          <div className="form-group">
            <label htmlFor="date">
              Date
            </label>

            <input
              type="date"
              id="date"
              value={date}
              onChange={(event) =>
                setDate(event.target.value)
              }
              disabled={isSaving}
              required
            />
          </div>

          {/* Customer Location */}

          <div className="form-group edit-customer-location">
            <label htmlFor="customerLocation">
              Customer Location
            </label>

            <input
              type="text"
              id="customerLocation"
              value={customerLocation}
              onChange={(event) =>
                setCustomerLocation(event.target.value)
              }
              disabled={isSaving}
              required
            />
          </div>

          {/* Products */}

          {products.map((product, index) => (
            <div
              key={index}
              className="product-group"
            >
              <div className="form-group">
                <label htmlFor={`product-${index}`}>
                  Product
                </label>

                <select
                  id={`product-${index}`}
                  value={
                    availableProducts.some(
                      (availableProduct) =>
                        availableProduct.name === product.name
                    )
                      ? product.name
                      : ''
                  }
                  onChange={(event) =>
                    handleProductChange(
                      index,
                      'name',
                      event.target.value
                    )
                  }
                  disabled={isSaving}
                >
                  <option value="">
                    Select a product
                  </option>

                  {availableProducts.map(
                    (availableProduct, productIndex) => (
                      <option
                        key={productIndex}
                        value={availableProduct.name}
                      >
                        {availableProduct.name}
                      </option>
                    )
                  )}
                </select>

                <input
                  type="text"
                  id={`product-${index}-manual`}
                  aria-label={`Product ${index + 1} name`}
                  value={product.name}
                  onChange={(event) =>
                    handleProductChange(
                      index,
                      'name',
                      event.target.value
                    )
                  }
                  placeholder="Or enter manually"
                  disabled={isSaving}
                  required
                />
              </div>

              {/* Quantity */}

              <div className="form-group">
                <label>Quantity</label>

                <div className="quantity-controls">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() =>
                      handleDecreaseQuantity(index)
                    }
                    disabled={
                      isSaving || product.quantity <= 1
                    }
                  >
                    -
                  </button>

                  <span>{product.quantity}</span>

                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() =>
                      handleIncreaseQuantity(index)
                    }
                    disabled={isSaving}
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Serial Numbers */}

              <div className="form-group serial-number-group">
                <label>Serial Number(s)</label>

                {product.serialNumbers.map(
                  (serialNumber, serialIndex) => (
                    <input
                      key={serialIndex}
                      type="text"
                      aria-label={`Product ${
                        index + 1
                      }, serial number ${
                        serialIndex + 1
                      }`}
                      value={serialNumber}
                      placeholder={`Serial #${serialIndex + 1}`}
                      onChange={(event) =>
                        handleSerialNumberChange(
                          index,
                          serialIndex,
                          event.target.value
                        )
                      }
                      disabled={isSaving}
                      required
                    />
                  )
                )}
              </div>

              {/* Unit Price */}

              <div className="form-group">
                <label htmlFor={`unitPrice-${index}`}>
                  Unit Price
                </label>

                <input
                  type="number"
                  id={`unitPrice-${index}`}
                  value={product.unitPrice}
                  min="0"
                  step="0.01"
                  onChange={(event) =>
                    handleProductChange(
                      index,
                      'unitPrice',
                      event.target.value === ''
                        ? ''
                        : Number(event.target.value)
                    )
                  }
                  disabled={isSaving}
                  required
                />
              </div>

              <button
                type="button"
                className="delete-product"
                onClick={() =>
                  handleDeleteProduct(index)
                }
                disabled={isSaving}
              >
                Delete this product
              </button>
            </div>
          ))}

          {/* Add Product */}

          <button
            type="button"
            onClick={handleAddProduct}
            disabled={isSaving}
          >
            Add Another Product
          </button>

          {/* Tax */}

          <div className="form-group">
            <label htmlFor="tax">
              Tax (%)
            </label>

            <input
              type="number"
              id="tax"
              value={tax}
              min="0"
              step="any"
              onChange={(event) =>
                setTax(
                  event.target.value === ''
                    ? ''
                    : Number(event.target.value)
                )
              }
              disabled={isSaving}
              required
            />
          </div>

          {/* Total Price */}

          <div className="form-group">
            <label htmlFor="totalPrice">
              Total Price
            </label>

            <input
              type="text"
              id="totalPrice"
              value={totalPrice.toFixed(2)}
              readOnly
            />
          </div>

          {/* Historical Pricing Notice */}

          {legacyDiscountValue !== 0 && (
            <div className="edit-legacy-pricing">
              This invoice contains a historical discount.
              Its original discount calculation has been
              preserved.
            </div>
          )}

          {/* Invoice Notes */}

          <div className="form-group invoice-notes-group">
            <label htmlFor="notes">
              Invoice Notes (Optional)
            </label>

            <textarea
              id="notes"
              value={notes}
              onChange={(event) =>
                setNotes(event.target.value)
              }
              placeholder="Enter any discounts, special pricing, delivery instructions, or additional notes..."
              rows={4}
              disabled={isSaving}
            />

            <span className="edit-notes-description">
              Notes are saved with the invoice and may be
              shared with the customer. They do not affect
              the invoice total.
            </span>
          </div>

          {/* Save Invoice */}

          <button
            type="submit"
            disabled={isSaving}
          >
            {isSaving
              ? 'Saving Changes...'
              : 'Update Invoice'}
          </button>
        </form>
      )}
    </div>
  );
};

export default EditInvoicePage;