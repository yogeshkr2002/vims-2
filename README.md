# EVIMS — Enterprise Vendor Invoice Management System

CAP-based vendor invoice management system with role-based approval workflows, S/4HANA vendor sync, and Fiori Elements UIs for Admin, Vendor Manager, Approver, and Viewer roles.

## Prerequisites

- Node.js 20+
- `@sap/cds-dk` (`npm i -g @sap/cds-dk`)

Cloud Foundry CLI, the MultiApps plugin, and BTP service entitlements are only needed for deployment — see [Deploying to SAP BTP Cloud Foundry](#deploying-to-sap-btp-cloud-foundry) below.

## Local development

```bash
npm install
cds watch
```

Mocked users (see `package.json` → `cds.requires.[development].auth`):

| User       | Password   | Role          |
|------------|------------|---------------|
| `admin`    | `admin`    | Admin         |
| `manager`  | `manager`  | VendorManager |
| `approver` | `approver` | Approver      |
| `viewer`   | `viewer`   | Viewer        |

Each Fiori app can be launched directly, e.g. `npm run watch-invoicemanagement`.

## Deploying to SAP BTP Cloud Foundry

This is the full path from a clean local checkout to a working deployment. Run it from a terminal with Node.js, the Cloud Foundry CLI, and the Multi-Target Application Build Tool available (SAP Business Application Studio has all three preinstalled).

### 0. Prerequisites

Confirm your BTP subaccount (trial or enterprise) has entitlements for:

- **SAP HANA Cloud** (or an `hdi-shared` plan on a shared HANA instance)
- **XSUAA** (`application` plan)
- **Destination service** (`lite` plan)
- **HTML5 Application Repository** (`app-host` and `app-runtime` plans)
- **SAP Build Work Zone, Standard Edition** (only needed if you want a launchpad site — see step 7)
- A Cloud Foundry org/space you can deploy into

Install tooling if missing:

```bash
npm i -g @sap/cds-dk mbt
cf install-plugin multiapps
```

### 1. Local sanity check

```bash
npm install
cds watch
```

Open `http://localhost:4004`, log in as each mocked user (`admin`/`admin`, `manager`/`manager`, `approver`/`approver`, `viewer`/`viewer`), and run through create → submit → approve/reject once. Only move on once this works — a cloud deploy will not fix a broken local model.

### 2. Create the HANA Cloud instance

1. BTP cockpit → subaccount → **Instances and Subscriptions** → **Create** → **SAP HANA Cloud**.
2. Wait for the instance to show **RUNNING** in HANA Cloud Central.
3. Map it to your Cloud Foundry org/space (HANA Cloud Central → your instance → **Manage Cloud Foundry Space Mappings**) if it isn't already.

Without this, the `evims-db` resource (`hdi-shared` plan) in `mta.yaml` cannot provision.

### 3. Create the S/4HANA destination (manual — not part of the MTA)

The vendor sync action (`AdminService.syncVendorsFromS4`, Admin-only) reads a destination named exactly **`S4HANA`** (see `package.json` → `cds.requires.API_BUSINESS_PARTNER.credentials.destination`). Create it before syncing:

1. BTP cockpit → subaccount → **Connectivity** → **Destinations** → **New Destination**.
2. Fill in:
   | Property | Value |
   |---|---|
   | Name | `S4HANA` (must match exactly) |
   | Type | `HTTP` |
   | URL | `https://sandbox.api.sap.com/s4hanacloud` (API Business Hub sandbox) or your own S/4HANA/mock endpoint |
   | Proxy Type | `Internet` (use `OnPremise` + Cloud Connector only if pointing at a real on-prem S/4 system) |
   | Authentication | `NoAuthentication` for the sandbox, or the scheme your real system requires |
3. If using the API Business Hub sandbox, add an additional property: `URL.headers.APIKey` = your API key from the API Business Hub.
4. Save, then click **Check Connection**.

You can skip this and deploy anyway — everything else works, but **Sync Vendors from S/4HANA** will return "Failed to connect to S/4HANA system" until this exists.

### 4. Build the MTA archive

```bash
npm install
mbt build
```

This runs `cds build --production`, builds all four Fiori apps, and produces `mta_archives/evims_1.0.0.mtar`. If this fails, fix the error before continuing — do not deploy a broken build.

### 5. Log in to Cloud Foundry and deploy

```bash
cf login -a <api-endpoint> -o <org> -s <space>
cf deploy mta_archives/evims_1.0.0.mtar
```

This provisions `evims-auth` (XSUAA), `evims-destination`, `evims-db` (HDI container), `evims-html5-repo-host`/`evims-html5-runtime`, deploys the HDI artifacts via `evims-db-deployer`, starts `evims-srv`, uploads the four Fiori apps via `evims-app-deployer`, and starts the `evims` approuter. First-time deploys typically take 5–15 minutes.

### 6. Verify the deployment

```bash
cf apps       # evims-srv and evims should show "started"; the deployer/html5 modules show "stopped" — that's normal
cf services   # all 5 services should show "create succeeded"
```

Get the approuter's URL:

```bash
cf app evims | grep routes
```

Test each Fiori app directly through the approuter (no Work Zone needed for this check):

```
https://<approuter-route>/invoicemanagement/index.html   (Admin)
https://<approuter-route>/vendorinvoices/index.html      (VendorManager)
https://<approuter-route>/approverapp/index.html         (Approver)
https://<approuter-route>/viewerapp/index.html           (Viewer)
```

Each should prompt an XSUAA login and then load the Fiori Elements list report. If you get a 404/blank page here, the HTML5 apps didn't upload correctly — check `cf logs evims-app-deployer --recent`.

### 7. Assign users to role collections

`mta.yaml` auto-generates 4 role collections from the `@requires` annotations in `srv/services.cds`:

- `Admin (evims <org>-<space>)`
- `VendorManager (evims <org>-<space>)`
- `Approver (evims <org>-<space>)`
- `Viewer (evims <org>-<space>)`

BTP cockpit → subaccount → **Security** → **Users** → select/invite a user → **Assign Role Collection**. Assign at least one user per role — use two different users for Admin and Approver, since an approver can't approve their own submission.

### 8. (Optional) Set up an SAP Build Work Zone launchpad site

Step 6 already proves the deployment works. This step just gives you a single launchpad with role-scoped tiles instead of raw URLs:

1. Subscribe to **SAP Build Work Zone, Standard Edition** in the subaccount (if not already).
2. Assign yourself and test users the Work Zone role collections that come with the subscription.
3. Work Zone site → **Create Site**.
4. **Content Manager** → **Content Explorer** → the four apps should already be listed (they're registered in the HTML5 Application Repository) — add each as a tile.
5. **Role Management** → scope tile visibility:

   | Tile | Admin | VendorManager | Approver | Viewer |
   |---|:-:|:-:|:-:|:-:|
   | Manage Invoices (invoicemanagement) | ✓ | | | |
   | Manage Vendors | ✓ | | | |
   | My Invoices (vendorinvoices) | | ✓ | | |
   | Approve Invoices (approverapp) | | | ✓ | |
   | Invoice Reports (viewerapp) | ✓ | ✓ | ✓ | ✓ |
6. Map each role collection from step 7 to the matching Work Zone role, then **Publish** the site.

### Troubleshooting quick reference

| Symptom | Likely cause |
|---|---|
| `evims-auth` fails to create | `xs-security.json` invalid, or XSUAA entitlement missing |
| `evims-db` / `evims-db-deployer` stuck or fails | HANA Cloud instance not mapped to the CF space, or trial HDI container quota exceeded |
| `evims-srv` crashes on start | `cf logs evims-srv --recent`; usually a missing service binding — rerun `mbt build` and redeploy |
| App URL (step 6) returns 404/blank | HTML5 repo host/runtime not bound, or `evims-app-deployer` didn't run — check `cf logs evims-app-deployer --recent` |
| App URL loops on login or shows raw JSON instead of the app | Approuter `xs-app.json` isn't routing to `html5-apps-repo-rt` — check `app/router/xs-app.json` |
| "Failed to connect to S/4HANA system" | The `S4HANA` destination (step 3) doesn't exist yet, or its URL/auth is wrong |
| 403 on every request after login | Role collection not assigned to the user, or XSUAA scopes don't match `@requires` roles in `srv/services.cds` |

## Project structure

- `db/` — CDS data model + sample CSV data
- `srv/` — service definitions, business logic (`services.js`), S/4HANA integration (`remote.cds`, `external/`)
- `app/` — four Fiori Elements apps (`invoicemanagement` = Admin, `vendorinvoices` = VendorManager, `approverapp` = Approver, `viewerapp` = Viewer)
- `mta.yaml`, `xs-security.json` — Cloud Foundry deployment and role/scope definitions
# vims-2
