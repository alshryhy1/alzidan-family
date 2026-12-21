#!/usr/bin/env node
/**
 * Bulk phone matching uses the person's name and the father's name.
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const source = fs.readFileSync(path.join(root, "assets/js/admin-phone-bulk.js"), "utf8");
const sandbox = {
  window: {},
  document: {
    readyState: "complete",
    addEventListener: function () {},
    getElementById: function () {
      return null;
    },
  },
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(source, sandbox);

const api = sandbox.AlzidanPhoneBulk;
let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error("FAIL:", msg);
  } else {
    console.log("OK:", msg);
  }
}

const people = [
  {
    rowId: 1,
    personId: "p1",
    path: "زيدان/خميس/أحمد",
    parentName: "زيدان/خميس",
    branch: "زيدان",
    deceased: false,
    phone: "",
  },
  {
    rowId: 2,
    personId: "p2",
    path: "زيدان/عبدالله/أحمد",
    parentName: "زيدان/عبدالله",
    branch: "زيدان",
    deceased: false,
    phone: "",
  },
  {
    rowId: 3,
    personId: "p3",
    path: "زيدان/خميس/سعد",
    parentName: "زيدان/خميس",
    branch: "زيدان",
    deceased: false,
    phone: "+966500000001",
  },
  {
    rowId: 4,
    personId: "p4",
    path: "زيدان/خميس/فهد",
    parentName: "زيدان/خميس",
    branch: "زيدان",
    deceased: true,
    phone: "",
  },
  {
    rowId: 5,
    personId: "p5",
    path: "زيدان/علي/فهد",
    parentName: "زيدان/علي",
    branch: "زيدان",
    deceased: false,
    phone: "",
  },
];

const rows = api.matchContacts(people, [
  { name: "أحمد بن خميس", tel: "0551112233" },
  { name: "أحمد", tel: "0551112244" },
  { name: "سعد بن خميس", tel: "0500000002" },
  { name: "فهد بن خميس", tel: "0500000003" },
  { name: "شخص غير موجود", tel: "0500000004" },
  { name: "ابو فهد", tel: "0500000005" },
  { name: "فهد بن علي", tel: "0500000006" },
]);

assert(rows[0].status === "clear" && rows[0].person.rowId === 1 && rows[0].checked, "name and father make a clear match");
assert(rows[1].status === "excluded" && !rows[1].person && !rows[1].checked, "first name alone is not suggested");
assert(rows[2].status === "has_phone" && !rows[2].checked, "existing phone is not replaced");
assert(rows[3].status === "excluded", "deceased person is not matched");
assert(rows[4].status === "excluded", "unknown contact stays unmatched");
assert(rows[5].status === "excluded" && !rows[5].person, "a kunya such as Abu Fahd does not match a person named Fahd");
assert(rows[6].status === "clear" && rows[6].person.rowId === 5 && rows[6].checked, "Fahd son of Ali matches only when both names are present");

const filtered = api.matchContacts(people, [
  { name: "فهد بن علي", tel: "0500000006" },
  { name: "ابو فهد", tel: "0500000005" },
  { name: "", tel: "0500000007" },
  { name: "فهد بن علي", tel: "+963946423925" },
  { name: "ابشر", tel: "920020405" },
]);
assert(filtered[0].status === "clear", "a family name with a Saudi mobile stays");
assert(filtered[1].status === "excluded", "a name that does not include the person and father is excluded");
assert(filtered[2].status === "excluded", "a Saudi mobile without a name is excluded");
assert(filtered[3].status === "excluded", "a non-Saudi mobile is excluded");
assert(filtered[4].status === "excluded", "a service number is excluded");
assert(api.isCloseToFamily(people, "فهد علي") === true, "person and father together count as close to the family");
assert(api.isSaudiMobile("+966500000006") === true, "Saudi mobile is accepted");
assert(api.isSaudiMobile("+963946423925") === false, "non-Saudi mobile is rejected");

const pasted = api.parsePaste("أحمد بن خميس ٠٥٥١١١٢٢٣٣\nسعد, 0500000002");
assert(pasted.length === 2, "paste reads two lines");
assert(pasted[0].name.indexOf("أحمد") >= 0, "paste keeps the name");

const chat = [
  "[21/12/2026, 9:41:02 AM] أحمد بن خميس: السلام عليكم",
  "[21/12/2026, 9:42:10 AM] +966 55 998 8776: هذا رقمي",
  "21/12/2026, 9:43 AM - سعد بن خميس: رقم أخوي 0551112233",
  "[21/12/2026, 9:44:00 AM] نورة: حضرت",
].join("\n");
const fromChat = api.parseWhatsAppChat(chat);
const ahmed = fromChat.find(function (row) { return row.tel === "+966551112233"; });
const stranger = fromChat.find(function (row) { return row.tel === "+966559988776"; });
const noura = fromChat.find(function (row) { return row.name === "نورة" && !row.tel; });
assert(!!ahmed && !ahmed.name, "phone written in a message is kept without guessing the owner");
assert(!!stranger, "sender shown as a phone number is captured");
assert(!!noura, "sender without a phone stays visible for review");

if (failed) {
  console.error(failed + " check(s) failed");
  process.exit(1);
}
console.log("phone bulk match checks ok");
