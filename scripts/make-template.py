"""Builds the standard migration workbook from the importer's own field definitions.

    python3 scripts/make-template.py        (needs: pip install openpyxl, and npm install)

Writes public/templates/migration-template.xlsx (blank) and public/templates/migration-template-example.xlsx
(linked sample rows), then runs the example through the real bulk planner (scripts/template.ts check).
Re-run after changing any file in src/lib/entities/fields/.
"""
import json
import subprocess
import sys
from datetime import date
from pathlib import Path

from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.worksheet.table import Table, TableStyleInfo

ROOT = Path(__file__).resolve().parent.parent
TSX = str(ROOT / "node_modules" / ".bin" / "tsx")
OUT = ROOT / "public" / "templates"  # served at /templates/…, downloaded from the Bulk import page
LAST_ROW = 5000  # dropdowns and formats cover this many data rows
TABLE_ROWS = 300  # empty banded rows pre-drawn in each Excel Table; it grows on its own when typed/pasted past
TABLE_STYLE = "TableStyleMedium2"

FONT = "Arial"
NAVY, RED, GOLD, GREY = "1F3864", "C00000", "BF8F00", "595959"
FILL_KEY = PatternFill("solid", fgColor="FFF2CC")   # Legacy ID: links tabs together
FILL_REQ = PatternFill("solid", fgColor="F8CBAD")   # required
FILL_OPT = PatternFill("solid", fgColor="D9E1F2")   # optional
FILL_TITLE = PatternFill("solid", fgColor=NAVY)
THIN = Side(style="thin", color="BFBFBF")
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

# Required by a row rule rather than `required: true` (see the *ValidateRow functions).
SOFT_REQUIRED = {"clients": {"firstName"}}
# Dropdowns. Warning style: other values are still allowed (the importer normalises e.g. "Zelle").
CHOICES = {
    ("invoices", "type"): ["Invoice", "Estimate"],
    ("payments", "type"): ["Card", "Check", "Cash", "Other"],
    ("payments", "cardType"): ["Visa", "Mastercard", "Amex", "Discover"],
}
# Columns whose value must already exist on another tab: (tab, column letter of the target field).
LINKS = {
    ("vehicles", "clientRef"): ("clients", "legacyId"),
    ("leads", "clientRef"): ("clients", "legacyId"),
    ("materials", "vendor"): ("vendors", "companyName"),
    ("invoices", "clientRef"): ("clients", "legacyId"),
    ("invoices", "vehicleRef"): ("vehicles", "legacyId"),
    ("invoices", "serviceRef"): ("services", "legacyId"),
    ("invoices", "materialVendor"): ("vendors", "companyName"),
    ("payments", "invoiceRef"): ("invoices", "legacyId"),
}
# The bulk planner moves a mapped invoice "Shop column" onto Status (it must match a board title),
# so the template leaves it out; set it per import in the single-entity wizard if needed.
SKIP = {("invoices", "column")}
# Header text when the label collides with another field's alias ("Description" is an alias of the service Name).
HEADER = {("services", "description"): "Service description"}

FORMAT = {"date": "yyyy-mm-dd", "decimal": "0.00", "int": "0", "boolean": "General"}

D = date
EXAMPLES = {
    "vendors": [
        dict(legacyId="V-001", companyName="NAPA Auto Parts", name="Gary Holt", website="napaonline.com", email="orders@napa.example.com", phone="(555) 201-3300", countryCode="US", address="12 Industrial Way", city="Springfield", state="IL", zip="62701", notes="Net 30"),
        dict(legacyId="V-002", companyName="WorldPac", name="Dana Price", phone="555-201-4400", city="Newark", state="CA", zip="94560"),
    ],
    "clients": [
        dict(legacyId="C-1001", firstName="John", lastName="Smith", email="john.smith@example.com", mobile="(555) 100-0001", countryCode="US", address="100 Oak St", city="Springfield", state="IL", zip="62701", isFleet="No", source="Google", tag="VIP", createdAt=D(2019, 3, 14), notes="Prefers text"),
        dict(legacyId="C-1002", firstName="Maria", lastName="Garcia", email="maria@andersonplumbing.example.com", mobile="555-100-0002", customerCompany="Anderson Plumbing LLC", isFleet="Yes", address="7 Elm Ave", city="Decatur", state="IL", zip="62521", source="Referral", createdAt=D(2021, 6, 2)),
    ],
    "vehicles": [
        dict(legacyId="VH-501", clientRef="C-1001", year=2018, make="Toyota", model="Camry", submodel="LE", type="Sedan", transmission="Automatic", engineSize="2.5L I4", license="IL AB1234", clientName="John Smith", vin="4T1B11HK5JU123456", color="Silver", createdAt=D(2019, 3, 14)),
        dict(legacyId="VH-502", clientRef="C-1002", year=2020, make="Ford", model="F-150", submodel="XLT", type="Pickup", engineSize="3.5L V6", license="IL FL0002", clientName="Maria Garcia", vin="1FTEW1E50LFA12345", color="White", notes="Fleet unit 2"),
    ],
    "leads": [
        dict(legacyId="L-1", clientName="Peter Parker", clientEmail="peter.parker@example.com", clientPhone="(555) 300-1111", countryCode="US", vehicleInfo="2014 Subaru Outback", services="Oil change, tire rotation", source="Website", comments="Wants Saturday", tags="web", createdAt=D(2024, 3, 14)),
        dict(legacyId="L-2", clientName="John Smith", clientEmail="john.smith@example.com", clientRef="C-1001", vehicleInfo="2018 Toyota Camry", services="Brake noise", source="Phone", createdAt=D(2024, 3, 15)),
    ],
    "services": [
        dict(legacyId="S-1", name="Oil Change", description="Synthetic oil and filter, 21-point inspection", category="Maintenance", canned="Yes"),
        dict(legacyId="S-2", name="Brake Job", description="Pads and rotor inspection, per axle", category="Brakes", canned="Yes"),
    ],
    "labor": [
        dict(legacyId="LB-1", name="Oil & filter change", category="Maintenance", hours=0.5, charge=120, discount=0, cannedLabor="Yes", tags="maintenance"),
        dict(legacyId="LB-2", name="Brake pad replacement (axle)", category="Brakes", hours=1.5, charge=120, cannedLabor="Yes", tags="brakes, front"),
    ],
    "materials": [
        dict(legacyId="P-1001", name="5W-30 Synthetic Oil 5qt", vendor="NAPA Auto Parts", category="Fluids", quantity=1, cost=18.5, sell=34.99, tags="oil"),
        dict(legacyId="P-1002", name="Ceramic Brake Pads (Front)", vendor="WorldPac", category="Brakes", quantity=1, cost=32, sell=69.95, discount=0),
    ],
    # One row per line item; header columns are read from each invoice's first row.
    "invoices": [
        dict(legacyId="10001", type="Invoice", clientRef="C-1001", clientName="John Smith", vehicleRef="VH-501", status="Paid", date=D(2024, 1, 5), dueDate=D(2024, 1, 5), taxRate=7.5, serviceRef="S-1", serviceName="Oil Change", laborName="Oil & filter change", laborHours=0.5, laborRate=120),
        dict(legacyId="10001", type="Invoice", clientRef="C-1001", vehicleRef="VH-501", serviceRef="S-1", serviceName="Oil Change", materialName="5W-30 Synthetic Oil 5qt", materialQty=1, materialCost=18.5, materialSell=34.99, materialVendor="NAPA Auto Parts"),
        dict(legacyId="10002", type="Invoice", clientRef="C-1002", vehicleRef="VH-502", status="Partially Paid", date=D(2024, 1, 12), taxAmount=12.3, internalNotes="Customer waited", serviceRef="S-2", serviceName="Brake Job", laborName="Brake pad replacement (axle)", laborHours=1.5, laborRate=120, itemDiscount=10),
        dict(legacyId="10002", type="Invoice", clientRef="C-1002", vehicleRef="VH-502", serviceRef="S-2", serviceName="Brake Job", materialName="Ceramic Brake Pads (Front)", materialQty=1, materialCost=32, materialSell=69.95, materialVendor="WorldPac"),
        dict(legacyId="E-2001", type="Estimate", clientRef="C-1001", vehicleRef="VH-501", date=D(2024, 2, 1), customerNotes="Valid for 30 days", serviceName="Timing Belt", serviceDescription="Belt, tensioner and water pump", laborName="Timing belt R&R", laborHours=4.5, laborRate=135),
    ],
    "payments": [
        dict(legacyId="PAY-1", invoiceRef="10001", date=D(2024, 1, 5), amount=99.89, type="Card", cardType="Visa", cardLast4="4242"),
        dict(legacyId="PAY-2", invoiceRef="10002", date=D(2024, 1, 12), amount=200, type="Cash", notes="Deposit at drop-off"),
        dict(legacyId="PAY-3", invoiceRef="10002", date=D(2024, 1, 14), amount=150, type="Check", checkNumber="4471"),
    ],
}


def run_tsx(*args):
    return subprocess.run([TSX, str(ROOT / "scripts" / "template.ts"), *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout


def columns(meta):
    return [f for f in meta["fields"] if (meta["key"], f["key"]) not in SKIP]


def is_required(meta, f):
    return f.get("required") or f["key"] in SOFT_REQUIRED.get(meta["key"], ())


def header_text(meta, f):
    return HEADER.get((meta["key"], f["key"]), f["label"]) + (" *" if is_required(meta, f) else "")


def note(meta, f):
    lines = [f["description"]]
    if f["key"] == meta.get("legacyKey"):
        lines.append("Fill on EVERY row, unique per record (invoices: repeat it on each line item). Other tabs link to it.")
    if f["type"] == "boolean":
        lines.append("Yes / No.")
    if f["type"] == "date":
        lines.append("Format YYYY-MM-DD.")
    if f.get("max"):
        lines.append(f"Max {f['max']} characters.")
    if f.get("maxValue") is not None and f["type"] == "decimal":
        lines.append(f"Max {f['maxValue']:,}.")
    link = LINKS.get((meta["key"], f["key"]))
    if link:
        lines.append(f"Must match a value in the {link[0].title()} tab.")
    return "\n".join(lines)


def letter_of(metas, entity, field):
    cols = columns(metas[entity])
    return get_column_letter([c["key"] for c in cols].index(field) + 1)


def add_table(ws, name, ncols, last_row):
    t = Table(displayName=name, ref=f"A1:{get_column_letter(ncols)}{last_row}")
    t.tableStyleInfo = TableStyleInfo(name=TABLE_STYLE, showRowStripes=True)
    ws.add_table(t)  # the table brings its own filter buttons; never also set ws.auto_filter (Excel then "repairs" the file)


def data_tab(wb, metas, meta, rows):
    ws = wb.create_sheet(meta["key"].title())
    ws.sheet_properties.tabColor = NAVY
    cols = columns(meta)
    heads = [header_text(meta, f) for f in cols]
    assert len(set(heads)) == len(heads), f"{meta['key']}: duplicate headers break the Excel Table"
    for i, f in enumerate(cols, 1):
        c = ws.cell(row=1, column=i, value=header_text(meta, f))
        key = f["key"] == meta.get("legacyKey")
        c.fill = FILL_KEY if key else FILL_REQ if is_required(meta, f) else FILL_OPT
        c.font = Font(name=FONT, bold=True, color=RED if is_required(meta, f) else "000000")
        c.alignment = Alignment(vertical="center", wrap_text=True)
        c.border = BOX
        c.comment = Comment(note(meta, f), "Migration template", width=320, height=140)
        letter = get_column_letter(i)
        ws.column_dimensions[letter].width = max(12, min(34, len(c.value) + 4))
        # Column-wide format, so Excel applies it to whatever is typed; text keeps ZIPs, phones and ids as typed.
        ws.column_dimensions[letter].number_format = FORMAT.get(f["type"], "@")

        dv = None
        choices = ["Yes", "No"] if f["type"] == "boolean" else CHOICES.get((meta["key"], f["key"]))
        link = LINKS.get((meta["key"], f["key"]))
        if choices:
            dv = DataValidation(type="list", formula1='"' + ",".join(choices) + '"')
        elif link:
            col = letter_of(metas, *link)
            dv = DataValidation(type="list", formula1=f"{link[0].title()}!${col}$2:${col}${LAST_ROW}")
        if dv:
            dv.errorStyle = "warning"
            dv.error = "Not in the list. Keep it only if you are sure (the importer will warn or create it)."
            dv.errorTitle = f["label"]
            dv.add(f"{letter}2:{letter}{LAST_ROW}")
            ws.add_data_validation(dv)

    for r, row in enumerate(rows, 2):
        for i, f in enumerate(cols, 1):
            c = ws.cell(row=r, column=i, value=row.get(f["key"]))
            c.font = Font(name=FONT)
            c.number_format = FORMAT.get(f["type"], "@")
    ws.row_dimensions[1].height = 32
    ws.freeze_panes = "B2"
    add_table(ws, "tbl" + meta["key"].title(), len(cols), max(TABLE_ROWS, len(rows)) + 1)


def instructions(wb, metas):
    ws = wb.active
    ws.title = "Instructions"
    ws.sheet_properties.tabColor = GOLD
    ws.sheet_view.showGridLines = False
    widths = {"A": 16, "B": 26, "C": 11, "D": 10, "E": 90}
    for k, v in widths.items():
        ws.column_dimensions[k].width = v
    r = 1

    def put(text, *, size=10, bold=False, color="000000", fill=None, col=1):
        nonlocal r
        c = ws.cell(row=r, column=col, value=text)
        c.font = Font(name=FONT, size=size, bold=bold, color=color)
        c.alignment = Alignment(wrap_text=col == 5 or text is None or len(str(text)) < 120, vertical="top")
        if fill:
            for cc in range(1, 6):
                ws.cell(row=r, column=cc).fill = fill
        return c

    put("AWX Migrator: standard migration workbook", size=16, bold=True, color="FFFFFF", fill=FILL_TITLE); r += 1
    put("Fill one tab per kind of record, then upload the whole file on the Bulk import page (or one tab at a time in its import wizard).", color=GREY); r += 2

    put("How to fill it in", size=12, bold=True, color=NAVY); r += 1
    steps = [
        "0. ONE WORKBOOK PER COMPANY. Everything in this file is imported into the company selected in the migrator's top bar; select it before uploading.",
        "1. Keep the tab names and the header row exactly as they are. Do not add rows above the headers.",
        "2. One record per row. Delete or leave empty any tab you are not migrating. Extra columns of your own are ignored.",
        "3. Legacy ID (yellow) is the record's id from the old system. Fill it on every row, unique per record. Other tabs use it to link records.",
        "4. Link records by those ids: Vehicles.Client legacy ID = Clients.Legacy ID, Invoices.Vehicle legacy ID = Vehicles.Legacy ID, Payments.Invoice number = Invoices.Invoice number.",
        "5. Invoices & estimates: ONE ROW PER LINE ITEM. Repeat the invoice number (and client/vehicle) on each line; dates, status, tax and totals are read from the invoice's first row.",
        "6. Dates as YYYY-MM-DD. Money as plain numbers (120 or 120.50); $ and commas are tolerated. Phones in any format; they are stored as digits.",
        "7. If you import Payments, leave Invoices.Amount paid empty: the invoice's paid total is recalculated from the payment rows.",
        "8. Dropdowns suggest the expected values; a value outside the list is allowed but checked at import.",
        "9. Always run the dry run first: it shows every error per cell before anything is written, and committed runs can be rolled back.",
    ]
    for s in steps:
        put(s, col=1); ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5); ws.row_dimensions[r].height = 28; r += 1
    r += 1

    put("Header colours", size=12, bold=True, color=NAVY); r += 1
    for fill, label in [(FILL_KEY, "Legacy ID: the record's id in the old system (fill on every row)"), (FILL_REQ, "Required (red text, marked *): the row fails without it"), (FILL_OPT, "Optional: fill when you have it")]:
        ws.cell(row=r, column=1).fill = fill
        put(label, col=2); ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=5); r += 1
    put("Hover a header cell to see its rules.", color=GREY); r += 2

    put("Import order (the bulk importer follows it automatically)", size=12, bold=True, color=NAVY); r += 1
    for i, m in enumerate(metas.values(), 1):
        deps = ", ".join(d.title() for d in m["dependsOn"]) or "nothing"
        c = put(f"{i}. {m['key'].title()}", bold=True, color="0563C1")
        c.hyperlink = f"#'{m['key'].title()}'!A2"  # click to jump to the tab
        put(f"{m['description']}  Needs: {deps}.  Duplicates: {m['matchHint']}", col=2)
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=5); ws.row_dimensions[r].height = 42; r += 1
    r += 1

    put("Column reference", size=12, bold=True, color=NAVY); r += 1
    ref_top = r
    for i, h in enumerate(["Tab", "Column", "Required", "Type", "Rules"], 1):
        c = ws.cell(row=r, column=i, value=h)
        c.font = Font(name=FONT, bold=True, color="FFFFFF")
    r += 1
    for m in metas.values():
        for f in columns(m):
            vals = [m["key"].title(), header_text(m, f).rstrip(" *"), "Yes" if is_required(m, f) else "", f["type"], note(m, f).replace("\n", " ")]
            for i, v in enumerate(vals, 1):
                c = ws.cell(row=r, column=i, value=v)
                c.font = Font(name=FONT, size=9, bold=i == 2)
                c.alignment = Alignment(wrap_text=True, vertical="top")
            r += 1
    t = Table(displayName="tblColumnReference", ref=f"A{ref_top}:E{r - 1}")
    t.tableStyleInfo = TableStyleInfo(name="TableStyleLight9", showRowStripes=True)
    ws.add_table(t)
    ws.freeze_panes = "A3"


def build(path, with_examples):
    metas = {m["key"]: m for m in json.loads(run_tsx("fields"))}
    wb = Workbook()
    instructions(wb, metas)
    for key, meta in metas.items():
        data_tab(wb, metas, meta, EXAMPLES[key] if with_examples else [])
    wb.save(path)
    print(f"wrote {path.relative_to(ROOT)}")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    build(OUT / "migration-template.xlsx", with_examples=False)
    example = OUT / "migration-template-example.xlsx"
    build(example, with_examples=True)
    try:
        print(run_tsx("check", str(example)), end="")
    except subprocess.CalledProcessError as e:
        sys.exit(f"{e.stdout}\nTEMPLATE CHECK FAILED:\n{e.stderr}")
