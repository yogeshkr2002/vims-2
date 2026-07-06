
using {com.vendorinvoice as db} from '../db/schema';

// ==================== ADMIN SERVICE ====================
service AdminService @(requires: 'Admin') {

  entity Vendors          as projection on db.Vendors;

  @odata.draft.enabled
  entity Invoices         as projection on db.Invoices
    actions {
      action submitForApproval()                returns Invoices;
      action approve(comments: String(500))     returns Invoices;
      action rejectInvoice(reason: String(500)) returns Invoices;
    };

  entity InvoiceItems     as projection on db.InvoiceItems {
    *,
    invoice.currency as currency : String(3) @readonly
  };

  // Bypasses draft so attachments can still be added/removed once the invoice
  // is SUBMITTED (an active, non-draft record) — enforcement of the DRAFT-only
  // and SUBMITTED-or-DRAFT window still happens in the Attachments handlers.
  @odata.draft.bypass
  entity Attachments      as projection on db.Attachments;

  entity ApprovalHistory  as projection on db.ApprovalHistory;

  action syncVendorsFromS4() returns String;

  @readonly
  @cds.redirection.target: false
  entity InvoiceAnalytics as
    projection on db.Invoices {
      key vendor.ID         as vendorID,
          vendor.vendorName as vendorName,
          status,
          currency,
          count( * )        as totalInvoices : Integer,
          sum(amount)       as totalAmount   : Decimal(15, 2)
    }
    group by
      vendor.ID,
      vendor.vendorName,
      status,
      currency;
}

// ==================== VENDOR MANAGER SERVICE ====================
service VendorManagerService @(requires: 'VendorManager') {

  @readonly
  entity Vendors         as projection on db.Vendors
                            where
                              assignedManager = $user;

  @odata.draft.enabled
  entity Invoices        as projection on db.Invoices
                            where
                              vendor.assignedManager = $user
    actions {
      action submitForApproval() returns Invoices;
    };

  entity InvoiceItems    as projection on db.InvoiceItems {
    *,
    invoice.currency as currency : String(3) @readonly
  }
                            where
                              invoice.vendor.assignedManager = $user;

  @odata.draft.bypass
  entity Attachments     as projection on db.Attachments
                            where
                              invoice.vendor.assignedManager = $user;

  @readonly
  entity ApprovalHistory as projection on db.ApprovalHistory
                            where
                              invoice.vendor.assignedManager = $user;

  @readonly
  @cds.redirection.target: false
  entity InvoiceAnalytics as
    projection on db.Invoices {
      key vendor.ID         as vendorID,
          vendor.vendorName as vendorName,
          status,
          currency,
          count( * )        as totalInvoices : Integer,
          sum(amount)       as totalAmount   : Decimal(15, 2)
    }
    where
      vendor.assignedManager = $user
    group by
      vendor.ID,
      vendor.vendorName,
      status,
      currency;
}

// ==================== APPROVER SERVICE ====================
service ApproverService @(requires: 'Approver') {

  @readonly
  entity Vendors         as projection on db.Vendors;

  @readonly
  entity Invoices        as projection on db.Invoices
    actions {
      action approve(comments: String(500))     returns Invoices;
      action rejectInvoice(reason: String(500)) returns Invoices;
    };

  @readonly
  entity InvoiceItems    as projection on db.InvoiceItems {
    *,
    invoice.currency as currency : String(3) @readonly
  };

  @readonly
  entity Attachments     as projection on db.Attachments;

  @readonly
  entity ApprovalHistory as projection on db.ApprovalHistory;

  @readonly
  @cds.redirection.target: false
  entity InvoiceAnalytics as projection on AdminService.InvoiceAnalytics;
}

// ==================== VIEWER SERVICE ====================
service ViewerService @(requires: 'Viewer') {

  @readonly
  entity Vendors          as projection on db.Vendors;

  @readonly
  entity Invoices         as projection on db.Invoices
                             where
                                  status = 'APPROVED'
                               or status = 'PAID';

  @readonly
  entity InvoiceItems     as projection on db.InvoiceItems {
    *,
    invoice.currency as currency : String(3) @readonly
  };

  @readonly
  @cds.redirection.target: false
  entity InvoiceAnalytics as projection on AdminService.InvoiceAnalytics;
}
