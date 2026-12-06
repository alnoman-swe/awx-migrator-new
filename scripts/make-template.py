"""Builds the standard migration workbook from the importer's own field definitions.

    python3 scripts/make-template.py        (needs: pip install openpyxl, and npm install)

Writes public/templates/migration-template.xlsx (blank) and public/templates/migration-template-example.xlsx
(linked sample rows), then runs the example through the real bulk planner (scripts/template.ts check) and, with
DATABASE_URL=<local test DB> set, imports it into that DB and rolls back (scripts/template.ts db).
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
TABLE_STYLE = "TableStyleLight1"  # quiet banding; the header cells carry their own colours

FONT = "Calibri"
NAVY, AMBER, SLATE, INK, GREY, LINK = "1C1C3A", "B45309", "E2E5EE", "1E203C", "6B7085", "3B4CCA"
WHITE = "FFFFFF"
FILL_KEY = PatternFill("solid", fgColor=AMBER)    # Legacy ID: links tabs together
FILL_REQ = PatternFill("solid", fgColor=NAVY)     # required
FILL_OPT = PatternFill("solid", fgColor=SLATE)    # optional
FILL_TITLE = PatternFill("solid", fgColor=NAVY)
FILL_SOFT = PatternFill("solid", fgColor="F5F6FA")
THIN = Side(style="thin", color="C9CCD8")
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
UNDER = Border(bottom=Side(style="medium", color=NAVY))
# Tab colour per import phase, so the order reads at a glance along the sheet tabs.
PHASE_COLORS = ["2F5597", "4472C4", "7F9FD8", "B4C7E7"]
WIDTH = {"email": 30, "text": 40, "date": 13, "boolean": 10, "decimal": 13, "int": 9, "phone": 17}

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


def limit_rule(meta, f):
    """Excel validation mirroring the importer's hard limits (the DB column sizes). None when there is no limit."""
    if f["type"] == "decimal":
        top = f.get("maxValue", 1e15)
        return DataValidation(type="decimal", operator="between", formula1=str(-top), formula2=str(top)), f"A number up to {top:,}."
    if f["type"] == "int" and f["key"].lower().endswith("year"):
        return DataValidation(type="whole", operator="between", formula1="1900", formula2=str(date.today().year + 2)), "A 4-digit year."
    if f["type"] == "int":
        return DataValidation(type="whole", operator="between", formula1="-2147483648", formula2="2147483647"), "A whole number."
    if f["type"] == "date":
        return DataValidation(type="date", operator="between", formula1="1", formula2="73051"), "A date, YYYY-MM-DD."  # 1900-01-01..2099-12-31
    if f.get("max"):
        return DataValidation(type="textLength", operator="lessThanOrEqual", formula1=str(f["max"])), f"Up to {f['max']} characters."
    return None


def letter_of(metas, entity, field):
    cols = columns(metas[entity])
    return get_column_letter([c["key"] for c in cols].index(field) + 1)


def add_table(ws, name, ncols, last_row):
    t = Table(displayName=name, ref=f"A1:{get_column_letter(ncols)}{last_row}")
    t.tableStyleInfo = TableStyleInfo(name=TABLE_STYLE, showRowStripes=True)
    ws.add_table(t)  # the table brings its own filter buttons; never also set ws.auto_filter (Excel then "repairs" the file)


def data_tab(wb, metas, meta, rows, tier):
    ws = wb.create_sheet(meta["key"].title())
    ws.sheet_properties.tabColor = PHASE_COLORS[min(tier, len(PHASE_COLORS) - 1)]
    cols = columns(meta)
    heads = [header_text(meta, f) for f in cols]
    assert len(set(heads)) == len(heads), f"{meta['key']}: duplicate headers break the Excel Table"
    for i, f in enumerate(cols, 1):
        c = ws.cell(row=1, column=i, value=heads[i - 1])
        key, req = f["key"] == meta.get("legacyKey"), is_required(meta, f)
        c.fill = FILL_KEY if key else FILL_REQ if req else FILL_OPT
        c.font = Font(name=FONT, size=11, bold=True, color=WHITE if key or req else INK)
        c.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True, indent=1)
        c.border = BOX
        c.comment = Comment(note(meta, f), "Autoworx", width=320, height=140)
        letter = get_column_letter(i)
        ws.column_dimensions[letter].width = max(WIDTH.get(f["type"], 18), min(36, len(c.value) + 5))
        # Column-wide format, so Excel applies it to whatever is typed; text keeps ZIPs, phones and ids as typed.
        ws.column_dimensions[letter].number_format = FORMAT.get(f["type"], "@")

        # One validation per cell: a dropdown wins, else the hard limit the database enforces.
        choices = ["Yes", "No"] if f["type"] == "boolean" else CHOICES.get((meta["key"], f["key"]))
        link = LINKS.get((meta["key"], f["key"]))
        if choices or link:
            if choices:
                dv = DataValidation(type="list", formula1='"' + ",".join(choices) + '"')
            else:
                col = letter_of(metas, *link)
                dv = DataValidation(type="list", formula1=f"{link[0].title()}!${col}$2:${col}${LAST_ROW}")
            dv.errorStyle = "warning"  # the importer normalises close values (e.g. "Zelle"), so only warn
            dv.error = "Not in the list. Keep it only if you are sure; it is checked at import."
            hint = f"Pick from the list{f' (from the {link[0].title()} tab)' if link else ''}."
        else:
            rule = limit_rule(meta, f)
            if not rule:
                continue
            dv, hint = rule
            dv.errorStyle = "stop"  # the database would reject it
            dv.error = f"Not accepted: {hint}"
        dv.allow_blank = True
        dv.errorTitle = f["label"][:32]
        dv.promptTitle = f["label"][:32]
        dv.prompt = (hint + (" Required." if req else ""))[:255]
        dv.showInputMessage = dv.showErrorMessage = True
        dv.add(f"{letter}2:{letter}{LAST_ROW}")
        ws.add_data_validation(dv)

    for r, row in enumerate(rows, 2):
        for i, f in enumerate(cols, 1):
            c = ws.cell(row=r, column=i, value=row.get(f["key"]))
            c.font = Font(name=FONT, size=11, color=INK)
            c.number_format = FORMAT.get(f["type"], "@")
    ws.row_dimensions[1].height = 36
    ws.freeze_panes = "B2"
    ws.sheet_view.zoomScale = 110
    ws.print_title_rows = "1:1"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    add_table(ws, "tbl" + meta["key"].title(), len(cols), max(TABLE_ROWS, len(rows)) + 1)


def instructions(wb, metas, tiers):
    ws = wb.active
    ws.title = "Instructions"
    ws.sheet_properties.tabColor = AMBER
    ws.sheet_view.showGridLines = False
    ws.sheet_view.zoomScale = 110
    for k, v in {"A": 3, "B": 18, "C": 28, "D": 11, "E": 11, "F": 80}.items():
        ws.column_dimensions[k].width = v
    r = 1

    def band(text, size, *, bold=True, color=WHITE, fill=FILL_TITLE, height=None):
        nonlocal r
        for col in range(1, 7):
            ws.cell(row=r, column=col).fill = fill
        c = ws.cell(row=r, column=2, value=text)
        c.font = Font(name=FONT, size=size, bold=bold, color=color)
        c.alignment = Alignment(vertical="center")
        if height:
            ws.row_dimensions[r].height = height
        r += 1

    def heading(text):
        nonlocal r
        r += 1
        for col in range(2, 7):
            ws.cell(row=r, column=col).border = UNDER
        c = ws.cell(row=r, column=2, value=text)
        c.font = Font(name=FONT, size=13, bold=True, color=NAVY)
        ws.row_dimensions[r].height = 22
        r += 2

    def line(text, *, col=2, end=6, bold=False, color=INK, height=None, size=11, fill=None):
        nonlocal r
        c = ws.cell(row=r, column=col, value=text)
        c.font = Font(name=FONT, size=size, bold=bold, color=color)
        c.alignment = Alignment(wrap_text=True, vertical="top")
        if end > col:
            ws.merge_cells(start_row=r, start_column=col, end_row=r, end_column=end)
        if fill:
            for cc in range(col, end + 1):
                ws.cell(row=r, column=cc).fill = fill
        if height:
            ws.row_dimensions[r].height = height
        r += 1
        return c

    band(None, 11, height=10)
    band("Autoworx data migration workbook", 20, height=34)
    band("Fill one tab per kind of record in the format AutoWorx accepts, then drop the whole file on the migrator's Bulk import page.", 11, bold=False, color="C9CCE8", height=22)
    band(None, 11, height=10)

    heading("Before you start")
    callout = line("One workbook per company. Everything in this file goes into the company selected at the top of the migrator, so pick it before uploading.",
                   bold=True, color=AMBER, height=34, fill=PatternFill("solid", fgColor="FEF3E2"))
    callout.alignment = Alignment(wrap_text=True, vertical="center", indent=1)

    heading("How to fill it in")
    steps = [
        ("Keep the layout", "Keep the tab names and header row exactly as they are. Don't add rows above the headers. Extra columns of your own are ignored."),
        ("One record per row", "Leave empty any tab you are not migrating."),
        ("Legacy ID", "The record's id in your current data (amber header). Fill it on every row, unique per record. Other tabs use it to link records."),
        ("Linking", "Vehicles › Client legacy ID = Clients › Legacy ID. Invoices › Vehicle legacy ID = Vehicles › Legacy ID. Payments › Invoice number = Invoices › Invoice number. The dropdowns offer the ids you already entered."),
        ("Invoices", "ONE ROW PER LINE ITEM. Repeat the invoice number (and client / vehicle) on each line; dates, status, tax and totals are read from the invoice's first row."),
        ("Formats", "Dates as YYYY-MM-DD. Money as plain numbers (120 or 120.50). Phones in any format; they are stored as digits."),
        ("Payments", "If you import Payments, leave Invoices › Amount paid empty: it is recalculated from the payment rows."),
        ("Checks", "Excel blocks values the database cannot store (too long, too large, not a date). Dropdowns suggest the expected values."),
        ("Test first", "The migrator always runs a test import first and shows every problem before anything is saved. Imports can be undone."),
    ]
    for i, (title, body) in enumerate(steps, 1):
        n = ws.cell(row=r, column=2, value=f"{i}.  {title}")
        n.font = Font(name=FONT, size=11, bold=True, color=NAVY)
        n.alignment = Alignment(vertical="top")
        line(body, col=3, height=32 if len(body) > 110 else 18)

    heading("Header colours")
    for fill, color, label, text in [
        (FILL_KEY, WHITE, "Legacy ID", "The record's id in your current data. Fill on every row."),
        (FILL_REQ, WHITE, "Required *", "The row is rejected without it."),
        (FILL_OPT, INK, "Optional", "Fill it when you have it."),
    ]:
        c = ws.cell(row=r, column=2, value=label)
        c.fill, c.font, c.border = fill, Font(name=FONT, bold=True, color=color), BOX
        c.alignment = Alignment(vertical="center", indent=1)
        line(text, col=3)
    line("Tip: hover a header (or select a cell) to see its rules.", color=GREY, size=10)

    heading("Import order (Bulk import follows it automatically)")
    for i, h in enumerate(["Tab", "What it holds", "", "Needs", "Duplicates are matched by"], 2):
        c = ws.cell(row=r, column=i, value=h or None)
        c.font = Font(name=FONT, bold=True, color=WHITE)
        c.fill = FILL_TITLE
    ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=4)
    r += 1
    for i, m in enumerate(metas.values()):
        fill = FILL_SOFT if i % 2 else None
        name = ws.cell(row=r, column=2, value=f"{i + 1}. {m['key'].title()}")
        name.font = Font(name=FONT, bold=True, color=LINK, underline="single")
        name.hyperlink = f"#'{m['key'].title()}'!A2"  # click to jump to the tab
        vals = {3: m["description"], 5: ", ".join(d.title() for d in m["dependsOn"]) or "—", 6: m["matchHint"]}
        for col, v in vals.items():
            c = ws.cell(row=r, column=col, value=v)
            c.font = Font(name=FONT, size=10, color=INK)
            c.alignment = Alignment(wrap_text=True, vertical="top")
        ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=4)
        for col in range(2, 7):
            ws.cell(row=r, column=col).alignment = Alignment(wrap_text=True, vertical="top")
            if fill:
                ws.cell(row=r, column=col).fill = fill
        ws.row_dimensions[r].height = 30
        r += 1

    heading("Column reference")
    ref_top = r
    for i, h in enumerate(["Tab", "Column", "Required", "Type", "Rules"], 2):
        ws.cell(row=r, column=i, value=h)
    r += 1
    for m in metas.values():
        for f in columns(m):
            vals = [m["key"].title(), header_text(m, f).rstrip(" *"), "Yes" if is_required(m, f) else "", f["type"], note(m, f).replace("\n", " ")]
            for i, v in enumerate(vals, 2):
                c = ws.cell(row=r, column=i, value=v)
                c.font = Font(name=FONT, size=10, bold=i == 3, color=INK)
                c.alignment = Alignment(wrap_text=True, vertical="top")
            r += 1
    t = Table(displayName="tblColumnReference", ref=f"B{ref_top}:F{r - 1}")
    t.tableStyleInfo = TableStyleInfo(name="TableStyleMedium15", showRowStripes=True)
    ws.add_table(t)
    ws.page_setup.orientation = "portrait"
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True


def tier_of(metas):
    """Import phase per entity: 0 without dependencies, else 1 + the deepest dependency (same rule as the app)."""
    out = {}

    def t(k):
        if k not in out:
            deps = [d for d in metas[k]["dependsOn"] if d in metas and d != k]
            out[k] = 1 + max(map(t, deps)) if deps else 0
        return out[k]

    for k in metas:
        t(k)
    return out


def build(path, with_examples):
    metas = {m["key"]: m for m in json.loads(run_tsx("fields"))}
    tiers = tier_of(metas)
    wb = Workbook()
    wb.properties.title = "Autoworx data migration workbook"
    wb.properties.creator = "Autoworx"
    instructions(wb, metas, tiers)
    for key, meta in metas.items():
        data_tab(wb, metas, meta, EXAMPLES[key] if with_examples else [], tiers[key])
    wb.save(path)
    print(f"wrote {path.relative_to(ROOT)}")


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    build(OUT / "migration-template.xlsx", with_examples=False)
    example = OUT / "migration-template-example.xlsx"
    build(example, with_examples=True)
    try:
        print(run_tsx("check", str(example)), end="")
        # Imports the example into a local test DB and rolls back (skipped unless DATABASE_URL is localhost).
        print(run_tsx("db", str(example)), end="")
    except subprocess.CalledProcessError as e:
        sys.exit(f"{e.stdout}\nTEMPLATE CHECK FAILED:\n{e.stderr}")
