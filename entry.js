/* Item Master - FG Entry, Fabric Entry and My Requests screens. Uses the shared helpers in app.js (window.IM). */
(function () {
  'use strict';
  const IM = window.IM, S = IM.S, $ = IM.$, esc = IM.esc, icon = IM.icon, ids = IM.splitIds;
  const money = v => (v === '' || v === null || v === undefined || isNaN(v)) ? '-' : '₹' + Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const metres = v => (v === '' || v === null || v === undefined || isNaN(v)) ? '-' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' m';
  const rows = t => S.data[t] || [];
  const act = r => r.Active !== 'No';
  const byId = (t, k, id) => rows(t).find(r => r[k] === id);
  const inCat = (r, cat) => ids(r.Categories).includes(cat) || ids(r.Categories).includes('ALL');
  const sizeSort = (a, b) => (Number(a.SortOrder) || 0) - (Number(b.SortOrder) || 0);
  const name = {
    season: id => { const r = byId('Seasons', 'SeasonID', id); return r ? r.SeasonCode + ' · ' + r.SeasonName + ' ' + r.Year : id; },
    cat: id => { const r = byId('Categories', 'CategoryID', id); return r ? r.Brand + ' - ' + r.Category : id; },
    sup: id => { const r = byId('Suppliers', 'SupplierID', id); return r ? r.SupplierName : id; },
    fab: id => { const r = byId('FabricTypes', 'FabricTypeID', id); return r ? r.FabricType : id; },
    col: id => { const r = byId('Colours', 'ColourID', id); return r ? r.Colour : id; },
    fit: id => { const r = byId('Fits', 'FitID', id); return r ? r.Fit : id; },
    size: id => { const r = byId('Sizes', 'SizeID', id); return r ? r.Size : id; },
    sleeve: id => { const r = byId('Sleeves', 'SleeveID', id); return r ? r.Sleeve : id; },
  };
  const statusPill = s => '<span class="pill st-' + esc(String(s).toLowerCase()) + '">' + esc(s) + '</span>';

  // Same price rules as the server. Margin categories: WSP = MRP ÷ (1 + margin %), nearest 5. Others: the price list in force.
  const blankV = v => v === undefined || v === null || String(v).trim() === '';
  const today = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
  function isoD(v) {
    if (blankV(v)) return '';
    if (typeof v === 'number') return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
    const t = String(v).trim(); let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : '';
  }
  const showD = d => d ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4) : '';
  function priceListOn(date) {
    const list = rows('PriceList').filter(act).map(r => ({ d: isoD(r.EffectiveFrom), m: Number(r.MRP), w: Number(r.WSP) })).filter(r => r.d && r.d <= date);
    const d = list.reduce((x, r) => (r.d > x ? r.d : x), ''), map = new Map();
    list.filter(r => r.d === d).forEach(r => { if (r.m > 0 && r.w > 0) map.set(r.m, r.w); });
    return { date: d, map };
  }
  const round5 = x => Math.round(x / 5) * 5;
  function wspFor(mrp, marginUsed, priceDate) {
    if (!blankV(marginUsed) && !isNaN(marginUsed)) return round5(mrp / (1 + Number(marginUsed) / 100));
    const pl = priceListOn(isoD(priceDate) || today());
    return pl.map.has(mrp) ? pl.map.get(mrp) : '';
  }
  function describe(cat, fitId, colId, sizeId, fabId, sleeveId) {
    const c = byId('Categories', 'CategoryID', cat); if (!c) return '';
    return String(c.DescTemplate || '{Brand} {Category} {Fit} {Colour}')
      .replace(/\{Brand\}/g, c.Brand).replace(/\{Category\}/g, c.Category)
      .replace(/\{Fit\}/g, fitId ? name.fit(fitId) : '').replace(/\{Sleeve\}/g, sleeveId ? name.sleeve(sleeveId) : '').replace(/\{Colour\}/g, colId ? name.col(colId) : '')
      .replace(/\{Size\}/g, sizeId ? name.size(sizeId) : '').replace(/\{FabricType\}/g, fabId ? name.fab(fabId) : '')
      .replace(/\s+/g, ' ').trim();
  }
  function emptyCard(ic, text, extra) { return '<div class="card empty">' + icon(ic) + '<p>' + esc(text) + '</p>' + (extra || '') + '</div>'; }

  // ================================================================ ENTRY (FG and Fabric)
  let F = null;             // form state
  let previewTimer = null, previewSeq = 0;
  const lastKey = () => 'im_last_' + S.user.UserID;
  const isFab = () => F && F.ItemKind === 'Fabric';
  const fromFab = () => F && !!F.SourceDesign;

  // #/fg                     new FG
  // #/fg/REQ-00001           edit FG
  // #/fg/from/REQ-00005/COL-0001   new FG from an approved fabric colour
  IM.pages.fg = (a, b, c) => a === 'from' ? openFromFabric(b, c) : openEntry('FG', a);
  IM.pages.fabric = a => openEntry('Fabric', a);

  async function openEntry(kind, reqId) {
    const label = kind === 'Fabric' ? 'fabric design' : 'FG design';
    IM.setTitle((reqId ? 'Edit ' : 'New ') + label, 'Item entry');
    const content = $('#content');
    if (!rows('Categories').length) { content.innerHTML = emptyCard('tag', 'No categories are assigned to you yet. Please ask your admin to assign your categories.'); return; }
    if (reqId) {
      content.innerHTML = '<div class="loading">' + icon('loader') + 'Loading ' + esc(reqId) + '...</div>';
      let r;
      try { r = (await IM.api('/api/request?id=' + encodeURIComponent(reqId))).request; }
      catch (e) { content.innerHTML = emptyCard('alert', e.message); return; }
      if (r.ItemKind !== kind) { location.replace('#/' + (r.ItemKind === 'Fabric' ? 'fabric' : 'fg') + '/' + reqId); return; }
      if (!r.CanEdit) { content.innerHTML = emptyCard('lock', reqId + ' is ' + r.Status + ' and can no longer be edited.'); return; }
      F = { RequestID: r.RequestID, Status: r.Status, Remarks: r.Remarks, locked: true, ItemKind: r.ItemKind, ItemType: r.ItemType, SeasonID: r.SeasonID, CategoryID: r.CategoryID, SupplierID: r.SupplierID,
        FabricTypeID: r.FabricTypeID, DesignNo: r.DesignNo, SupplierItemCode: r.SupplierItemCode, Colours: r.Colours || [], Fits: ids(r.Fits), Sizes: ids(r.Sizes), Sleeves: ids(r.Sleeves),
        BaseMRP: r.BaseMRP, MarginPct: r.MarginPct, Width: r.Width, SourceDesign: r.SourceDesign, Cost: r.Cost === undefined ? '' : r.Cost, FabricSupplier: r.FabricSupplier || '',
        Snap: r.ItemKind === 'FG' && r.ApprovedSnapshot ? r.ApprovedSnapshot : null, ChangeNote: r.ChangeNote || '', Count: 1, Batch: [] };
      if (r.SourceDesign) {   // FG made from fabric: load the fabric's colours so they can be ticked / unticked
        try { Object.assign(F, fabricColourState((await IM.api('/api/request?id=' + encodeURIComponent(r.SourceDesign))).request, r.RequestID)); }
        catch (e) { F.FabColours = F.Colours.slice(); F.Taken = {}; }
      }
    } else {
      let last = {}; try { last = JSON.parse(IM.store.get(lastKey()) || '{}'); } catch (e) { /* ignore */ }
      F = { locked: false, ItemKind: kind, ItemType: 'Non-core', SeasonID: '', CategoryID: '', SupplierID: '', FabricTypeID: '', DesignNo: '', SupplierItemCode: '', Colours: [], Fits: [], Sizes: [], Sleeves: [], BaseMRP: '', MarginPct: '', Width: '', SourceDesign: '', Cost: '', FabricSupplier: '', Snap: null, Count: 1, Batch: [] };
      const seasons = rows('Seasons').filter(act);
      F.SeasonID = seasons.some(s => s.SeasonID === last.SeasonID) ? last.SeasonID : (seasons.length === 1 ? seasons[0].SeasonID : '');
      const cats = rows('Categories').filter(act);
      if (cats.some(c => c.CategoryID === last.CategoryID)) setCategory(last.CategoryID); else if (cats.length === 1) setCategory(cats[0].CategoryID);
      if (last.SupplierID && suppliersFor(F.CategoryID).some(s => s.SupplierID === last.SupplierID)) F.SupplierID = last.SupplierID;
      if (last.FabricTypeID && fabricsFor(F.CategoryID).some(s => s.FabricTypeID === last.FabricTypeID)) F.FabricTypeID = last.FabricTypeID;
    }
    lastPreview = { designNo: '', errors: [] };
    drawForm();
  }

  // Colours of a fabric design and, for each colour, the FG request that already took it (not counting `selfId`).
  function fabricColourState(src, selfId) {
    const taken = {};
    (src.FGs || []).forEach(x => { if (x.Status !== 'Rejected' && x.RequestID !== selfId) (x.Colours || []).forEach(c => { taken[c] = x.RequestID; }); });
    return { FabColours: (src.Colours || []).map(x => ({ c: x.c, n: x.n })), Taken: taken };
  }

  // One click from an approved fabric design: every colour that has no FG yet is filled in (the user can untick some).
  async function openFromFabric(srcId) {
    IM.setTitle('New FG from fabric', 'Item entry');
    const content = $('#content');
    content.innerHTML = '<div class="loading">' + icon('loader') + 'Loading ' + esc(srcId) + '...</div>';
    let r;
    try { r = (await IM.api('/api/request?id=' + encodeURIComponent(srcId))).request; }
    catch (e) { content.innerHTML = emptyCard('alert', e.message); return; }
    const back = '<p><a class="btn" href="#/requests">' + icon('inbox') + 'My requests</a></p>';
    if (r.ItemKind !== 'Fabric') { content.innerHTML = emptyCard('alert', srcId + ' is not a fabric design.', back); return; }
    if (r.Status !== 'Approved') { content.innerHTML = emptyCard('lock', 'FG can be made only from an approved fabric design. ' + srcId + ' is ' + r.Status + '.', back); return; }
    const st = fabricColourState(r, null);
    const free = st.FabColours.filter(x => !st.Taken[x.c]);
    if (!free.length) { content.innerHTML = emptyCard('info', 'Every colour of fabric design ' + r.DesignNo + ' already has FG.', back); return; }
    const c = byId('Categories', 'CategoryID', r.CategoryID) || {};
    const fitOk = fitsFor(r.CategoryID).map(x => x.FitID), sizeOk = sizesFor(r.CategoryID).map(x => x.SizeID);
    F = Object.assign({ locked: true, fresh: true, ItemKind: 'FG', ItemType: r.ItemType, SeasonID: r.SeasonID, CategoryID: r.CategoryID, SupplierID: r.SupplierID, FabricTypeID: r.FabricTypeID,
      DesignNo: r.DesignNo, SupplierItemCode: r.SupplierItemCode, Colours: free.map(x => ({ c: x.c, n: x.n })),
      Fits: ids(c.DefaultFits).filter(x => fitOk.includes(x)), Sizes: ids(c.DefaultSizes).filter(x => sizeOk.includes(x)), Sleeves: ids(c.DefaultSleeves).filter(x => sleevesFor(r.CategoryID).some(v => v.SleeveID === x)),
      BaseMRP: '', MarginPct: '', Width: '', SourceDesign: r.RequestID, Cost: '', Snap: null, Count: 1, Batch: [] }, st);
    lastPreview = { designNo: r.DesignNo, errors: [] };
    drawForm();
  }

  const catSuppliers = cat => rows('Suppliers').filter(s => act(s) && cat && inCat(s, cat)).sort((a, b) => String(a.SupplierName).localeCompare(b.SupplierName));
  const suppliersFor = cat => catSuppliers(cat).filter(s => String(s.Prefix || '').trim());   // FG supplier: needs a prefix (design number)
  const fabSuppliersFor = cat => catSuppliers(cat).filter(s => s.FabricSupplier === 'Yes');
  const fabricsFor = cat => rows('FabricTypes').filter(s => act(s) && cat && inCat(s, cat));
  const coloursFor = cat => rows('Colours').filter(s => act(s) && cat && inCat(s, cat)).sort((a, b) => String(a.Colour).localeCompare(b.Colour));
  const fitsFor = cat => rows('Fits').filter(s => act(s) && cat && inCat(s, cat));
  const sizesFor = cat => rows('Sizes').filter(s => act(s) && cat && inCat(s, cat)).sort(sizeSort);
  const sleevesFor = cat => rows('Sleeves').filter(s => act(s) && cat && inCat(s, cat));
  const marginOn = () => (catRow() || {}).MarginRule === 'Show';
  const costNeeded = () => isFab() || (catRow() || {}).CostRule === 'Mandatory';
  const snapHas = (k, id) => !!(F.Snap && (F.Snap[k] || []).some(x => (x.c || x) === id));   // approved choice: cannot be removed
  const multi = () => !F.locked && !isFab() && Number(F.Count) > 1;
  const catRow = () => byId('Categories', 'CategoryID', F.CategoryID);
  const fabricRule = () => (catRow() || {}).FabricTypeRule || 'Off';

  // a new category brings its defaults: fits, sizes; choices that do not belong to it are dropped
  function setCategory(cat) {
    F.CategoryID = cat;
    const c = catRow() || {};
    const fitIds = fitsFor(cat).map(x => x.FitID), sizeIds = sizesFor(cat).map(x => x.SizeID), colIds = coloursFor(cat).map(x => x.ColourID);
    F.Fits = ids(c.DefaultFits).filter(x => fitIds.includes(x));
    F.Sizes = ids(c.DefaultSizes).filter(x => sizeIds.includes(x));
    F.Sleeves = ids(c.DefaultSleeves).filter(x => sleevesFor(cat).some(v => v.SleeveID === x));
    F.Colours = F.Colours.filter(x => colIds.includes(x.c));
    if (!suppliersFor(cat).some(s => s.SupplierID === F.SupplierID)) F.SupplierID = '';
    if (!fabSuppliersFor(cat).some(s => s.SupplierID === F.FabricSupplier)) F.FabricSupplier = '';
    if (!fabricsFor(cat).some(s => s.FabricTypeID === F.FabricTypeID) || (c.FabricTypeRule || 'Off') === 'Off') F.FabricTypeID = '';
  }

  function drawForm() {
    const c = catRow() || {}, L = F.locked, fab = isFab();
    const seasons = rows('Seasons').filter(s => act(s) || s.SeasonID === F.SeasonID);
    const cats = rows('Categories').filter(s => act(s) || s.CategoryID === F.CategoryID);
    const lockedVal = (label, v) => '<div class="field"><span>' + label + '</span><div class="locked">' + icon('lock') + esc(v || '-') + '</div></div>';
    const segs = (key, list, val, label) => '<div class="seg seg-wrap" data-seg="' + key + '">' + list.map(o => '<button type="button" data-v="' + esc(o.v) + '" class="' + (o.v === val ? 'on' : '') + '">' + esc(o.t) + '</button>').join('') + '</div>' + (list.length ? '' : '<small class="warn">' + esc(label) + '</small>');

    const head = L
      ? '<div class="form-grid">' + lockedVal('Item type', F.ItemType) + lockedVal('Season', name.season(F.SeasonID)) + lockedVal('Category', name.cat(F.CategoryID)) + lockedVal(fab ? 'FG supplier' : 'Supplier', name.sup(F.SupplierID)) + (F.FabricTypeID ? lockedVal('Fabric type', name.fab(F.FabricTypeID)) : '') + '</div>' +
        '<p class="note">' + icon('info') + (fromFab()
          ? 'Made from approved fabric design ' + esc(F.DesignNo) + ' (' + esc(F.SourceDesign) + '): the design number, item type, season, category, supplier, fabric type and colour come from the fabric and cannot be changed.'
          : 'The design number is fixed, so item type, season, category, supplier and fabric type cannot be changed. Make a new design if one of these is wrong.') + '</p>'
      : '<div class="field"><span>Item type</span>' + segs('ItemType', [{ v: 'Non-core', t: 'Non-core' }, { v: 'Core', t: 'Core' }], F.ItemType) + '</div>' +
        '<div class="field"><span>Season<i class="req">*</i></span>' + segs('SeasonID', seasons.map(s => ({ v: s.SeasonID, t: s.SeasonCode + ' · ' + s.SeasonName + ' ' + s.Year })), F.SeasonID, 'No active season. Ask your admin to add one.') + '</div>' +
        '<div class="field"><span>Category<i class="req">*</i></span>' + segs('CategoryID', cats.map(s => ({ v: s.CategoryID, t: s.Brand + ' - ' + s.Category })), F.CategoryID, 'No category.') + '</div>' +
        '<div class="form-grid">' +
        '<label class="field"><span>' + (fab ? 'FG supplier' : 'Supplier') + '<i class="req">*</i></span><select class="input" id="fSupplier"' + (F.CategoryID ? '' : ' disabled') + '><option value="">' + (F.CategoryID ? (fab ? 'Choose FG supplier' : 'Choose supplier') : 'Choose a category first') + '</option>' +
        suppliersFor(F.CategoryID).map(s => '<option value="' + esc(s.SupplierID) + '"' + (s.SupplierID === F.SupplierID ? ' selected' : '') + '>' + esc(s.SupplierName + ' (' + s.Prefix + ')') + '</option>').join('') + '</select>' +
        (F.CategoryID && !suppliersFor(F.CategoryID).length ? '<small class="warn">No supplier is mapped to this category yet.</small>' : '') + '</label>' +
        (fabricRule() !== 'Off' ? '<div class="field"><span>Fabric type' + (fabricRule() === 'Mandatory' ? '<i class="req">*</i>' : ' (optional)') + '</span>' +
          segs('FabricTypeID', [].concat(fabricRule() === 'Optional' ? [{ v: '', t: 'None' }] : []).concat(fabricsFor(F.CategoryID).map(s => ({ v: s.FabricTypeID, t: s.FabricType + ' (' + s.FabricCode + ')' }))), F.FabricTypeID, 'No fabric type is mapped to this category.') + '</div>' : '') +
        '</div>';

    const dn = (F.ItemType === 'Core' && !L && !multi())
      ? '<label class="field"><span>Design number<i class="req">*</i></span><input class="input code" id="fDesignNo" value="' + esc(F.DesignNo) + '" maxlength="30" placeholder="Type the design number"><small>Core items: type the design number.</small></label>'
      : '';
    const width = fab ? '<label class="field"><span>Width<i class="req">*</i></span><input class="input" id="fWidth" value="' + esc(F.Width) + '" maxlength="30" placeholder="e.g. 58 inch"></label>' +
      '<label class="field"><span>Rate per metre (₹)<i class="req">*</i></span><input class="input" id="fCost" type="number" min="0" step="any" inputmode="decimal" value="' + esc(F.Cost) + '" placeholder="ERP RATE"></label>' : '';

    let colourSection;
    if (fromFab()) {
      const fabCols = F.FabColours || F.Colours, chosen = F.Colours.map(x => x.c), taken = F.Taken || {};
      colourSection = '<p class="note" style="margin:0">' + icon('info') + 'All colours of the fabric that have no FG yet are selected. Untick any you do not want in this FG.</p>' +
        '<div class="chips-pick" id="fabColList">' + fabCols.map(x => taken[x.c]
          ? '<span class="opt opt-off" title="Already in ' + esc(taken[x.c]) + '">' + esc(name.col(x.c)) + ' <small>FG ' + esc(taken[x.c]) + '</small></span>'
          : '<button type="button" class="opt' + (chosen.includes(x.c) ? ' on' : '') + '" data-fcol="' + esc(x.c) + '">' + (chosen.includes(x.c) ? icon('check') : '') + esc(name.col(x.c)) + '</button>').join('') + '</div>' +
        (F.Colours.length ? '<div class="table-wrap"><table class="grid mini"><thead><tr><th>#</th><th>Colour</th><th>Supplier colour no. (from fabric)</th></tr></thead><tbody>' +
          F.Colours.map((x, i) => '<tr><td class="id-cell">' + (i + 1) + '</td><td><strong>' + esc(name.col(x.c)) + '</strong></td><td>' + esc(x.n || '-') + '</td></tr>').join('') + '</tbody></table></div>' : '');
    } else {
      colourSection = F.CategoryID ? '<div class="pick"><div class="pick-head"><input id="colSearch" placeholder="Search colours"><span class="pick-count">' + F.Colours.length + ' selected</span></div><div class="pick-list" id="colList"></div></div><div id="colTable"></div>'
        : '<p class="muted">Choose a category first.</p>';
    }

    const sizeList = sizesFor(F.CategoryID), big = ids(c.BigSizes);
    const fromIdx = sizeList.findIndex(s => F.Sizes.includes(s.SizeID)), toIdx = sizeList.length - 1 - sizeList.slice().reverse().findIndex(s => F.Sizes.includes(s.SizeID));
    const sizeOpt = (sel) => sizeList.map((s, i) => '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + esc(s.Size) + '</option>').join('');
    const fgSections = fab ? '' :
      '<section class="card card-pad"><h3 class="section-title">' + icon('shirt') + (sleevesFor(F.CategoryID).length ? 'Fits, sleeves and sizes' : 'Fits and sizes') + '</h3>' +
      (F.CategoryID ? '<div class="field"><span>Fits<i class="req">*</i></span><div class="chips-pick" id="fitList">' +
        (fitsFor(F.CategoryID).map(f => chip('fit', f.FitID, f.Fit, F.Fits.includes(f.FitID), snapHas('f', f.FitID))).join('') || '<small class="warn">No fit is mapped to this category yet.</small>') + '</div></div>' +
        (sleevesFor(F.CategoryID).length ? '<div class="field"><span>Sleeves<i class="req">*</i></span><div class="chips-pick" id="sleeveList">' +
          sleevesFor(F.CategoryID).map(v => chip('sleeve', v.SleeveID, v.Sleeve + ' (' + v.SleeveCode + ')', F.Sleeves.includes(v.SleeveID), snapHas('v', v.SleeveID))).join('') + '</div><small>Each sleeve makes its own item lines.</small></div>' : '') +
        '<div class="field"><span>Sizes<i class="req">*</i></span>' +
        (sizeList.length ? '<div class="range"><label>From <select id="szFrom">' + sizeOpt(fromIdx < 0 ? 0 : fromIdx) + '</select></label><label>To <select id="szTo">' + sizeOpt(fromIdx < 0 ? sizeList.length - 1 : toIdx) + '</select></label><button type="button" class="btn btn-sm" id="szApply">' + icon('check') + 'Use this range</button><button type="button" class="link" id="szDefault">Category default</button></div>' +
          '<div class="chips-pick" id="sizeList">' + sizeList.map(s => chip('size', s.SizeID, s.Size, F.Sizes.includes(s.SizeID), snapHas('s', s.SizeID), big.includes(s.SizeID) ? '<em class="big">+' + money(c.BigSizeExtra || 0) + '</em>' : '')).join('') + '</div>' +
          '<small>Click a size to add or remove it. Sizes marked + get the big-size extra on MRP.</small>' : '<small class="warn">No size is mapped to this category yet.</small>') + '</div>'
        : '<p class="muted">Choose a category first.</p>') + '</section>' +
      '<section class="card card-pad"><h3 class="section-title">' + icon('coins') + 'Price</h3><div class="form-grid">' +
      '<label class="field"><span>MRP (₹)<i class="req">*</i></span><input class="input" id="fMrp" type="number" min="1" step="1" inputmode="numeric" value="' + esc(F.BaseMRP) + '" placeholder="Base MRP"' + (marginOn() ? '' : ' list="mrpList"') + '>' +
        (marginOn() ? '' : '<datalist id="mrpList">' + mrpChoices().map(m => '<option value="' + m + '">').join('') + '</datalist>') + '<small>' + esc(mrpHint()) + '</small></label>' +
      '<label class="field"><span>CP - cost price (₹)' + (costNeeded() ? '<i class="req">*</i>' : ' (optional)') + '</span><input class="input" id="fCost" type="number" min="0" step="any" inputmode="decimal" value="' + esc(F.Cost) + '" placeholder="ERP CP"></label>' +
      (marginOn() ? '<label class="field"><span>Margin %<i class="req">*</i></span><input class="input" id="fMargin" type="number" min="0" step="any" inputmode="decimal" value="' + esc(F.MarginPct) + '" placeholder="e.g. 50"></label>' : '') + '</div>' +
      '<div id="priceBox"></div></section>';

    $('#content').innerHTML =
      (F.Snap ? '<div class="banner banner-amber" style="margin:0 0 16px">' + icon('info') + '<div><strong>' + (F.Status === 'Approved' ? 'This design is approved.' : 'A change of this approved design is waiting for approval.') + '</strong><br>You can add colours, fits, sleeves or sizes and change the MRP' + (marginOn() ? ', margin %' : '') + ' or CP. Approved choices are locked. After approval only the new combinations are created, and changed prices go to the ERP modification file.</div></div>' : '') +
      (F.Status === 'Rejected' ? '<div class="banner banner-red" style="margin:0 0 16px">' + icon('alert') + '<div><strong>This request was rejected.</strong>' + (F.Remarks ? '<br>' + esc(F.Remarks) : '') + '<br>Make your changes and submit again; it goes back to Pending.</div></div>' : '') +
      '<div class="entry">' +
      '<div class="entry-main">' +
      '<section class="card card-pad"><h3 class="section-title">' + icon(fab ? 'scroll' : 'tag') + (fab ? 'Fabric design' : 'Design') + '</h3>' + head +
      '<div class="form-grid">' + dn +
      (!F.locked && !fab ? '<label class="field"><span>No. of supplier designs</span><input class="input" id="fCount" type="number" min="1" max="50" step="1" inputmode="numeric" value="' + esc(F.Count || 1) + '"><small>More than 1 makes one design per supplier item code, all with the same choices below.</small></label>' : '') +
      (multi() ? '' : F.Snap ? lockedVal('Supplier item code', F.SupplierItemCode) : '<label class="field"><span>Supplier item code<i class="req">*</i></span><input class="input" id="fSupCode" value="' + esc(F.SupplierItemCode) + '" maxlength="60" placeholder="As on the supplier\'s quote"></label>') + width +
      (fab ? '<label class="field"><span>Fabric supplier (optional)</span><select class="input" id="fFabSup"' + (F.CategoryID ? '' : ' disabled') + '><option value="">' + (F.CategoryID ? 'Choose fabric supplier' : 'Choose a category first') + '</option>' +
        (F.FabricSupplier && !fabSuppliersFor(F.CategoryID).some(s => s.SupplierID === F.FabricSupplier) ? '<option value="' + esc(F.FabricSupplier) + '" selected>' + esc(name.sup(F.FabricSupplier)) + '</option>' : '') +
        fabSuppliersFor(F.CategoryID).map(s => '<option value="' + esc(s.SupplierID) + '"' + (s.SupplierID === F.FabricSupplier ? ' selected' : '') + '>' + esc(s.SupplierName) + '</option>').join('') +
        '</select><small>' + (F.CategoryID && !fabSuppliersFor(F.CategoryID).length ? 'No fabric supplier for this category yet. In Suppliers, set Fabric supplier = Yes.' : 'For reference only. Not used in the design number.') + '</small></label>' : '') + '</div></section>' +
      (multi() ? '<section class="card card-pad"><h3 class="section-title">' + icon('layers') + F.Count + ' supplier designs</h3><div id="batchBox"></div></section>' : '') +
      '<section class="card card-pad"><h3 class="section-title">' + icon('palette') + (fromFab() ? 'Colours (from the fabric)' : 'Colours') + '</h3>' + colourSection + '</section>' +
      fgSections +
      '</div>' +
      '<aside class="entry-side"><div class="card summary" id="summary"></div></aside></div>';

    IM.hydrate($('#content'));
    bindForm();
    drawColours(); drawPrices(); drawSummary(); schedulePreview(0);
  }

  function chip(kind, id, label, on, lockedOn, extra) {
    return '<button type="button" class="opt' + (on ? ' on' : '') + (lockedOn ? ' opt-locked' : '') + '" data-' + kind + '="' + esc(id) + '"' + (lockedOn ? ' title="Approved: cannot be removed"' : '') + '>' + (lockedOn ? icon('lock') : on ? icon('check') : '') + esc(label) + (extra || '') + '</button>';
  }
  // MRPs offered (price-list categories): the list in force, inside the category's range
  function mrpChoices() {
    const c = catRow() || {}, lo = Number(c.MRPMin) || 0, hi = Number(c.MRPMax) || 0;
    return [...priceListOn(today()).map.keys()].filter(m => (!lo || m >= lo) && (!hi || m <= hi)).sort((a, b) => a - b);
  }
  function mrpHint() {
    const c = catRow() || {}, lo = Number(c.MRPMin) || 0, hi = Number(c.MRPMax) || 0, range = lo || hi ? 'Range ' + (lo || 0) + ' to ' + (hi || 'any') + '. ' : '';
    if (marginOn()) return range + 'Must end in 49 or 99.';
    const pl = priceListOn(today());
    return range + (pl.date ? 'From the price list effective ' + showD(pl.date) + '.' : 'No price list in force yet.');
  }
  function mrpProblems(list) {
    const c = catRow() || {}, lo = Number(c.MRPMin) || 0, hi = Number(c.MRPMax) || 0, E = [];
    for (const [i, m] of list.entries()) {
      if (i === 0 && ((lo && m < lo) || (hi && m > hi))) E.push('MRP ' + m + ' is outside the category range (' + (lo || 0) + ' to ' + (hi || 'any') + ').');
      else if (marginOn() && !(Number.isInteger(m) && (m % 100 === 49 || m % 100 === 99))) E.push('MRP must end in 49 or 99 (found ' + m + ').');
      else if (!marginOn() && !priceListOn(today()).map.has(m)) E.push('MRP ' + m + ' is not in the price list.');
    }
    return E;
  }
  const mrpsInUse = () => { const c = catRow() || {}, mrp = Number(F.BaseMRP), big = ids(c.BigSizes), extra = Number(c.BigSizeExtra) || 0; return mrp > 0 ? [mrp].concat(extra && F.Sizes.some(x => big.includes(x)) ? [mrp + extra] : []) : []; };

  function bindForm() {
    document.querySelectorAll('[data-seg]').forEach(seg => seg.querySelectorAll('button').forEach(b => b.onclick = () => {
      const k = seg.dataset.seg, v = b.dataset.v;
      if (k === 'CategoryID') { if (v !== F.CategoryID) setCategory(v); }
      else F[k] = v;
      drawForm();
    }));
    const on = (id, ev, fn) => { const el = $('#' + id); if (el) el.addEventListener(ev, fn); };
    on('fSupplier', 'change', e => { F.SupplierID = e.target.value; drawSummary(); schedulePreview(); });
    on('fDesignNo', 'input', e => { F.DesignNo = e.target.value.toUpperCase(); drawSummary(); schedulePreview(); });
    on('fSupCode', 'input', e => { F.SupplierItemCode = e.target.value; drawSummary(); schedulePreview(); });
    on('fCount', 'change', e => {
      const n = Math.max(1, Math.min(50, Math.round(Number(e.target.value) || 1))); F.Count = n;
      if (n > 1 && !F.Batch.length) F.Batch = [{ SupplierItemCode: F.SupplierItemCode, DesignNo: F.DesignNo }];
      while (F.Batch.length < n) F.Batch.push({ SupplierItemCode: '', DesignNo: '' });
      F.Batch.length = n; if (n === 1) { F.SupplierItemCode = (F.Batch[0] || {}).SupplierItemCode || F.SupplierItemCode; F.DesignNo = (F.Batch[0] || {}).DesignNo || F.DesignNo; }
      drawForm();
    });
    on('fFabSup', 'change', e => { F.FabricSupplier = e.target.value; drawSummary(); });
    on('fWidth', 'input', e => { F.Width = e.target.value; drawSummary(); schedulePreview(); });
    on('fCost', 'input', e => { F.Cost = e.target.value; drawSummary(); schedulePreview(); });
    on('fMrp', 'input', e => { F.BaseMRP = e.target.value; drawPrices(); drawSummary(); schedulePreview(); });
    on('fMargin', 'input', e => { F.MarginPct = e.target.value; drawPrices(); drawSummary(); schedulePreview(); });
    on('colSearch', 'input', () => drawColours(true));
    document.querySelectorAll('[data-fcol]').forEach(b => b.onclick = () => {   // FG from fabric: tick / untick a fabric colour, kept in fabric order
      const id = b.dataset.fcol, i = F.Colours.findIndex(x => x.c === id);
      if (snapHas('c', id)) return;
      if (i >= 0) F.Colours.splice(i, 1);
      else { const fc = (F.FabColours || []).find(x => x.c === id); if (fc) F.Colours.push({ c: fc.c, n: fc.n }); }
      const order = (F.FabColours || []).map(x => x.c); F.Colours.sort((a, z) => order.indexOf(a.c) - order.indexOf(z.c));
      drawForm();
    });
    document.querySelectorAll('[data-fit]').forEach(b => b.onclick = () => { if (snapHas('f', b.dataset.fit)) return; toggle(F.Fits, b.dataset.fit); redrawPick(b, F.Fits.includes(b.dataset.fit)); drawPrices(); drawSummary(); schedulePreview(); });
    document.querySelectorAll('[data-sleeve]').forEach(b => b.onclick = () => {
      if (snapHas('v', b.dataset.sleeve)) return;
      toggle(F.Sleeves, b.dataset.sleeve); const order = sleevesFor(F.CategoryID).map(v => v.SleeveID); F.Sleeves.sort((a, z) => order.indexOf(a) - order.indexOf(z));
      redrawPick(b, F.Sleeves.includes(b.dataset.sleeve)); drawSummary(); schedulePreview();
    });
    document.querySelectorAll('[data-size]').forEach(b => b.onclick = () => {
      if (snapHas('s', b.dataset.size)) return;
      toggle(F.Sizes, b.dataset.size);
      const order = sizesFor(F.CategoryID).map(s => s.SizeID); F.Sizes.sort((a, z) => order.indexOf(a) - order.indexOf(z));
      redrawPick(b, F.Sizes.includes(b.dataset.size)); drawPrices(); drawSummary(); schedulePreview();
    });
    on('szApply', 'click', () => {
      const list = sizesFor(F.CategoryID); let a = Number($('#szFrom').value), z = Number($('#szTo').value); if (a > z) [a, z] = [z, a];
      F.Sizes = [...new Set(list.slice(a, z + 1).map(s => s.SizeID).concat(F.Snap ? F.Snap.s : []))]; const order = list.map(s => s.SizeID); F.Sizes.sort((x, y) => order.indexOf(x) - order.indexOf(y)); drawForm();
    });
    on('szDefault', 'click', () => { const ok = sizesFor(F.CategoryID).map(s => s.SizeID); F.Sizes = [...new Set(ids((catRow() || {}).DefaultSizes).filter(x => ok.includes(x)).concat(F.Snap ? F.Snap.s : []))]; drawForm(); });
    drawBatch();
  }
  // several supplier designs: one row each with its supplier item code (and design number for Core items)
  function drawBatch() {
    const box = $('#batchBox'); if (!box) return;
    const core = F.ItemType === 'Core', dns = (lastPreview.designNos || []);
    box.innerHTML = '<table class="grid mini"><thead><tr><th>#</th><th>Design number</th><th>Supplier item code<i class="req">*</i></th></tr></thead><tbody>' +
      F.Batch.map((x, i) => '<tr><td class="id-cell">' + (i + 1) + '</td><td>' + (core ? '<input class="input input-sm code" data-bdn="' + i + '" value="' + esc(x.DesignNo) + '" maxlength="30" placeholder="Type the design number">' : '<span class="code-cell" data-bdno="' + i + '">' + esc(dns[i] || '-') + '</span>') + '</td>' +
        '<td><input class="input input-sm" data-bcode="' + i + '" value="' + esc(x.SupplierItemCode) + '" maxlength="60" placeholder="Supplier item code ' + (i + 1) + '"></td></tr>').join('') + '</tbody></table>' +
      '<small class="muted">' + (core ? 'Core items: type each design number.' : 'Design numbers are given one after another when you submit.') + ' Colours, fits, sizes and prices below are used for every design.</small>';
    box.querySelectorAll('[data-bcode]').forEach(inp => inp.oninput = () => { F.Batch[Number(inp.dataset.bcode)].SupplierItemCode = inp.value; drawSummary(); schedulePreview(); });
    box.querySelectorAll('[data-bdn]').forEach(inp => inp.oninput = () => { F.Batch[Number(inp.dataset.bdn)].DesignNo = inp.value.toUpperCase(); drawSummary(); schedulePreview(); });
  }
  function toggle(arr, v) { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); }
  function redrawPick(b, onState) { b.classList.toggle('on', onState); const old = b.querySelector('svg'); if (onState && !old) b.insertAdjacentHTML('afterbegin', icon('check')); if (!onState && old) old.remove(); }

  function drawColours(listOnly) {
    const list = $('#colList'); if (!list) return;
    const q = ($('#colSearch').value || '').toLowerCase().trim();
    const all = coloursFor(F.CategoryID), chosen = F.Colours.map(x => x.c);
    const shown = all.filter(r => !q || r.Colour.toLowerCase().includes(q));
    list.classList.toggle('as-list', all.length > COLOUR_CHIPS_MAX);   // many colours: a scrolling list with tick boxes instead of buttons
    list.innerHTML = shown.length ? shown.map(r => chip('col', r.ColourID, r.Colour, chosen.includes(r.ColourID), snapHas('c', r.ColourID))).join('')
      : '<div class="pick-empty">' + (all.length ? 'No match.' : 'No colour is mapped to this category yet.') + '</div>';
    list.querySelectorAll('[data-col]').forEach(b => b.onclick = () => {
      const id = b.dataset.col, i = F.Colours.findIndex(x => x.c === id);
      if (snapHas('c', id)) return;
      if (i >= 0) F.Colours.splice(i, 1); else F.Colours.push(isFab() ? { c: id, n: '', m: F.AllM || '' } : { c: id, n: '' });
      drawColours(); drawSummary(); schedulePreview();
    });
    document.querySelector('.pick-count').textContent = F.Colours.length + ' selected';
    if (listOnly) return;
    const mand = (catRow() || {}).SupplierColourRule === 'Mandatory', fab = isFab();
    const allBox = fab && F.Colours.length ? '<div class="apply-all"><label for="allM">Same metres for all colours</label><input class="input input-sm" id="allM" type="number" min="0" step="any" inputmode="decimal" value="' + esc(F.AllM || '') + '" placeholder="Metres">' +
      '<button type="button" class="btn btn-sm" id="allMApply">' + icon('check') + 'Apply to all ' + F.Colours.length + '</button><small>You can still change any colour below.</small></div>' : '';
    $('#colTable').innerHTML = allBox + (F.Colours.length ? '<table class="grid mini"><thead><tr><th>#</th><th>Colour</th><th>Supplier colour no.' + (mand ? '<i class="req">*</i>' : ' (optional)') + '</th>' + (fab ? '<th>Quantity (metres)<i class="req">*</i></th>' : '') + '<th></th></tr></thead><tbody>' +
      F.Colours.map((x, i) => '<tr><td class="id-cell">' + (i + 1) + '</td><td><strong>' + esc(name.col(x.c)) + '</strong></td><td><input class="input input-sm" data-cno="' + i + '" value="' + esc(x.n) + '" maxlength="20" placeholder="e.g. ' + (i + 1) + '"' + (snapHas('c', x.c) ? ' readonly' : '') + '></td>' +
        (fab ? '<td><input class="input input-sm" type="number" min="0" step="any" inputmode="decimal" data-cm="' + i + '" value="' + esc(x.m) + '" placeholder="Metres"></td>' : '') +
        '<td class="num">' + (snapHas('c', x.c) ? '<span class="muted" title="Approved">' + icon('lock') + '</span>' : '<button type="button" class="icon-btn" data-crm="' + i + '" title="Remove">' + icon('x') + '</button>') + '</td></tr>').join('') +
      '</tbody>' + (fab ? '<tfoot><tr><td></td><td colspan="2"><strong>Total</strong></td><td><strong id="mTotal">' + metres(totalM()) + '</strong></td><td></td></tr></tfoot>' : '') + '</table>'
      : '<p class="muted" style="margin:10px 0 0">Click colours above to add them.</p>');
    const allM = $('#allM');
    if (allM) {
      const apply = () => {
        const v = String(allM.value).trim();
        if (!(Number(v) > 0)) { IM.toast('Enter the metres (more than 0) first.', true); allM.focus(); return; }
        F.AllM = v; F.Colours.forEach(x => { x.m = v; }); drawColours(); schedulePreview();
      };
      allM.oninput = () => { F.AllM = allM.value; };
      allM.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); apply(); } };
      $('#allMApply').onclick = apply;
    }
    $('#colTable').querySelectorAll('[data-cno]').forEach(inp => inp.oninput = () => { F.Colours[Number(inp.dataset.cno)].n = inp.value.trim(); drawSummary(); schedulePreview(); });
    $('#colTable').querySelectorAll('[data-cm]').forEach(inp => inp.oninput = () => { F.Colours[Number(inp.dataset.cm)].m = inp.value; const t = $('#mTotal'); if (t) t.textContent = metres(totalM()); drawSummary(); schedulePreview(); });
    $('#colTable').querySelectorAll('[data-crm]').forEach(b => b.onclick = () => { F.Colours.splice(Number(b.dataset.crm), 1); drawColours(); drawSummary(); schedulePreview(); });
  }
  const COLOUR_CHIPS_MAX = 24;
  const totalM = () => Math.round(F.Colours.reduce((s, x) => s + (Number(x.m) || 0), 0) * 100) / 100;

  function margin() { return marginOn() && !blankV(F.MarginPct) && !isNaN(F.MarginPct) ? Number(F.MarginPct) : ''; }
  function drawPrices() {
    const box = $('#priceBox'); if (!box) return;
    const c = catRow() || {}, mrp = Number(F.BaseMRP), m = margin();
    if (marginOn() && m === '') { box.innerHTML = '<p class="muted" style="margin:10px 0 0">Enter the MRP and margin % to see the WSP.</p>'; return; }
    if (!(mrp > 0)) { box.innerHTML = '<p class="muted" style="margin:10px 0 0">Enter the MRP to see WSP for each size group.</p>'; return; }
    const big = ids(c.BigSizes), extra = Number(c.BigSizeExtra) || 0;
    const normal = F.Sizes.filter(s => !big.includes(s)), bigSel = F.Sizes.filter(s => big.includes(s));
    const line = (label, list, p) => { const w = wspFor(p, m, today()); return '<tr><td>' + esc(label) + '</td><td>' + (list.length ? esc(list.map(name.size).join(', ')) : '<span class="muted">-</span>') + '</td><td class="num">' + money(p) + '</td><td class="num">' + (w === '' ? '<span class="warn">not in list</span>' : '<strong>' + money(w) + '</strong>') + '</td></tr>'; };
    box.innerHTML = '<table class="grid mini" style="margin-top:12px"><thead><tr><th>Size group</th><th>Sizes</th><th class="num">MRP</th><th class="num">WSP</th></tr></thead><tbody>' +
      line('Regular', normal, mrp) + (big.length ? line('Big (+' + money(extra) + ')', bigSel, mrp + extra) : '') + '</tbody></table>' +
      '<small class="muted">' + (marginOn() ? 'WSP = MRP ÷ (1 + ' + m + '%), rounded to the nearest 5.' : 'WSP from the price list effective ' + esc(showD(priceListOn(today()).date) || '-') + '.') + '</small>';
  }

  let lastPreview = { designNo: '', errors: [] }, formV = 0;
  const DUP = /Already exists|already used|already exists/;
  function drawSummary() {
    const box = $('#summary'); if (!box) return;
    const fab = isFab();
    const nCol = F.Colours.length, nFit = F.Fits.length, nSize = F.Sizes.length, nSl = (F.Sleeves || []).length, lines = nCol * nFit * Math.max(1, nSl) * nSize;
    const dns = multi() ? (F.ItemType === 'Core' ? F.Batch.map(x => x.DesignNo).filter(Boolean) : (lastPreview.designNos || []).filter(Boolean)) : [];
    const dn = multi() ? (dns.length ? dns[0] + (dns.length > 1 ? ' to ' + dns[dns.length - 1] : '') : '') : F.locked ? F.DesignNo : (F.ItemType === 'Core' ? (F.DesignNo || '') : (lastPreview.designNo || ''));
    const desc = fab ? '' : describe(F.CategoryID, F.Fits[0], F.Colours[0] && F.Colours[0].c, F.Sizes[0], F.FabricTypeID, (F.Sleeves || [])[0]);
    const note = F.Snap ? (lastPreview.v === formV ? lastPreview.changeNote : '') || '' : '';
    const local = localErrors();
    const fresh = lastPreview.v === formV;
    const errs = local.concat((lastPreview.errors || []).filter(e => fresh && (!local.length || DUP.test(e))));
    const kicker = F.RequestID ? esc(F.RequestID) + ' · ' + esc(F.Snap ? (F.Status === 'Approved' ? 'Approved, changing' : 'Change pending') : F.Status) : fromFab() ? 'From fabric ' + esc(F.SourceDesign) : multi() ? F.Count + ' design numbers' : 'Design number';
    box.innerHTML =
      '<div class="sum-head"><small>' + kicker + '</small>' +
      '<div class="dn">' + (dn ? esc(dn) : '<span class="muted">-</span>') + '</div>' +
      (!F.locked && F.ItemType === 'Non-core' ? '<small>' + (dn ? 'Next free number. It is reserved when you submit.' : 'Built from season, supplier, category' + (fabricRule() !== 'Off' ? ', fabric' : '') + ' and the next number.') + '</small>' : '') + '</div>' +
      '<dl class="sum-list">' +
      '<dt>Season</dt><dd>' + esc(F.SeasonID ? name.season(F.SeasonID) : '-') + '</dd>' +
      '<dt>Category</dt><dd>' + esc(F.CategoryID ? name.cat(F.CategoryID) : '-') + '</dd>' +
      '<dt>' + (fab ? 'FG supplier' : 'Supplier') + '</dt><dd>' + esc(F.SupplierID ? name.sup(F.SupplierID) : '-') + '</dd>' +
      (fab ? '<dt>Fabric supplier</dt><dd>' + esc(F.FabricSupplier ? name.sup(F.FabricSupplier) : '-') + '</dd>' : '') +
      (multi() ? '<dt>Supplier item codes</dt><dd>' + esc(F.Batch.map(x => x.SupplierItemCode).filter(Boolean).join(', ') || '-') + '</dd>' : '<dt>Supplier item code</dt><dd>' + esc(F.SupplierItemCode || '-') + '</dd>') +
      (!fab && nSl ? '<dt>Sleeves</dt><dd>' + esc(F.Sleeves.map(name.sleeve).join(', ')) + '</dd>' : '') +
      (fab ? '<dt>Width</dt><dd>' + esc(F.Width || '-') + '</dd>' : '') +
      '<dt>' + (fab ? 'Rate / metre' : 'CP') + '</dt><dd>' + (Number(F.Cost) > 0 ? esc(money(F.Cost)) : '-') + '</dd></dl>' +
      (fab
        ? '<div class="sum-count"><div><b>' + nCol + '</b><span>colours</span></div><i>·</i><div class="tot"><b>' + esc(metres(totalM())) + '</b><span>total quantity</span></div></div>'
        : '<div class="sum-count"><div><b>' + nCol + '</b><span>colour' + (nCol === 1 ? '' : 's') + '</span></div><i>×</i><div><b>' + nFit + '</b><span>fits</span></div>' + (nSl ? '<i>×</i><div><b>' + nSl + '</b><span>sleeves</span></div>' : '') + '<i>×</i><div><b>' + nSize + '</b><span>sizes</span></div><i>=</i><div class="tot"><b>' + lines + '</b><span>item lines' + (multi() ? ' each' : '') + '</span></div></div>') +
      (note ? '<div class="sum-desc"><small>Change for approval</small><div>' + esc(note) + '</div></div>' : '') +
      (desc ? '<div class="sum-desc"><small>Item description (first line)</small><div>' + esc(desc) + '</div></div>' : '') +
      (errs.length ? '<ul class="sum-errs">' + errs.map(e => '<li>' + icon(/Already exists|already used|already exists/.test(e) ? 'alert' : 'info') + '<span>' + esc(e) + '</span></li>').join('') + '</ul>' : '<div class="sum-ok">' + icon('check') + 'Ready to submit</div>') +
      '<button class="btn btn-primary btn-block" id="submitBtn"' + (errs.length ? ' disabled' : '') + '>' + icon('check') + (F.Snap ? 'Submit change for approval' : F.RequestID ? 'Save and resubmit' : multi() ? 'Submit ' + F.Count + ' designs' : 'Submit for approval') + '</button>' +
      (F.locked ? '<a class="btn btn-ghost btn-block" href="#/requests">Cancel</a>' : '<button class="btn btn-ghost btn-block" id="clearBtn">' + icon('refresh') + 'Clear item details</button>');
    IM.hydrate(box);
    $('#submitBtn').onclick = submit;
    const cb = $('#clearBtn'); if (cb) cb.onclick = () => { clearDetails(); drawForm(); };
  }
  function localErrors() {
    const E = [], c = catRow() || {}, fab = isFab();
    if (!F.locked) {
      if (!F.SeasonID) E.push('Choose a season.');
      if (!F.CategoryID) E.push('Choose a category.');
      if (!F.SupplierID) E.push(fab ? 'Choose the FG supplier.' : 'Choose a supplier.');
      if (fabricRule() === 'Mandatory' && !F.FabricTypeID) E.push('Choose a fabric type.');
      if (F.ItemType === 'Core' && !multi() && !String(F.DesignNo).trim()) E.push('Type the design number.');
    }
    if (multi()) {
      if (F.Batch.some(x => !String(x.SupplierItemCode).trim())) E.push('Enter the supplier item code of every design.');
      if (F.ItemType === 'Core' && F.Batch.some(x => !String(x.DesignNo).trim())) E.push('Type the design number of every design.');
    } else if (!String(F.SupplierItemCode).trim()) E.push('Enter the supplier item code.');
    if (fab && !String(F.Width || '').trim()) E.push('Enter the fabric width.');
    if (!F.Colours.length) E.push('Choose at least one colour.');
    else if (c.SupplierColourRule === 'Mandatory' && F.Colours.some(x => !x.n)) E.push('Enter the supplier colour no. for every colour.');
    if (fab) { if (F.Colours.some(x => !(Number(x.m) > 0))) E.push('Enter the quantity in metres for every colour.'); if (!(Number(F.Cost) > 0)) E.push('Enter the rate per metre.'); return E; }
    if (!F.Fits.length) E.push('Choose at least one fit.');
    if (sleevesFor(F.CategoryID).length && !(F.Sleeves || []).length) E.push('Choose at least one sleeve.');
    if (!F.Sizes.length) E.push('Choose at least one size.');
    if (!(Number(F.BaseMRP) > 0)) E.push('Enter the MRP.');
    else E.push(...mrpProblems(mrpsInUse()));
    if (marginOn() && blankV(F.MarginPct)) E.push('Enter the margin %.');
    if (costNeeded() && !(Number(F.Cost) > 0)) E.push('Enter the CP (cost price).');
    else if (!blankV(F.Cost) && !(Number(F.Cost) > 0)) E.push('CP must be more than 0.');
    return E;
  }
  function payload() {
    return { RequestID: F.RequestID, ItemKind: F.ItemKind, ItemType: F.ItemType, SeasonID: F.SeasonID, CategoryID: F.CategoryID, SupplierID: F.SupplierID, FabricTypeID: F.FabricTypeID,
      DesignNo: F.DesignNo, SupplierItemCode: F.SupplierItemCode, Colours: F.Colours, Fits: F.Fits.join(', '), Sizes: F.Sizes.join(', '), Sleeves: (F.Sleeves || []).join(', '), BaseMRP: F.BaseMRP, MarginPct: marginOn() ? F.MarginPct : '',
      Batch: multi() ? F.Batch : undefined,
      Width: F.Width, Cost: F.Cost, FabricSupplier: F.FabricSupplier || '', SourceDesign: F.SourceDesign, FromColours: F.SourceDesign ? F.Colours.map(x => x.c) : undefined };
  }
  // ask the server for the next design number and the duplicate check (it has every request)
  // Every change bumps formV; server messages are shown only when they answer the form as it is now.
  function schedulePreview(delay) {
    clearTimeout(previewTimer);
    const v = ++formV;
    drawSummary();
    previewTimer = setTimeout(async () => {
      if (!F.CategoryID || !F.SeasonID) { lastPreview = { designNo: '', errors: [], v }; drawSummary(); return; }
      const seq = ++previewSeq;
      try { const r = await IM.api('/api/request/preview', { row: payload() }); if (seq === previewSeq && v === formV) { r.v = v; lastPreview = r; drawSummary(); if (multi()) document.querySelectorAll('[data-bdno]').forEach(el => { el.textContent = (r.designNos || [])[Number(el.dataset.bdno)] || '-'; }); } }
      catch (e) { /* the summary still shows local checks */ }
    }, delay === undefined ? 450 : delay);
  }
  function clearDetails() {
    F.SupplierItemCode = ''; F.DesignNo = ''; F.BaseMRP = ''; F.MarginPct = ''; F.Width = ''; F.Cost = ''; F.Colours = []; F.AllM = ''; F.Count = 1; F.Batch = [];
    const c = catRow() || {};
    F.Sleeves = ids(c.DefaultSleeves).filter(x => sleevesFor(F.CategoryID).some(v => v.SleeveID === x));
    F.Fits = ids(c.DefaultFits).filter(x => fitsFor(F.CategoryID).some(f => f.FitID === x));
    F.Sizes = ids(c.DefaultSizes).filter(x => sizesFor(F.CategoryID).some(s => s.SizeID === x));
  }

  async function submit() {
    const b = $('#submitBtn'); b.disabled = true; b.innerHTML = icon('loader', 'spin-i') + 'Submitting...';
    try {
      const res = await IM.api('/api/request/save', { row: payload() }), r = res.request, all = res.requests || [r];
      if (IM.refreshBell) IM.refreshBell();
      const wasEdit = !!F.RequestID, wasFrom = fromFab(), kind = F.ItemKind, wasChange = !!F.Snap;
      if (!F.locked) IM.store.set(lastKey(), JSON.stringify({ SeasonID: F.SeasonID, CategoryID: F.CategoryID, SupplierID: F.SupplierID, FabricTypeID: F.FabricTypeID }));
      const what = kind === 'Fabric' ? '<strong>' + esc(r.Colours.length) + '</strong> colour' + (r.Colours.length === 1 ? '' : 's') : '<strong>' + esc(r.LineCount) + '</strong> item lines';
      IM.dialog('<h3>' + icon('check') + (wasChange ? 'Change submitted' : wasEdit ? 'Saved and resubmitted' : 'Submitted for approval') + '</h3>' +
        (all.length > 1 ? '<p><strong>' + all.length + '</strong> designs are now <strong>Pending</strong> approval, each with ' + what + ':</p><p class="code-cell">' + all.map(x => esc(x.DesignNo) + ' (' + esc(x.SupplierItemCode) + ')').join('<br>') + '</p>'
          : wasChange ? '<p>The change to design <strong>' + esc(r.DesignNo) + '</strong> (' + esc(r.ChangeNote) + ') is now <strong>Pending</strong> approval. Until then the design stays as approved.</p>'
          : '<p>' + (kind === 'Fabric' ? 'Fabric design' : 'Design') + ' <strong>' + esc(r.DesignNo) + '</strong> (' + esc(r.RequestID) + ') with ' + what + ' is now <strong>Pending</strong> approval.</p>') +
        '<div class="actions">' + (wasEdit || wasFrom ? '' : '<button class="btn" id="dAnother">' + icon('plus') + 'Create another</button>') + '<button class="btn btn-primary" id="dList">' + icon('inbox') + 'My requests</button></div>', (d, close) => {
        const a = d.querySelector('#dAnother');
        if (a) a.onclick = () => close();
        d.querySelector('#dList').onclick = () => { close(); RQ.kind = kind; location.hash = '#/requests'; };
      });
      if (wasEdit || wasFrom) { RQ.kind = kind; location.hash = '#/requests'; }
      else { clearDetails(); lastPreview = { designNo: '', errors: [] }; drawForm(); }
    } catch (e) {
      IM.toast(e.message.split('\n')[0], true);
      lastPreview = { designNo: lastPreview.designNo, errors: e.message.split('\n'), v: formV }; drawSummary();
    }
  }

  // ================================================================ MY REQUESTS
  const RQ = { kind: 'FG', status: 'All', q: '', season: '', cat: '', mine: true, page: 1 };
  let reqTimer = null;
  IM.pages.requests = function () {
    IM.setTitle('My Requests', 'Item entry');
    const cats = rows('Categories'), seasons = rows('Seasons');
    $('#content').innerHTML = '<div class="card">' +
      '<div class="toolbar"><div class="seg seg-kind" id="rqKind">' + [['FG', 'filePlus', 'Finished goods'], ['Fabric', 'scroll', 'Fabric']].map(k => '<button type="button" data-kind="' + k[0] + '" class="' + (RQ.kind === k[0] ? 'on' : '') + '">' + icon(k[1]) + k[2] + '</button>').join('') + '</div>' +
      '<div class="seg" id="rqStatus"></div><span class="grow"></span><a class="btn btn-primary" id="rqNew" href="#/' + (RQ.kind === 'Fabric' ? 'fabric' : 'fg') + '">' + icon('plus') + (RQ.kind === 'Fabric' ? 'New fabric design' : 'New FG design') + '</a></div>' +
      '<div class="toolbar">' +
      '<div class="search input-icon">' + icon('search') + '<input id="rqQ" placeholder="Design no., request no., supplier item code" value="' + esc(RQ.q) + '"></div>' +
      '<select id="rqSeason"><option value="">All seasons</option>' + seasons.map(s => '<option value="' + esc(s.SeasonID) + '"' + (RQ.season === s.SeasonID ? ' selected' : '') + '>' + esc(s.SeasonCode + ' · ' + s.SeasonName + ' ' + s.Year) + '</option>').join('') + '</select>' +
      '<select id="rqCat"><option value="">All categories</option>' + cats.map(c => '<option value="' + esc(c.CategoryID) + '"' + (RQ.cat === c.CategoryID ? ' selected' : '') + '>' + esc(c.Brand + ' - ' + c.Category) + '</option>').join('') + '</select>' +
      '<label class="switch"><input type="checkbox" id="rqMine"' + (RQ.mine ? ' checked' : '') + '><i></i><b>Only mine</b></label>' +
      '</div><div id="rqBody"><div class="loading">' + icon('loader') + 'Loading...</div></div></div>';
    $('#rqKind').querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { RQ.kind = b.dataset.kind; RQ.status = 'All'; RQ.page = 1; IM.pages.requests(); });
    $('#rqQ').oninput = e => { RQ.q = e.target.value; RQ.page = 1; clearTimeout(reqTimer); reqTimer = setTimeout(loadRequests, 350); };
    $('#rqSeason').onchange = e => { RQ.season = e.target.value; RQ.page = 1; loadRequests(); };
    $('#rqCat').onchange = e => { RQ.cat = e.target.value; RQ.page = 1; loadRequests(); };
    $('#rqMine').onchange = e => { RQ.mine = e.target.checked; RQ.page = 1; loadRequests(); };
    loadRequests();
  };
  async function loadRequests() {
    const qs = new URLSearchParams({ status: RQ.status, q: RQ.q, season: RQ.season, cat: RQ.cat, mine: RQ.mine ? '1' : '', page: RQ.page, kind: RQ.kind });
    let r;
    try { r = await IM.api('/api/requests?' + qs); } catch (e) { const b = $('#rqBody'); if (b) b.innerHTML = emptyCard('alert', e.message); return; }
    const body = $('#rqBody'); if (!body) return;
    const fab = RQ.kind === 'Fabric';
    $('#rqStatus').innerHTML = ['All', 'Pending', 'Approved', 'Rejected'].map(s => '<button type="button" class="' + (RQ.status === s ? 'on' : '') + '" data-st="' + s + '">' + s + ' <span class="count">' + (r.counts[s] || 0) + '</span></button>').join('');
    $('#rqStatus').querySelectorAll('[data-st]').forEach(b => b.onclick = () => { RQ.status = b.dataset.st; RQ.page = 1; loadRequests(); });
    if (!r.rows.length) { body.innerHTML = '<div class="empty">' + icon(r.counts.All ? 'search' : 'inbox') + '<p>' + (r.counts.All ? 'Nothing matches your filters.' : 'No ' + (fab ? 'fabric' : 'FG') + ' requests yet. <a href="#/' + (fab ? 'fabric' : 'fg') + '">Create the first one</a>.') + '</p></div>'; return; }
    const head = fab
      ? '<th>Design no.</th><th>Request</th><th>Type</th><th>Season</th><th>Category</th><th>FG supplier</th><th>Fabric supplier</th><th>Supplier item code</th><th class="num">Colours</th><th class="num">Metres</th><th>Width</th><th>Status</th><th>Created</th>'
      : '<th>Design no.</th><th>Request</th><th>Type</th><th>Season</th><th>Category</th><th>Supplier</th><th>Supplier item code</th><th class="num">Lines</th><th class="num">MRP</th><th>Status</th><th>Created</th>';
    body.innerHTML = '<div class="table-wrap"><table class="grid"><thead><tr>' + head + '</tr></thead><tbody>' +
      r.rows.map(x => '<tr data-id="' + esc(x.RequestID) + '"><td class="code-cell">' + esc(x.DesignNo) + (x.SourceDesign ? '<small class="from-fab">from fabric</small>' : '') + (x.Status === 'Pending' && x.ChangeNote ? '<small class="from-fab chg" title="' + esc(x.ChangeNote) + '">change</small>' : '') + '</td><td class="id-cell">' + esc(x.RequestID) + '</td><td>' + esc(x.ItemType) + '</td><td>' + esc(x.SeasonCode) + '</td><td>' + esc(name.cat(x.CategoryID)) + '</td><td>' + esc(name.sup(x.SupplierID)) + '</td>' + (fab ? '<td>' + esc(x.FabricSupplier ? name.sup(x.FabricSupplier) : '-') + '</td>' : '') + '<td>' + esc(x.SupplierItemCode) + '</td>' +
        (fab ? '<td class="num">' + esc(x.ColourCount) + '</td><td class="num">' + esc(metres(x.TotalMetres)) + '</td><td>' + esc(x.Width) + '</td>' : '<td class="num">' + esc(x.LineCount) + '</td><td class="num">' + money(x.BaseMRP) + '</td>') +
        '<td>' + statusPill(x.Status) + '</td><td><span class="who">' + esc(x.CreatedBy) + '</span><small class="muted">' + esc(x.CreatedAt) + '</small></td></tr>').join('') +
      '</tbody></table></div>' + IM.pager(r.page, r.pages, r.total, r.total);
    body.querySelectorAll('tbody tr').forEach(tr => tr.onclick = () => openRequest(tr.dataset.id));
    body.querySelectorAll('[data-page]').forEach(b => b.onclick = () => { RQ.page = Number(b.dataset.page); loadRequests(); });
  }

  IM.openRequest = id => openRequest(id);
  async function openRequest(id) {
    const d = IM.showDrawer({ kicker: 'Request ' + id, title: 'Loading...', body: '<div class="loading">' + icon('loader') + '</div>' });
    let r;
    try { r = (await IM.api('/api/request?id=' + encodeURIComponent(id))).request; } catch (e) { d.form.innerHTML = '<div class="form-error">' + esc(e.message) + '</div>'; return; }
    $('#drawerTitle').textContent = r.DesignNo;
    $('#drawerKicker').textContent = (r.ItemKind === 'Fabric' ? 'Fabric request ' : 'FG request ') + r.RequestID;
    const kv = (k, v) => '<dt>' + esc(k) + '</dt><dd>' + v + '</dd>';
    const top = '<div class="detail-top">' + statusPill(r.Status) + '<span class="muted">' + esc(r.ItemType) + ' · ' + (r.ItemKind === 'Fabric' ? esc(r.Colours.length) + ' colours · ' + esc(metres(r.TotalMetres)) : esc(r.LineCount) + ' item lines') + '</span></div>' +
      (r.Status === 'Rejected' && r.Remarks ? '<div class="form-error">' + esc(r.Remarks) + '</div>' : '');
    const common = kv('Season', esc(name.season(r.SeasonID))) + kv('Category', esc(name.cat(r.CategoryID))) + (r.ItemKind === 'Fabric' ? kv('FG supplier', esc(name.sup(r.SupplierID))) + kv('Fabric supplier', esc(r.FabricSupplier ? name.sup(r.FabricSupplier) : '-')) : kv('Supplier', esc(name.sup(r.SupplierID)))) + kv('Supplier item code', esc(r.SupplierItemCode)) +
      (r.FabricTypeID ? kv('Fabric type', esc(name.fab(r.FabricTypeID))) : '');
    const audit = '<div class="audit"><span>Created by ' + esc(r.CreatedBy) + ' on ' + esc(r.CreatedAt) + '</span>' + (r.UpdatedAt && r.UpdatedAt !== r.CreatedAt ? '<span>Last changed by ' + esc(r.UpdatedBy) + ' on ' + esc(r.UpdatedAt) + '</span>' : '') + (r.ApprovedAt ? '<span>' + esc(r.Status) + ' by ' + esc(r.ApprovedBy) + ' on ' + esc(r.ApprovedAt) + '</span>' : '') + '</div>';

    if (r.ItemKind === 'Fabric') {
      const approved = r.Status === 'Approved';
      const fgFor = c => (r.FGs || []).filter(x => x.Status !== 'Rejected' && (x.Colours || []).includes(c))[0];
      const free = r.Colours.filter(x => !fgFor(x.c)).length;
      const action = !approved ? '<p class="note">' + icon('info') + '"Create FG" becomes available once this fabric design is approved.</p>'
        : free ? '<div class="fab-fg"><a class="btn btn-primary" href="#/fg/from/' + esc(r.RequestID) + '">' + icon('filePlus') + 'Create FG</a><span>' + free + ' of ' + r.Colours.length + ' colour' + (r.Colours.length === 1 ? '' : 's') + ' will be filled in' + (free < r.Colours.length ? ' (the others already have FG)' : '') + '.</span></div>'
          : '<p class="note">' + icon('check') + 'Every colour of this fabric already has FG.</p>';
      d.form.innerHTML = top + '<dl class="kv">' + common + kv('Width', esc(r.Width)) + kv('Rate / metre', r.Cost !== '' && r.Cost !== undefined ? esc(money(r.Cost)) : '-') + '</dl>' + action +
        '<div><h4 class="mini-title">Colours</h4><table class="grid mini"><thead><tr><th>Colour</th><th>Supplier colour no.</th><th class="num">Metres</th><th>FG</th></tr></thead><tbody>' +
        r.Colours.map(x => { const fg = fgFor(x.c); return '<tr><td><strong>' + esc(name.col(x.c)) + '</strong></td><td>' + esc(x.n || '-') + '</td><td class="num">' + esc(metres(x.m)) + '</td><td>' +
          (fg ? '<button type="button" class="link" data-open="' + esc(fg.RequestID) + '">' + esc(fg.RequestID) + '</button> ' + statusPill(fg.Status) : '<span class="muted">-</span>') + '</td></tr>'; }).join('') +
        '</tbody><tfoot><tr><td colspan="2"><strong>Total</strong></td><td class="num"><strong>' + esc(metres(r.TotalMetres)) + '</strong></td><td></td></tr></tfoot></table></div>' + audit;
      d.form.querySelectorAll('a[href^="#/fg/from/"]').forEach(a => a.onclick = () => d.close());
      d.form.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openRequest(b.dataset.open));
    } else {
      const c = byId('Categories', 'CategoryID', r.CategoryID) || {}, big = ids(c.BigSizes), m = r.MarginUsed, mrp = Number(r.BaseMRP), pd = r.PriceDate;
      const sizes = ids(r.Sizes), normal = sizes.filter(s => !big.includes(s)), bigSel = sizes.filter(s => big.includes(s)), extra = Number(c.BigSizeExtra) || 0;
      d.form.innerHTML = top +
        (r.SourceDesign ? '<p class="note">' + icon('scroll') + '<span>Made from fabric request <button type="button" class="link" data-open="' + esc(r.SourceDesign) + '">' + esc(r.SourceDesign) + '</button>.</span></p>' : '') +
        (r.Status === 'Pending' && r.ChangeNote ? '<p class="note">' + icon('info') + '<span><strong>Change waiting for approval:</strong> ' + esc(r.ChangeNote) + '</span></p>' : '') +
        '<dl class="kv">' + common + kv('Fits', IM.chipsHtml('Fits', r.Fits, 20)) + (r.Sleeves ? kv('Sleeves', IM.chipsHtml('Sleeves', r.Sleeves, 10)) : '') + kv('Sizes', IM.chipsHtml('Sizes', r.Sizes, 30)) + kv('CP (cost price)', r.Cost !== '' && r.Cost !== undefined ? esc(money(r.Cost)) : '-') + '</dl>' +
        '<div><h4 class="mini-title">Colours</h4><table class="grid mini"><thead><tr><th>Colour</th><th>Supplier colour no.</th></tr></thead><tbody>' + r.Colours.map(x => '<tr><td>' + esc(name.col(x.c)) + '</td><td>' + esc(x.n || '-') + '</td></tr>').join('') + '</tbody></table></div>' +
        '<div><h4 class="mini-title">Price · ' + (blankV(m) ? 'price list' + (pd ? ' of ' + esc(showD(isoD(pd))) : '') : 'margin ' + esc(m) + '%') + '</h4><table class="grid mini"><thead><tr><th>Sizes</th><th class="num">MRP</th><th class="num">WSP</th></tr></thead><tbody>' +
        (normal.length ? '<tr><td>' + esc(normal.map(name.size).join(', ')) + '</td><td class="num">' + money(mrp) + '</td><td class="num">' + money(wspFor(mrp, m, pd)) + '</td></tr>' : '') +
        (bigSel.length ? '<tr><td>' + esc(bigSel.map(name.size).join(', ')) + '</td><td class="num">' + money(mrp + extra) + '</td><td class="num">' + money(wspFor(mrp + extra, m, pd)) + '</td></tr>' : '') + '</tbody></table></div>' + audit;
      d.form.querySelectorAll('[data-open]').forEach(b => b.onclick = () => openRequest(b.dataset.open));
    }
    IM.hydrate(d.form);
    if (r.CanEdit) {
      d.foot.insertAdjacentHTML('afterbegin', '<a class="btn btn-primary" href="#/' + (r.ItemKind === 'Fabric' ? 'fabric' : 'fg') + '/' + esc(r.RequestID) + '">' + icon('edit') + (r.Status === 'Approved' ? 'Change' : 'Edit') + '</a>');
      d.foot.querySelector('a').onclick = () => d.close();
    }
  }
})();
