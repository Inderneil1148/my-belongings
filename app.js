import { readLibrary, saveRecord, deleteRecord, replaceLibrary } from "./store.js";
import { decodePhoto, removeBackground, encodePhoto, brush } from "./cutout.js";

const $ = id => document.getElementById(id);
const categories = {
  "T-shirts & tops":"♧", "Pants & bottoms":"Ⅱ", "Dresses":"◇", "Outerwear":"▧",
  "Shoes":"⌁", "Socks":"≋", "Bags":"▤", "Watches":"◴", "Perfume":"♢",
  "Cream & skincare":"◒", "Gadgets":"▣", "Jewelry":"✧", "Accessories":"✦", "Other":"✳"
};
const editor = $("editor");
const form = $("form");
const channel = "BroadcastChannel" in window ? new BroadcastChannel("my-belongings") : null;
let library = { items: [], outfits: [] };
let page = "collection";
let filter = "All";
let loadFailed = false;
let ready = false;
let current;
let objectUrls = [];
let toastTimeout;

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
}

function button(label, className, handler) {
  const node = element("button", className, label);
  node.type = "button";
  node.addEventListener("click", handler);
  return node;
}

function notify(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { toast.hidden = true; }, 4300);
}

async function refresh() {
  try {
    library = await readLibrary();
    ready = true;
    loadFailed = false;
    $("sync").textContent = "Stored on this device";
  } catch {
    loadFailed = true;
    $("sync").textContent = "Browser storage unavailable";
  }
  render();
}

function photoNode(item) {
  const photo = item?.cutout || item?.original;
  if (!photo) return element("span", "placeholder", categories[item?.category] || "✳");
  const image = element("img");
  const url = URL.createObjectURL(photo);
  objectUrls.push(url);
  image.src = url;
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  return image;
}

const rupees = new Intl.NumberFormat("en-IN", {style:"currency", currency:"INR", maximumFractionDigits:2});
const money = element("section", "hero");
money.style.cssText = "min-height:0;margin-top:-14px;margin-bottom:28px;background:#e5ead4;color:#292f22";
const moneyCopy = element("div", "hero-copy");
moneyCopy.style.paddingBlock = "20px";
const moneyTitle = element("h2", "", "Collection value");
const moneyTotal = element("strong");
moneyTotal.style.cssText = "display:block;font:normal clamp(32px,5vw,52px) Georgia,serif;margin-top:4px";
const coverage = element("small");
moneyCopy.append(moneyTitle, moneyTotal, coverage);
money.append(moneyCopy);
document.querySelector(".library").before(money);
function render() {
  const priced = library.items.filter(item => item.mrp != null && Number.isFinite(item.mrp));
  money.hidden = page !== "collection";
  moneyTotal.textContent = priced.length ? rupees.format(priced.reduce((total, item) => total + item.mrp, 0)) : "—";
  coverage.textContent = "Listed MRP · " + priced.length + " of " + library.items.length + " items priced";
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls = [];
  const outfits = page === "outfits";
  const search = $("search").value.trim().toLocaleLowerCase();
  const matching = (outfits ? library.outfits : library.items).filter(record => {
    if (!outfits && filter !== "All" && record.category !== filter) return false;
    return [record.name, record.category, record.brand, record.color, record.size, record.location, record.notes, record.occasion]
      .join(" ").toLocaleLowerCase().includes(search);
  }).sort((a, b) => b.updated - a.updated);
  const categoryNames = ["All", ...Object.keys(categories)];
  $("filters").hidden = outfits;
  if (!outfits && !$("filters").childElementCount) {
    for (const name of categoryNames) {
      const pill = button(name, "", () => {
        filter = name;
        render();
      });
      $("filters").append(pill);
    }
  }
  for (const pill of $("filters").children) pill.setAttribute("aria-pressed", pill.textContent === filter);
  $("count").textContent = loadFailed ? "Couldn’t open the library" : ready ? `${matching.length} ${outfits ? "outfit" : "item"}${matching.length === 1 ? "" : "s"}` : "Loading your library…";
  $("header-add").disabled = !ready;
  $("backup").disabled = !ready;
  $("restore").disabled = !ready;
  const grid = $("grid");
  grid.replaceChildren();
  if (!ready && !loadFailed) return;
  if (!matching.length) {
    const empty = element("div", "empty");
    empty.append(element("i", "", outfits ? "◇" : "✳"));
    if (loadFailed) {
      empty.append(element("h3", "", "Your library is unavailable"), element("p", "", "Allow browser storage and try again."), button("Retry", "secondary", refresh));
    } else if (search || (!outfits && filter !== "All")) {
      empty.append(element("h3", "", "No matches"), element("p", "", "Try another category or search."), button("Clear filters", "secondary", () => {
        filter = "All";
        $("search").value = "";
        render();
      }));
    } else {
      empty.append(
        element("h3", "", outfits ? "Build your first outfit" : "Start your collection"),
        element("p", "", outfits ? "Combine pieces from your collection into a look you can find later." : "Add an item, attach a photo and find it again by category or search."),
        button(outfits && library.items.length ? "Create outfit" : "Add item", "primary", () => openEditor(outfits && library.items.length ? "outfits" : "items"))
      );
    }
    grid.append(empty);
    return;
  }
  const items = new Map(library.items.map(item => [item.id, item]));
  for (const record of matching) {
    const card = button(null, "card", () => openEditor(outfits ? "outfits" : "items", record));
    const tile = element("span", "tile");
    const info = element("span", "info");
    if (outfits && record.itemIds.length) {
      const collage = element("span", `look-tiles${record.itemIds.length === 1 ? " one" : ""}`);
      for (const id of record.itemIds.slice(0, 4)) {
        const cell = element("span");
        cell.append(photoNode(items.get(id)));
        collage.append(cell);
      }
      tile.append(collage);
    } else {
      tile.append(photoNode(outfits ? null : record));
    }
    const caption = outfits ? [record.occasion, `${record.itemIds.length} ${record.itemIds.length === 1 ? "piece" : "pieces"}`] : [record.category, record.brand];
    info.append(element("strong", "", record.name), element("small", "", caption.filter(Boolean).join(" · ")));
    card.append(tile, info);
    grid.append(card);
  }
}

function navigate(destination) {
  page = destination;
  const outfits = page === "outfits";
  filter = "All";
  $("search").value = "";
  $("search").placeholder = outfits ? "Search outfits" : "Search collection";
  $("search").setAttribute("aria-label", $("search").placeholder);
  for (const nav of document.querySelectorAll("nav [data-page]")) {
    if (nav.dataset.page === page) nav.setAttribute("aria-current", "page");
    else nav.removeAttribute("aria-current");
  }
  $("title").replaceChildren(document.createTextNode(outfits ? "Your outfits" : "Your collection"), element("span", "", "."));
  $("eyebrow").textContent = outfits ? "THE OUTFIT PLANNER" : "THE PERSONAL INVENTORY";
  $("subtitle").textContent = outfits ? "Put pieces together for the everyday, the upcoming and the occasions worth dressing for." : "A place for everything you own, from everyday essentials to the pieces you keep for special occasions.";
  $("section-title").textContent = outfits ? "Saved outfits" : "All belongings";
  $("header-add").lastElementChild.textContent = outfits ? "New outfit" : "Add item";
  render();
}

function field(parent, label, name, value, options = {}) {
  const wrapper = element("label", options.full ? "field full" : "field", label);
  const control = element(options.choices ? "select" : options.multiline ? "textarea" : "input");
  control.name = name;
  if (options.choices) {
    for (const choice of options.choices) control.append(element("option", "", choice));
  } else {
    control.maxLength = options.max || 120;
  }
  control.required = Boolean(options.required);
  control.value = value || "";
  wrapper.append(control);
  parent.append(wrapper);
  return control;
}

function photoEditor(state) {
  const panel = element("section", "photo");
  const label = element("label", "field drop-photo", "Product photo");
  const upload = element("input");
  upload.type = "file";
  upload.accept = "image/*";
  label.append(upload);
  const frame = element("div", "canvas-wrap");
  const canvas = element("canvas");
  canvas.setAttribute("aria-label", "Product photo preview and brush area");
  const context = canvas.getContext("2d");
  frame.append(canvas);
  const tools = element("div", "photo-tools");
  const hint = element("p", "tip", "Use a plain, contrasting background for the cleanest automatic cutout.");
  const status = element("p", "tip");
  status.setAttribute("role", "status");
  let tool = "";
  let source;
  let image;
  let pointer;
  let last;
  let loadId = 0;
  let editVersion = 0;
  function draw() {
    frame.hidden = !image;
    tools.hidden = !image;
    if (!image) return;
    canvas.width = image.width;
    canvas.height = image.height;
    context.putImageData(image, 0, 0);
  }
  async function load(original, cutout) {
    const id = ++loadId;
    state.photoBusy = true;
    editVersion++;
    status.textContent = "Preparing photo…";
    try {
      const decoded = original ? await decodePhoto(original) : null;
      const edited = cutout ? await decodePhoto(cutout) : null;
      if (id !== loadId || current !== state) return;
      source = decoded;
      image = edited || (decoded && new ImageData(new Uint8ClampedArray(decoded.data), decoded.width, decoded.height));
      state.original = original;
      state.cutout = cutout;
      state.edited = false;
      status.textContent = "";
      draw();
    } catch {
      if (id === loadId) status.textContent = "This photo format couldn’t be opened. Try a JPEG, PNG or WebP.";
    } finally {
      if (id === loadId) state.photoBusy = false;
    }
  }
  upload.addEventListener("change", async () => {
    const selected = upload.files[0];
    if (!selected) return;
    upload.value = "";
    if (selected.size > 35 * 1024 * 1024) {
      status.textContent = "Choose a photo smaller than 35 MB.";
      return;
    }
    const id = ++loadId;
    state.photoBusy = true;
    status.textContent = "Preparing photo…";
    try {
      const normalized = await encodePhoto(await decodePhoto(selected), "image/png");
      if (id === loadId && current === state) await load(normalized, null);
    } catch {
      if (id === loadId) status.textContent = "This photo format couldn’t be opened. Try a JPEG, PNG or WebP.";
    } finally {
      if (id === loadId) state.photoBusy = false;
    }
  });
  const automatic = button("Remove background", "secondary", () => {
    if (state.photoBusy || !source) return;
    try {
      image = removeBackground(source, Number(tolerance.value));
      state.edited = true;
      editVersion++;
      status.textContent = "Background removed. Use Erase or Restore brush to refine the edge.";
      draw();
    } catch (error) {
      status.textContent = error.message;
    }
  });
  const sliderLabel = element("label", "tip", "Sensitivity ");
  const tolerance = element("input");
  tolerance.type = "range";
  tolerance.min = 16;
  tolerance.max = 110;
  tolerance.value = 54;
  sliderLabel.append(tolerance);
  const erase = button("Erase", "secondary", () => setTool(tool === "erase" ? "" : "erase"));
  const restore = button("Restore brush", "secondary", () => setTool(tool === "restore" ? "" : "restore"));
  function setTool(next) {
    tool = next;
    erase.setAttribute("aria-pressed", tool === "erase");
    restore.setAttribute("aria-pressed", tool === "restore");
    canvas.style.cursor = tool ? "crosshair" : "default";
  }
  setTool("");
  const reset = button("Use original", "secondary", () => {
    if (!source || state.photoBusy) return;
    image = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
    state.edited = false;
    state.cutout = null;
    editVersion++;
    status.textContent = "Original restored.";
    draw();
  });
  function paint(event) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.round((event.clientX - rect.left) * canvas.width / rect.width);
    const y = Math.round((event.clientY - rect.top) * canvas.height / rect.height);
    const radius = Math.max(4, Math.round(9 * canvas.width / rect.width));
    const from = last || { x, y };
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / (radius / 2)));
    for (let step = 1; step <= steps; step++) {
      brush(image, source, Math.round(from.x + (x - from.x) * step / steps), Math.round(from.y + (y - from.y) * step / steps), radius, tool === "restore");
    }
    last = { x, y };
    state.edited = true;
    editVersion++;
    context.putImageData(image, 0, 0);
  }
  canvas.addEventListener("pointerdown", event => {
    if (!tool || !image || state.photoBusy || pointer !== undefined) return;
    pointer = event.pointerId;
    canvas.setPointerCapture(pointer);
    paint(event);
  });
  canvas.addEventListener("pointermove", event => { if (pointer === event.pointerId) paint(event); });
  canvas.addEventListener("lostpointercapture", () => { pointer = last = undefined; });
  state.finishPhoto = async () => {
    if (state.photoBusy) throw new Error("Wait for the photo to finish preparing.");
    const version = editVersion;
    const cutout = state.edited ? await encodePhoto(image, "image/png") : state.cutout;
    if (version !== editVersion || state.photoBusy) throw new Error("The photo changed while saving. Try again.");
    return { original: state.original, cutout };
  };
  tools.append(automatic, sliderLabel, erase, restore, reset, button("Remove photo", "secondary", () => load(null, null)));
  panel.append(label, hint, status, frame, tools);
  draw();
  if (state.original) load(state.original, state.cutout);
  return panel;
}

function outfitEditor(state) {
  const panel = element("section", "photo");
  const list = element("div", "pick-list");
  const selected = element("div");
  const search = element("input");
  search.type = "search";
  search.placeholder = "Find pieces to add";
  search.setAttribute("aria-label", "Find pieces to add");
  const searchLabel = element("label", "field", "Find pieces to add");
  searchLabel.append(search);
  const items = [...library.items].sort((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(items.map(item => [item.id, item]));
  function drawChoices() {
    const query = search.value.trim().toLocaleLowerCase();
    list.replaceChildren();
    for (const item of items.filter(item => [item.name, item.category, item.brand].join(" ").toLocaleLowerCase().includes(query))) {
      const row = element("label");
      const check = element("input");
      check.type = "checkbox";
      check.checked = state.itemIds.includes(item.id);
      check.addEventListener("change", () => {
        if (check.checked) state.itemIds.push(item.id);
        else state.itemIds = state.itemIds.filter(id => id !== item.id);
        redraw();
      });
      row.append(check, document.createTextNode(item.name));
      list.append(row);
    }
    if (!list.childElementCount) list.append(element("p", "tip", items.length ? "No pieces match." : "Add pieces to your collection first."));
  }
  function drawSelected(focusIndex) {
    selected.replaceChildren(element("p", "tip", state.itemIds.length ? "Outfit pieces · first four appear on the cover" : "Choose at least one piece for this outfit."));
    state.itemIds.forEach((id, index) => {
      const row = element("div", "order-row");
      const item = byId.get(id);
      const preview = element("span", "order-photo");
      const node = photoNode(item);
      const photoUrl = node.tagName === "IMG" ? objectUrls.pop() : null;
      if (photoUrl) state.outfitUrls.push(photoUrl);
      preview.append(node);
      const label = element("span", "order-name", item?.name || "Unavailable item");
      const controls = element("span");
      function move(offset) {
        const destination = index + offset;
        [state.itemIds[index], state.itemIds[destination]] = [state.itemIds[destination], state.itemIds[index]];
        redraw(destination);
      }
      const up = button("↑", "secondary", () => move(-1));
      const down = button("↓", "secondary", () => move(1));
      up.setAttribute("aria-label", `Move ${label.textContent} up`);
      down.setAttribute("aria-label", `Move ${label.textContent} down`);
      up.disabled = index === 0;
      down.disabled = index === state.itemIds.length - 1;
      controls.append(up, down);
      row.append(preview, label, controls);
      selected.append(row);
      if (focusIndex === index) (up.disabled ? down : up).focus();
    });
  }
  function redraw(index) {
    for (const url of state.outfitUrls) URL.revokeObjectURL(url);
    state.outfitUrls = [];
    drawSelected(index);
  }
  search.addEventListener("input", drawChoices);
  panel.append(searchLabel, list, selected);
  drawChoices();
  redraw();
  return panel;
}

function openEditor(type, record) {
  if (!ready) return;
  if (!record && type === "outfits" && !library.items.length) {
    notify("Add an item before creating an outfit.");
    openEditor("items");
    return;
  }
  const isItem = type === "items";
  const state = {
    type, record, original: record?.original || null, cutout: record?.cutout || null,
    itemIds: [...(record?.itemIds || [])], outfitUrls: [], busy: false
  };
  current = state;
  $("editor-title").textContent = record ? (isItem ? "Edit item" : "Edit outfit") : (isItem ? "Add item" : "Create outfit");
  $("form-error").textContent = "";
  $("delete").hidden = !record;
  $("save").textContent = isItem ? "Save item" : "Save outfit";
  const fields = element("div", "fields");
  field(fields, "Name", "name", record?.name, { full: true, required: true });
  if (isItem) {
    field(fields, "Category", "category", record?.category || (filter === "All" ? "" : filter), { required: true, choices: ["", ...Object.keys(categories)] });
    const price = field(fields, "MRP (₹)", "mrp", record?.mrp == null ? "" : String(record.mrp));
    price.type = "number";
    price.min = "0";
    price.max = "999999999";
    price.step = "0.01";
    const source = field(fields, "Price source URL", "priceSource", record?.priceSource, {full:true,max:2000});
    source.type = "url";
    field(fields, "Brand", "brand", record?.brand);
    field(fields, "Color", "color", record?.color);
    field(fields, "Size or model", "size", record?.size);
    field(fields, "Storage location", "location", record?.location, { full: true });
  } else {
    field(fields, "Occasion", "occasion", record?.occasion, { full: true });
  }
  field(fields, "Notes", "notes", record?.notes, { full: true, multiline: true, max: 1000 });
  $("fields").replaceChildren(fields, isItem ? photoEditor(state) : outfitEditor(state));
  editor.showModal();
}

function setBusy(busy) {
  current.busy = busy;
  for (const id of ["save", "delete", "close"]) $(id).disabled = busy;
}

function broadcast() { channel?.postMessage("updated"); }

form.addEventListener("submit", async event => {
  event.preventDefault();
  const state = current;
  if (!state || state.busy) return;
  const fields = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
  $("form-error").textContent = "";
  setBusy(true);
  try {
    if (!fields.name) throw new Error("Enter a name.");
    const record = { ...fields, id: state.record?.id || crypto.randomUUID(), updated: Date.now() };
    if (state.type === "items") {
      record.mrp = fields.mrp === "" ? null : Number(fields.mrp);
      Object.assign(record, await state.finishPhoto());
    }
    else {
      if (!state.itemIds.length) throw new Error("Choose at least one piece.");
      record.itemIds = state.itemIds;
    }
    await saveRecord(state.type, record);
    setBusy(false);
    editor.close();
    broadcast();
    await refresh();
    notify(state.type === "items" ? "Item saved." : "Outfit saved.");
  } catch (error) {
    $("form-error").textContent = error.name === "QuotaExceededError" ? "This browser has run out of space. Export a backup and free some space." : (error.message || "Couldn’t save. Try again.");
    setBusy(false);
  }
});

$("delete").addEventListener("click", async () => {
  const state = current;
  if (!state?.record || state.busy) return;
  const isItem = state.type === "items";
  if (!confirm(isItem ? `Delete “${state.record.name}”? It will also be removed from any outfits that use it.` : `Delete “${state.record.name}”?`)) return;
  setBusy(true);
  try {
    await deleteRecord(state.type, state.record.id);
    setBusy(false);
    editor.close();
    broadcast();
    await refresh();
    notify(isItem ? "Item deleted." : "Outfit deleted.");
  } catch {
    $("form-error").textContent = "Couldn’t delete. Try again.";
    setBusy(false);
  }
});

$("close").addEventListener("click", () => editor.close());
editor.addEventListener("cancel", event => { if (current?.busy) event.preventDefault(); });
editor.addEventListener("close", () => {
  for (const url of current?.outfitUrls || []) URL.revokeObjectURL(url);
  current = null;
});
$("search").addEventListener("input", render);
$("header-add").addEventListener("click", () => openEditor(page === "outfits" ? "outfits" : "items"));
for (const control of document.querySelectorAll("[data-page]")) {
  control.addEventListener("click", () => navigate(control.dataset.page));
}
if (channel) channel.onmessage = refresh;
window.addEventListener("pageshow", refresh);

function toDataUrl(blob) {
  if (!blob) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

$("backup").addEventListener("click", async () => {
  $("backup").disabled = true;
  try {
    const snapshot = await readLibrary();
    const items = [];
    for (const item of snapshot.items) {
      items.push({ ...item, original: await toDataUrl(item.original), cutout: await toDataUrl(item.cutout) });
    }
    const data = new Blob([JSON.stringify({ version: 1, items, outfits: snapshot.outfits })], { type: "application/json" });
    const url = URL.createObjectURL(data);
    const link = element("a");
    link.href = url;
    link.download = `my-belongings-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    notify("Backup exported. It contains your photos and notes.");
  } catch {
    notify("Couldn’t export the backup.");
  } finally {
    $("backup").disabled = false;
  }
});

function fromDataUrl(value) {
  if (value == null) return null;
  if (typeof value !== "string" || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)) {
    throw new Error("This backup contains an invalid photo.");
  }
  const [header, data] = value.split(",");
  return new Blob([Uint8Array.from(atob(data), char => char.charCodeAt(0))], { type: header.slice(5, header.indexOf(";")) });
}

function readRecord(input, fields) {
  if (!input || typeof input.id !== "string" || !/^[a-f0-9-]{36}$/i.test(input.id) || !Number.isFinite(input.updated)) {
    throw new Error("This backup contains an invalid record.");
  }
  const record = { id: input.id, updated: input.updated };
  for (const [key, maximum] of Object.entries(fields)) {
    if (typeof input[key] !== "string" || input[key].length > maximum) throw new Error("This backup has invalid item details.");
    record[key] = input[key];
  }
  if (!record.name.trim()) throw new Error("This backup contains an item or outfit without a name.");
  return record;
}

async function validateBackup(file) {
  const data = JSON.parse(await file.text());
  if (data?.version !== 1 || !Array.isArray(data.items) || !Array.isArray(data.outfits)) throw new Error("Choose a My Belongings backup file.");
  const items = data.items.map(input => {
    const item = readRecord(input, {name:120, category:120, brand:120, color:120, size:120, location:120, notes:1000});
    if (!Object.hasOwn(categories, item.category)) throw new Error("This backup contains an unknown category.");
    const mrp = input.mrp ?? null;
    if (mrp !== null && (!Number.isFinite(mrp) || mrp < 0 || mrp > 999999999)) throw new Error("Invalid item MRP.");
    return { ...item, mrp, priceSource: typeof input.priceSource === "string" ? input.priceSource.slice(0,2000) : "", original: fromDataUrl(input.original), cutout: fromDataUrl(input.cutout) };
  });
  for (const item of items) {
    const original = item.original && await decodePhoto(item.original);
    const cutout = item.cutout && await decodePhoto(item.cutout);
    if (cutout && (!original || cutout.width !== original.width || cutout.height !== original.height)) throw new Error("This backup contains a cutout without its matching original photo.");
  }
  const itemIds = new Set(items.map(item => item.id));
  const outfits = data.outfits.map(input => {
    const outfit = readRecord(input, {name:120, occasion:120, notes:1000});
    if (!Array.isArray(input.itemIds) || !input.itemIds.every(id => itemIds.has(id)) || new Set(input.itemIds).size !== input.itemIds.length) {
      throw new Error("This backup contains invalid outfit pieces.");
    }
    return { ...outfit, itemIds: input.itemIds };
  });
  if (itemIds.size !== items.length || new Set(outfits.map(outfit => outfit.id)).size !== outfits.length) throw new Error("This backup contains duplicate records.");
  return { items, outfits };
}

$("restore").addEventListener("click", () => $("restore-file").click());
$("restore-file").addEventListener("change", async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  $("restore").disabled = true;
  try {
    const backup = await validateBackup(file);
    if (!confirm(`Replace this device’s library with ${backup.items.length} items and ${backup.outfits.length} outfits from the backup?`)) return;
    await replaceLibrary(backup);
    broadcast();
    await refresh();
    notify("Library restored.");
  } catch (error) {
    notify(error instanceof SyntaxError ? "Choose a valid My Belongings backup." : (error.message || "Couldn’t restore the backup."));
  } finally {
    $("restore").disabled = false;
  }
});

navigate("collection");
refresh();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
