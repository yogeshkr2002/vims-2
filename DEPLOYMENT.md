# Deployment Guide — EVIMS on SAP BTP

Step-by-step guide to deploy the Vendor Invoice Management System to Cloud Foundry and expose it via SAP Build Work Zone. Run these steps from **SAP Business Application Studio (BAS)**.

---

## 0. Prerequisites

Before starting, confirm your BTP subaccount has entitlements for:

- **SAP HANA Cloud** (or an hdi-shared plan on a shared HANA instance)
- **XSUAA** (`application` plan)
- **Destination service** (`lite` plan)
- **HTML5 Application Repository** (`app-host` and `app-runtime` plans)
- **SAP Build Work Zone, Standard Edition**
- Cloud Foundry runtime (org/space you can deploy into)

In BAS, confirm tooling is available:

```bash
cds --version        # @sap/cds-dk should be installed
cf --version          # Cloud Foundry CLI
mbt --version         # Multi-Target Application Build Tool (install if missing: npm i -g mbt)
cf install-plugin multiapps   # if not already installed
```

---

## 1. Local sanity check (do this before touching BTP)

```bash
npm install
cds watch
```

- Open `http://localhost:4004` — confirm all 5 entities (`Vendors`, `Invoices`, `InvoiceItems`, `Attachments`, `ApprovalHistory`) are listed and return data.
- Log in as each mocked user (`admin`/`admin`, `manager`/`manager`, `approver`/`approver`, `viewer`/`viewer`) via each app's `index.html` and confirm role-based access looks right.
- Run through the core workflow once: create invoice → add line items → submit → approve/reject, to catch any local regressions before you spend time on a cloud deploy.

Only proceed once this works locally.

---

## 2. Create the HANA Cloud instance

In BTP cockpit:

1. Go to your subaccount → **Instances and Subscriptions** → **Create** → search **SAP HANA Cloud**.
2. Create an HDI-shared-capable HANA Cloud instance (or confirm one already exists and is mapped to your Cloud Foundry space).
3. Under **HANA Cloud Central**, verify the instance status is **RUNNING**.
4. Map the HANA instance to your Cloud Foundry org/space if not already mapped (Cockpit → your HANA instance → **Manage Cloud Foundry Space Mappings**).

Without this, the `evims-db` resource (`hdi-shared` plan) in `mta.yaml` will fail to provision during deploy.

---

## 3. Create the S/4HANA destination (manual — not automated by mta.yaml)

The vendor sync action (`AdminService.syncVendorsFromS4`) reads a destination named exactly **`S4HANA`** (configured in `package.json` → `cds.requires.API_BUSINESS_PARTNER.credentials.destination`). This destination itself is **not** created automatically by the MTA — create it yourself:

1. BTP cockpit → subaccount → **Connectivity** → **Destinations** → **New Destination**.
2. Name: `S4HANA` (must match exactly).
3. Point it at whichever backend you're using:
   - **API Business Hub sandbox** for `API_BUSINESS_PARTNER` (URL `https://sandbox.api.sap.com/s4hanacloud`, Authentication: `NoAuthentication`, plus an `APIKey` header property), or
   - **Your own mock OData service** exposing a compatible `A_Supplier` entity set (URL to wherever it's hosted, matching auth type).
4. Set `Type: HTTP`, `ProxyType: Internet` (or `OnPremise` with Cloud Connector if using a real on-prem S/4 system).
5. Save, then use the destination's **Check Connection** button to confirm it resolves.

You can skip this step and deploy anyway — the app will run fine, but `Sync Vendors from S/4HANA` will fail with "Failed to connect to S/4HANA system" until this destination exists.

---

## 4. Build the MTA archive

From the project root:

```bash
npm install
mbt build
```

This runs the `before-all` build steps in `mta.yaml` (`npm ci`, `cds build --production`), builds each Fiori app (`ui5 build preload`), and packages everything into:

```
mta_archives/evims_1.0.0.mtar
```

If this step fails, **do not proceed** — fix the build error first. Common causes: a Fiori app missing `node_modules` (run `npm install` inside `app/<appname>` first), or a CDS compile error introduced since the last local test.

---

## 5. Log in to Cloud Foundry

```bash
cf login -a <your-api-endpoint> -o <your-org> -s <your-space>
```

Verify you're targeting the right org/space:

```bash
cf target
```

---

## 6. Deploy

```bash
cf deploy mta_archives/evims_1.0.0.mtar
```

This will, in order:

1. Create/update the resources: `evims-auth` (XSUAA, using `xs-security.json`), `evims-destination`, `evims-db` (HDI container), `evims-html5-repo-host`, `evims-html5-runtime`.
2. Deploy `evims-db-deployer` to push the CDS-generated HDI artifacts (tables, views, including draft shadow tables) into the HANA container.
3. Start `evims-srv` (the CAP Node.js service).
4. Deploy the 4 Fiori apps into the HTML5 Application Repository via `evims-app-deployer`.
5. Start the `evims` approuter module.

Deployment typically takes 5–15 minutes for the first run (HDI container + role collection creation take the longest).

---

## 7. Post-deployment verification

### 7.1 Check apps and services

```bash
cf apps
```

Expected:

| name                 | state                                   |
| -------------------- | --------------------------------------- |
| `evims-srv`          | started                                 |
| `evims` (approuter)  | started                                 |
| `evims-app-deployer` | stopped (normal — one-off deployer)     |
| `evims-db-deployer`  | stopped (normal — one-off deployer)     |
| `evims-*` html5 apps | stopped (normal — content-only modules) |

No app should show `crashed`. If `evims-srv` crashed, check logs:

```bash
cf logs evims-srv --recent
```

```bash
cf services
```

All resources (`evims-auth`, `evims-destination`, `evims-db`, `evims-html5-repo-host`, `evims-html5-runtime`) should show `create succeeded`.

### 7.2 Test the service endpoint

```bash
cf app evims-srv | grep routes
```

Open the printed URL + `/odata/v4/admin/$metadata` — should return the OData metadata document (will prompt for XSUAA login).

---

## 8. Assign users to role collections

`cds add mta` auto-generated 4 role collections from your `@requires` annotations, named:

- `Admin (evims <org>-<space>)`
- `VendorManager (evims <org>-<space>)`
- `Approver (evims <org>-<space>)`
- `Viewer (evims <org>-<space>)`

Assign users:

1. BTP cockpit → subaccount → **Security** → **Users**.
2. Select (or invite) a user → **Assign Role Collection**.
3. Assign at least:
   - One user to `Admin`
   - One user to `VendorManager`
   - One user to `Approver`
   - One user to `Viewer`

Use different real users for Admin/Approver at minimum — the "approver cannot approve their own submission" rule needs two distinct identities to test properly.

---

## 9. Configure SAP Build Work Zone

1. Subscribe to **SAP Build Work Zone, Standard Edition** in the subaccount if not already subscribed.
2. Assign yourself (and test users) the Work Zone administrator/viewer role collections that come with the subscription.
3. Open the Work Zone site manager → **Create Site** (e.g., "Vendor Invoice Management").
4. Under **Content Manager** → **Content Explorer**, add the HTML5 apps as content:
   - Find each app (`invoicemanagement`, `vendorinvoices`, `approverapp`, `viewerapp`) — they should appear automatically since they're registered in the HTML5 Application Repository.
   - Add each as a tile to the site.
5. Configure tile visibility per role (in the site's **Role Management**), matching:

   | Tile              | Admin | VendorManager | Approver | Viewer |
   | ----------------- | :---: | :-----------: | :------: | :----: |
   | Manage Invoices   |   ✓   |       ✓       |          |        |
   | Manage Vendors    |   ✓   |               |          |        |
   | Approve Invoices  |   ✓   |               |    ✓     |        |
   | Invoice Reports   |   ✓   |       ✓       |    ✓     |   ✓    |
   | Sync from S/4HANA |   ✓   |               |          |        |

6. For the "Approve Invoices" tile, set its target to the invoice list filtered by `status=SUBMITTED` (via a semantic-object URL parameter or a saved variant).
7. Map each role collection from step 8 to the corresponding Work Zone role in **Role Management**.
8. Publish the site.

---

## 10. End-to-end test in the deployed environment

Log in to the Work Zone site URL with each of your 4 test users and confirm:

1. **Admin**: sees all 5 tiles; can sync vendors from S/4HANA; can create/submit invoices; can manage vendors.
2. **VendorManager**: sees 2 tiles (Manage Invoices, Invoice Reports); invoice list and analytics are filtered to only their assigned vendor(s); vendor dropdown on invoice creation shows only their vendor(s).
3. **Approver**: sees 2 tiles (Approve Invoices, Invoice Reports); can approve/reject SUBMITTED invoices; cannot approve an invoice they submitted themselves (if also acting as creator in testing).
4. **Viewer**: sees 1 tile (Invoice Reports) plus read-only access to APPROVED invoices; no create/edit actions visible.

Then run the full lifecycle once end-to-end: Admin creates invoice → adds line items → submits → logs out → Approver logs in → approves → Admin/Viewer confirms it shows as APPROVED in analytics.

---

## Troubleshooting quick reference

| Symptom                                                    | Likely cause                                                                                                                          |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `evims-auth` resource fails to create                      | `xs-security.json` is invalid, or XSUAA entitlement missing                                                                           |
| `evims-db` stuck in progress / fails                       | HANA Cloud instance not mapped to the CF space                                                                                        |
| `evims-srv` crashes on start                               | check `cf logs evims-srv --recent`; usually a missing service binding or a build artifact mismatch — rerun `mbt build`                |
| Apps deploy but don't appear in Work Zone content explorer | HTML5 repo host/runtime services not bound correctly, or app deployer module didn't run — check `cf logs evims-app-deployer --recent` |
| "Failed to connect to S/4HANA system"                      | The `S4HANA` destination (step 3) doesn't exist yet, or its URL/auth is wrong                                                         |
| 403 on every request after login                           | Role collection not assigned to the logged-in user, or XSUAA scopes don't match `@requires` roles in `srv/services.cds`               |
