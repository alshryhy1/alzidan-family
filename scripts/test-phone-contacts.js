#!/usr/bin/env node
/**
 * Contact import keeps the person's name next to the phone number.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const intl = fs.readFileSync(path.join(root, "assets/js/modules/phone-intl.js"), "utf8");

const sandbox = { window: {}, globalThis: {}, document: undefined };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(intl, sandbox);

const api = sandbox.AlzidanPhoneIntl;
let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error("FAIL:", msg);
  } else {
    console.log("OK:", msg);
  }
}

const vcf = [
  "BEGIN:VCARD",
  "VERSION:3.0",
  "FN:أحمد بن مطلق",
  "TEL;TYPE=CELL:+966551112233",
  "TEL;TYPE=HOME:0112345678",
  "END:VCARD",
  "BEGIN:VCARD",
  "VERSION:3.0",
  "N:الزيدان;سعد;;;",
  "item1.TEL;TYPE=CELL:0559988776",
  "END:VCARD",
].join("\n");

const contacts = api.extractContactsFromVcf(vcf);
assert(contacts.length === 3, "vCard yields each phone with its card");
assert(contacts[0].name === "أحمد بن مطلق", "FN is kept with the first phone");
assert(contacts[1].name === "أحمد بن مطلق", "second phone on the same card keeps the name");
assert(contacts[2].name === "سعد الزيدان", "N is used when FN is missing");
assert(contacts[2].tel === "0559988776", "item1.TEL is read");

const csv = "الاسم,الجوال\nخالد,0551234567\nنورة,0507654321\n";
const csvContacts = api.extractContactsFromCsv(csv);
assert(csvContacts.length === 2, "CSV yields two contacts");
assert(csvContacts[0].name === "خالد" && csvContacts[0].tel === "0551234567", "CSV name stays with the phone");

const macCsv = [
  '"الاسم","الاسم الأول","الاسم الأوسط","اسم العائلة","المنظمة","رقم الهاتف"',
  '"ابراهيم المقبل","ابراهيم","","المقبل","","0543901441"',
  '"أم هيثم","أم هيثم","","","","٠٥٠ ١٦١٢ ٣٥٣"',
  '"أبو أحمد","أبو أحمد","","","","+966 50 242 3926\n050 242 3926"',
  '"","","","","ورشة الفان","0550823856"',
].join("\n");
const macContacts = api.extractContactsFromCsv(macCsv);
assert(macContacts[0].name === "ابراهيم المقبل", "Mac display name is not joined again with first and last name");
assert(macContacts[1].name === "أم هيثم", "Arabic-digit phone keeps the contact name once");
assert(api.digitsOnly(macContacts[1].tel) === "0501612353", "Arabic-digit phone is read from the CSV");
assert(
  macContacts.filter(function (row) { return row.name === "أبو أحمد"; }).length === 2,
  "two numbers in one contacts cell stay separate before phone dedupe"
);
assert(macContacts[macContacts.length - 1].name === "", "a row without a person name stays unnamed");

const partsOnly = api.extractContactsFromCsv("First Name,Last Name,Phone\nسعد,الزيدان,0559988776\n");
assert(partsOnly.length === 1 && partsOnly[0].name === "سعد الزيدان", "first and last name are joined when no display name exists");

const manyRows = ["الاسم,رقم الهاتف"];
for (var i = 0; i < 450; i++) manyRows.push("شخص " + i + ",055000" + String(1000 + i).slice(-4));
const manyContacts = api.extractContactsFromCsv(manyRows.join("\n"));
assert(manyContacts.length === 450, "a contacts export longer than 400 rows is read in full");

const unique = api.uniqueContacts([
  { name: "أحمد", tel: "+966551112233" },
  { name: "أحمد مكرر", tel: "0551112233" },
]);
assert(unique.length === 1, "same phone is shown once");
assert(unique[0].name === "أحمد", "first name is kept for a repeated phone");

if (failed) {
  console.error(failed + " check(s) failed");
  process.exit(1);
}
console.log("phone contacts checks ok");
