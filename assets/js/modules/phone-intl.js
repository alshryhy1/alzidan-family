/**
 * International phone helpers for Alzidan web (delegate login / registration).
 * Storage: E.164 with + (e.g. +9665XXXXXXXX, +9647XXXXXXXXX).
 * UI: country dial is chosen separately; user types national digits only.
 */
(function (global) {
  var COUNTRIES = [
    { id: "SA", nameAr: "السعودية", flag: "🇸🇦", dial: "966", nationalLength: 9, nationalPrefix: /^5/, placeholder: "5XXXXXXXX" },
    { id: "IQ", nameAr: "العراق", flag: "🇮🇶", dial: "964", nationalLength: 10, nationalPrefix: /^7/, placeholder: "7XXXXXXXXX" },
    { id: "AE", nameAr: "الإمارات", flag: "🇦🇪", dial: "971", nationalLength: 9, nationalPrefix: /^5/, placeholder: "5XXXXXXXX" },
    { id: "KW", nameAr: "الكويت", flag: "🇰🇼", dial: "965", nationalLength: 8, nationalPrefix: /^[569]/, placeholder: "XXXXXXXX" },
    { id: "BH", nameAr: "البحرين", flag: "🇧🇭", dial: "973", nationalLength: 8, nationalPrefix: /^[36]/, placeholder: "XXXXXXXX" },
    { id: "OM", nameAr: "عُمان", flag: "🇴🇲", dial: "968", nationalLength: 8, nationalPrefix: /^[79]/, placeholder: "XXXXXXXX" },
    { id: "JO", nameAr: "الأردن", flag: "🇯🇴", dial: "962", nationalLength: 9, nationalPrefix: /^7/, placeholder: "7XXXXXXXX" },
    { id: "EG", nameAr: "مصر", flag: "🇪🇬", dial: "20", nationalLength: 10, nationalPrefix: /^1/, placeholder: "1XXXXXXXXX" },
  ];

  var DEFAULT_COUNTRY_ID = "SA";

  function normalizeArabicDigitsToLatin(value) {
    var map = {
      "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
      "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
      "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
      "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
      "０": "0", "１": "1", "２": "2", "３": "3", "４": "4",
      "５": "5", "６": "6", "７": "7", "８": "8", "９": "9",
    };
    return String(value == null ? "" : value).replace(/[٠-٩۰-۹０-９]/g, function (ch) {
      if (map[ch]) return map[ch];
      var code = ch.charCodeAt(0);
      if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
      if (code >= 0x06F0 && code <= 0x06F9) return String(code - 0x06F0);
      if (code >= 0xFF10 && code <= 0xFF19) return String(code - 0xFF10);
      return ch;
    });
  }

  function digitsOnly(v) {
    return normalizeArabicDigitsToLatin(String(v || ""))
      .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
      .replace(/[^0-9]/g, "");
  }

  function getCountry(id) {
    for (var i = 0; i < COUNTRIES.length; i++) {
      if (COUNTRIES[i].id === id) return COUNTRIES[i];
    }
    return COUNTRIES[0];
  }

  function normalizeNational(raw, countryId) {
    var country = getCountry(countryId);
    var national = digitsOnly(raw);
    if (national.indexOf(country.dial) === 0 && national.length > country.nationalLength) {
      national = national.slice(country.dial.length);
    }
    if (national.indexOf("00" + country.dial) === 0) {
      national = national.slice(2 + country.dial.length);
    }
    if (national.charAt(0) === "0") national = national.replace(/^0+/, "");
    if (national.length > country.nationalLength) {
      national = national.slice(0, country.nationalLength);
    }
    return national;
  }

  function isValidNational(countryId, nationalRaw) {
    var country = getCountry(countryId);
    var national = normalizeNational(nationalRaw, countryId);
    if (national.length !== country.nationalLength) return false;
    return country.nationalPrefix.test(national);
  }

  function toE164(countryId, nationalRaw) {
    var country = getCountry(countryId);
    var national = normalizeNational(nationalRaw, countryId);
    if (!national) return "";
    return "+" + country.dial + national;
  }

  function parsePhoneToParts(raw) {
    var digits = digitsOnly(raw);
    if (!digits) return { countryId: DEFAULT_COUNTRY_ID, national: "" };

    var sorted = COUNTRIES.slice().sort(function (a, b) {
      return b.dial.length - a.dial.length;
    });
    for (var i = 0; i < sorted.length; i++) {
      var country = sorted[i];
      if (digits.indexOf(country.dial) === 0) {
        var national = digits.slice(country.dial.length).replace(/^0+/, "");
        return { countryId: country.id, national: national.slice(0, country.nationalLength) };
      }
      if (digits.indexOf("00" + country.dial) === 0) {
        var national2 = digits.slice(2 + country.dial.length).replace(/^0+/, "");
        return { countryId: country.id, national: national2.slice(0, country.nationalLength) };
      }
    }

    if (digits.length === 10 && digits.indexOf("05") === 0) {
      return { countryId: "SA", national: digits.slice(1) };
    }
    if (digits.length === 9 && digits.charAt(0) === "5") {
      return { countryId: "SA", national: digits };
    }
    if (digits.length === 11 && digits.indexOf("07") === 0) {
      return { countryId: "IQ", national: digits.slice(1) };
    }
    if (digits.length === 10 && digits.charAt(0) === "7") {
      return { countryId: "IQ", national: digits };
    }

    return { countryId: DEFAULT_COUNTRY_ID, national: digits.slice(0, 9) };
  }

  function canonicalizePhone(raw) {
    var parts = parsePhoneToParts(raw);
    if (!parts.national) return "";
    return toE164(parts.countryId, parts.national);
  }

  function isValidPhone(raw) {
    var parts = parsePhoneToParts(raw);
    return isValidNational(parts.countryId, parts.national);
  }

  function phoneCandidates(raw) {
    var out = {};
    function add(v) {
      var s = String(v || "").trim();
      if (s) out[s] = true;
    }
    var e164 = canonicalizePhone(raw);
    var parts = parsePhoneToParts(raw || e164);
    if (e164) add(e164);
    if (e164) add(digitsOnly(e164));

    if (parts.countryId === "SA" && parts.national.length === 9) {
      add("0" + parts.national);
      add(parts.national);
      add("966" + parts.national);
      add("+966" + parts.national);
    }
    if (parts.countryId === "IQ" && parts.national.length === 10) {
      add("0" + parts.national);
      add(parts.national);
      add("964" + parts.national);
      add("+964" + parts.national);
    }

    var rawDigits = digitsOnly(raw);
    if (rawDigits) add(rawDigits);

    return Object.keys(out);
  }

  function fillCountrySelect(selectEl, selectedId) {
    if (!selectEl) return;
    var current = selectedId || selectEl.value || DEFAULT_COUNTRY_ID;
    selectEl.innerHTML = "";
    for (var i = 0; i < COUNTRIES.length; i++) {
      var c = COUNTRIES[i];
      var opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = c.flag + " +" + c.dial;
      opt.title = c.nameAr + " (+" + c.dial + ")";
      if (c.id === current) opt.selected = true;
      selectEl.appendChild(opt);
    }
    if (!selectEl.value) selectEl.value = DEFAULT_COUNTRY_ID;
  }

  function contactsApiSupported() {
    try {
      return !!(navigator.contacts && typeof navigator.contacts.select === "function");
    } catch (e) {
      return false;
    }
  }

  function unfoldVcf(text) {
    return String(text || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/\n[ \t]/g, "");
  }

  function decodeVcfValue(value) {
    return String(value || "")
      .replace(/\\n/gi, " ")
      .replace(/\\,/g, ",")
      .replace(/\\;/g, ";")
      .replace(/\\\\/g, "\\")
      .trim();
  }

  function nameFromVcfCard(card) {
    var fn = /(?:^|\n)FN(?:;[^:]*)?:([^\n]+)/i.exec(card);
    if (fn) return decodeVcfValue(fn[1]).replace(/\s+/g, " ").trim();
    var n = /(?:^|\n)N(?:;[^:]*)?:([^\n]+)/i.exec(card);
    if (!n) return "";
    var parts = decodeVcfValue(n[1]).split(";");
    var given = String(parts[1] || "").trim();
    var family = String(parts[0] || "").trim();
    return (given + " " + family).replace(/\s+/g, " ").trim();
  }

  function telsFromVcfCard(card) {
    var tels = [];
    var re = /(?:^|\n)(?:item\d+\.)?TEL(?:;[^:]*)?:([^\n]+)/gi;
    var m;
    while ((m = re.exec(card))) {
      var n = decodeVcfValue(m[1]).replace(/\s+/g, "");
      if (n && digitsOnly(n).length >= 7) tels.push(n);
    }
    return tels;
  }

  function extractContactsFromVcf(text) {
    var raw = unfoldVcf(text);
    var chunks = raw.split(/BEGIN:VCARD/i);
    var out = [];
    for (var i = 0; i < chunks.length; i++) {
      var card = chunks[i];
      if (!/TEL/i.test(card)) continue;
      var name = nameFromVcfCard(card);
      var tels = telsFromVcfCard(card);
      for (var t = 0; t < tels.length; t++) out.push({ name: name, tel: tels[t] });
    }
    return out;
  }

  function extractTelsFromVcf(text) {
    var contacts = extractContactsFromVcf(text);
    var tels = [];
    for (var i = 0; i < contacts.length; i++) tels.push(contacts[i].tel);
    return tels;
  }

  function csvDelimiter(text) {
    var sample = String(text || "").split(/\r?\n/, 1)[0] || "";
    var commas = (sample.match(/,/g) || []).length;
    var semis = (sample.match(/;/g) || []).length;
    var tabs = (sample.match(/\t/g) || []).length;
    if (tabs > commas && tabs > semis) return "\t";
    if (semis > commas) return ";";
    return ",";
  }

  function parseCsv(text) {
    var source = String(text || "").replace(/^\uFEFF/, "");
    var delimiter = csvDelimiter(source);
    var rows = [];
    var row = [];
    var cell = "";
    var inQuotes = false;
    for (var i = 0; i < source.length; i++) {
      var ch = source.charAt(i);
      if (inQuotes) {
        if (ch === '"') {
          if (source.charAt(i + 1) === '"') {
            cell += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          cell += ch;
        }
        continue;
      }
      if (ch === '"') {
        inQuotes = true;
        continue;
      }
      if (ch === delimiter) {
        row.push(cell);
        cell = "";
        continue;
      }
      if (ch === "\r") continue;
      if (ch === "\n") {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
        continue;
      }
      cell += ch;
    }
    if (cell.length || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  function csvCell(cols, index) {
    return String(cols[index] || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function headerKey(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function isPhoneHeader(header) {
    return /phone|mobile|tel|جوال|هاتف|موبايل/.test(header);
  }

  function isDisplayNameHeader(header) {
    return (
      header === "الاسم" ||
      header === "اسم" ||
      header === "name" ||
      header === "full name" ||
      header === "display name" ||
      header === "fn"
    );
  }

  function namePartRole(header) {
    if (
      header === "first name" ||
      header === "given name" ||
      header === "first" ||
      header === "given" ||
      header === "الاسم الأول" ||
      header === "الاسم الاول"
    ) {
      return "first";
    }
    if (header === "middle name" || header === "middle" || header === "الاسم الأوسط" || header === "الاسم الاوسط") {
      return "middle";
    }
    if (
      header === "last name" ||
      header === "family name" ||
      header === "surname" ||
      header === "last" ||
      header === "family" ||
      header === "اسم العائلة" ||
      header === "اسم العايلة"
    ) {
      return "last";
    }
    return "";
  }

  function contactNameFromRow(cols, displayIdx, partIdx, fallbackIdx) {
    var display = displayIdx >= 0 ? csvCell(cols, displayIdx) : "";
    if (display) return display;
    var parts = [];
    for (var i = 0; i < partIdx.length; i++) {
      var bit = csvCell(cols, partIdx[i]);
      if (bit && parts.indexOf(bit) < 0) parts.push(bit);
    }
    if (parts.length) return parts.join(" ");
    var fallback = [];
    for (var f = 0; f < fallbackIdx.length; f++) {
      var piece = csvCell(cols, fallbackIdx[f]);
      if (piece && fallback.indexOf(piece) < 0) fallback.push(piece);
    }
    return fallback.join(" ");
  }

  function stripPhoneLabel(piece) {
    return String(piece || "")
      .trim()
      .replace(/^(?:home|mobile|work|unknown|cell|iphone|main|other|منزل|جوال|عمل)\s*:\s*/i, "")
      .trim();
  }

  function phonesFromCell(cell) {
    var raw = String(cell || "").trim();
    if (!raw) return [];
    var chunks = raw.split(/[\n\r;]+/);
    var phones = [];
    var seen = {};
    for (var i = 0; i < chunks.length; i++) {
      var piece = stripPhoneLabel(chunks[i]);
      if (!piece || digitsOnly(piece).length < 7) continue;
      var e164 = normalizeMemberPhoneE164(piece);
      var key = e164 || digitsOnly(piece);
      if (!key || seen[key]) continue;
      seen[key] = 1;
      phones.push(e164 || piece);
    }
    return phones;
  }

  function extractContactsFromCsv(text) {
    var rows = parseCsv(text);
    if (rows.length < 2) return [];
    var header = rows[0].map(headerKey);
    var phoneIdx = [];
    var displayIdx = -1;
    var partByRole = { first: -1, middle: -1, last: -1 };
    var fallbackIdx = [];
    for (var i = 0; i < header.length; i++) {
      if (isPhoneHeader(header[i])) {
        phoneIdx.push(i);
        continue;
      }
      if (displayIdx < 0 && isDisplayNameHeader(header[i])) {
        displayIdx = i;
        continue;
      }
      var role = namePartRole(header[i]);
      if (role && partByRole[role] < 0) {
        partByRole[role] = i;
        continue;
      }
      if (/name|first|last|اسم|الاسم/.test(header[i])) fallbackIdx.push(i);
    }
    var partIdx = [partByRole.first, partByRole.middle, partByRole.last].filter(function (idx) {
      return idx >= 0;
    });
    if (!phoneIdx.length) return [];
    var out = [];
    for (var r = 1; r < rows.length; r++) {
      var cols = rows[r];
      var name = contactNameFromRow(cols, displayIdx, partIdx, fallbackIdx);
      for (var p = 0; p < phoneIdx.length; p++) {
        var phones = phonesFromCell(cols[phoneIdx[p]]);
        for (var n = 0; n < phones.length; n++) out.push({ name: name, tel: phones[n] });
      }
    }
    return out;
  }

  function extractTelsFromCsv(text) {
    var contacts = extractContactsFromCsv(text);
    var tels = [];
    for (var i = 0; i < contacts.length; i++) tels.push(contacts[i].tel);
    return tels;
  }

  function asContact(item) {
    if (item && typeof item === "object") {
      return {
        name: String(item.name || "").replace(/\s+/g, " ").trim(),
        tel: String(item.tel || item.phone || ""),
      };
    }
    return { name: "", tel: String(item || "") };
  }

  function uniqueContacts(list) {
    var seen = {};
    var out = [];
    for (var i = 0; i < (list || []).length; i++) {
      var item = asContact(list[i]);
      var e164 = canonicalizePhone(item.tel);
      var key = e164 || digitsOnly(item.tel);
      if (!key || seen[key]) continue;
      seen[key] = 1;
      item.tel = e164 || item.tel;
      out.push(item);
    }
    return out;
  }

  function uniquePhones(list) {
    var contacts = uniqueContacts(list);
    var out = [];
    for (var i = 0; i < contacts.length; i++) out.push(contacts[i].tel);
    return out;
  }

  function applyPhoneToWrap(wrap, raw) {
    if (!raw) return;
    setPhoneIntl(wrap, raw);
    try {
      var inputEl = wrap.querySelector("[data-phone-national]");
      if (inputEl) {
        inputEl.dispatchEvent(new Event("input", { bubbles: true }));
        inputEl.dispatchEvent(new Event("change", { bubbles: true }));
      }
    } catch (e) {}
  }

  function showPickedContact(wrap, contact) {
    if (!wrap) return;
    var el = wrap.querySelector("[data-phone-picked]");
    if (!el) {
      el = document.createElement("div");
      el.className = "phone-intl-picked";
      el.setAttribute("data-phone-picked", "1");
      wrap.appendChild(el);
    }
    var name = contact && contact.name ? contact.name : "";
    el.textContent = name ? "جهة الاتصال: " + name : "";
    el.hidden = !name;
  }

  function closeContactSheet() {
    var sheet = document.querySelector("[data-phone-contact-sheet]");
    if (sheet) sheet.remove();
  }

  function pickFromList(items, onPick) {
    var list = uniqueContacts(items || []);
    if (!list.length) {
      window.alert("لم يُعثر على رقم جوال في جهة الاتصال.");
      return;
    }
    if (list.length === 1) {
      onPick(list[0]);
      return;
    }
    closeContactSheet();
    var sheet = document.createElement("div");
    sheet.className = "phone-contact-sheet";
    sheet.setAttribute("data-phone-contact-sheet", "1");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-label", "اختر جهة الاتصال");
    var card = document.createElement("div");
    card.className = "phone-contact-sheet-card";
    var title = document.createElement("div");
    title.className = "phone-contact-sheet-title";
    title.textContent = "اختر الاسم";
    card.appendChild(title);
    var shown = Math.min(list.length, 80);
    for (var i = 0; i < shown; i++) {
      (function (item) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "phone-contact-choice";
        var label = item.name ? item.name : "بدون اسم";
        var nameEl = document.createElement("span");
        nameEl.textContent = label;
        var telEl = document.createElement("span");
        telEl.dir = "ltr";
        telEl.textContent = item.tel;
        btn.appendChild(nameEl);
        btn.appendChild(document.createTextNode(" — "));
        btn.appendChild(telEl);
        btn.addEventListener("click", function () {
          closeContactSheet();
          onPick(item);
        });
        card.appendChild(btn);
      })(list[i]);
    }
    if (list.length > shown) {
      var more = document.createElement("div");
      more.className = "phone-contact-sheet-more";
      more.textContent = "يظهر أول " + shown + " اسم. ابحث في الملف إن لم تجد الشخص.";
      card.appendChild(more);
    }
    var cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "phone-contact-sheet-cancel";
    cancel.textContent = "إلغاء";
    cancel.addEventListener("click", closeContactSheet);
    card.appendChild(cancel);
    sheet.appendChild(card);
    sheet.addEventListener("click", function (ev) {
      if (ev.target === sheet) closeContactSheet();
    });
    document.body.appendChild(sheet);
  }

  function isAppleTouch() {
    var ua = navigator.userAgent || "";
    if (/iP(hone|ad|od)/.test(ua)) return true;
    return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  }

  function showIosContactHint(wrap) {
    var hint = wrap.querySelector("[data-phone-ios-hint]");
    if (!hint) {
      hint = document.createElement("div");
      hint.className = "phone-intl-ios-hint";
      hint.setAttribute("data-phone-ios-hint", "1");
      wrap.appendChild(hint);
    }
    hint.hidden = false;
    hint.textContent =
      "على الآيفون: اضغط خانة الرقم، ثم من فوق لوحة المفاتيح «تعبئة جهة اتصال»، ثم «جهة اتصال أخرى»، واختر الاسم. الرقم ينزل في الخانة.";
    var inputEl = wrap.querySelector("[data-phone-national]");
    if (inputEl) {
      inputEl.setAttribute("type", "tel");
      inputEl.setAttribute("autocomplete", "tel");
      inputEl.focus();
    }
  }

  async function pickFromDeviceContacts(wrap) {
    if (!contactsApiSupported()) {
      if (isAppleTouch()) {
        showIosContactHint(wrap);
        return;
      }
      window.alert(
        "متصفحك لا يدعم اختيار الأسماء مباشرة. استخدم زر «ملف جهات اتصال» بعد تصدير الأسماء كـ vCard.",
      );
      return;
    }
    try {
      var selected = await navigator.contacts.select(["name", "tel"], { multiple: false });
      var contact = selected && selected[0] ? selected[0] : null;
      var name =
        contact && Array.isArray(contact.name) && contact.name[0]
          ? String(contact.name[0])
          : contact && typeof contact.name === "string"
            ? contact.name
            : "";
      var tels = contact && Array.isArray(contact.tel) ? contact.tel : [];
      var items = [];
      for (var i = 0; i < tels.length; i++) items.push({ name: name, tel: tels[i] });
      pickFromList(items, function (item) {
        applyPhoneToWrap(wrap, item.tel);
        showPickedContact(wrap, item);
      });
    } catch (err) {
      if (err && (err.name === "AbortError" || err.name === "NotAllowedError")) return;
      window.alert("تعذر فتح الأسماء: " + String((err && err.message) || err || "خطأ"));
    }
  }

  function pickFromContactFile(wrap) {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = ".vcf,.vcard,text/vcard,text/x-vcard,.csv,text/csv";
    input.style.display = "none";
    document.body.appendChild(input);
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || "");
        var fileName = String(file.name || "").toLowerCase();
        var contacts =
          /\.csv$/i.test(fileName) || /text\/csv/i.test(file.type)
            ? extractContactsFromCsv(text)
            : extractContactsFromVcf(text);
        if (!contacts.length && /BEGIN:VCARD/i.test(text)) contacts = extractContactsFromVcf(text);
        pickFromList(contacts, function (item) {
          applyPhoneToWrap(wrap, item.tel);
          showPickedContact(wrap, item);
        });
      };
      reader.onerror = function () {
        window.alert("تعذر قراءة الملف.");
      };
      reader.readAsText(file);
    });
    input.click();
  }

  function ensureContactTools(wrap) {
    if (!wrap || wrap.querySelector("[data-phone-contact-tools]")) return;
    var tools = document.createElement("div");
    tools.className = "phone-intl-tools";
    tools.setAttribute("data-phone-contact-tools", "1");
    var btnNames = document.createElement("button");
    btnNames.type = "button";
    btnNames.className = "btn btn-outline btn-sm phone-intl-tool-btn";
    if (contactsApiSupported()) {
      btnNames.textContent = "من الأسماء";
      btnNames.title = "اختيار جهة اتصال من الجهاز مع الاسم";
    } else if (isAppleTouch()) {
      btnNames.textContent = "من جهات الاتصال";
      btnNames.title = "اختيار اسم من جهات اتصال الآيفون";
    } else {
      btnNames.textContent = "من الأسماء (أندرويد)";
      btnNames.title = "متاح على أندرويد كروم — على الماك استخدم ملف جهات اتصال";
    }
    btnNames.addEventListener("click", function (ev) {
      ev.preventDefault();
      pickFromDeviceContacts(wrap);
    });
    var btnFile = document.createElement("button");
    btnFile.type = "button";
    btnFile.className = "btn btn-outline btn-sm phone-intl-tool-btn";
    btnFile.textContent = "ملف جهات اتصال";
    btnFile.title = "استيراد اسم ورقم من ملف vCard أو CSV";
    btnFile.addEventListener("click", function (ev) {
      ev.preventDefault();
      pickFromContactFile(wrap);
    });
    tools.appendChild(btnNames);
    tools.appendChild(btnFile);
    wrap.appendChild(tools);
  }

  function bindPhoneIntl(wrap) {
    if (!wrap) return;
    var selectEl = wrap.querySelector("[data-phone-country]");
    var inputEl = wrap.querySelector("[data-phone-national]");
    if (!selectEl || !inputEl) return;

    function syncPlaceholder() {
      var country = getCountry(selectEl.value);
      inputEl.setAttribute("placeholder", country.placeholder);
    }

    // Always ensure options exist (fixes empty select if init raced).
    fillCountrySelect(selectEl, selectEl.value || DEFAULT_COUNTRY_ID);
    inputEl.setAttribute("type", "tel");
    inputEl.setAttribute("autocomplete", "tel");
    inputEl.setAttribute("inputmode", "tel");
    syncPlaceholder();
    ensureContactTools(wrap);

    if (wrap.dataset.phoneIntlBound === "1") return;
    wrap.dataset.phoneIntlBound = "1";

    function scrubNational() {
      var raw = String(inputEl.value || "");
      var digits = digitsOnly(raw);
      var current = getCountry(selectEl.value);
      if (raw.indexOf("+") >= 0 || digits.indexOf("00") === 0 || digits.length > current.nationalLength) {
        var parts = parsePhoneToParts(raw);
        if (parts.countryId && parts.national && parts.countryId !== selectEl.value) {
          selectEl.value = parts.countryId;
          syncPlaceholder();
        }
      }
      var next = normalizeNational(inputEl.value || "", selectEl.value);
      if (String(inputEl.value || "") !== next) inputEl.value = next;
    }

    selectEl.addEventListener("change", function () {
      scrubNational();
      syncPlaceholder();
    });
    inputEl.addEventListener("input", scrubNational);
    inputEl.addEventListener("paste", function () {
      setTimeout(scrubNational, 0);
    });
    inputEl.addEventListener("blur", scrubNational);
  }

  function readPhoneIntl(wrap) {
    if (!wrap) return { ok: false, countryId: DEFAULT_COUNTRY_ID, national: "", e164: "" };
    var selectEl = wrap.querySelector("[data-phone-country]");
    var inputEl = wrap.querySelector("[data-phone-national]");
    var countryId = selectEl ? selectEl.value || DEFAULT_COUNTRY_ID : DEFAULT_COUNTRY_ID;
    var national = normalizeNational(inputEl ? inputEl.value : "", countryId);
    if (inputEl && String(inputEl.value || "") !== national) inputEl.value = national;
    var e164 = toE164(countryId, national);
    return {
      ok: isValidNational(countryId, national),
      countryId: countryId,
      national: national,
      e164: e164,
    };
  }

  function setPhoneIntl(wrap, rawOrE164) {
    if (!wrap) return;
    var parts = parsePhoneToParts(rawOrE164 || "");
    var selectEl = wrap.querySelector("[data-phone-country]");
    var inputEl = wrap.querySelector("[data-phone-national]");
    if (selectEl) {
      selectEl.value = parts.countryId;
      if (selectEl.value !== parts.countryId) fillCountrySelect(selectEl, parts.countryId);
    }
    if (inputEl) inputEl.value = parts.national;
    bindPhoneIntl(wrap);
  }

  function countryOptionsHtml(selectedId) {
    var current = selectedId || DEFAULT_COUNTRY_ID;
    var html = "";
    for (var i = 0; i < COUNTRIES.length; i++) {
      var c = COUNTRIES[i];
      html +=
        '<option value="' +
        c.id +
        '"' +
        (c.id === current ? " selected" : "") +
        ">" +
        c.flag +
        " +" +
        c.dial +
        "</option>";
    }
    return html;
  }

  /**
   * Markup for a country+national phone field.
   * opts: { key, nationalAttr, nationalName, nationalId, required, value, hint, selectedCountryId }
   */
  function fieldHtml(opts) {
    opts = opts || {};
    var key = opts.key || "phone";
    var nationalAttr = opts.nationalAttr || "";
    var nationalName = opts.nationalName ? ' name="' + opts.nationalName + '"' : "";
    var nationalId = opts.nationalId ? ' id="' + opts.nationalId + '"' : "";
    var required = opts.required ? " required" : "";
    var parts = parsePhoneToParts(opts.value || "");
    var countryId = opts.selectedCountryId || parts.countryId || DEFAULT_COUNTRY_ID;
    var national = parts.national || "";
    var country = getCountry(countryId);
    var hint =
      opts.hint === false
        ? ""
        : '<div class="phone-intl-hint hint">' +
          (opts.hint ||
            "اختر الدولة ثم الرقم، أو «من جهات الاتصال» لترى الاسم مع الرقم.") +
          "</div>";
    return (
      '<div class="phone-intl" data-phone-intl="' +
      key +
      '">' +
      '<select data-phone-country aria-label="الدولة">' +
      countryOptionsHtml(countryId) +
      "</select>" +
      "<input type=\"tel\" data-phone-national " +
      nationalAttr +
      nationalName +
      nationalId +
      ' inputmode="tel" autocomplete="tel" dir="ltr" placeholder="' +
      country.placeholder +
      '" value="' +
      String(national).replace(/"/g, "&quot;") +
      '"' +
      required +
      " />" +
      "</div>" +
      hint
    );
  }

  function bindAllIn(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var nodes = scope.querySelectorAll("[data-phone-intl]");
    for (var i = 0; i < nodes.length; i++) bindPhoneIntl(nodes[i]);
  }

  /** Read E.164 from a wrap or from nearest [data-phone-intl] under root. Optional empty OK. */
  function readE164(rootOrWrap, required) {
    var wrap = rootOrWrap;
    if (wrap && !wrap.getAttribute("data-phone-intl") && wrap.querySelector) {
      wrap = wrap.querySelector("[data-phone-intl]") || wrap.closest("[data-phone-intl]");
    }
    var r = readPhoneIntl(wrap);
    if (!r.national) return { ok: !required, e164: "", empty: true };
    return { ok: r.ok, e164: r.ok ? r.e164 : "", empty: false, countryId: r.countryId, national: r.national };
  }

  /** Canonical member/profile phone for storage. Empty string if invalid/blank. */
  function normalizeMemberPhoneE164(value) {
    var e164 = canonicalizePhone(value);
    if (!e164) return "";
    return isValidPhone(e164) ? e164 : "";
  }

  /**
   * Replace a plain tel/text input with country+national UI (keeps id/name/attrs on national).
   */
  function upgradeInput(inputEl, key) {
    if (!inputEl || inputEl.getAttribute("data-phone-national") != null) return null;
    if (inputEl.closest && inputEl.closest("[data-phone-intl]")) return inputEl.closest("[data-phone-intl]");
    var parent = inputEl.parentNode;
    if (!parent) return null;
    var wrap = document.createElement("div");
    wrap.className = "phone-intl";
    wrap.setAttribute("data-phone-intl", key || inputEl.id || "phone");
    var select = document.createElement("select");
    select.setAttribute("data-phone-country", "");
    select.setAttribute("aria-label", "الدولة");
    wrap.appendChild(select);
    inputEl.setAttribute("data-phone-national", "");
    inputEl.setAttribute("inputmode", "numeric");
    inputEl.setAttribute("dir", "ltr");
    inputEl.type = "tel";
    inputEl.removeAttribute("maxlength");
    parent.insertBefore(wrap, inputEl);
    wrap.appendChild(inputEl);
    var raw = inputEl.value || "";
    setPhoneIntl(wrap, raw);
    var hint = parent.querySelector(".hint, .phone-intl-hint, .rx-field-hint, .memory-submit-field-hint");
    if (hint && /05|عربي أو إنجليزي|تبدأ ب/.test(String(hint.textContent || ""))) {
      hint.textContent = "اختر الدولة ثم اكتب الرقم المحلي فقط (بدون رمز الدولة).";
      hint.classList.add("phone-intl-hint");
    }
    return wrap;
  }

  function upgradeAllNamed(root, selectors) {
    var scope = root || document;
    var list = selectors || [];
    for (var i = 0; i < list.length; i++) {
      var el = typeof list[i] === "string" ? scope.querySelector(list[i]) : list[i];
      if (el) upgradeInput(el, el.id || "phone");
    }
    bindAllIn(scope);
  }

  global.AlzidanPhoneIntl = {
    COUNTRIES: COUNTRIES,
    DEFAULT_COUNTRY_ID: DEFAULT_COUNTRY_ID,
    normalizeArabicDigitsToLatin: normalizeArabicDigitsToLatin,
    digitsOnly: digitsOnly,
    getCountry: getCountry,
    normalizeNational: normalizeNational,
    isValidNational: isValidNational,
    toE164: toE164,
    parsePhoneToParts: parsePhoneToParts,
    canonicalizePhone: canonicalizePhone,
    isValidPhone: isValidPhone,
    phoneCandidates: phoneCandidates,
    bindPhoneIntl: bindPhoneIntl,
    readPhoneIntl: readPhoneIntl,
    setPhoneIntl: setPhoneIntl,
    fillCountrySelect: fillCountrySelect,
    countryOptionsHtml: countryOptionsHtml,
    fieldHtml: fieldHtml,
    bindAllIn: bindAllIn,
    readE164: readE164,
    normalizeMemberPhoneE164: normalizeMemberPhoneE164,
    extractContactsFromVcf: extractContactsFromVcf,
    extractContactsFromCsv: extractContactsFromCsv,
    uniqueContacts: uniqueContacts,
    upgradeInput: upgradeInput,
    upgradeAllNamed: upgradeAllNamed,
  };

  if (typeof document !== "undefined") {
    function boot() {
      try {
        bindAllIn(document);
      } catch (e) {}
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
