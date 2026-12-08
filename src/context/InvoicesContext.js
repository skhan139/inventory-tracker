import React, {
  createContext,
  useState,
  useContext,
  useEffect,
} from 'react';

import { db } from '../firebase';

import {
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  doc,
  updateDoc,
} from 'firebase/firestore';

const InvoicesContext = createContext();

export const useInvoices = () => {
  return useContext(InvoicesContext);
};

/* =========================
   INVOICE NORMALIZATION
   ========================= */

const normalizeInvoice = (invoice) => ({
  ...invoice,
  notes:
    typeof invoice.notes === 'string'
      ? invoice.notes.trim()
      : '',
});

export const InvoicesProvider = ({ children }) => {
  const [invoices, setInvoices] = useState([]);
  const [
    alleghenyCountyInvoices,
    setAlleghenyCountyInvoices,
  ] = useState([]);

  /* =========================
     FETCH STANDARD INVOICES
     ========================= */

  const fetchInvoices = async () => {
    try {
      const querySnapshot = await getDocs(
        collection(db, 'invoices')
      );

      const invoicesData = querySnapshot.docs.map(
        (document) =>
          normalizeInvoice({
            ...document.data(),
            id: document.id,
          })
      );

      setInvoices(invoicesData);

      console.log(
        'Fetched Standard Invoices:',
        invoicesData
      );
    } catch (error) {
      console.error(
        'Error fetching invoices:',
        error
      );
    }
  };

  /* =========================
     FETCH ALLEGHENY INVOICES
     ========================= */

  const fetchAlleghenyCountyInvoices = async () => {
    try {
      const querySnapshot = await getDocs(
        collection(db, 'alleghenyInvoices')
      );

      const invoicesData = querySnapshot.docs.map(
        (document) =>
          normalizeInvoice({
            ...document.data(),
            id: document.id,
          })
      );

      setAlleghenyCountyInvoices(invoicesData);

      console.log(
        'Fetched Allegheny County Invoices:',
        invoicesData
      );
    } catch (error) {
      console.error(
        'Error fetching Allegheny County invoices:',
        error
      );
    }
  };

  /* =========================
     INITIAL FETCH
     ========================= */

  useEffect(() => {
    fetchInvoices();
    fetchAlleghenyCountyInvoices();
  }, []);

  /* =========================
     ADD INVOICE
     ========================= */

  const addInvoice = async (
    invoice,
    isAllegheny = false
  ) => {
    try {
      const collectionName = isAllegheny
        ? 'alleghenyInvoices'
        : 'invoices';

      const invoiceData = normalizeInvoice(invoice);

      const docRef = await addDoc(
        collection(db, collectionName),
        invoiceData
      );

      const newInvoice = {
        ...invoiceData,
        id: docRef.id,
      };

      if (isAllegheny) {
        setAlleghenyCountyInvoices(
          (previousInvoices) => [
            ...previousInvoices,
            newInvoice,
          ]
        );
      } else {
        setInvoices((previousInvoices) => [
          ...previousInvoices,
          newInvoice,
        ]);
      }

      console.log(
        `${isAllegheny ? 'Allegheny Invoice' : 'Invoice'} added to Firestore:`,
        newInvoice
      );

      return newInvoice;
    } catch (error) {
      console.error(
        `Error adding ${
          isAllegheny ? 'Allegheny invoice' : 'invoice'
        }:`,
        error
      );

      throw error;
    }
  };

  /* =========================
     UPDATE INVOICE
     ========================= */

  const updateInvoice = async (
    id,
    updatedInvoice,
    isAllegheny = false
  ) => {
    try {
      const collectionName = isAllegheny
        ? 'alleghenyInvoices'
        : 'invoices';

      const invoiceRef = doc(
        db,
        collectionName,
        id
      );

      const invoiceData = {
        ...updatedInvoice,
      };

      // The Firestore document ID should not be
      // overwritten by an invoice update.
      delete invoiceData.id;

      // Only modify notes if the update explicitly
      // includes the notes field.
      if (
        Object.prototype.hasOwnProperty.call(
          invoiceData,
          'notes'
        )
      ) {
        invoiceData.notes =
          typeof invoiceData.notes === 'string'
            ? invoiceData.notes.trim()
            : '';
      }

      await updateDoc(invoiceRef, invoiceData);

      const mergeUpdatedInvoice = (previousInvoices) =>
        previousInvoices.map((invoice) =>
          invoice.id === id
            ? {
                ...invoice,
                ...invoiceData,
                id,
              }
            : invoice
        );

      if (isAllegheny) {
        setAlleghenyCountyInvoices(
          mergeUpdatedInvoice
        );
      } else {
        setInvoices(mergeUpdatedInvoice);
      }

      console.log(
        `${
          isAllegheny ? 'Allegheny Invoice' : 'Invoice'
        } with ID ${id} updated:`,
        invoiceData
      );

      return {
        ...invoiceData,
        id,
      };
    } catch (error) {
      console.error(
        `Error updating ${
          isAllegheny ? 'Allegheny invoice' : 'invoice'
        }:`,
        error
      );

      throw error;
    }
  };

  /* =========================
     DELETE INVOICE
     ========================= */

  const deleteInvoice = async (
    id,
    isAllegheny = false
  ) => {
    try {
      const collectionName = isAllegheny
        ? 'alleghenyInvoices'
        : 'invoices';

      console.log(
        `Attempting to delete invoice ${id} from ${collectionName}`
      );

      await deleteDoc(
        doc(db, collectionName, id)
      );

      const removeDeletedInvoice = (
        previousInvoices
      ) =>
        previousInvoices.filter(
          (invoice) => invoice.id !== id
        );

      if (isAllegheny) {
        setAlleghenyCountyInvoices(
          removeDeletedInvoice
        );
      } else {
        setInvoices(removeDeletedInvoice);
      }

      console.log(
        `${
          isAllegheny ? 'Allegheny Invoice' : 'Invoice'
        } with ID ${id} deleted.`
      );
    } catch (error) {
      console.error(
        `Error deleting ${
          isAllegheny ? 'Allegheny invoice' : 'invoice'
        }:`,
        error
      );

      throw error;
    }
  };

  /* =========================
     CONTEXT PROVIDER
     ========================= */

  return (
    <InvoicesContext.Provider
      value={{
        invoices,
        alleghenyCountyInvoices,
        addInvoice,
        updateInvoice,
        deleteInvoice,
        fetchInvoices,
        fetchAlleghenyCountyInvoices,
      }}
    >
      {children}
    </InvoicesContext.Provider>
  );
};