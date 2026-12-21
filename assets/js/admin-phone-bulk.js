/**
 * Admin bulk phones: import contacts, match name + father, review, then save confirmed rows.
 * Existing phones stay unless the admin checks replace.
 */
(function (root) {
  "use strict";

  var BRANCHES = ["زيدان", "مزيد", "زايد", "لاحم", "ملحم"];

  function normalizeName(value) {
    return String(value || "")
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .replace(/[^\u0600-\u06FFa-zA-Z0-9\s\/]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function tokensOf(value) {
    return normalizeName(value)
      .split(/[\s\/]+/)
      .map(function (part) {
        return part.trim();
      })
      .filter(function (part) {
        return part && part !== "بن" && part !== "ابن" && part !== "بنت";
      });
  }

  function leafOf(path) {
    var parts = String(path || "")
      .split("/")
      .map(function (part) {
        return part.trim();
      })
      .filter(Boolean);
    return parts.length ? parts[parts.length - 1] : "";
  }

  function fatherOf(path, parentName) {
    var parentLeaf = leafOf(parentName || "");
    if (parentLeaf) return parentLeaf;
    var parts = String(path || "")
      .split("/")
      .map(function (part) {
        return part.trim();
      })
      .filter(Boolean);
    return parts.length >= 2 ? parts[parts.length - 2] : "";
  }

  function givenOf(name) {
    var tokens = tokensOf(name);
    return tokens.length ? tokens[0] : "";
  }

  function containsToken(haystackTokens, needle) {
    var want = normalizeName(needle);
    if (!want) return false;
    for (var i = 0; i < haystackTokens.length; i++) {
      if (haystackTokens[i] === want) return true;
    }
    return false;
  }

  function personLabel(person) {
    var leaf = leafOf(person.path);
    var father = fatherOf(person.path, person.parentName);
    var branch = person.branch ? " — " + person.branch : "";
    if (father) return leaf + " بن " + father + branch;
    return (leaf || person.path || "بدون اسم") + branch;
  }

  function latinDigits(value) {
    return String(value || "")
      .replace(/[٠-٩]/g, function (ch) {
        return String(ch.charCodeAt(0) - 0x0660);
      })
      .replace(/[۰-۹]/g, function (ch) {
        return String(ch.charCodeAt(0) - 0x06f0);
      });
  }

  function phoneKey(raw) {
    var api = root.AlzidanPhoneIntl;
    var text = latinDigits(raw);
    if (api && typeof api.normalizeMemberPhoneE164 === "function") {
      return api.normalizeMemberPhoneE164(text) || "";
    }
    var digits = text.replace(/[^0-9]/g, "");
    if (digits.length === 10 && digits.indexOf("05") === 0) return "+966" + digits.slice(1);
    if (digits.length === 9 && digits.charAt(0) === "5") return "+966" + digits;
    if (digits.indexOf("966") === 0 && digits.length >= 12) return "+" + digits;
    return "";
  }

  function parseWhatsAppChat(text) {
    var lines = latinDigits(String(text || "")).split(/\r?\n/);
    var byPhone = {};
    var namesOnly = {};
    var order = [];

    function remember(name, tel) {
      var cleanName = String(name || "").replace(/\s+/g, " ").trim();
      var e164 = phoneKey(tel);
      if (e164) {
        if (!byPhone[e164]) {
          byPhone[e164] = { name: cleanName, tel: e164 };
          order.push(e164);
        } else if (!byPhone[e164].name && cleanName && !phoneKey(cleanName)) {
          byPhone[e164].name = cleanName;
        }
        if (cleanName) delete namesOnly[cleanName];
        return;
      }
      if (cleanName && !phoneKey(cleanName) && !namesOnly[cleanName]) {
        namesOnly[cleanName] = true;
      }
    }

    for (var i = 0; i < lines.length; i++) {
      var line = String(lines[i] || "").trim();
      if (!line) continue;
      var ios = /^\[(.+?)\]\s*([^:]+):\s*([\s\S]*)$/.exec(line);
      var android = !ios ? /^(.+?)\s+-\s+([^:]+):\s*([\s\S]*)$/.exec(line) : null;
      var sender = "";
      var body = line;
      if (ios) {
        sender = String(ios[2] || "").trim();
        body = String(ios[3] || "");
      } else if (android) {
        sender = String(android[2] || "").trim();
        body = String(android[3] || "");
      }
      if (sender && phoneKey(sender)) remember("", sender);
      else if (sender) remember(sender, "");

      var phones = body.match(/(?:\+|00)?\d[\d\s-]{7,}\d/g) || [];
      for (var p = 0; p < phones.length; p++) {
        remember("", phones[p]);
      }
    }

    var out = order.map(function (key) {
      return byPhone[key];
    });
    Object.keys(namesOnly).forEach(function (name) {
      out.push({ name: name, tel: "" });
    });
    return out;
  }

  function parsePaste(text) {
    var lines = String(text || "").split(/\r?\n/);
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var line = latinDigits(String(lines[i] || "").trim());
      if (!line) continue;
      var phoneMatch = line.match(/(\+?\d[\d\s-]{7,}\d)/);
      if (!phoneMatch) continue;
      var tel = phoneMatch[1];
      var name = line.replace(phoneMatch[1], " ").replace(/[,;\t|]+/g, " ").replace(/\s+/g, " ").trim();
      if (!phoneKey(tel)) continue;
      out.push({ name: name, tel: tel });
    }
    return out;
  }

  function isSaudiMobile(e164) {
    return /^\+9665\d{8}$/.test(String(e164 || ""));
  }

  function isCloseToFamily(people, contactName) {
    var contactTokens = tokensOf(contactName);
    if (!contactTokens.length) return false;
    for (var i = 0; i < (people || []).length; i++) {
      var person = people[i];
      if (!person || person.deceased) continue;
      var given = givenOf(leafOf(person.path));
      var father = givenOf(fatherOf(person.path, person.parentName));
      if (given && father && containsToken(contactTokens, given) && containsToken(contactTokens, father)) return true;
    }
    return false;
  }

  function matchContacts(people, contacts) {
    var living = (people || []).filter(function (person) {
      return person && !person.deceased;
    });
    var usedPeople = {};
    var rows = [];

    function candidatesFor(contactTokens, mode) {
      var hits = [];
      for (var i = 0; i < living.length; i++) {
        var person = living[i];
        var given = givenOf(leafOf(person.path));
        var father = givenOf(fatherOf(person.path, person.parentName));
        if (!given || !containsToken(contactTokens, given)) continue;
        if (mode === "father" && (!father || !containsToken(contactTokens, father))) continue;
        hits.push(person);
      }
      return hits;
    }

    (contacts || []).forEach(function (contact, index) {
      var name = String((contact && contact.name) || "").trim();
      var tel = String((contact && contact.tel) || "").trim();
      var e164 = phoneKey(tel);
      var contactTokens = tokensOf(name);
      var row = {
        id: "c" + index,
        contactName: name,
        tel: tel,
        e164: e164,
        status: "none",
        person: null,
        candidates: [],
        checked: false,
        replace: false,
        note: "",
      };
      if (!String(tel || "").trim()) {
        row.status = "no_phone";
        row.note = "ظهر الاسم في القروب بلا رقم";
        rows.push(row);
        return;
      }
      if (!e164 || !isSaudiMobile(e164)) {
        row.status = "excluded";
        row.note = "الرقم ليس جوالًا سعوديًا";
        rows.push(row);
        return;
      }
      if (!contactTokens.length) {
        row.status = "excluded";
        row.note = "لا يوجد اسم";
        rows.push(row);
        return;
      }
      if (!isCloseToFamily(living, name)) {
        row.status = "excluded";
        row.note = "الاسم ليس قريبًا من العائلة";
        rows.push(row);
        return;
      }

      var pool = candidatesFor(contactTokens, "father");

      if (pool.length === 1) {
        var person = pool[0];
        if (usedPeople[person.rowId]) {
          row.status = "taken";
          row.person = person;
          row.note = "هذا الشخص اختير لجهة اتصال أخرى في نفس القائمة";
        } else if (person.phone) {
          row.status = "has_phone";
          row.person = person;
          row.note = "لديه جوال: " + person.phone;
        } else {
          row.status = "clear";
          row.person = person;
          row.checked = true;
          row.note = "تطابق الاسم والأب";
          usedPeople[person.rowId] = true;
        }
      } else if (pool.length > 1) {
        row.status = "many";
        row.candidates = pool;
        row.note = "أكثر من شخص بنفس الاسم والأب — اختر واحدًا";
      } else {
        row.status = "none";
        row.note = "لم يتطابق اسم الشخص واسم الأب — اختر الشخص يدويًا";
      }
      rows.push(row);
    });

    return rows;
  }

  function getAdminToken() {
    if (root.AlzidanAuth && typeof root.AlzidanAuth.getAdminToken === "function") {
      var fromAuth = String(root.AlzidanAuth.getAdminToken() || "").trim();
      if (fromAuth) return fromAuth;
    }
    if (root.AlzidanAdminCore && typeof root.AlzidanAdminCore.getAdminToken === "function") {
      var fromCore = String(root.AlzidanAdminCore.getAdminToken() || "").trim();
      if (fromCore) return fromCore;
    }
    try {
      return String(sessionStorage.getItem("alzidan_admin_token_session_v1") || "").trim();
    } catch (e) {
      return "";
    }
  }

  function getClient() {
    if (root.AlzidanAdminCore && typeof root.AlzidanAdminCore.getClient === "function") {
      var client = root.AlzidanAdminCore.getClient();
      if (client) return client;
    }
    if (root.__alzidanConfig && typeof root.__alzidanConfig.getClient === "function") {
      return root.__alzidanConfig.getClient();
    }
    return null;
  }

  function isDeceased(row) {
    var value = row && (row.is_deceased != null ? row.is_deceased : row.deceased);
    if (value === true || value === 1) return true;
    var text = String(value || "")
      .trim()
      .toLowerCase();
    return text === "true" || text === "t" || text === "1" || text === "متوفى" || text === "نعم";
  }

  async function loadBranchRows(sb, token, branch) {
    if (token) {
      var listed = await sb.rpc("admin_tree_children_list_v1", {
        p_token: token,
        p_branch_key: branch,
      });
      if (!listed.error && Array.isArray(listed.data)) return listed.data;
    }
    var res = await sb
      .from("tree_children")
      .select("id,person_id,parent_name,child_name,name,branch_key,is_deceased,deceased")
      .eq("branch_key", branch)
      .limit(5000);
    if (res.error) throw new Error(res.error.message || "تعذر تحميل الشجرة");
    return Array.isArray(res.data) ? res.data : [];
  }

  async function loadPhones(sb) {
    var map = {};
    var from = 0;
    var page = 1000;
    while (from < 20000) {
      var res = await sb
        .from("member_profiles")
        .select("tree_child_id,person_id,phone")
        .range(from, from + page - 1);
      if (res.error) throw new Error(res.error.message || "تعذر تحميل الجوالات الحالية");
      var rows = Array.isArray(res.data) ? res.data : [];
      rows.forEach(function (row) {
        var phone = String((row && row.phone) || "").trim();
        if (!phone) return;
        if (row.tree_child_id) map["id:" + row.tree_child_id] = phone;
        if (row.person_id) map["pid:" + row.person_id] = phone;
      });
      if (rows.length < page) break;
      from += page;
    }
    return map;
  }

  async function loadPeople(scopeBranch) {
    var sb = getClient();
    var token = getAdminToken();
    if (!sb) throw new Error("تعذر الاتصال.");
    if (!token) throw new Error("سجّل دخول الإدارة أولاً.");
    var branches = scopeBranch ? [scopeBranch] : BRANCHES;
    var phones = await loadPhones(sb);
    var people = [];
    for (var i = 0; i < branches.length; i++) {
      var branch = branches[i];
      var rows = await loadBranchRows(sb, token, branch);
      rows.forEach(function (row) {
        var path = String(row.child_name || row.name || "").trim();
        if (!path || !row.id) return;
        var personId = String(row.person_id || "").trim();
        people.push({
          rowId: Number(row.id),
          personId: personId,
          path: path,
          parentName: String(row.parent_name || row.parent || "").trim(),
          branch: String(row.branch_key || branch).trim(),
          deceased: isDeceased(row),
          phone: phones["id:" + row.id] || (personId ? phones["pid:" + personId] : "") || "",
        });
      });
    }
    return people;
  }

  async function saveRow(sb, row) {
    var person = row.person;
    if (!person || !row.e164) return { ok: false, message: "صف غير مكتمل" };
    var current = await sb
      .from("member_profiles")
      .select("id,phone,tree_child_id")
      .eq("tree_child_id", person.rowId)
      .limit(1)
      .maybeSingle();
    if (current.error) return { ok: false, message: current.error.message || "تعذر قراءة الجوال الحالي" };
    var currentPhone = current.data && current.data.phone ? String(current.data.phone).trim() : "";
    if (currentPhone && currentPhone !== row.e164 && !row.replace) {
      return { ok: false, message: "لدى الشخص جوال محفوظ، ولم يُختر الاستبدال" };
    }
    var owner = await sb
      .from("member_profiles")
      .select("id,tree_child_id,person_id")
      .eq("phone", row.e164)
      .limit(1)
      .maybeSingle();
    if (owner.error) return { ok: false, message: owner.error.message || "تعذر التحقق من الرقم" };
    if (owner.data && Number(owner.data.tree_child_id || 0) && Number(owner.data.tree_child_id) !== person.rowId) {
      return { ok: false, message: "الرقم مسجل لشخص آخر" };
    }
    var payload = {
      phone: row.e164,
      branch_key: person.branch,
      tree_child_id: person.rowId,
      person_id: person.personId || null,
      display_name: leafOf(person.path) || null,
      status: "active",
      updated_at: new Date().toISOString(),
    };
    var existingId = current.data && current.data.id ? Number(current.data.id) : 0;
    if (!existingId && owner.data && owner.data.id) existingId = Number(owner.data.id);
    if (existingId) {
      var upd = await sb.from("member_profiles").update(payload).eq("id", existingId);
      if (upd.error) return { ok: false, message: upd.error.message || "تعذر الحفظ" };
      return { ok: true };
    }
    payload.created_at = new Date().toISOString();
    var ins = await sb.from("member_profiles").insert(payload);
    if (ins.error) return { ok: false, message: ins.error.message || "تعذر الحفظ" };
    return { ok: true };
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function mount(section, demo) {
    if (!section || section.querySelector("[data-phone-bulk]")) return;
    var card = document.createElement("div");
    card.className = "card phone-bulk";
    card.setAttribute("data-phone-bulk", "1");
    card.innerHTML =
      '<div class="section-title" style="font-size:18px;margin-bottom:6px;">جوالات بلا رقم</div>' +
      '<div class="hint">صدّر قروب واتساب بدون وسائط، أو استورد جهات الاتصال، أو الصق الاسم والجوال. تظهر فقط الأسماء القريبة من العائلة، أي اسم الشخص واسم أبيه معًا، ومعها جوال سعودي صحيح. يمكن البحث بالاسم. الأرقام بلا اسم، والجوالات غير السعودية، والأسماء البعيدة تُستبعد. الجوال المحفوظ لا يتغير إلا إذا اخترت الاستبدال.</div>' +
      '<div class="phone-bulk-actions">' +
      '<label class="field"><span>نطاق المطابقة</span><select data-bulk-scope><option value="branch">الفرع المحدد أعلاه</option><option value="all">كل الفروع</option></select></label>' +
      '<button type="button" class="btn btn-primary btn-sm" data-bulk-whatsapp>تصدير قروب واتساب</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-bulk-file>ملف جهات اتصال</button>' +
      "</div>" +
      '<label class="field"><span>أو الصق الاسم والجوال، كل شخص في سطر</span>' +
      '<textarea data-bulk-paste rows="4" placeholder="أحمد بن خميس 0551234567"></textarea></label>' +
      '<button type="button" class="btn btn-outline btn-sm" data-bulk-paste-btn>مطابقة القائمة الملصوقة</button>' +
      '<div class="hint" data-bulk-status style="margin-top:8px;"></div>' +
      '<div data-bulk-review></div>';
    var header = section.querySelector(".section-header");
    if (header && header.nextSibling) section.insertBefore(card, header.nextSibling);
    else section.appendChild(card);

    var statusEl = card.querySelector("[data-bulk-status]");
    var reviewEl = card.querySelector("[data-bulk-review]");
    var state = { rows: [], people: [], manualIndex: 0, manualQuery: "", nameQuery: "" };

    function visibleRows() {
      var query = tokensOf(state.nameQuery);
      return state.rows.filter(function (row) {
        if (row.status === "excluded" || row.status === "bad_phone" || row.status === "no_phone") return false;
        if (!query.length) return true;
        var nameTokens = tokensOf(row.contactName);
        for (var i = 0; i < query.length; i++) {
          if (!containsToken(nameTokens, query[i])) return false;
        }
        return true;
      });
    }

    function manualRows() {
      return visibleRows().filter(function (row) {
        return row.e164 && (row.status === "none" || row.status === "many") && !row.saved && !row.skipped;
      });
    }

    function livingPeople() {
      return state.people.filter(function (person) {
        return person && !person.deceased;
      });
    }

    function peopleMatching(query) {
      var tokens = tokensOf(query);
      var people = livingPeople();
      if (!tokens.length) return people.slice(0, 40);
      return people.filter(function (person) {
        var labelTokens = tokensOf(personLabel(person) + " " + person.path + " " + (person.parentName || ""));
        for (var i = 0; i < tokens.length; i++) {
          if (!containsToken(labelTokens, tokens[i])) return false;
        }
        return true;
      }).slice(0, 40);
    }

    function setStatus(text) {
      statusEl.textContent = String(text || "");
    }

    function selectedBranch() {
      var select = document.getElementById("admin-fm-branch");
      return select && select.value ? String(select.value).trim() : "";
    }

    function renderReview() {
      var rows = state.rows;
      if (!rows.length) {
        reviewEl.innerHTML = "";
        return;
      }
      var shown = visibleRows();
      var queue = manualRows();
      if (state.manualIndex >= queue.length) state.manualIndex = Math.max(0, queue.length - 1);
      var clearCount = shown.filter(function (row) {
        return row.status === "clear";
      }).length;
      var excludedCount = rows.filter(function (row) {
        return row.status === "excluded" || row.status === "bad_phone" || row.status === "no_phone";
      }).length;
      var html =
        '<div class="phone-bulk-summary">المعروض: ' +
        shown.length +
        " — تطابق الاسم والأب: " +
        clearCount +
        " — للمراجعة اليدوية: " +
        queue.length +
        " — مستبعد: " +
        excludedCount +
        "</div>" +
        '<label class="field"><span>بحث بالاسم</span>' +
        '<input type="search" data-bulk-name-search value="' +
        escapeHtml(state.nameQuery) +
        '" placeholder="اكتب اسم جهة الاتصال" /></label>';
      rows.forEach(function (row, index) {
        if (shown.indexOf(row) < 0) return;
        if (row.status === "none" || row.status === "many") return;
        var personText = row.person ? personLabel(row.person) : "—";
        html += '<div class="phone-bulk-row" data-bulk-row="' + index + '">';
        html +=
          '<label class="phone-bulk-check"><input type="checkbox" data-bulk-check ' +
          (row.checked ? "checked" : "") +
          (row.person && row.e164 && row.status !== "bad_phone" ? "" : " disabled") +
          " /> حفظ</label>";
        html += '<div class="phone-bulk-main"><div class="phone-bulk-name">' + escapeHtml(row.contactName || "بدون اسم") + "</div>";
        html += '<div class="phone-bulk-tel" dir="ltr">' + escapeHtml(row.e164 || row.tel) + "</div>";
        html += '<div class="hint">' + escapeHtml(row.note || "") + "</div>";
        html += '<div class="phone-bulk-person">' + escapeHtml(personText) + "</div>";
        if (row.person && row.person.phone) {
          html +=
            '<label class="phone-bulk-check"><input type="checkbox" data-bulk-replace ' +
            (row.replace ? "checked" : "") +
            " /> استبدال الجوال الحالي</label>";
        }
        html += "</div></div>";
      });
      if (clearCount) {
        html += '<button type="button" class="btn btn-primary" data-bulk-save>حفظ المتطابق</button>';
      }
      if (queue.length) {
        var current = queue[state.manualIndex];
        var matches = peopleMatching(state.manualQuery);
        html += '<div class="phone-bulk-manual" data-bulk-manual>';
        html +=
          '<div class="phone-bulk-summary">مراجعة يدوية ' +
          (state.manualIndex + 1) +
          " من " +
          queue.length +
          "</div>";
        html += '<div class="phone-bulk-name">' + escapeHtml(current.contactName || "بدون اسم") + "</div>";
        html += '<div class="phone-bulk-tel" dir="ltr">' + escapeHtml(current.e164 || current.tel) + "</div>";
        html += '<div class="hint">' + escapeHtml(current.note || "") + "</div>";
        if (current.status === "many" && current.candidates && current.candidates.length) {
          html += '<div class="hint">مرشحون بنفس الاسم والأب:</div><div class="phone-bulk-choices">';
          current.candidates.forEach(function (person) {
            html +=
              '<button type="button" class="btn btn-outline btn-sm" data-bulk-choose="' +
              person.rowId +
              '">' +
              escapeHtml(personLabel(person)) +
              (person.phone ? " — لديه جوال" : "") +
              "</button>";
          });
          html += "</div>";
        }
        html +=
          '<label class="field"><span>ابحث عن الشخص ثم اختره</span>' +
          '<input type="search" data-bulk-search value="' +
          escapeHtml(state.manualQuery) +
          '" placeholder="اسم الشخص أو اسم الأب" /></label>';
        html += '<div class="phone-bulk-choices">';
        if (!matches.length) {
          html += '<div class="hint">لا يوجد اسم مطابق للبحث.</div>';
        }
        matches.forEach(function (person) {
          html +=
            '<button type="button" class="btn btn-outline btn-sm" data-bulk-choose="' +
            person.rowId +
            '">' +
            escapeHtml(personLabel(person)) +
            (person.phone ? " — لديه جوال" : "") +
            "</button>";
        });
        html += "</div>";
        if (current.person && current.person.phone) {
          html +=
            '<label class="phone-bulk-check"><input type="checkbox" data-bulk-manual-replace ' +
            (current.replace ? "checked" : "") +
            " /> استبدال الجوال الحالي</label>";
        }
        html += '<div class="phone-bulk-actions">';
        html += '<button type="button" class="btn btn-outline btn-sm" data-bulk-prev' + (state.manualIndex <= 0 ? " disabled" : "") + ">السابق</button>";
        html += '<button type="button" class="btn btn-outline btn-sm" data-bulk-skip>تخطي</button>';
        html += '<button type="button" class="btn btn-primary btn-sm" data-bulk-assign' + (current.person ? "" : " disabled") + ">حفظ لهذا الشخص</button>";
        html += "</div></div>";
      } else if (rows.some(function (row) { return row.saved || row.skipped; })) {
        html += '<div class="hint">انتهت المراجعة اليدوية.</div>';
      }
      reviewEl.innerHTML = html;

      reviewEl.querySelectorAll("[data-bulk-row]").forEach(function (rowEl) {
        var index = Number(rowEl.getAttribute("data-bulk-row"));
        var row = state.rows[index];
        var check = rowEl.querySelector("[data-bulk-check]");
        var replace = rowEl.querySelector("[data-bulk-replace]");
        if (check) {
          check.addEventListener("change", function () {
            row.checked = !!check.checked;
          });
        }
        if (replace) {
          replace.addEventListener("change", function () {
            row.replace = !!replace.checked;
            if (row.replace && check) {
              check.disabled = false;
            }
          });
        }
      });

      var saveBtn = reviewEl.querySelector("[data-bulk-save]");
      if (saveBtn) saveBtn.addEventListener("click", function () {
        saveChecked(saveBtn);
      });

      var nameSearch = reviewEl.querySelector("[data-bulk-name-search]");
      if (nameSearch) {
        nameSearch.addEventListener("input", function () {
          state.nameQuery = nameSearch.value;
          state.manualIndex = 0;
          renderReview();
          var again = reviewEl.querySelector("[data-bulk-name-search]");
          if (again) {
            again.focus();
            var end = again.value.length;
            again.setSelectionRange(end, end);
          }
        });
      }
      var search = reviewEl.querySelector("[data-bulk-search]");
      if (search) {
        search.addEventListener("input", function () {
          state.manualQuery = search.value;
          renderReview();
          var again = reviewEl.querySelector("[data-bulk-search]");
          if (again) {
            again.focus();
            var end = again.value.length;
            again.setSelectionRange(end, end);
          }
        });
      }
      reviewEl.querySelectorAll("[data-bulk-choose]").forEach(function (button) {
        button.addEventListener("click", function () {
          var queueNow = manualRows();
          var row = queueNow[state.manualIndex];
          if (!row) return;
          var id = Number(button.getAttribute("data-bulk-choose") || 0);
          var person = state.people.find(function (item) {
            return item.rowId === id;
          });
          row.person = person || null;
          row.replace = false;
          row.note = person ? (person.phone ? "لديه جوال: " + person.phone : "اختير يدويًا") : row.note;
          renderReview();
        });
      });
      var manualReplace = reviewEl.querySelector("[data-bulk-manual-replace]");
      if (manualReplace) {
        manualReplace.addEventListener("change", function () {
          var row = manualRows()[state.manualIndex];
          if (row) row.replace = !!manualReplace.checked;
        });
      }
      var prevBtn = reviewEl.querySelector("[data-bulk-prev]");
      if (prevBtn) {
        prevBtn.addEventListener("click", function () {
          if (state.manualIndex > 0) state.manualIndex -= 1;
          state.manualQuery = "";
          renderReview();
        });
      }
      var skipBtn = reviewEl.querySelector("[data-bulk-skip]");
      if (skipBtn) {
        skipBtn.addEventListener("click", function () {
          var queueNow = manualRows();
          var row = queueNow[state.manualIndex];
          if (row) {
            row.skipped = true;
            row.note = "تُرك بلا حفظ";
          }
          state.manualQuery = "";
          if (state.manualIndex >= manualRows().length) {
            state.manualIndex = Math.max(0, manualRows().length - 1);
          }
          renderReview();
        });
      }
      var assignBtn = reviewEl.querySelector("[data-bulk-assign]");
      if (assignBtn) {
        assignBtn.addEventListener("click", function () {
          assignCurrent(assignBtn);
        });
      }
    }

    async function runMatch(contacts) {
      if (demo && Array.isArray(demo.people)) {
        state.people = demo.people;
        state.rows = matchContacts(state.people, contacts);
        state.manualIndex = 0;
        state.manualQuery = "";
        state.nameQuery = "";
        setStatus("معاينة المطابقة قبل الحفظ.");
        renderReview();
        return;
      }
      var scope = card.querySelector("[data-bulk-scope]").value;
      var branch = scope === "all" ? "" : selectedBranch();
      if (scope !== "all" && !branch) {
        setStatus("اختر الفرع أولاً.");
        return;
      }
      setStatus("جاري تحميل الشجرة والجوالات...");
      reviewEl.innerHTML = "";
      try {
        state.people = await loadPeople(branch);
        state.rows = matchContacts(state.people, contacts);
        state.manualIndex = 0;
        state.manualQuery = "";
        state.nameQuery = "";
        var missing = state.people.filter(function (person) {
          return !person.deceased && !person.phone;
        }).length;
        setStatus("أشخاص بلا جوال في النطاق: " + missing + ". يظهر فقط الاسم القريب من العائلة مع جوال سعودي. الباقي مستبعد.");
        renderReview();
      } catch (err) {
        setStatus(String((err && err.message) || err || "تعذر المطابقة"));
      }
    }

    async function assignCurrent(button) {
      var row = manualRows()[state.manualIndex];
      if (!row || !row.person || !row.e164) {
        setStatus("اختر الشخص أولاً.");
        return;
      }
      if (row.person.phone && row.person.phone !== row.e164 && !row.replace) {
        setStatus("هذا الشخص لديه جوال. اختر الاستبدال إن أردت تغييره.");
        renderReview();
        return;
      }
      button.disabled = true;
      if (demo && Array.isArray(demo.people)) {
        row.saved = true;
        row.checked = false;
        row.person.phone = row.e164;
        row.note = "حُفظ يدويًا";
        state.manualQuery = "";
        setStatus("حُفظ رقم " + (row.contactName || row.e164) + ".");
        renderReview();
        return;
      }
      var sb = getClient();
      if (!sb || !getAdminToken()) {
        button.disabled = false;
        setStatus("سجّل دخول الإدارة أولاً.");
        return;
      }
      setStatus("جاري حفظ الرقم...");
      var result = await saveRow(sb, row);
      if (!result.ok) {
        button.disabled = false;
        setStatus(result.message || "تعذر الحفظ");
        return;
      }
      row.saved = true;
      row.checked = false;
      row.person.phone = row.e164;
      row.note = "حُفظ يدويًا";
      state.manualQuery = "";
      setStatus("حُفظ الرقم.");
      renderReview();
    }

    async function saveChecked(button) {
      var sb = getClient();
      if (!sb || !getAdminToken()) {
        setStatus("سجّل دخول الإدارة أولاً.");
        return;
      }
      var chosen = state.rows.filter(function (row) {
        return row.checked && row.person && row.e164;
      });
      if (!chosen.length) {
        setStatus("لا يوجد صف مؤكد للحفظ.");
        return;
      }
      button.disabled = true;
      var ok = 0;
      var failed = [];
      for (var i = 0; i < chosen.length; i++) {
        setStatus("جاري الحفظ " + (i + 1) + " من " + chosen.length + "...");
        var result = await saveRow(sb, chosen[i]);
        if (result.ok) ok += 1;
        else failed.push((chosen[i].contactName || chosen[i].e164) + ": " + result.message);
      }
      button.disabled = false;
      setStatus("حُفظ " + ok + " رقم." + (failed.length ? " تعذر: " + failed.join(" | ") : ""));
    }

    function contactsFromExportText(text, fileName) {
      var api = root.AlzidanPhoneIntl || {};
      if (/\.csv$/i.test(fileName) && typeof api.extractContactsFromCsv === "function") {
        return api.extractContactsFromCsv(text);
      }
      if (/\.vcf$/i.test(fileName) || /BEGIN:VCARD/i.test(text)) {
        return typeof api.extractContactsFromVcf === "function" ? api.extractContactsFromVcf(text) : [];
      }
      return parseWhatsAppChat(text);
    }

    async function inflateRaw(bytes) {
      if (typeof DecompressionStream !== "function") throw new Error("المتصفح لا يفك ملف zip");
      var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      var buffer = await new Response(stream).arrayBuffer();
      return new Uint8Array(buffer);
    }

    async function readZipTexts(file) {
      var buffer = await file.arrayBuffer();
      var bytes = new Uint8Array(buffer);
      var view = new DataView(buffer);
      var eocd = -1;
      for (var i = bytes.length - 22; i >= 0 && i > bytes.length - 22 - 65536; i--) {
        if (view.getUint32(i, true) === 0x06054b50) {
          eocd = i;
          break;
        }
      }
      if (eocd < 0) throw new Error("ملف zip غير صالح");
      var count = view.getUint16(eocd + 10, true);
      var offset = view.getUint32(eocd + 16, true);
      var texts = [];
      for (var n = 0; n < count; n++) {
        if (view.getUint32(offset, true) !== 0x02014b50) break;
        var method = view.getUint16(offset + 10, true);
        var compressed = view.getUint32(offset + 20, true);
        var nameLen = view.getUint16(offset + 28, true);
        var extraLen = view.getUint16(offset + 30, true);
        var commentLen = view.getUint16(offset + 32, true);
        var localOff = view.getUint32(offset + 42, true);
        var name = new TextDecoder().decode(bytes.slice(offset + 46, offset + 46 + nameLen));
        offset += 46 + nameLen + extraLen + commentLen;
        if (!/\.(txt|vcf|csv)$/i.test(name)) continue;
        var localNameLen = view.getUint16(localOff + 26, true);
        var localExtraLen = view.getUint16(localOff + 28, true);
        var dataStart = localOff + 30 + localNameLen + localExtraLen;
        var packed = bytes.slice(dataStart, dataStart + compressed);
        var raw = method === 0 ? packed : method === 8 ? await inflateRaw(packed) : null;
        if (!raw) continue;
        texts.push({ name: name, text: new TextDecoder().decode(raw) });
      }
      return texts;
    }

    function pickExportFile(accept, onContacts) {
      var input = document.createElement("input");
      input.type = "file";
      input.accept = accept;
      input.addEventListener("change", function () {
        var file = input.files && input.files[0];
        if (!file) return;
        var done = function (contacts) {
          if (!contacts.length) {
            setStatus("لم يُعثر على أسماء أو أرقام في الملف.");
            return;
          }
          onContacts(contacts);
        };
        if (/\.zip$/i.test(file.name)) {
          readZipTexts(file)
            .then(function (parts) {
              var contacts = [];
              parts.forEach(function (part) {
                contacts = contacts.concat(contactsFromExportText(part.text, part.name));
              });
              done(contacts);
            })
            .catch(function (err) {
              setStatus(String((err && err.message) || "تعذر فتح ملف القروب"));
            });
          return;
        }
        var reader = new FileReader();
        reader.onload = function () {
          done(contactsFromExportText(String(reader.result || ""), file.name));
        };
        reader.onerror = function () {
          setStatus("تعذر قراءة الملف.");
        };
        reader.readAsText(file);
      });
      input.click();
    }

    card.querySelector("[data-bulk-whatsapp]").addEventListener("click", function () {
      pickExportFile(".txt,.zip,text/plain,application/zip", function (contacts) {
        runMatch(contacts);
      });
    });

    card.querySelector("[data-bulk-file]").addEventListener("click", function () {
      var input = document.createElement("input");
      input.type = "file";
      input.accept = ".vcf,.vcard,text/vcard,text/x-vcard,.csv,text/csv";
      input.addEventListener("change", function () {
        var file = input.files && input.files[0];
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function () {
          var text = String(reader.result || "");
          var api = root.AlzidanPhoneIntl || {};
          var contacts = [];
          if (/\.csv$/i.test(file.name) && typeof api.extractContactsFromCsv === "function") {
            contacts = api.extractContactsFromCsv(text);
          } else if (typeof api.extractContactsFromVcf === "function") {
            contacts = api.extractContactsFromVcf(text);
          }
          if (!contacts.length) {
            setStatus("لم يُعثر على أسماء وأرقام في الملف.");
            return;
          }
          runMatch(contacts);
        };
        reader.onerror = function () {
          setStatus("تعذر قراءة الملف.");
        };
        reader.readAsText(file);
      });
      input.click();
    });

    card.querySelector("[data-bulk-paste-btn]").addEventListener("click", function () {
      var text = card.querySelector("[data-bulk-paste]").value;
      var contacts = parsePaste(text);
      if (!contacts.length) {
        setStatus("الصق سطرًا فيه الاسم ورقم الجوال.");
        return;
      }
      runMatch(contacts);
    });

    if (demo && Array.isArray(demo.people) && Array.isArray(demo.contacts)) {
      state.people = demo.people;
      state.rows = matchContacts(demo.people, demo.contacts);
      state.manualIndex = 0;
      state.manualQuery = "";
      state.nameQuery = "";
      setStatus("معاينة المطابقة قبل الحفظ.");
      renderReview();
    }
  }

  function boot() {
    var section = document.getElementById("admin-family-management-section");
    if (section) mount(section, root.__ALZIDAN_PHONE_BULK_DEMO__ || null);
  }

  root.AlzidanPhoneBulk = {
    normalizeName: normalizeName,
    parsePaste: parsePaste,
    parseWhatsAppChat: parseWhatsAppChat,
    matchContacts: matchContacts,
    isCloseToFamily: isCloseToFamily,
    isSaudiMobile: isSaudiMobile,
    personLabel: personLabel,
    mount: mount,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof window !== "undefined" ? window : globalThis);
