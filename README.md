# Haven PMS Training • 0.3.0

Independent hotel property management training software for Windows x64, modeled on core Oracle OPERA Cloud workflows for a simulated 32-room Madrid hotel (`Hotel Alameda Madrid`). Uses fictional guests only and starts on **31 December 2026** so the first End of Day audit rolls into a new year.

## What's New in 0.3.0

- **Reservation Alerts** (`I Want To… → Alerts`) — Attach `Check-In`, `Check-Out`, or `Reservation` alerts that automatically display as high-visibility banners during Check-In and Billing.
- **Departmental Traces & Traces Workspace** (`Front Desk → Traces` & `I Want To… → Traces`) — Assign follow-up tasks to `Front Office`, `Housekeeping`, `Concierge`, `Maintenance`, or `F&B` with due dates, department/status filters, and one-click resolution.
- **House Status** (`Inventory → House Status` or **`Shift+F3`**) — Live occupancy snapshot showing Rooms to Sell, Out of Order deductions, Current Occupancy %, Projected Tonight Occupancy %, Arrivals/Departures progress, Stayovers, and Housekeeping Summary.
- **Billing Adjustments / Rebates** (`Financials → Billing → Adjust / Rebate`) — Post negative adjustments with standard reason codes (`Service recovery`, `Posting error`, `Minibar dispute`, `Rate adjustment`, `Manager courtesy`), capped at the open window balance.
- **Same-Day Checked-Out Reinstatement** (`Front Desk → Checked Out → Reinstate Checked Out`) — Reopen a stay checked out on the current business day when the room is vacant and in service.
- **Bulk Housekeeping Update & OOO Metadata** (`Inventory → Housekeeping Board → Bulk Update Status`) — Update multiple in-service rooms at once (Clean / Inspected / Dirty) with floor filtering and "Select all Dirty", plus optional Out of Order reason and expected return date on individual rooms.
- **Company & Travel Agent Profiles** (`Client Relations → New Company / Agent` & `Manage Profiles`) — Create, filter, and route billing charges to `Guest`, `Company`, or `Travel Agent` profiles.
- **Bug Fixes & Full Code Commenting** — Fixed optional chaining in new reservation forms, eliminated `NaN` values in entire-stay/no-limit routing rules, guarded rate search date validation, ensured Windows PowerShell 5.1 compatibility across all build/install scripts, cleaned up temporary verification folders, and added educational comments across every source, host, installer, script, and test file.

## Download & Install (Windows x64)

Download ready-to-run installers directly from the [GitHub Releases](https://github.com/focusa2z/haven-pms-training/releases/latest) page:

- **One-Click Installer (Recommended):** [HavenPMS-0.3.0-Setup.exe](https://github.com/focusa2z/haven-pms-training/releases/latest/download/HavenPMS-0.3.0-Setup.exe) — Standalone per-user Windows 10/11 x64 installer (no admin rights needed, works even if Windows Installer service is disabled). Installs to `%LOCALAPPDATA%\Programs\HavenPMS`, creates Desktop & Start Menu shortcuts, registers in **Windows Settings → Apps → Installed apps** with a clean uninstaller, and preserves trainee data in `%LOCALAPPDATA%\HavenPMS\Profiles`.
- **Windows MSI Installer (Enterprise / GPO):** [HavenPMS-0.3.0-Setup.msi](https://github.com/focusa2z/haven-pms-training/releases/latest/download/HavenPMS-0.3.0-Setup.msi)
- **Portable ZIP (Zero Install):** [HavenPMS-0.3.0-Portable.zip](https://github.com/focusa2z/haven-pms-training/releases/latest/download/HavenPMS-0.3.0-Portable.zip)
- **OPERA Cloud 26.5 Coverage Map:** [OPERA-Cloud-26.5-Map-0.3.0.html](https://github.com/focusa2z/haven-pms-training/releases/latest/download/OPERA-Cloud-26.5-Map-0.3.0.html)
- **Checksums:** [SHA256SUMS.txt](https://github.com/focusa2z/haven-pms-training/releases/latest/download/SHA256SUMS.txt)

> Silent install/uninstall flags for `Setup.exe`: run `HavenPMS-0.3.0-Setup.exe /quiet` to install silently, or `"%LOCALAPPDATA%\Programs\HavenPMS\Uninstall.exe" /uninstall /quiet` to remove cleanly while keeping trainee profiles.

### Workspace Folder Copy (Optional)
Run `.\Install-Local.ps1` to extract `dist\HavenPMS-0.3.0-Portable.zip` into `Haven Training\` beside the source and launch via **Start Haven PMS.lnk**. This copy stores its progress in `Haven Training\StudentData`.

### Prerequisites
- Windows 10 or 11 (x64)
- .NET Framework 4.8+
- [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)

Both distributions run 100% offline with no server, browser window, or login required.

## Core Instructor Exercises

| Lesson | Action | Observable result |
| --- | --- | --- |
| Arrival | Search for `740281`, open `I Want To…` and check Sofia into `204` with a simulated method. | One fewer arrival and one more in-house guest. |
| Housekeeping | Mark room `102` Clean on the Housekeeping Board, then check Oliver (`740282`) into `102`. | Queue clears. Dirty room blocked arrival earlier. |
| Departure | Open Leon Martin (`740291`) under Departures. Post €12 Minibar, then settle €262. | Checkout enables at €0.00. Room `101` turns dirty. |
| Booking | Create a fictional Classic Queen stay for tonight. Save, assign `202`, check Timeline. | Stay occupies one block per reserved night. |
| Audit | Settle Emma (`740292`) and Ava (`740293`). Open `Financials → Manage End of Day`. | Date advances to 1 Jan 2027; overnight charges post. |

Three additional **Advanced workflows** appear inside **Practice guide** covering Alerts & Traces, Folio Adjustments & Company Routing, and Bulk Housekeeping & House Status.

## Build, Test & Package Status

Compatible with **Windows PowerShell 5.1** and PowerShell 7+.

```powershell
# 1. Build MSI installer (dist\HavenPMS-0.3.0-Setup.msi)
powershell -ExecutionPolicy Bypass -File .\build.ps1

# 2. Verify all 13 MSI payload hashes, emit Portable ZIP, and run headless smoke test
powershell -ExecutionPolicy Bypass -File .\tests\package.ps1

# 3. Run unit tests (engine, operations, routing, advanced 0.3.0 features)
node --test tests\engine.test.js tests\operations.test.js tests\routing.test.js tests\advanced.test.js

# 4. Run end-to-end Playwright UI & route tests
node tests\ui.js
node tests\routes.js

# 5. Regenerate OPERA Cloud 26.5 documentation coverage map
python tools\catalog.py

# 6. Update local workspace folder copy (preserves StudentData)
powershell -ExecutionPolicy Bypass -File .\Install-Local.ps1
```

## Pending Roadmap / Not Yet Implemented

This build covers core front-desk, reservations, profiles, billing, routing, alerts, traces, housekeeping, blocks, channels, and night audit workflows. Still outside 0.3.0:

| Area | Pending Features |
| --- | --- |
| Reservations | Room shares (multiple guests per room), connecting rooms, rate overrides per night, multi-room group master folios, correspondence/email templates |
| Front Desk | Room rotation, cross-type upgrades, batch check-in/check-out, scheduled room moves, key-encoder/ID-scanner integrations |
| Housekeeping | Attendant task sheets, discrepancy reports, minibar posting from HK, scheduled maintenance work orders |
| Financials | Cashier shift closure / float balancing, income audit, Accounts Receivable / Direct Bill invoicing, credit card pre-authorizations, open folios |
| Reports & Export | CSV/PDF export, scheduled reports, customizable report builder |
| Enterprise | Multi-property switcher, user accounts & role-based permissions, OPERA Controls configuration, loyalty/memberships, events & catering |

## Architecture & Source Files

- [src/engine.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/engine.js) — Immutable simulation engine, integer UTC days, integer euro cents, validation, and idempotent schema upgrades.
- [src/workspace.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/workspace.js) — Menu/Quick Launch routing, `Shift+F3` shortcut, Profiles (Guest/Company/Agent), Look to Book, Alerts, Traces, Routing, Reports.
- [src/inventory.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/inventory.js) — House Status, Floor Plan, Group Blocks, Channel Inventory & Sell Limits, Available Room Search.
- [src/app.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/app.js) — IndexedDB persistence with revision locking, UI rendering, Housekeeping Board + Bulk Update, Billing, Adjustments, End of Day, Practice Guide.
- [src/visual.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/visual.js) & [src/style.css](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/style.css) — Offline SVG icons, Madrid skyline illustration, layout, and print styling.
- [src/Haven.cs](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/Haven.cs) — .NET Framework 4.8 WinForms host embedding WebView2 on virtual origin `https://haven.example`.
- [src/Installer.cs](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/Installer.cs) — Standalone per-user Windows `Setup.exe` installer and uninstaller with embedded portable payload (supports GUI, `/quiet`, and `/uninstall`).
- [src/setup.wxs](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/setup.wxs) & [src/welcome.rtf](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/welcome.rtf) — Per-user WiX v3 Windows Installer definition (13 files).

> **Disclaimer:** Independent educational simulator informed by public workflow documentation (e.g., [Oracle OPERA Cloud 26.5 docs](https://docs.oracle.com/en/industries/hospitality/opera-cloud/26.5/ocsuh/index.html)). Not affiliated with, endorsed by, or certified by Oracle. Never enter real guest, ID, or payment information.
