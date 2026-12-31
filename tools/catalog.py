"""Build an OPERA Cloud release concordance from public Oracle documentation link IDs.

Reads cached Table of Contents HTML files from `.build/docs/<version>.htm` (downloading
them with curl.exe if absent), maps document IDs across 23 releases (21.4 to 26.5),
merges verified screen coverage rows from `tools/screens.tsv`, and emits the standalone
interactive HTML report at `dist/OPERA-Cloud-26.5-Map-1.0.0.html`.
"""
from pathlib import Path
from collections import Counter
import json
import csv
import html
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".build" / "docs"
BASE = "https://docs.oracle.com/en/industries/hospitality/opera-cloud/"
VERSIONS = (
    "21.4 21.5 22.2 22.3 22.5 23.1 23.2 23.4 23.5 "
    "24.1 24.2 24.3 24.4 25.1 25.2 25.3 25.4 25.5 "
    "26.1 26.2 26.3 26.4 26.5"
).split()

# Explicit partial-exercise links only. Presence here does not imply full screen parity.
EXERCISES = {
    "t_checking_out_guests_early": "In House → Check Out Early · no penalty",
    "t_arrivals_and_in-house_reversing_check_in": "In House → Reverse Check In",
    "t_blocks_managing_room_and_rate_grid": "Bookings → Manage Blocks · one type per allocation",
    "t_managing_channel_inventory_": "Channel → Channel Inventory · simulated sales",
    "t_managing_channel_sell_limits": "Channel → Channel Sell Limits · fixed caps",
    "t_getting_started_viewing_floor_plans": "Inventory → Floor Plan · room status grid",
    "c_home_dashboard": "Dashboard · four lists and room status",
    "c_getting_started_quick_launch": "F2 · internal route search",
    "t_creating_profiles": "Client Relations → Profiles · guest, company & agent records",
    "t_managing_profiles": "Client Relations → Profiles · search, filter, edit and history",
    "t_adding_profile_communications": "Profile · single email and telephone",
    "t_create_manage_adding_guest_preferences_to_profiles": "Profile · free-text preferences",
    "t_booking_reservations_booking_a_reservation": "Bookings → Look to Book · simulated rate plans",
    "c_managing_reservations_managing_reservations": "Bookings → Manage Reservation",
    "t_managing_reservations_assigning_rooms_to_a_reservation": "Reservation → Assign room",
    "t_managing_reservations_deposit_payments": "Reservation → Deposit payments",
    "t_managing_reservations_messages": "Front Desk → Guest Messages",
    "t_arrivals_in-house_setting_guest_wake_up_calls": "Front Desk → Wake Up Calls",
    "t_checking_in_reservations": "Front Desk → Arrivals → Check In",
    "t_checking_out_reservations": "Front Desk → Departures → Billing",
    "t_housekeeping_using_the_housekeeping_board": "Inventory → Housekeeping Board · individual & bulk",
    "t_availability_viewing_room_availabillity": "Inventory → Property Availability & House Status (Shift+F3)",
    "t_viewing_inventory_and_rate_availability": "Look to Book · sample rates",
    "c_postings_adjustments_postings_adjustments_and_payments_ch": "Financials → Billing · charges, adjustments & payments",
    "t_manage_billing_researching_transactions": "Financials → Transaction Research · journal only",
    "t_endofday_running_end_of_day": "Financials → Manage End of Day · simplified audit",
    "t_managing_reservation_alerts": "Bookings → Reservation Alerts · surfaced at check-in & billing",
    "t_managing_reservations_adding_traces_to_reservations": "Front Desk → Traces · departmental follow-up",
    "t_managing_all_reservation_and_block_traces": "Front Desk → Traces Workspace · property-wide list",
    "t_departures_reinstating_checked_out_reservations": "Front Desk → Checked Out → Reinstate Checked Out",
    "t_admin_financial_cashiering_creating_adjustment_reason_codes": "Financials → Billing → Adjust / Rebate",
    "t_managing_reservations_shares": "Bookings → Room Shares · shared physical room",
    "t_housekeeping_out_of_service": "Inventory → Out of Service · sellable maintenance status",
    "t_tasksheets_managing_task_sheets": "Inventory → Task Sheets · attendant assignments & credits",
    "t_housekeeping_viewing_room_discrepancies": "Inventory → Discrepancies · Skip / Sleep resolution",
    "t_postings_adjustments_posting_fixed_charges": "Bookings → Fixed Charges · Daily / Once auto-posting",
    "c_accounts_receivable_accounts_receivable_ch": "Financials → Accounts Receivable & Direct Bill",
    "c_reports_trial_balance_report_trial_balance": "Reports → Trial Balance · net postings by category",
    "c_cashiering_finance_cashier_login": "Financials → Cashier Closure · shift count & variance",
    "c_admin_financial_cashiering_about_credit_card_authorization_rules": "Financials → Card Pre-Authorization hold",
}


def load(version):
    """Load and parse one Oracle Cloud version's toc.htm into {doc_id: area}."""
    path = CACHE / (version + ".htm")
    if not path.exists():
        subprocess.run(
            [
                "curl.exe", "-fsSL", "--max-time", "25", "--max-redirs", "4",
                BASE + version + "/ocsuh/toc.htm", "-o", str(path),
            ],
            check=True,
        )
    source = path.read_text(encoding="utf-8")
    if 'opera-cloud/' + version + '"' not in source or "Table of Contents" not in source:
        raise ValueError(f"Unverified version {version}")
    area = "Introduction"
    entries = {}
    for href, body in re.findall(r'<a href="([^"]+)">(.*?)</a>', source, re.S):
        doc = href.split("#")[0]
        if not re.fullmatch(r'[\w.-]+\.htm', doc):
            continue
        if 'class="secnum"' in body or doc.startswith("part_"):
            area = re.sub(r"^(part|ch|c|t|r)_", "", doc[:-4]).replace("_", " ").replace("-", " ").title()
        entries.setdefault(doc[:-4], area)
    if len(entries) < 500:
        raise ValueError("Incomplete index")
    return entries


# Build the cross-version document matrix.
CACHE.mkdir(parents=True, exist_ok=True)
data = {}
for v in VERSIONS:
    index = load(v)
    print(v, len(index))
    for doc, area in index.items():
        data.setdefault(doc, {}).setdefault(area, []).append(v)

# Validate every anchor listed in tools/screens.tsv against Oracle 26.5.
screen_rows = []
with (ROOT / "tools" / "screens.tsv").open(encoding="utf-8") as file:
    for area, screen, doc, check, gap in list(csv.reader(file, delimiter="\t"))[1:]:
        if doc not in index:
            raise ValueError(f"No guide anchor for {doc}")
        EXERCISES.setdefault(doc, area + " → " + screen)
        url = BASE + "26.5/ocsuh/" + doc + ".htm"
        screen_rows.append(
            f'<tr><td>{html.escape(area)}<br><a href="{url}" target="_blank" rel="noopener">'
            f'{html.escape(screen)}</a></td><td>{html.escape(check)}</td><td>{html.escape(gap)}</td></tr>'
        )

print("Distinct document IDs", len(data), "Linked exercises", len(set(index) & EXERCISES.keys()))
print("Area names", Counter(index.values()))

# Inject JSON payload and HTML screen rows into the report template.
payload = [[doc, areas, EXERCISES.get(doc, "")] for doc, areas in sorted(data.items())]
template = (ROOT / "tools" / "catalog.html").read_text(encoding="utf-8")
result = (
    template.replace("/*DATA*/", json.dumps(payload, separators=(",", ":")))
    .replace("/*RELEASES*/", json.dumps(VERSIONS))
    .replace("<!--SCREENS-->", "".join(screen_rows))
)
(ROOT / "dist").mkdir(exist_ok=True)
(ROOT / "dist" / "OPERA-Cloud-26.5-Map-1.0.0.html").write_text(result, encoding="utf-8")
