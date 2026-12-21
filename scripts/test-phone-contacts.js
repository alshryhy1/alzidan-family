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
assert(csvContacts[0].name === "خالد" && csvContacts[0].tel === "+966551234567", "CSV name stays with the phone");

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
assert(macContacts[1].tel === "+966501612353", "Arabic-digit phone is read from the CSV");
assert(
  macContacts.filter(function (row) { return row.name === "أبو أحمد"; }).length === 1,
  "the same number written twice in one contacts cell is kept once"
);
assert(macContacts.filter(function (row) { return row.name === "أبو أحمد"; })[0].tel === "+966502423926", "the kept number is shown as +966");

const labeledCsv = [
  "First Name,Last Name,Phone Numbers",
  "تركي,ملفي,\"home: 053 739 6169; mobile: (0)506176357\"",
  "تركي,مبارك,\"work: 0557000761; work: +966555536173; home: +966557000761\"",
  "تويتر,,\"home: 053 570 7791; mobile: +966535707791\"",
].join("\n");
const labeled = api.extractContactsFromCsv(labeledCsv);
const turkiMulfi = labeled.filter(function (row) { return row.name === "تركي ملفي"; });
const turkiMubarak = labeled.filter(function (row) { return row.name === "تركي مبارك"; });
const twitter = labeled.filter(function (row) { return row.name === "تويتر"; });
assert(turkiMulfi.length === 2, "a cell with two different numbers yields two contacts");
assert(turkiMulfi[0].tel === "+966537396169" && turkiMulfi[1].tel === "+966506176357", "labeled home and mobile numbers become valid +966 phones");
assert(turkiMulfi.every(function (row) { return api.normalizeMemberPhoneE164(row.tel); }), "both split numbers pass phone validation");
assert(turkiMubarak.length === 2, "repeated forms of the same number are kept once, and the other number stays");
assert(turkiMubarak[0].tel === "+966557000761" && turkiMubarak[1].tel === "+966555536173", "each distinct labeled number is read on its own");
assert(twitter.length === 1 && twitter[0].tel === "+966535707791", "the same mobile written as home and mobile is kept once");
const spacedLabel = api.extractContactsFromCsv('First Name,Last Name,Phone Numbers\nابو,ايهاب,"work: 0551112233; mobile: +966551112244"\n');
assert(spacedLabel.length === 2, "a label after a semicolon is still read");
assert(spacedLabel[0].tel === "+966551112233" && spacedLabel[1].tel === "+966551112244", "the mobile label is removed even when a space follows the semicolon");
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
