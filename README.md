# Haven PMS Training • 1.0.0 (Complete Edition)

Independent, fully offline hotel property management training software for Windows x64, modeled on end-to-end Oracle OPERA Cloud workflows for a simulated 32-room Madrid hotel (`Hotel Alameda Madrid`). Uses fictional guests only and starts on **31 December 2026** so the first End of Day audit rolls into a new year.

## Download & Install (Windows x64)

Download ready-to-run installers directly from the [GitHub Releases](https://github.com/focusa2z/haven-pms-training/releases/latest) page:

- **One-Click Installer (Recommended):** [HavenPMS-1.0.0-Setup.exe](https://github.com/focusa2z/haven-pms-training/releases/latest/download/HavenPMS-1.0.0-Setup.exe) — Standalone per-user Windows 10/11 x64 installer (no admin rights needed, works even if Windows Installer service is disabled). Installs to `%LOCALAPPDATA%\Programs\HavenPMS`, creates Desktop & Start Menu shortcuts, registers in **Windows Settings → Apps → Installed apps** with a clean uninstaller, and preserves trainee data in `%LOCALAPPDATA%\HavenPMS\Profiles`.
- **Windows MSI Installer (Enterprise / GPO):** [HavenPMS-1.0.0-Setup.msi](https://github.com/focusa2z/haven-pms-training/releases/latest/download/HavenPMS-1.0.0-Setup.msi)
- **Portable ZIP (Zero Install):** [HavenPMS-1.0.0-Portable.zip](https://github.com/focusa2z/haven-pms-training/releases/latest/download/HavenPMS-1.0.0-Portable.zip)
- **OPERA Cloud 26.5 Coverage Map:** [OPERA-Cloud-26.5-Map-1.0.0.html](https://github.com/focusa2z/haven-pms-training/releases/latest/download/OPERA-Cloud-26.5-Map-1.0.0.html)
- **Checksums:** [SHA256SUMS.txt](https://github.com/focusa2z/haven-pms-training/releases/latest/download/SHA256SUMS.txt)

> Silent flags for `Setup.exe`: run `HavenPMS-1.0.0-Setup.exe /quiet` to install silently, or `"%LOCALAPPDATA%\Programs\HavenPMS\Uninstall.exe" /uninstall /quiet` to remove cleanly while keeping trainee profiles.

### Prerequisites
- Windows 10 or 11 (x64)
- .NET Framework 4.8+
- [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)

Runs **100% offline** with no server, browser window, or login required.

## Complete Feature Suite (`v1.0.0`)

| Area | Implemented Workflows |
| --- | --- |
| **Client Relations** | Guest, **Company**, and **Travel Agent** profiles; search & type filter; VIP, preferences, contact fields, stay history |
| **Bookings & Sales** | Look to Book Sales Screen (BAR/CORP/ADV, Breakfast/Parking packages, 1–4 rooms), Manage Reservation, Copy, Cancel & Reinstate, No Shows, Deposits & Refunds, **Fixed Charges** (Daily / Once auto-posted at Night Audit), **Room Shares** (shared physical room without double-counting inventory), **Group Blocks** (create/pickup/release) |
| **Front Desk** | Arrivals, In House, Departures, Queue, Checked Out, **Same-Day Checked-Out Reinstatement**, Check-In with alerts/ID/privacy/Do Not Move, Room Assignment & **Batch Auto-Assign Ready Rooms**, Available Room Search (**with Room Features filter**), **Cross-Type Room Upgrade** (complimentary or repriced), Reverse Check-In, Move Room, Extend Stay, Early Check-Out, Guest Messages, Wake-Up Calls, **Reservation Alerts**, **Departmental Traces & Traces Workspace**, Registration Card, Timeline Calendar |
| **Inventory & Housekeeping** | **House Status (`Shift+F3`)**, 7-night Property Availability, Housekeeping Board, **Bulk Update Status**, Floor Plan, **Task Sheets** (attendant assignment, credits, Clean/Inspected completion), **Discrepancies** (Skip / Sleep flagging & resolution), Out of Order (reason + return date), **Out of Service** (sellable maintenance status) |
| **Financials & Cashiering** | 8-window Billing, Charges, **Split Charge**, **Adjustments / Rebates**, Partial/Full Payments, Transfers, **Routing Instructions** (W1 → W2–W8, % / amount caps, Company/Agent payees), **Cross-Room Routing**, **Card Pre-Authorization Hold**, **Direct Bill & Accounts Receivable** invoicing/settlement, **Cashier Shift Closure** (cash/card variance & float rollover), Folio History, Transaction Research, single-step End of Day (Night Audit) |
| **Channel & Reports** | Channel Inventory & weekday-based Sell Limits (`Website`, `Travel agent`), **10 Reports** (incl. **Trial balance** & **AR aging**), Print Preview, **Offline CSV Export**, Changes Log, 8 isolated trainee slots, **5 core + 6 advanced guided exercises** |

## Build, Test & Package

Compatible with **Windows PowerShell 5.1** and PowerShell 7+.

```powershell
# 1. Build Setup.exe, Setup.msi, Portable.zip, and SHA256SUMS.txt
powershell -ExecutionPolicy Bypass -File .\build.ps1

# 2. Verify all 14 MSI payload hashes, rebuild Portable ZIP, and run WebView2 smoke test
powershell -ExecutionPolicy Bypass -File .\tests\package.ps1

# 3. Run all unit tests (engine, operations, routing, advanced, complete)
node --test tests\engine.test.js tests\operations.test.js tests\routing.test.js tests\advanced.test.js tests\complete.test.js

# 4. Run end-to-end Playwright UI & route tests
node tests\ui.js
node tests\routes.js

# 5. Regenerate OPERA Cloud 26.5 documentation coverage map
python tools\catalog.py

# 6. Update local workspace folder copy (preserves StudentData)
powershell -ExecutionPolicy Bypass -File .\Install-Local.ps1
```

## Architecture & Source Files

- [src/engine.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/engine.js) — Immutable simulation engine, integer UTC days, integer euro cents, validation, and idempotent schema upgrades.
- [src/workspace.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/workspace.js) — Menu/Quick Launch (`F2`), `Shift+F3` House Status shortcut, Profiles, Look to Book, Alerts, Traces, Routing, 10 Reports.
- [src/inventory.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/inventory.js) — House Status, Floor Plan, Group Blocks, Channel Inventory & Sell Limits, Available Room Search with features.
- [src/operations.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/operations.js) — Task Sheets, Discrepancies, Cashier Closure, Accounts Receivable, Direct Bill, Room Shares, Upgrades, Fixed Charges, Card Pre-Auth, Cross-Room Routing, Split Charge, CSV Export.
- [src/app.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/app.js) — IndexedDB persistence with revision locking, UI rendering, Housekeeping Board (+ Bulk Update & OOS), Billing, End of Day, Practice Guide.
- [src/visual.js](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/visual.js) & [src/style.css](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/style.css) — Offline SVG icons, Madrid skyline illustration, layout, and print styling.
- [src/Haven.cs](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/Haven.cs) — .NET Framework 4.8 WinForms host embedding WebView2 on virtual origin `https://haven.example`.
- [src/Installer.cs](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/Installer.cs) — Standalone per-user Windows `Setup.exe` installer/uninstaller (GUI, `/quiet`, `/uninstall`).
- [src/setup.wxs](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/setup.wxs) & [src/welcome.rtf](file:///c:/Users/facil/Desktop/OPRA%20CLOUD/src/welcome.rtf) — Per-user WiX v3 Windows Installer definition (14 files).

> **Disclaimer:** Independent educational simulator informed by public workflow documentation (e.g., [Oracle OPERA Cloud 26.5 docs](https://docs.oracle.com/en/industries/hospitality/opera-cloud/26.5/ocsuh/index.html)). Not affiliated with, endorsed by, or certified by Oracle. Never enter real guest, ID, or payment information.
