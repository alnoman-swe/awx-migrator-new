import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import Papa from "papaparse";
import * as XLSX from "xlsx";

const dir = path.join(process.cwd(), "samples");
mkdirSync(dir, { recursive: true });
type Row = Record<string, string | number>;
const write = (name: string, rows: Row[]) => writeFileSync(path.join(dir, name), Papa.unparse(rows) + "\n");
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

write("vendors.csv", [
  { "Vendor ID": "V-01", "Vendor Name": "NAPA Auto Parts", Contact: "Gary Holt", Phone: "(555) 201-3300", Email: "orders@napa-sample.test", Website: "napaonline.com", Address: "12 Industrial Way", City: "Springfield", State: "IL", Zip: "62701", Notes: "Net 30" },
  { "Vendor ID": "V-02", "Vendor Name": "O'Reilly Auto Parts", Contact: "Dana Price", Phone: "555.201.4400", Email: "", Website: "", Address: "88 Route 4", City: "Springfield", State: "IL", Zip: "62702", Notes: "" },
  { "Vendor ID": "V-03", "Vendor Name": "WorldPac", Contact: "", Phone: "1-555-201-5500", Email: "sales@worldpac", Website: "worldpac.com", Address: "", City: "Newark", State: "CA", Zip: "94560", Notes: "Bad email on purpose" },
  { "Vendor ID": "V-04", "Vendor Name": "Advance Auto", Contact: "Rick", Phone: "5552016600", Email: "rick@advance-sample.test", Website: "", Address: "400 Main St", City: "Decatur", State: "IL", Zip: "62521", Notes: "" },
  { "Vendor ID": "V-05", "Vendor Name": "Tire Rack", Contact: "", Phone: "", Email: "fleet@tirerack-sample.test", Website: "tirerack.com", Address: "", City: "South Bend", State: "IN", Zip: "46601", Notes: "Tires only" },
  { "Vendor ID": "V-06", "Vendor Name": "  napa auto parts ", Contact: "Dup row", Phone: "", Email: "", Website: "", Address: "", City: "", State: "", Zip: "", Notes: "Duplicate of V-01" },
]);

const NAMES = [
  "Smith, John", "Garcia, Maria", "Johnson, Robert", "Lee, Jennifer", "Brown, Michael", "Davis, Linda", "Miller, James", "Wilson, Patricia",
  "Moore, David", "Taylor, Barbara", "Anderson, Richard", "Thomas, Susan", "Jackson, Joseph", "White, Jessica", "Harris, Thomas", "Martin, Sarah",
  "Thompson, Charles", "Martinez, Karen", "Robinson, Daniel", "Clark, Nancy", "Rodriguez, Matthew", "Lewis, Lisa", "Walker, Anthony", "Hall, Betty",
  "Allen, Mark", "Young, Sandra", "King, Steven", "Wright, Ashley", "Lopez, Paul", "Hill, Kimberly", "Scott, Andrew", "Green, Donna",
  "Adams, Joshua", "Baker, Emily", "Nelson, Kenneth", "Carter, Michelle", "Mitchell, Kevin",
];
const PHONE_STYLES = [(n: string) => `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`, (n: string) => `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6)}`, (n: string) => `${n.slice(0, 3)}.${n.slice(3, 6)}.${n.slice(6)}`, (n: string) => `+1 ${n}`];
const clients: Row[] = NAMES.map((name, i) => {
  const [last, first] = name.split(", ");
  const num = `555${String(1000000 + i * 7919).slice(-7)}`;
  return {
    "Customer #": `C${1001 + i}`,
    "Customer Name": i % 6 === 5 ? `${first} ${last}` : name,
    Email: i % 4 === 3 ? "" : `${first}.${last}${i}@example.com`.toLowerCase(),
    Phone: i % 9 === 8 ? "" : PHONE_STYLES[i % 4](num),
    Address: `${100 + i * 3} ${["Oak", "Maple", "Pine", "Cedar", "Elm"][i % 5]} St`,
    City: ["Springfield", "Decatur", "Champaign", "Peoria"][i % 4],
    State: "IL",
    Zip: `627${String(i).padStart(2, "0")}`,
    Company: i === 10 ? "Anderson Plumbing LLC" : "",
    Fleet: i === 10 ? "Yes" : "No",
    "Referral Source": ["Google", "Yelp", "Referral", "Walk-in", ""][i % 5],
    Tags: i % 7 === 0 ? "VIP" : "",
    "Customer Since": `${(i % 12) + 1}/${(i % 27) + 1}/20${18 + (i % 6)}`,
    Notes: i === 3 ? "Prefers text, \"no calls\"" : "",
  };
});
clients.push({ ...clients[1], "Customer #": "C1038", Notes: "Duplicate of C1002 (same email/phone)" });
clients.push({ ...clients[2], "Customer #": "C1039", "Customer Name": "Bad, Email", Email: "bad.email@@example", Phone: "(555) 999-0000" });
clients.push({ "Customer #": "C1040", "Customer Name": "", Email: "", Phone: "", Address: "", City: "", State: "", Zip: "", Company: "Acme Fleet Services", Fleet: "Y", "Referral Source": "Referral", Tags: "Fleet", "Customer Since": "2021-02-30", Notes: "Company only; bad date" });
write("clients.csv", clients);
const ws = XLSX.utils.json_to_sheet(clients);
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws, "Customers");
XLSX.writeFile(wb, path.join(dir, "clients.xlsx"));

const CARS = ["2015 Honda Civic", "'09 Ford F-150", "2018 Land Rover Range Rover Sport", "2012 Toyota Camry LE", "Chevrolet Silverado 1500", "2020 Tesla Model 3", "2007 BMW 328i", "2016 Nissan Altima", "2019 Mercedes-Benz C300", "2011 Jeep Wrangler"];
const VINS = ["2HGFC2F59FH512345", "1FTRW14W09KA12345", "SALWR2RV1JA123456", "4T1BF1FK5CU123456", "", "5YJ3E1EA7LF123456", "WBAVA37557NL12345", "1N4AL3AP0GC123456", "WDDWF4KB1KR123456", "1J4AA2D18BL1234IO"];
const vehicles: Row[] = Array.from({ length: 24 }, (_, i) => ({
  "Vehicle ID": `VH${501 + i}`,
  "Customer #": i === 22 ? "C9999" : `C${1001 + (i % 30)}`,
  "Year/Make/Model": CARS[i % CARS.length],
  "Sub Model": i % 3 === 0 ? "EX" : "",
  Engine: ["2.0L I4", "5.4L V8", "3.0L V6", ""][i % 4],
  "License Plate": `IL ${String.fromCharCode(65 + i)}${String.fromCharCode(66 + (i % 20))}${1000 + i * 37}`,
  VIN: i < 10 ? VINS[i] : i === 23 ? "1HGCM82633A00435" : "",
  Color: ["Silver", "Black", "white", "Red", "Blue", ""][i % 6],
  Notes: i === 9 ? "VIN has I/O letters (invalid)" : i === 22 ? "Owner id not in clients file" : i === 23 ? "VIN is 16 chars" : "",
}));
write("vehicles.csv", vehicles);

write("leads.csv", [
  { "Lead ID": "L-1", Name: "Peter Parker", Email: "peter.parker@example.com", Phone: "(555) 300-1111", Vehicle: "2014 Subaru Outback", "Service Requested": "Oil change, tire rotation", "Lead Source": "Website", Notes: "Wants Saturday", Stage: "", Tags: "web", Date: "03/14/2024" },
  { "Lead ID": "L-2", Name: "Smith, John", Email: "john.smith0@example.com", Phone: "", Vehicle: "2015 Honda Civic", "Service Requested": "Brake noise", "Lead Source": "Phone", Notes: "Existing customer", Stage: "New Leads", Tags: "", Date: "2024-03-15" },
  { "Lead ID": "L-3", Name: "Wanda Max", Email: "", Phone: "555 300 3333", Vehicle: "", "Service Requested": "Check engine light", "Lead Source": "Google Ads", Notes: "", Stage: "", Tags: "ppc, urgent", Date: "3/16/24" },
  { "Lead ID": "L-4", Name: "", Email: "noname@example.com", Phone: "", Vehicle: "", "Service Requested": "AC recharge", "Lead Source": "", Notes: "Missing name", Stage: "", Tags: "", Date: "" },
  { "Lead ID": "L-5", Name: "Tony Stark", Email: "tony@stark-sample.test", Phone: "(555) 300-5555", Vehicle: "2021 Audi R8", "Service Requested": "Detailing", "Lead Source": "Referral", Notes: "", Stage: "Nonexistent Stage", Tags: "", Date: "2024-04-01" },
  { "Lead ID": "L-6", Name: "Bruce Banner", Email: "bruce@example", Phone: "", Vehicle: "", "Service Requested": "Alignment", "Lead Source": "Walk-in", Notes: "Bad email", Stage: "", Tags: "", Date: "2024-04-02" },
]);

const SERVICES = [["Oil Change", "Maintenance", "Synthetic blend oil and filter"], ["Brake Job", "Brakes", "Pads, rotors inspection"], ["Tire Rotation", "Tires", ""], ["Diagnostics", "Electrical", "Scan + 1hr diag"], ["AC Recharge", "HVAC", "R-134a evac and recharge"], ["Alignment", "Tires", "4-wheel alignment"], ["Timing Belt", "Engine", "Belt, tensioner, water pump"], ["Battery Replacement", "Electrical", ""], ["oil change", "Maintenance", "Duplicate (case) of Oil Change"], ["X", "Misc", "Name too short"]];
write("services.csv", SERVICES.map(([n, c, d], i) => ({ "Service ID": `S${i + 1}`, "Canned Service": n, Category: c, Description: d, Active: i % 4 === 3 ? "No" : "Yes" })));

const LABOR = [["Oil & filter change", "Maintenance", 0.5, 120], ["Brake pad replacement (axle)", "Brakes", 1.5, 120], ["Rotor resurface", "Brakes", "0.8", "$135.00"], ["Diagnostic time", "Electrical", 1, 150], ["AC evac & recharge", "HVAC", 1.2, 140], ["4-wheel alignment", "Tires", 1, 110], ["Timing belt R&R", "Engine", "4.5 hrs", 135], ["Battery R&R", "Electrical", 0.3, 120], ["Mount & balance 4 tires", "Tires", "1.0", "abc"]];
write("labor.csv", LABOR.map(([n, c, h, r], i) => ({ "Labor ID": `LB${i + 1}`, "Labor Description": n, Category: c, "Book Hours": h, "Labor Rate": typeof r === "number" ? money(r) : r, Canned: "Yes", Notes: i === 8 ? "Bad rate on purpose" : "" })));

const PARTS = [["MO-5W30-5Q", "5W-30 Synthetic Oil 5qt", "NAPA Auto Parts", "Fluids", 24, 18.5, 34.99], ["OF-1234", "Oil Filter", "NAPA Auto Parts", "Filters", 40, 4.25, 9.99], ["BP-CER-F", "Ceramic Brake Pads (Front)", "WorldPac", "Brakes", 10, 32, "$69.95"], ["RT-F-280", "Brake Rotor 280mm", "WorldPac", "Brakes", "6", "$41.00", "$89.00"], ["AC-134A", "R-134a Refrigerant 12oz", "O'Reilly Auto Parts", "HVAC", 12, 7.5, 19.99], ["TB-KIT-01", "Timing Belt Kit w/ Water Pump", "Advance Auto", "Engine", 2, 145, 289.99], ["BAT-H6", "Battery Group H6 AGM", "Brand New Supplier", "Electrical", 5, 129, "$219.00"], ["TIRE-225", "All-Season Tire 225/45R17", "Tire Rack", "Tires", "-2", 88, 139]];
write("materials.csv", PARTS.map(([pn, n, v, c, q, cost, sell]) => ({ "Part #": pn, "Part Description": n, Vendor: v, Category: c, "Qty On Hand": q, "Unit Cost": typeof cost === "number" ? money(cost) : cost, "Retail Price": typeof sell === "number" ? money(sell) : sell, Notes: String(n).startsWith("All-Season") ? "Negative stock on purpose" : "" })));

type Line = { job: string; labor?: [string, number, number]; part?: [string, number, number, number, string] };
const INVOICES: { num: string; type: string; cust: string; veh: string; date: string; status: string; tax?: number; total?: number; paid?: number; notes?: string; lines: Line[] }[] = [
  { num: "10001", type: "Invoice", cust: "C1001", veh: "VH501", date: "01/05/2024", status: "Paid", tax: 3.75, paid: 108.73, lines: [{ job: "Oil Change", labor: ["Oil & filter change", 0.5, 120] }, { job: "Oil Change", part: ["5W-30 Synthetic Oil 5qt", 1, 18.5, 34.99, "NAPA Auto Parts"] }, { job: "Oil Change", part: ["Oil Filter", 1, 4.25, 9.99, "NAPA Auto Parts"] }] },
  { num: "10002", type: "Invoice", cust: "C1002", veh: "VH502", date: "2024-01-12", status: "Partially Paid", tax: 12.3, lines: [{ job: "Brake Job", labor: ["Brake pad replacement (axle)", 1.5, 120] }, { job: "Brake Job", part: ["Ceramic Brake Pads (Front)", 1, 32, 69.95, "WorldPac"] }, { job: "Brake Job", part: ["Brake Rotor 280mm", 2, 41, 89, "WorldPac"] }] },
  { num: "10003", type: "Invoice", cust: "C1003", veh: "VH503", date: "1/20/2024", status: "Unpaid", lines: [{ job: "Diagnostics", labor: ["Diagnostic time", 1, 150] }] },
  { num: "E-2001", type: "Estimate", cust: "C1004", veh: "VH504", date: "2024-02-01", status: "", tax: 22.5, lines: [{ job: "Timing Belt", labor: ["Timing belt R&R", 4.5, 135] }, { job: "Timing Belt", part: ["Timing Belt Kit w/ Water Pump", 1, 145, 289.99, "Advance Auto"] }] },
  { num: "E-2002", type: "Quote", cust: "C1005", veh: "", date: "2024-02-03", status: "", lines: [{ job: "AC Recharge", labor: ["AC evac & recharge", 1.2, 140] }, { job: "AC Recharge", part: ["R-134a Refrigerant 12oz", 2, 7.5, 19.99, "O'Reilly Auto Parts"] }] },
  { num: "10004", type: "Invoice", cust: "C1006", veh: "VH506", date: "2024-02-10", status: "Paid", total: 1234.5, lines: [{ job: "Battery Replacement", labor: ["Battery R&R", 0.3, 120] }, { job: "Battery Replacement", part: ["Battery Group H6 AGM", 1, 129, 219, "Brand New Supplier"] }, { job: "Alignment", labor: ["4-wheel alignment", 1, 110] }] },
  { num: "10005", type: "Invoice", cust: "C1007", veh: "VH507", date: "2024-02-15", status: "Unpaid", total: 1250000, notes: "Total exceeds DB limit", lines: [{ job: "Engine Swap", labor: ["Engine R&R", 20, 150] }] },
  { num: "10006", type: "Invoice", cust: "C9999", veh: "", date: "2024-02-20", status: "Unpaid", notes: "Unknown customer", lines: [{ job: "Tire Rotation", labor: ["Rotate tires", 0.5, 100] }] },
  { num: "10007", type: "Invoice", cust: "C1008", veh: "VH508", date: "2024-03-01", status: "Paid", tax: 8.4, lines: [{ job: "Tire Rotation", labor: ["Rotate tires", 0.5, 100] }, { job: "Alignment", labor: ["4-wheel alignment", 1, 110] }] },
];
const invoiceRows: Row[] = [];
for (const inv of INVOICES) {
  inv.lines.forEach((l, i) => {
    const head = i === 0;
    invoiceRows.push({
      "RO #": inv.num, Type: inv.type, "Customer ID": inv.cust, "Vehicle ID": inv.veh, "RO Date": head ? inv.date : "", Status: head ? inv.status : "",
      Job: l.job, "Labor Description": l.labor?.[0] ?? "", Hours: l.labor?.[1] ?? "", Rate: l.labor ? money(l.labor[2]) : "",
      Part: l.part?.[0] ?? "", Qty: l.part?.[1] ?? "", "Part Cost": l.part ? money(l.part[2]) : "", "Part Price": l.part ? money(l.part[3]) : "", Vendor: l.part?.[4] ?? "",
      Tax: head && inv.tax !== undefined ? money(inv.tax) : "", Total: head && inv.total !== undefined ? money(inv.total) : "", "Amount Paid": head && inv.paid !== undefined ? money(inv.paid) : "", Notes: head ? inv.notes ?? "" : "",
    });
  });
}
write("invoices.csv", invoiceRows);

write("payments.csv", [
  { "Payment ID": "P-1", "RO #": "10001", "Payment Date": "01/05/2024", Amount: "$108.73", "Payment Method": "Visa", "Card Number": "************4242", "Check #": "", Memo: "Paid in full (invoice also has Amount Paid)" },
  { "Payment ID": "P-2", "RO #": "10002", "Payment Date": "01/12/2024", Amount: "$200.00", "Payment Method": "Cash", "Card Number": "", "Check #": "", Memo: "Deposit at drop-off" },
  { "Payment ID": "P-3", "RO #": "10002", "Payment Date": "01/14/2024", Amount: "$150.00", "Payment Method": "Check", "Card Number": "", "Check #": "4471", Memo: "" },
  { "Payment ID": "P-4", "RO #": "10004", "Payment Date": "02/10/2024", Amount: "$1,234.50", "Payment Method": "Zelle", "Card Number": "", "Check #": "", Memo: "" },
  { "Payment ID": "P-5", "RO #": "E-2001", "Payment Date": "02/02/2024", Amount: "$300.00", "Payment Method": "MasterCard", "Card Number": "5555", "Check #": "", Memo: "Paying an estimate converts it" },
  { "Payment ID": "P-6", "RO #": "10007", "Payment Date": "03/01/2024", Amount: "$168.40", "Payment Method": "Debit Card", "Card Number": "", "Check #": "", Memo: "" },
  { "Payment ID": "P-7", "RO #": "99999", "Payment Date": "03/02/2024", Amount: "$50.00", "Payment Method": "Cash", "Card Number": "", "Check #": "", Memo: "Unknown invoice" },
  { "Payment ID": "P-8", "RO #": "10003", "Payment Date": "03/03/2024", Amount: "$0.00", "Payment Method": "Cash", "Card Number": "", "Check #": "", Memo: "Zero amount" },
]);
console.log(`Wrote samples to ${dir}`);
