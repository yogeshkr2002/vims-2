using AdminService as service from '../../srv/services';

annotate service.Invoices with @(

    UI.HeaderInfo                 : {
        TypeName      : 'Invoice',
        TypeNamePlural: 'Invoices',
        Title         : {Value: invoiceNumber},
        Description   : {Value: status},
    },

    UI.FieldGroup #GeneratedGroup : {
        $Type: 'UI.FieldGroupType',
        Data : [
            {
                $Type: 'UI.DataField',
                Label: 'Invoice Number',
                Value: invoiceNumber
            },
            {
                $Type: 'UI.DataField',
                Label: 'Vendor',
                Value: vendor_ID
            },
            {
                $Type: 'UI.DataField',
                Label: 'Invoice Date',
                Value: invoiceDate
            },
            {
                $Type: 'UI.DataField',
                Label: 'Due Date',
                Value: dueDate
            },
            {
                $Type: 'UI.DataField',
                Label: 'Amount',
                Value: amount
            },
            {
                $Type: 'UI.DataField',
                Label: 'Currency',
                Value: currency
            },
            {
                $Type      : 'UI.DataField',
                Label      : 'Status',
                Value      : status,
                Criticality: statusCriticality
            },
            {
                $Type: 'UI.DataField',
                Label: 'Created By',
                Value: createdBy
            },
            {
                $Type: 'UI.DataField',
                Label: 'Created At',
                Value: createdAt
            },
        ],
    },

    UI.FieldGroup #SubmissionGroup: {
        $Type: 'UI.FieldGroupType',
        Data : [
            {
                $Type: 'UI.DataField',
                Label: 'Submitted By',
                Value: submittedBy
            },
            {
                $Type: 'UI.DataField',
                Label: 'Submitted At',
                Value: submittedAt
            },
            {
                $Type: 'UI.DataField',
                Label: 'Approved By',
                Value: approvedBy
            },
            {
                $Type: 'UI.DataField',
                Label: 'Approved At',
                Value: approvedAt
            },
            {
                $Type: 'UI.DataField',
                Label: 'Approval Comments',
                Value: approvalComments
            },
            {
                $Type: 'UI.DataField',
                Label: 'Rejected By',
                Value: rejectedBy
            },
            {
                $Type: 'UI.DataField',
                Label: 'Rejected At',
                Value: rejectedAt
            },
            {
                $Type: 'UI.DataField',
                Label: 'Rejection Reason',
                Value: rejectionReason
            },
        ],
    },

    UI.Facets                     : [
        {
            $Type : 'UI.ReferenceFacet',
            ID    : 'GeneralInfoFacet',
            Label : 'General Information',
            Target: '@UI.FieldGroup#GeneratedGroup',
        },
        {
            $Type : 'UI.ReferenceFacet',
            ID    : 'SubmissionFacet',
            Label : 'Workflow Details',
            Target: '@UI.FieldGroup#SubmissionGroup',
        },
        {
            $Type : 'UI.ReferenceFacet',
            ID    : 'LineItemsFacet',
            Label : 'Line Items',
            Target: 'items/@UI.LineItem',
        },
        {
            $Type : 'UI.ReferenceFacet',
            ID    : 'AttachmentsFacet',
            Label : 'Attachments',
            Target: 'attachments/@UI.LineItem',
        },
        {
            $Type : 'UI.ReferenceFacet',
            ID    : 'ApprovalHistoryFacet',
            Label : 'Approval History',
            Target: 'approvalHistory/@UI.LineItem',
        },
    ],

    UI.LineItem                   : [
        {
            $Type: 'UI.DataField',
            Label: 'Invoice Number',
            Value: invoiceNumber
        },
        {
            $Type : 'UI.DataFieldWithNavigationPath',
            Label : 'Vendor',
            Value : vendor.vendorName,
            Target: vendor
        },
        {
            $Type: 'UI.DataField',
            Label: 'Invoice Date',
            Value: invoiceDate
        },
        {
            $Type: 'UI.DataField',
            Label: 'Due Date',
            Value: dueDate
        },
        {
            $Type: 'UI.DataField',
            Label: 'Amount',
            Value: amount
        },
        {
            $Type: 'UI.DataField',
            Label: 'Currency',
            Value: currency
        },
        {
            $Type      : 'UI.DataField',
            Label      : 'Status',
            Value      : status,
            Criticality: statusCriticality
        },
        {
            $Type     : 'UI.DataField',
            Value     : canSubmit,
            @UI.Hidden: true
        },
        {
            $Type     : 'UI.DataField',
            Value     : canApprove,
            @UI.Hidden: true
        },
        {
            $Type     : 'UI.DataField',
            Value     : canReject,
            @UI.Hidden: true
        },
        {
            $Type                     : 'UI.DataFieldForAction',
            Label                     : 'Submit for Approval',
            Action                    : 'AdminService.submitForApproval',
            ![Core.OperationAvailable]: canSubmit,
        },
        {
            $Type                     : 'UI.DataFieldForAction',
            Label                     : 'Approve',
            Action                    : 'AdminService.approve',
            ![Core.OperationAvailable]: canApprove,
        },
        {
            $Type                     : 'UI.DataFieldForAction',
            Label                     : 'Reject',
            Action                    : 'AdminService.rejectInvoice',
            ![Core.OperationAvailable]: canReject,
        },
        {
            // Unbound service-level action (no OperationAvailable — it isn't tied to a
            // selected row), so Fiori Elements renders this as an always-enabled button
            // in the List Report table toolbar.
            $Type : 'UI.DataFieldForAction',
            Label : 'Sync Vendors from S/4HANA',
            Action: 'AdminService.syncVendorsFromS4',
        },
    ],

    // Buttons on the Object Page header itself (List Report toolbar alone is not enough)
    UI.Identification             : [
        {
            $Type                     : 'UI.DataFieldForAction',
            Label                     : 'Submit for Approval',
            Action                    : 'AdminService.submitForApproval',
            ![Core.OperationAvailable]: canSubmit,
        },
        {
            $Type                     : 'UI.DataFieldForAction',
            Label                     : 'Approve',
            Action                    : 'AdminService.approve',
            ![Core.OperationAvailable]: canApprove,
        },
        {
            $Type                     : 'UI.DataFieldForAction',
            Label                     : 'Reject',
            Action                    : 'AdminService.rejectInvoice',
            ![Core.OperationAvailable]: canReject,
        },
    ],

    UI.HeaderFacets               : [{
        $Type : 'UI.ReferenceFacet',
        Target: '@UI.FieldGroup#SubmissionGroup',
    }, ],

    UI.SelectionFields             : [
        vendor_ID,
        status,
        invoiceDate
    ],
);

annotate service.Invoices with {
    vendor @(
        Common.ValueList      : {
            $Type         : 'Common.ValueListType',
            CollectionPath: 'Vendors',
            Parameters    : [
                {
                    $Type            : 'Common.ValueListParameterInOut',
                    LocalDataProperty: vendor_ID,
                    ValueListProperty: 'ID'
                },
                {
                    $Type            : 'Common.ValueListParameterDisplayOnly',
                    ValueListProperty: 'vendorName'
                },
                {
                    $Type            : 'Common.ValueListParameterDisplayOnly',
                    ValueListProperty: 'email'
                },
                {
                    $Type            : 'Common.ValueListParameterConstant',
                    Constant         : 'APPROVED',
                    ValueListProperty: 'status'
                },
            ],
        },
        Common.Text           : vendor.vendorName,
        Common.TextArrangement: #TextOnly,
    );
    amount @Measures.ISOCurrency: currency;
};

annotate service.InvoiceItems with {
    unitPrice   @Measures.ISOCurrency: currency;
    totalAmount @Measures.ISOCurrency: currency;
};

annotate service.Vendors with @(
    UI.HeaderInfo             : {
        TypeName      : 'Vendor',
        TypeNamePlural: 'Vendors',
        Title         : {Value: vendorName},
        Description   : {Value: status},
    },
    UI.FieldGroup #VendorGroup: {
        $Type: 'UI.FieldGroupType',
        Data : [
            {
                $Type: 'UI.DataField',
                Label: 'Vendor Name',
                Value: vendorName
            },
            {
                $Type: 'UI.DataField',
                Label: 'Email',
                Value: email
            },
            {
                $Type: 'UI.DataField',
                Label: 'Phone',
                Value: phone
            },
            {
                $Type: 'UI.DataField',
                Label: 'Address',
                Value: addressLine1
            },
            {
                $Type: 'UI.DataField',
                Label: 'City',
                Value: city
            },
            {
                $Type: 'UI.DataField',
                Label: 'Country',
                Value: country
            },
            {
                $Type: 'UI.DataField',
                Label: 'Currency',
                Value: currency
            },
            {
                $Type: 'UI.DataField',
                Label: 'Tax ID',
                Value: taxId
            },
            {
                $Type: 'UI.DataField',
                Label: 'Status',
                Value: status
            },
        ],
    },
    UI.Facets                 : [{
        $Type : 'UI.ReferenceFacet',
        ID    : 'VendorInfoFacet',
        Label : 'Vendor Information',
        Target: '@UI.FieldGroup#VendorGroup',
    }, ],
);

annotate service.InvoiceItems with @(
    UI.HeaderInfo            : {
        TypeName      : 'Line Item',
        TypeNamePlural: 'Line Items',
        Title         : {Value: description},
        Description   : {Value: lineNo},
    },

    UI.FieldGroup #ItemGroup: {
        $Type: 'UI.FieldGroupType',
        Data : [
            {
                $Type: 'UI.DataField',
                Label: 'Line No',
                Value: lineNo
            },
            {
                $Type: 'UI.DataField',
                Label: 'Description',
                Value: description
            },
            {
                $Type: 'UI.DataField',
                Label: 'Quantity',
                Value: quantity
            },
            {
                $Type: 'UI.DataField',
                Label: 'Unit Price',
                Value: unitPrice
            },
            {
                $Type: 'UI.DataField',
                Label: 'Total Amount',
                Value: totalAmount
            },
        ],
    },

    UI.Facets                : [{
        $Type : 'UI.ReferenceFacet',
        ID    : 'ItemInfoFacet',
        Label : 'Line Item Details',
        Target: '@UI.FieldGroup#ItemGroup',
    }, ],

    UI.LineItem              : [
        {
            $Type: 'UI.DataField',
            Label: 'Line No',
            Value: lineNo
        },
        {
            $Type: 'UI.DataField',
            Label: 'Description',
            Value: description
        },
        {
            $Type: 'UI.DataField',
            Label: 'Quantity',
            Value: quantity
        },
        {
            $Type: 'UI.DataField',
            Label: 'Unit Price',
            Value: unitPrice
        },
        {
            $Type: 'UI.DataField',
            Label: 'Total Amount',
            Value: totalAmount
        },
    ],
);

annotate service.Attachments with @(UI.LineItem: [
    {
        $Type: 'UI.DataField',
        Label: 'File Name',
        Value: fileName
    },
    {
        $Type: 'UI.DataField',
        Label: 'File Size',
        Value: fileSize
    },
    {
        $Type: 'UI.DataField',
        Label: 'Uploaded By',
        Value: uploadedBy
    },
    {
        $Type: 'UI.DataField',
        Label: 'Uploaded At',
        Value: uploadedAt
    },
], );

annotate service.ApprovalHistory with @(
    UI.LineItem            : [
        {
            $Type: 'UI.DataField',
            Label: 'Action',
            Value: action
        },
        {
            $Type: 'UI.DataField',
            Label: 'Actor',
            Value: actor
        },
        {
            $Type: 'UI.DataField',
            Label: 'Timestamp',
            Value: timestamp
        },
        {
            $Type: 'UI.DataField',
            Label: 'Comments',
            Value: comments
        },
    ],
    // Chronological (oldest first), per spec's Approval History timeline requirement
    UI.PresentationVariant : {
        SortOrder: [{Property: timestamp, Descending: false}, ],
    },
);

annotate service.InvoiceAnalytics with @(
    UI.HeaderInfo     : {
        TypeName      : 'Invoice Analytics',
        TypeNamePlural: 'Invoice Analytics',
    },
    UI.LineItem       : [
        {
            $Type: 'UI.DataField',
            Label: 'Vendor',
            Value: vendorName
        },
        {
            $Type: 'UI.DataField',
            Label: 'Status',
            Value: status
        },
        {
            $Type: 'UI.DataField',
            Label: 'Currency',
            Value: currency
        },
        {
            $Type: 'UI.DataField',
            Label: 'Total Invoices',
            Value: totalInvoices
        },
        {
            $Type: 'UI.DataField',
            Label: 'Total Amount',
            Value: totalAmount
        },
    ],
    UI.SelectionFields: [
        status,
        currency
    ],
);


annotate service.Invoices with @(Capabilities.InsertRestrictions.Insertable: true);