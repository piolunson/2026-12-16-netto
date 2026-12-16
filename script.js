(function () {
  "use strict";

  var STORAGE_KEY = "netto-draft-v1";
  var RATES = [
    { id: "23", label: "23%", num: 23, den: 100 },
    { id: "8", label: "8%", num: 8, den: 100 },
    { id: "5", label: "5%", num: 5, den: 100 },
    { id: "0", label: "0%", num: 0, den: 100 },
    { id: "zw", label: "zw.", num: null, den: null }
  ];

  var state = {
    mode: "net",
    quickAmount: "",
    quickRate: "23",
    lines: []
  };
  var clearArmed = false;

  function rateById(id) {
    for (var i = 0; i < RATES.length; i++) {
      if (RATES[i].id === id) return RATES[i];
    }
    return RATES[0];
  }

  function normalizeNumber(raw) {
    if (typeof raw !== "string") return null;
    var text = raw.trim().replace(/\s|\u00a0/g, "");
    if (!text) return null;
    var lastComma = text.lastIndexOf(",");
    var lastDot = text.lastIndexOf(".");
    if (lastComma !== -1 && lastDot !== -1) {
      var decimal = lastComma > lastDot ? "," : ".";
      var thousands = decimal === "," ? "." : ",";
      text = text.split(thousands).join("");
      if (decimal === ",") text = text.replace(",", ".");
    } else if (lastComma !== -1) {
      text = text.replace(",", ".");
    } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
      text = text.replace(/\./g, "");
    }
    if (!/^\d+(\.\d+)?$/.test(text)) return null;
    return text;
  }

  function parseGrosze(raw, maxFrac) {
    var text = normalizeNumber(raw);
    if (text == null) return { empty: !String(raw || "").trim(), error: String(raw || "").trim() ? "Liczba" : null, value: null };
    var parts = text.split(".");
    var frac = parts[1] || "";
    if (frac.length > maxFrac) {
      return { empty: false, error: "Za dużo miejsc po przecinku", value: null };
    }
    var whole = Number(parts[0]);
    var scale = Math.pow(10, maxFrac);
    var fracNum = Number((frac + "0".repeat(maxFrac)).slice(0, maxFrac) || "0");
    var units = whole * scale + fracNum;
    if (!Number.isSafeInteger(units)) return { empty: false, error: "Za duża liczba", value: null };
    return { empty: false, error: null, value: units };
  }

  function formatGrosze(g) {
    var sign = g < 0 ? "-" : "";
    var abs = Math.abs(g);
    var whole = Math.floor(abs / 100);
    var frac = String(abs % 100).padStart(2, "0");
    var grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
    return sign + grouped + "," + frac + "\u00a0zł";
  }

  function splitGrosze(baseG, rate) {
    if (rate.num == null) return { net: baseG, vat: 0, gross: baseG, exempt: true };
    if (state.mode === "net") {
      var vat = Math.round((baseG * rate.num) / rate.den);
      return { net: baseG, vat: vat, gross: baseG + vat, exempt: false };
    }
    var net = Math.round((baseG * rate.den) / (rate.den + rate.num));
    return { net: net, vat: baseG - net, gross: baseG, exempt: false };
  }

  function lineBase(line) {
    var price = parseGrosze(line.price, 2);
    var qty = parseGrosze(line.qty, 3);
    if (price.empty || qty.empty) return { error: null, pending: true };
    if (price.error || qty.error) return { error: price.error || qty.error, pending: false };
    if (price.value < 0 || qty.value < 0) return { error: "Bez liczb ujemnych", pending: false };
    if (qty.value === 0) return { error: "Ilość większa od zera", pending: false };
    var base = Math.round((price.value * qty.value) / 1000);
    if (!Number.isSafeInteger(base)) return { error: "Za duża liczba", pending: false };
    return { error: null, pending: false, base: base };
  }

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return String(Date.now()) + Math.random().toString(16).slice(2);
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        mode: state.mode,
        quickAmount: state.quickAmount,
        quickRate: state.quickRate,
        lines: state.lines
      }));
    } catch (err) {
      /* prywatny tryb albo pełny dysk — szkic zostaje do odświeżenia */
    }
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data || typeof data !== "object") return;
      if (data.mode === "gross" || data.mode === "net") state.mode = data.mode;
      if (typeof data.quickAmount === "string") state.quickAmount = data.quickAmount.slice(0, 24);
      if (rateById(data.quickRate).id === data.quickRate) state.quickRate = data.quickRate;
      if (Array.isArray(data.lines)) {
        state.lines = data.lines.slice(0, 30).map(function (line) {
          return {
            id: typeof line.id === "string" ? line.id : uid(),
            name: String(line.name || "").slice(0, 80),
            qty: String(line.qty || "").slice(0, 16),
            price: String(line.price || "").slice(0, 24),
            rate: rateById(line.rate).id
          };
        });
      }
    } catch (err) {
      state.lines = [];
    }
  }

  var el = {
    amount: document.getElementById("quick-amount"),
    error: document.getElementById("quick-error"),
    rates: document.getElementById("quick-rates"),
    qNet: document.getElementById("q-net"),
    qVat: document.getElementById("q-vat"),
    qGross: document.getElementById("q-gross"),
    lines: document.getElementById("lines"),
    body: document.getElementById("summary-body"),
    tNet: document.getElementById("t-net"),
    tVat: document.getElementById("t-vat"),
    tGross: document.getElementById("t-gross"),
    note: document.getElementById("lines-note"),
    copyStatus: document.getElementById("copy-status"),
    inferNet: document.getElementById("infer-net"),
    inferGross: document.getElementById("infer-gross"),
    inferOut: document.getElementById("infer-out")
  };

  function paintRates() {
    el.rates.replaceChildren();
    RATES.forEach(function (rate) {
      var label = document.createElement("label");
      var input = document.createElement("input");
      input.type = "radio";
      input.name = "quick-rate";
      input.value = rate.id;
      input.checked = rate.id === state.quickRate;
      label.append(input, document.createTextNode(rate.label));
      el.rates.append(label);
    });
  }

  function updateQuick() {
    var parsed = parseGrosze(state.quickAmount, 2);
    if (parsed.empty) {
      el.error.textContent = "";
      el.qNet.textContent = "—";
      el.qVat.textContent = "—";
      el.qGross.textContent = "—";
      return;
    }
    if (parsed.error) {
      el.error.textContent = parsed.error === "Za dużo miejsc po przecinku"
        ? "Maks. 2 miejsca po przecinku."
        : "Podaj kwotę, np. 123,45.";
      el.qNet.textContent = "—";
      el.qVat.textContent = "—";
      el.qGross.textContent = "—";
      return;
    }
    el.error.textContent = "";
    var parts = splitGrosze(parsed.value, rateById(state.quickRate));
    el.qNet.textContent = formatGrosze(parts.net);
    el.qVat.textContent = parts.exempt ? "zw." : formatGrosze(parts.vat);
    el.qGross.textContent = formatGrosze(parts.gross);
  }

  function blankLine() {
    return { id: uid(), name: "", qty: "1", price: "", rate: state.quickRate };
  }

  function buildRow(line) {
    var article = document.createElement("article");
    article.className = "line";
    article.dataset.id = line.id;

    var nameField = document.createElement("div");
    nameField.className = "field";
    var nameLabel = document.createElement("label");
    var nameId = "name-" + line.id;
    nameLabel.htmlFor = nameId;
    nameLabel.textContent = "Nazwa";
    var nameInput = document.createElement("input");
    nameInput.id = nameId;
    nameInput.value = line.name;
    nameInput.maxLength = 80;
    nameInput.dataset.field = "name";
    nameInput.placeholder = "np. usługa";
    nameField.append(nameLabel, nameInput);

    var grid = document.createElement("div");
    grid.className = "grid-2";
    grid.append(numberField("Ilość", "qty", line.qty, "1"), numberField("Cena jedn.", "price", line.price, "0,00"));

    var rateField = document.createElement("div");
    rateField.className = "field";
    var rateLabel = document.createElement("label");
    var rateId = "rate-" + line.id;
    rateLabel.htmlFor = rateId;
    rateLabel.textContent = "Stawka";
    var select = document.createElement("select");
    select.id = rateId;
    select.dataset.field = "rate";
    RATES.forEach(function (rate) {
      var option = document.createElement("option");
      option.value = rate.id;
      option.textContent = rate.label;
      option.selected = rate.id === line.rate;
      select.append(option);
    });
    rateField.append(rateLabel, select);

    var foot = document.createElement("div");
    foot.className = "line-foot";
    var math = document.createElement("p");
    math.className = "line-math";
    math.dataset.math = "1";
    var remove = document.createElement("button");
    remove.type = "button";
    remove.className = "tiny ghost";
    remove.dataset.action = "remove";
    remove.textContent = "Usuń";
    foot.append(math, remove);

    article.append(nameField, grid, rateField, foot);
    fillMath(math, line);
    return article;

    function numberField(labelText, field, value, placeholder) {
      var wrap = document.createElement("div");
      wrap.className = "field";
      var id = field + "-" + line.id;
      var label = document.createElement("label");
      label.htmlFor = id;
      label.textContent = labelText;
      var input = document.createElement("input");
      input.id = id;
      input.inputMode = "decimal";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.placeholder = placeholder;
      input.value = value;
      input.dataset.field = field;
      wrap.append(label, input);
      return wrap;
    }
  }

  function fillMath(node, line) {
    var base = lineBase(line);
    if (base.pending) {
      node.textContent = "Uzupełnij ilość i cenę.";
      return null;
    }
    if (base.error) {
      node.textContent = base.error + ".";
      return null;
    }
    var parts = splitGrosze(base.base, rateById(line.rate));
    node.textContent = "netto " + formatGrosze(parts.net) + " · VAT " + (parts.exempt ? "zw." : formatGrosze(parts.vat)) + " · brutto " + formatGrosze(parts.gross);
    return parts;
  }

  function renderLines() {
    el.lines.replaceChildren();
    if (!state.lines.length) {
      var p = document.createElement("p");
      p.className = "empty";
      p.textContent = "Brak pozycji. Dodaj pierwszą albo wstaw przykład.";
      el.lines.append(p);
      return;
    }
    state.lines.forEach(function (line) {
      el.lines.append(buildRow(line));
    });
  }

  function summarize() {
    var buckets = {};
    var order = [];
    var problems = 0;
    var counted = 0;
    state.lines.forEach(function (line) {
      var base = lineBase(line);
      if (base.pending) return;
      if (base.error) {
        problems += 1;
        return;
      }
      counted += 1;
      var rate = rateById(line.rate);
      var parts = splitGrosze(base.base, rate);
      if (!buckets[rate.id]) {
        buckets[rate.id] = { label: rate.label, net: 0, vat: 0, gross: 0, exempt: parts.exempt };
        order.push(rate.id);
      }
      buckets[rate.id].net += parts.net;
      buckets[rate.id].vat += parts.vat;
      buckets[rate.id].gross += parts.gross;
    });
    return { buckets: buckets, order: order, problems: problems, counted: counted };
  }

  function updateSummary() {
    var sum = summarize();
    el.body.replaceChildren();
    var net = 0;
    var vat = 0;
    var gross = 0;
    if (!sum.order.length) {
      var empty = document.createElement("tr");
      var cell = document.createElement("td");
      cell.colSpan = 4;
      cell.textContent = "Brak policzonych pozycji.";
      empty.append(cell);
      el.body.append(empty);
    }
    sum.order.forEach(function (id) {
      var row = sum.buckets[id];
      net += row.net;
      vat += row.vat;
      gross += row.gross;
      var tr = document.createElement("tr");
      [row.label, formatGrosze(row.net), row.exempt ? "zw." : formatGrosze(row.vat), formatGrosze(row.gross)].forEach(function (text, index) {
        var cell = document.createElement(index === 0 ? "th" : "td");
        if (index === 0) cell.scope = "row";
        cell.textContent = text;
        tr.append(cell);
      });
      el.body.append(tr);
    });
    el.tNet.textContent = formatGrosze(net);
    el.tVat.textContent = formatGrosze(vat);
    el.tGross.textContent = formatGrosze(gross);
    if (sum.problems) {
      el.note.textContent = sum.problems === 1
        ? "Jedna pozycja ma błąd i nie weszła do sumy."
        : "Pozycje z błędem nie weszły do sumy (" + sum.problems + ").";
    } else if (!state.lines.length) {
      el.note.textContent = "Szkic jest pusty.";
    } else {
      el.note.textContent = "Zapisane w tej przeglądarce.";
    }
    return sum;
  }

  function refreshLine(article) {
    var line = state.lines.find(function (item) { return item.id === article.dataset.id; });
    if (!line) return;
    fillMath(article.querySelector("[data-math]"), line);
    updateSummary();
  }

  function setMode(mode) {
    state.mode = mode;
    document.querySelectorAll('input[name="mode"]').forEach(function (input) {
      input.checked = input.value === mode;
    });
    updateQuick();
    state.lines.forEach(function (line) {
      var article = el.lines.querySelector('[data-id="' + cssEscape(line.id) + '"]');
      if (article) fillMath(article.querySelector("[data-math]"), line);
    });
    updateSummary();
    save();
  }

  function cssEscape(value) {
    if (window.CSS && CSS.escape) return CSS.escape(value);
    return String(value).replace(/"/g, "");
  }

  function addLine(line, focus) {
    state.lines.push(line);
    renderLines();
    updateSummary();
    save();
    if (focus) {
      var input = document.getElementById("name-" + line.id);
      if (input) input.focus();
    }
  }

  function example() {
    state.mode = "net";
    state.lines = [
      { id: uid(), name: "Projekt strony", qty: "1", price: "2500,00", rate: "23" },
      { id: uid(), name: "Korekta tekstu", qty: "3", price: "180,00", rate: "23" },
      { id: uid(), name: "Książka", qty: "2", price: "39,90", rate: "5" }
    ];
    setMode("net");
    renderLines();
    updateSummary();
    save();
  }

  function clearLines() {
    state.lines = [];
    clearArmed = false;
    document.getElementById("clear").textContent = "Wyczyść szkic";
    renderLines();
    updateSummary();
    save();
  }

  function copyText() {
    var sum = summarize();
    var lines = ["Szkic VAT (" + (state.mode === "net" ? "ceny netto" : "ceny brutto") + ")"];
    state.lines.forEach(function (line, index) {
      var base = lineBase(line);
      var name = line.name.trim() || "Pozycja " + (index + 1);
      if (base.pending || base.error) {
        lines.push(index + 1 + ". " + name + " — pominięta");
        return;
      }
      var parts = splitGrosze(base.base, rateById(line.rate));
      lines.push(
        index + 1 + ". " + name + " — " + line.qty + " × " + line.price + " zł, " + rateById(line.rate).label
      );
      lines.push("   netto " + formatGrosze(parts.net) + ", VAT " + (parts.exempt ? "zw." : formatGrosze(parts.vat)) + ", brutto " + formatGrosze(parts.gross));
    });
    var net = 0;
    var vat = 0;
    var gross = 0;
    sum.order.forEach(function (id) {
      net += sum.buckets[id].net;
      vat += sum.buckets[id].vat;
      gross += sum.buckets[id].gross;
    });
    lines.push("Razem netto: " + formatGrosze(net));
    lines.push("Razem VAT: " + formatGrosze(vat));
    lines.push("Razem brutto: " + formatGrosze(gross));
    var text = lines.join("\n");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(copied, function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  function copied() {
    el.copyStatus.textContent = "Skopiowano.";
    window.setTimeout(function () {
      if (el.copyStatus.textContent === "Skopiowano.") el.copyStatus.textContent = "";
    }, 2000);
  }

  function fallbackCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-999px";
    document.body.append(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
    area.remove();
    el.copyStatus.textContent = ok ? "Skopiowano." : "Nie udało się skopiować. Zaznacz tabelę ręcznie.";
  }

  function updateInfer() {
    var net = parseGrosze(el.inferNet.value, 2);
    var gross = parseGrosze(el.inferGross.value, 2);
    if (net.empty || gross.empty) {
      el.inferOut.textContent = "Wpisz obie kwoty.";
      return;
    }
    if (net.error || gross.error) {
      el.inferOut.textContent = "Podaj kwoty z maks. 2 miejscami po przecinku.";
      return;
    }
    if (net.value === 0) {
      el.inferOut.textContent = "Netto musi być większe od zera.";
      return;
    }
    if (gross.value < net.value) {
      el.inferOut.textContent = "Brutto nie może być mniejsze niż netto.";
      return;
    }
    var bps = Math.round(((gross.value - net.value) * 10000) / net.value);
    var percent = (bps / 100).toFixed(2).replace(".", ",");
    var closest = null;
    var best = Infinity;
    RATES.forEach(function (rate) {
      if (rate.num == null) return;
      var official = rate.num * 100;
      var diff = Math.abs(official - bps);
      if (diff < best) {
        best = diff;
        closest = rate;
      }
    });
    var hint = best <= 5 ? " Pasuje do stawki " + closest.label + "." : " Nie pokrywa się z 23, 8, 5 ani 0%.";
    if (gross.value === net.value) hint = " Brak podatku — 0% albo zwolnienie.";
    el.inferOut.textContent = "Efektywna stawka: " + percent + "%." + hint;
  }

  function bind() {
    el.amount.addEventListener("input", function () {
      state.quickAmount = el.amount.value;
      updateQuick();
      save();
    });
    document.querySelectorAll('input[name="mode"]').forEach(function (input) {
      input.addEventListener("change", function () {
        if (input.checked) setMode(input.value);
      });
    });
    el.rates.addEventListener("change", function (event) {
      if (event.target.name !== "quick-rate") return;
      state.quickRate = event.target.value;
      updateQuick();
      save();
    });
    el.lines.addEventListener("input", function (event) {
      var article = event.target.closest(".line");
      if (!article) return;
      var line = state.lines.find(function (item) { return item.id === article.dataset.id; });
      if (!line) return;
      var field = event.target.dataset.field;
      if (!field) return;
      line[field] = event.target.value;
      refreshLine(article);
      save();
    });
    el.lines.addEventListener("click", function (event) {
      var button = event.target.closest("[data-action='remove']");
      if (!button) return;
      var article = button.closest(".line");
      state.lines = state.lines.filter(function (item) { return item.id !== article.dataset.id; });
      renderLines();
      updateSummary();
      save();
    });
    document.getElementById("add-line").addEventListener("click", function () {
      addLine(blankLine(), true);
    });
    document.getElementById("example").addEventListener("click", example);
    document.getElementById("clear").addEventListener("click", function () {
      if (!state.lines.length) return;
      if (!clearArmed) {
        clearArmed = true;
        this.textContent = "Potwierdź czyszczenie";
        var self = this;
        window.setTimeout(function () {
          clearArmed = false;
          self.textContent = "Wyczyść szkic";
        }, 3000);
        return;
      }
      clearLines();
    });
    document.getElementById("copy").addEventListener("click", copyText);
    el.inferNet.addEventListener("input", updateInfer);
    el.inferGross.addEventListener("input", updateInfer);
  }

  load();
  paintRates();
  el.amount.value = state.quickAmount;
  setMode(state.mode);
  renderLines();
  updateSummary();
  bind();
  updateInfer();
})();
