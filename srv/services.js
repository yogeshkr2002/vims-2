const cds = require('@sap/cds');

module.exports = cds.service.impl(async function () {

  const { Vendors, Invoices, InvoiceItems, Attachments, ApprovalHistory } = this.entities;

  const ALLOWED_ATTACHMENT_TYPES = [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'image/png',
    'image/jpeg'
  ];
  const MAX_ATTACHMENT_SIZE = 5 * 1024 * 1024; // 5MB

  // Validates a single line item and fills in its computed fields in place.
  // `nextLineNo()` supplies the next auto-increment value only when the item has none yet.
  // `partial` is true for live draft edits, where Fiori Elements first creates an empty row and
  // then fills in one field at a time — each individual request only carries the field(s) touched
  // so far, so a field that's simply absent from *this* request isn't a validation failure yet.
  // The final activate-time pass (see the Invoices handler below) always calls this non-partial,
  // requiring every field to be genuinely present before the invoice can be saved.
  function validateAndCalcItem(item, nextLineNo, partial = false) {
    const { description, quantity, unitPrice } = item;

    if (!(partial && description === undefined)) {
      if (!description || !description.trim()) {
        throw { code: 400, message: 'Line item description is required' };
      }
      if (description.length > 255) {
        throw { code: 400, message: 'Description cannot exceed 255 characters' };
      }
    }
    if (!(partial && quantity === undefined)) {
      if (quantity == null || quantity <= 0) {
        throw { code: 400, message: 'Quantity must be greater than zero' };
      }
    }
    if (!(partial && unitPrice === undefined)) {
      if (unitPrice == null || unitPrice <= 0) {
        throw { code: 400, message: 'Unit price must be greater than zero' };
      }
    }

    if (quantity != null && unitPrice != null) {
      item.totalAmount = quantity * unitPrice;
    }
    if (item.lineNo == null) item.lineNo = nextLineNo();
  }

  // Validates a single attachment and fills in its computed fields in place. See `partial` note above.
  function validateAttachment(att, uploadedBy, partial = false) {
    if (!(partial && att.fileName === undefined)) {
      if (!att.fileName || !att.fileName.trim()) {
        throw { code: 400, message: 'File name is required' };
      }
    }
    if (att.mimeType && !ALLOWED_ATTACHMENT_TYPES.includes(att.mimeType)) {
      throw { code: 400, message: 'Unsupported file type. Allowed types: PDF, DOCX, XLSX, PNG, JPG' };
    }
    if (att.fileSize != null && att.fileSize > MAX_ATTACHMENT_SIZE) {
      throw { code: 400, message: 'File size exceeds the 5MB limit' };
    }
    if (!att.uploadedBy) att.uploadedBy = uploadedBy;
    if (!att.uploadedAt) att.uploadedAt = new Date().toISOString();
  }

  // ==================== LINE ITEM VALIDATION (direct/immediate feedback while editing) ====================
  // Registered for both the active entity AND its '.drafts' shadow — while a Fiori draft is being
  // edited, CAP fires CREATE/UPDATE/DELETE against the '<Entity>.drafts' target, not the plain
  // entity; the plain entity only receives these events once the draft is activated. Without the
  // '.drafts' variant here, totalAmount/lineNo (and all validation below) would stay uncomputed/
  // unenforced until save — see the Invoices handler below, which re-validates the full nested
  // `items`/`attachments` payload once more at draftActivate time as the final, authoritative check.
  this.before(['CREATE', 'UPDATE'], ['InvoiceItems', 'InvoiceItems.drafts'], async (req) => {
    const { invoice_ID } = req.data;
    let seq = 0;
    if (invoice_ID) {
      // req.target resolves to whichever variant this request actually targets — the '.drafts'
      // shadow table while the row is still being edited, or the active table once it's saved.
      // Querying the active InvoiceItems here would silently miss not-yet-activated draft rows.
      const lastItem = await SELECT.one.from(req.target).where({ invoice_ID }).orderBy('lineNo desc');
      seq = lastItem?.lineNo || 0;
    }

    // Fiori Elements patches one edited cell at a time, so a request updating unitPrice alone
    // won't carry quantity (and vice versa). Backfill whichever of the two is missing from the
    // row's already-persisted value so totalAmount recomputes as soon as both are known, not only
    // when a single request happens to include both together.
    let calcInput = req.data;
    const itemID = req.data.ID || (req.params[0] && req.params[0].ID);
    if (itemID && (req.data.quantity === undefined || req.data.unitPrice === undefined)) {
      const existing = await SELECT.one.from(req.target).where({ ID: itemID });
      if (existing) {
        calcInput = { ...req.data };
        // Only backfill when the persisted value is actually set — an existing null just means
        // that field hasn't been filled in yet either, which must stay "absent" (not become an
        // explicit null) so the partial-validation skip above still treats it as not-yet-provided.
        if (calcInput.quantity === undefined && existing.quantity != null) calcInput.quantity = existing.quantity;
        if (calcInput.unitPrice === undefined && existing.unitPrice != null) calcInput.unitPrice = existing.unitPrice;
      }
    }

    try {
      validateAndCalcItem(calcInput, () => ++seq, true);
    } catch (e) {
      return req.error(e.code, e.message);
    }
    if (calcInput.totalAmount !== undefined) req.data.totalAmount = calcInput.totalAmount;
    if (calcInput.lineNo !== undefined) req.data.lineNo = calcInput.lineNo;

    if (invoice_ID) {
      const invoice = await SELECT.one.from(Invoices).where({ ID: invoice_ID });
      if (invoice && invoice.status !== 'DRAFT') {
        return req.error(400, 'Line items can only be modified while invoice is in DRAFT status');
      }
      if (invoice && !req.user.is('Admin') && invoice.createdBy !== req.user.id) {
        return req.error(403, 'You do not have permission to modify line items for this invoice');
      }
    }
  });

  // ==================== DELETE LINE ITEM (DRAFT only) ====================
  this.before('DELETE', ['InvoiceItems', 'InvoiceItems.drafts'], async (req) => {
    const invoiceID = req.data.invoice_ID;
    if (invoiceID) {
      const invoice = await SELECT.one.from(Invoices).where({ ID: invoiceID });
      if (invoice && invoice.status !== 'DRAFT') {
        return req.error(400, 'Line items can only be removed while invoice is in DRAFT status');
      }
    }
  });

  // ==================== ATTACHMENTS (direct/immediate feedback while editing) ====================
  this.before('CREATE', ['Attachments', 'Attachments.drafts'], async (req) => {
    const { invoice_ID } = req.data;

    try {
      validateAttachment(req.data, req.user.id || 'unknown', true);
    } catch (e) {
      return req.error(e.code, e.message);
    }

    if (invoice_ID) {
      const invoice = await SELECT.one.from(Invoices).where({ ID: invoice_ID });
      if (invoice && !['DRAFT', 'SUBMITTED'].includes(invoice.status)) {
        return req.error(400, 'Attachments can only be added while the invoice is in DRAFT or SUBMITTED status');
      }
    }
  });

  this.before('DELETE', ['Attachments', 'Attachments.drafts'], async (req) => {
    const attachment = await SELECT.one.from(Attachments).where({ ID: req.data.ID });
    if (!attachment) return;

    const invoice = await SELECT.one.from(Invoices).where({ ID: attachment.invoice_ID });
    if (invoice && invoice.status !== 'DRAFT') {
      return req.error(400, 'Attachments can only be removed while the invoice is in DRAFT status');
    }

    if (!req.user.is('Admin') && attachment.uploadedBy !== req.user.id) {
      return req.error(403, 'You can only remove attachments that you uploaded');
    }
  });

  // ==================== INVOICE CREATION/SAVE VALIDATIONS ====================
  // Also registered for 'Invoices.drafts' (see note above) so vendor/amount/date checks give
  // live feedback while editing. Still re-validates the nested items/attachments payload here too,
  // since that's the final, authoritative pass replayed once more at draftActivate time.
  this.before(['CREATE', 'UPDATE'], ['Invoices', 'Invoices.drafts'], async (req) => {
    const { ID, vendor_ID, invoiceDate, dueDate, amount } = req.data;

    // Rule 1: Vendor must be APPROVED (also covers rule 10 - DELETED vendors blocked)
    if (vendor_ID) {
      const vendor = await SELECT.one.from(Vendors).where({ ID: vendor_ID });
      if (!vendor) {
        return req.error(400, 'Selected vendor does not exist');
      }
      if (vendor.status !== 'APPROVED') {
        return req.error(400, 'Please select an approved vendor');
      }

      // Row-level security: VendorManager can only create for their assigned vendor
      if (req.user.is('VendorManager') && !req.user.is('Admin')) {
        if (vendor.assignedManager !== req.user.id) {
          return req.error(403, 'You can only create invoices for your assigned vendors');
        }
      }
    }

    // Rule 2: Amount > 0 and <= 1,000,000
    if (amount != null && (amount <= 0 || amount > 1000000)) {
      return req.error(400, 'Amount must be between 0.01 and 1,000,000');
    }

    // Rule 3: Invoice date cannot be future dated
    if (invoiceDate) {
      const today = new Date().toISOString().split('T')[0];
      if (invoiceDate > today) {
        return req.error(400, 'Invoice date cannot be in the future');
      }
    }

    // Due date must be >= invoice date
    if (invoiceDate && dueDate && dueDate < invoiceDate) {
      return req.error(400, 'Due date must be on or after invoice date');
    }

    // Rule 7: Invoice number must be unique per vendor
    if (req.data.invoiceNumber && vendor_ID) {
      const existing = await SELECT.one.from(Invoices).where({
        invoiceNumber: req.data.invoiceNumber,
        vendor_ID: vendor_ID
      });
      if (existing && existing.ID !== ID) {
        return req.error(400, `Invoice number ${req.data.invoiceNumber} already exists for this vendor`);
      }
    }

    // Authoritative line item validation/calculation over the full nested payload
    if (Array.isArray(req.data.items)) {
      const existingItems = ID ? await SELECT.from(InvoiceItems).where({ invoice_ID: ID }) : [];
      let seq = Math.max(0, ...existingItems.map(i => i.lineNo || 0));
      try {
        for (const item of req.data.items) validateAndCalcItem(item, () => ++seq);
      } catch (e) {
        return req.error(e.code, e.message);
      }
    }

    // Authoritative attachment validation/calculation over the full nested payload
    if (Array.isArray(req.data.attachments)) {
      try {
        for (const att of req.data.attachments) validateAttachment(att, req.user.id || 'unknown');
      } catch (e) {
        return req.error(e.code, e.message);
      }
    }
  });

  // ==================== SUBMIT FOR APPROVAL ====================
  this.on('submitForApproval', 'Invoices', async (req) => {
    const invoiceID = req.params[0].ID || req.params[0];
    const invoice = await SELECT.one.from(Invoices).where({ ID: invoiceID });

    if (!invoice) return req.error(404, 'Invoice not found');

    // Rule: must be DRAFT
    if (invoice.status !== 'DRAFT') {
      return req.error(400, 'Only draft invoices can be submitted');
    }

    // Rule: at least one line item
    const items = await SELECT.from(InvoiceItems).where({ invoice_ID: invoiceID });
    if (!items.length) {
      return req.error(400, 'Invoice must have at least one line item');
    }

    // Rule: sum of line items = header amount
    const sum = items.reduce((acc, i) => acc + Number(i.totalAmount), 0);
    if (Math.abs(sum - Number(invoice.amount)) > 0.01) {
      return req.error(400, `Line items total (${sum}) does not match invoice amount (${invoice.amount}). Adjustment required.`);
    }

    const user = req.user.id || 'unknown';
    const now = new Date().toISOString();

    await UPDATE(Invoices).set({
      status: 'SUBMITTED',
      submittedBy: user,
      submittedAt: now
    }).where({ ID: invoiceID });

    await INSERT.into(ApprovalHistory).entries({
      invoice_ID: invoiceID,
      action: 'SUBMITTED',
      actor: user,
      timestamp: now,
      comments: 'Invoice submitted for approval'
    });

    return SELECT.one.from(Invoices).where({ ID: invoiceID });
  });

  // ==================== APPROVE INVOICE ====================
  this.on('approve', 'Invoices', async (req) => {
    const invoiceID = req.params[0].ID || req.params[0];
    const { comments } = req.data;
    const invoice = await SELECT.one.from(Invoices).where({ ID: invoiceID });

    if (!invoice) return req.error(404, 'Invoice not found');

    if (invoice.status !== 'SUBMITTED') {
      return req.error(400, 'Only submitted invoices can be approved');
    }

    const user = req.user.id || 'unknown';

    // Rule: approver cannot approve their own submission
    if (invoice.submittedBy === user) {
      return req.error(403, 'You cannot approve your own submitted invoice');
    }

    const now = new Date().toISOString();

    await UPDATE(Invoices).set({
      status: 'APPROVED',
      approvedBy: user,
      approvedAt: now,
      approvalComments: comments || null
    }).where({ ID: invoiceID });

    await INSERT.into(ApprovalHistory).entries({
      invoice_ID: invoiceID,
      action: 'APPROVED',
      actor: user,
      timestamp: now,
      comments: comments || 'Invoice approved'
    });

    return SELECT.one.from(Invoices).where({ ID: invoiceID });
  });

  // ==================== REJECT INVOICE ====================
  this.on('rejectInvoice', 'Invoices', async (req) => {
    const invoiceID = req.params[0].ID || req.params[0];
    const { reason } = req.data;
    const invoice = await SELECT.one.from(Invoices).where({ ID: invoiceID });

    if (!invoice) return req.error(404, 'Invoice not found');

    if (invoice.status !== 'SUBMITTED') {
      return req.error(400, 'Only submitted invoices can be rejected');
    }

    if (!reason || !reason.trim()) {
      return req.error(400, 'Rejection reason is mandatory');
    }

    const user = req.user.id || 'unknown';
    const now = new Date().toISOString();

    await UPDATE(Invoices).set({
      status: 'REJECTED',
      rejectedBy: user,
      rejectedAt: now,
      rejectionReason: reason
    }).where({ ID: invoiceID });

    await INSERT.into(ApprovalHistory).entries({
      invoice_ID: invoiceID,
      action: 'REJECTED',
      actor: user,
      timestamp: now,
      comments: reason
    });

    return SELECT.one.from(Invoices).where({ ID: invoiceID });
  });

  // ==================== S/4HANA VENDOR SYNC ====================
  this.on('syncVendorsFromS4', async (req) => {
    let S4;
    try {
      S4 = await cds.connect.to('API_BUSINESS_PARTNER');
    } catch (err) {
      console.error('S4 Sync Error:', err.message);
      return req.error(500, 'Failed to connect to S/4HANA system. Please check destination configuration.');
    }

    let suppliers;
    try {
      suppliers = await S4.run(
        SELECT.from('A_Supplier')
          .columns('Supplier', 'SupplierName', 'SupplierFullName', 'VATRegistration', 'TaxNumberResponsible')
          .limit(15)
      );
    } catch (err) {
      console.error('S4 Sync Error:', err.message);
      return req.error(500, 'Failed to connect to S/4HANA system. Please check destination configuration.');
    }

    let created = 0, updated = 0, failed = 0;

    for (const s of suppliers) {
      try {
        const externalId = s.Supplier;
        const vendorName = s.SupplierFullName || s.SupplierName || 'Unknown Supplier';
        const taxId = s.VATRegistration || s.TaxNumberResponsible || undefined;

        // Best-effort enrichment from the Business Partner master (address/email/phone/country).
        // Deep navigation isn't always exposed on sandbox/mock destinations, so this must
        // never fail the overall sync for one supplier.
        let addressLine1, city, country, email, phone;
        try {
          const addr = await S4.run(
            SELECT.one.from('A_BusinessPartnerAddress')
              .columns('AddressID', 'StreetName', 'HouseNumber', 'CityName', 'Country')
              .where({ BusinessPartner: externalId })
          );
          if (addr) {
            addressLine1 = [addr.StreetName, addr.HouseNumber].filter(Boolean).join(' ') || undefined;
            city = addr.CityName || undefined;
            country = addr.Country || undefined;

            const [emailRec, phoneRec] = await Promise.all([
              S4.run(SELECT.one.from('A_AddressEmailAddress').columns('EmailAddress').where({ AddressID: addr.AddressID })),
              S4.run(SELECT.one.from('A_AddressPhoneNumber').columns('PhoneNumber').where({ AddressID: addr.AddressID }))
            ]);
            email = emailRec?.EmailAddress || undefined;
            phone = phoneRec?.PhoneNumber || undefined;
          }
        } catch (enrichErr) {
          console.warn(`S4 Sync: address/contact enrichment unavailable for supplier ${externalId}:`, enrichErr.message);
        }

        const existing = await SELECT.one.from(Vendors).where({ externalSystemId: externalId });

        if (existing) {
          await UPDATE(Vendors).set({
            vendorName,
            taxId: taxId ?? existing.taxId,
            addressLine1: addressLine1 ?? existing.addressLine1,
            city: city ?? existing.city,
            country: country ?? existing.country,
            email: email ?? existing.email,
            phone: phone ?? existing.phone
          }).where({ externalSystemId: externalId });
          updated++;
        } else {
          await INSERT.into(Vendors).entries({
            vendorName,
            externalSystemId: externalId,
            taxId,
            addressLine1,
            city,
            country: country || 'US',
            currency: 'USD',
            email,
            phone,
            status: 'PENDING'
          });
          created++;
        }
      } catch (perSupplierErr) {
        console.error(`S4 Sync: failed to sync supplier ${s.Supplier}:`, perSupplierErr.message);
        failed++;
      }
    }

    if (failed > 0) {
      return `Sync completed with errors. ${created + updated} vendors synced successfully (${created} created, ${updated} updated). ${failed} vendors failed.`;
    }
    return `Vendor sync completed successfully! Total vendors in S/4HANA: ${suppliers.length}, New vendors created: ${created}, Existing vendors updated: ${updated}`;
  });

});