(function () {
  const CELL = 16;
  const PX = 6;
  const PAGE_W = 210;
  const PAGE_H = 297;
  const STYLE = {
    I: { fill: "#14C4D4", ink: "#06262B" },
    O: { fill: "#F0C400", ink: "#2A2200" },
    T: { fill: "#B44BD4", ink: "#FFFFFF" },
    J: { fill: "#2C62F0", ink: "#FFFFFF" },
    L: { fill: "#F08A12", ink: "#2A1600" },
    S: { fill: "#1EAE52", ink: "#FFFFFF" },
    Z: { fill: "#E23A32", ink: "#FFFFFF" },
  };
  const NAMES = { I: "I 直线", O: "O 方块", T: "T 形", J: "J 形", L: "L 形", S: "S 形", Z: "Z 形" };
  const FONT = '"PingFang SC","Hiragino Sans GB","Heiti SC","Microsoft YaHei","Noto Sans SC",sans-serif';

  const textInput = document.getElementById("text");
  const previewBtn = document.getElementById("preview");
  const downloadBtn = document.getElementById("download");
  const statusEl = document.getElementById("status");
  const stageEl = document.getElementById("stage");
  const sheetsEl = document.getElementById("sheets");

  let model = null;
  let pages = [];
  let renderedKey = "";

  function mm(v) { return v * PX; }

  function setStatus(message, warn) {
    statusEl.textContent = message;
    statusEl.className = warn ? "status warn" : "status";
  }

  function pieceBox(cells) {
    const rs = cells.map((c) => c[0]);
    const cs = cells.map((c) => c[1]);
    const r0 = Math.min.apply(null, rs);
    const c0 = Math.min.apply(null, cs);
    return {
      cells: cells.map((c) => [c[0] - r0, c[1] - c0]),
      rows: Math.max.apply(null, rs) - r0 + 1,
      cols: Math.max.apply(null, cs) - c0 + 1,
    };
  }

  function buildModel(raw) {
    const chars = [];
    const skipped = [];
    let count = 0;
    const source = String(raw || "").toUpperCase();
    for (let i = 0; i < source.length; i++) {
      const ch = source[i];
      if (ch === " " || ch === "\n" || ch === "\t") continue;
      const glyph = window.TETRIS_LETTERS[ch];
      if (!glyph) {
        skipped.push(ch);
        continue;
      }
      count += 1;
      if (count > 12) {
        skipped.push("…");
        break;
      }
      const pieces = glyph.pieces.map((p, index) => {
        const box = pieceBox(p.cells);
        return {
          t: p.t,
          cells: box.cells,
          cellsAbs: p.cells,
          rows: box.rows,
          cols: box.cols,
          label: count + "-" + (index + 1),
        };
      });
      chars.push({
        ch: ch,
        n: count,
        cols: glyph.cols,
        rows: glyph.rows,
        pieces: pieces,
      });
    }
    const used = {};
    chars.forEach((job) => job.pieces.forEach((p) => { used[p.t] = true; }));
    return {
      chars: chars,
      skipped: skipped,
      text: chars.map((c) => c.ch).join(""),
      used: used,
      pieces: chars.reduce((sum, job) => sum + job.pieces.length, 0),
    };
  }

  function packCuts(chars) {
    const left = 12;
    const right = 198;
    const top = 22;
    const bottom = 286;
    const gap = 8;
    const headH = 8;
    const pages = [];
    let page = { items: [], y: top };

    function flush() {
      if (page.items.length) pages.push(page);
      page = { items: [], y: top };
    }

    chars.forEach((job) => {
      if (page.y + headH > bottom) flush();
      page.items.push({ kind: "head", text: "第 " + job.n + " 个字  " + job.ch + "  ·  " + job.pieces.length + " 块", y: page.y });
      page.y += headH;
      let x = left;
      let rowH = 0;
      job.pieces.forEach((piece) => {
        const w = piece.cols * CELL;
        const h = piece.rows * CELL;
        if (x > left && x + w > right) {
          page.y += rowH + gap;
          x = left;
          rowH = 0;
        }
        if (page.y + h > bottom) {
          flush();
          page.items.push({ kind: "head", text: "第 " + job.n + " 个字  " + job.ch + "（续）", y: page.y });
          page.y += headH;
          x = left;
          rowH = 0;
        }
        page.items.push({ kind: "piece", piece: piece, x: x, y: page.y });
        x += w + gap;
        rowH = Math.max(rowH, h);
      });
      page.y += rowH + gap + 3;
    });
    if (page.items.length) pages.push(page);
    return pages;
  }

  function contour(ctx, cells, ox, oy) {
    const set = new Set(cells.map((c) => c[0] + "," + c[1]));
    const next = new Map();
    cells.forEach((cell) => {
      const r = cell[0];
      const c = cell[1];
      if (!set.has((r - 1) + "," + c)) next.set(c + "," + r, [c + 1, r]);
      if (!set.has(r + "," + (c + 1))) next.set((c + 1) + "," + r, [c + 1, r + 1]);
      if (!set.has((r + 1) + "," + c)) next.set((c + 1) + "," + (r + 1), [c, r + 1]);
      if (!set.has(r + "," + (c - 1))) next.set(c + "," + (r + 1), [c, r]);
    });
    const firstKey = next.keys().next().value;
    const start = firstKey.split(",").map(Number);
    ctx.beginPath();
    ctx.moveTo(ox + start[0] * mm(CELL), oy + start[1] * mm(CELL));
    let key = firstKey;
    for (let i = 0; i < cells.length * 4; i++) {
      const nxt = next.get(key);
      if (!nxt) break;
      ctx.lineTo(ox + nxt[0] * mm(CELL), oy + nxt[1] * mm(CELL));
      const nxtKey = nxt[0] + "," + nxt[1];
      if (nxtKey === firstKey) break;
      key = nxtKey;
    }
    ctx.closePath();
  }

  function drawPiece(ctx, cells, type, label, ox, oy) {
    const style = STYLE[type];
    contour(ctx, cells, ox, oy);
    ctx.fillStyle = style.fill;
    ctx.fill();
    ctx.save();
    contour(ctx, cells, ox, oy);
    ctx.clip();
    ctx.strokeStyle = "rgba(0,0,0,0.2)";
    ctx.lineWidth = 1;
    cells.forEach((cell) => {
      ctx.strokeRect(ox + cell[1] * mm(CELL) + 0.5, oy + cell[0] * mm(CELL) + 0.5, mm(CELL) - 1, mm(CELL) - 1);
    });
    contour(ctx, cells, ox, oy);
    ctx.strokeStyle = "#161616";
    ctx.lineWidth = mm(0.8);
    ctx.lineJoin = "miter";
    ctx.miterLimit = 2;
    ctx.stroke();
    ctx.restore();

    let sx = 0;
    let sy = 0;
    cells.forEach((cell) => {
      sx += cell[1] + 0.5;
      sy += cell[0] + 0.5;
    });
    const ax = sx / cells.length;
    const ay = sy / cells.length;
    let best = cells[0];
    let bestD = Infinity;
    cells.forEach((cell) => {
      const dx = cell[1] + 0.5 - ax;
      const dy = cell[0] + 0.5 - ay;
      const dist = dx * dx + dy * dy;
      if (dist < bestD) {
        bestD = dist;
        best = cell;
      }
    });
    const tx = ox + (best[1] + 0.5) * mm(CELL);
    const ty = oy + (best[0] + 0.5) * mm(CELL);
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox + best[1] * mm(CELL), oy + best[0] * mm(CELL), mm(CELL), mm(CELL));
    ctx.clip();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = style.ink;
    ctx.font = "700 " + mm(5.6) + "px " + FONT;
    ctx.fillText(type, tx, ty - mm(2.3));
    ctx.font = "600 " + mm(2.7) + "px " + FONT;
    ctx.fillText(label, tx, ty + mm(3));
    ctx.restore();
  }

  function newCanvas() {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(mm(PAGE_W));
    canvas.height = Math.round(mm(PAGE_H));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#1d1a16";
    ctx.textBaseline = "top";
    return { canvas: canvas, ctx: ctx };
  }

  function footer(ctx, pageNo, pageCount) {
    ctx.fillStyle = "#8a8175";
    ctx.font = "500 " + mm(3.2) + "px " + FONT;
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText(pageNo + " / " + pageCount, mm(198), mm(292));
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  function drawCover(ctx, model, pageNo, pageCount) {
    ctx.fillStyle = "#1d1a16";
    ctx.font = "700 " + mm(8) + "px " + FONT;
    ctx.fillText("俄罗斯方块字母裁剪件", mm(14), mm(14));
    ctx.font = "700 " + mm(14) + "px " + FONT;
    ctx.fillStyle = "#0f8f9c";
    ctx.fillText(model.text, mm(14), mm(28));
    ctx.fillStyle = "#1d1a16";
    ctx.font = "500 " + mm(4) + "px " + FONT;
    ctx.fillText("共 " + model.chars.length + " 个字符，" + model.pieces + " 块。每格边长 16mm。", mm(14), mm(48));

    const barX = mm(14);
    const barY = mm(64);
    ctx.fillStyle = "#161616";
    ctx.fillRect(barX, barY, mm(160), mm(8));
    ctx.strokeStyle = "#161616";
    ctx.lineWidth = mm(0.4);
    for (let i = 0; i <= 10; i++) {
      const x = barX + mm(16 * i);
      ctx.beginPath();
      ctx.moveTo(x, barY - mm(2));
      ctx.lineTo(x, barY + mm(10));
      ctx.stroke();
    }
    ctx.font = "600 " + mm(3.6) + "px " + FONT;
    ctx.fillText("这根黑条应接近 16 厘米。差很多时，把打印缩放改成「实际大小」或 100%。", mm(14), mm(80));

    const steps = [
      "1  彩色打印，纸张 A4。不要选「适合页面」，否则格子对不齐。",
      "2  建议 160 克以上的卡纸，剪的时候不容易皱。",
      "3  沿每块外圈黑线剪开。里面的浅线只是四小格，不要剪散。",
      "4  有字的一面朝上，不要翻面。翻面后 J 和 L、S 和 Z 会互换。",
      "5  编号 2-3 表示第 2 个字符的第 3 块，与后面的拼装图一致。",
    ];
    ctx.font = "500 " + mm(4.2) + "px " + FONT;
    steps.forEach((line, i) => {
      ctx.fillText(line, mm(14), mm(96 + i * 9));
    });

    ctx.font = "700 " + mm(4.2) + "px " + FONT;
    ctx.fillText("颜色对照", mm(14), mm(150));
    const order = ["I", "O", "T", "J", "L", "S", "Z"];
    order.forEach((type, i) => {
      const x = mm(14 + (i % 4) * 46);
      const y = mm(160 + Math.floor(i / 4) * 16);
      ctx.fillStyle = STYLE[type].fill;
      ctx.fillRect(x, y, mm(10), mm(10));
      ctx.strokeStyle = "#161616";
      ctx.lineWidth = mm(0.35);
      ctx.strokeRect(x, y, mm(10), mm(10));
      ctx.fillStyle = "#1d1a16";
      ctx.font = "600 " + mm(3.8) + "px " + FONT;
      const mark = model.used[type] ? "" : "（这次没有）";
      ctx.fillText(NAMES[type] + mark, x + mm(13), y + mm(2.2));
    });

    ctx.fillStyle = "#6d6458";
    ctx.font = "500 " + mm(3.5) + "px " + FONT;
    ctx.fillText("Print on A4 at Actual size / 100%. The black bar is 16 cm.", mm(14), mm(202));
    footer(ctx, pageNo, pageCount);
  }

  function drawAssembly(ctx, job, pageNo, pageCount) {
    ctx.fillStyle = "#1d1a16";
    ctx.font = "700 " + mm(6) + "px " + FONT;
    ctx.fillText("拼装   第 " + job.n + " 个字   " + job.ch, mm(14), mm(12));
    ctx.font = "500 " + mm(3.6) + "px " + FONT;
    ctx.fillStyle = "#6d6458";
    ctx.fillText("按编号把零件拼成这个图形。格子与零件相同，都是 16mm。", mm(14), mm(21));
    const letterW = job.cols * CELL;
    const originX = mm((PAGE_W - letterW) / 2);
    const originY = mm(32);
    job.pieces.forEach((piece) => {
      drawPiece(ctx, piece.cellsAbs, piece.t, piece.label, originX, originY);
    });
    footer(ctx, pageNo, pageCount);
  }

  function drawCut(ctx, page, pageNo, pageCount) {
    ctx.fillStyle = "#1d1a16";
    ctx.font = "700 " + mm(6) + "px " + FONT;
    ctx.fillText("零件", mm(12), mm(12));
    page.items.forEach((item) => {
      if (item.kind === "head") {
        ctx.fillStyle = "#1d1a16";
        ctx.font = "700 " + mm(4) + "px " + FONT;
        ctx.fillText(item.text, mm(12), mm(item.y));
      } else {
        const piece = item.piece;
        drawPiece(ctx, piece.cells, piece.t, piece.label, mm(item.x), mm(item.y));
      }
    });
    footer(ctx, pageNo, pageCount);
  }

  function renderPages(current) {
    const cuts = packCuts(current.chars);
    const total = 1 + current.chars.length + cuts.length;
    const canvases = [];
    let pageNo = 1;
    const cover = newCanvas();
    drawCover(cover.ctx, current, pageNo, total);
    canvases.push(cover.canvas);
    pageNo += 1;
    current.chars.forEach((job) => {
      const sheet = newCanvas();
      drawAssembly(sheet.ctx, job, pageNo, total);
      canvases.push(sheet.canvas);
      pageNo += 1;
    });
    cuts.forEach((page) => {
      const sheet = newCanvas();
      drawCut(sheet.ctx, page, pageNo, total);
      canvases.push(sheet.canvas);
      pageNo += 1;
    });
    return canvases;
  }

  function drawMini(current) {
    stageEl.hidden = current.chars.length === 0;
    stageEl.innerHTML = "";
    current.chars.forEach((job) => {
      const wrap = document.createElement("div");
      wrap.className = "glyph";
      const name = document.createElement("div");
      name.className = "name";
      name.textContent = job.n + "  " + job.ch + "  ·  " + job.pieces.length + " 块";
      const grid = document.createElement("div");
      grid.className = "grid";
      grid.style.gridTemplateColumns = "repeat(" + job.cols + ", 14px)";
      const colors = new Map();
      job.pieces.forEach((piece) => {
        piece.cellsAbs.forEach((cell) => colors.set(cell[0] + "," + cell[1], STYLE[piece.t].fill));
      });
      for (let r = 0; r < job.rows; r++) {
        for (let c = 0; c < job.cols; c++) {
          const cell = document.createElement("i");
          cell.style.background = colors.get(r + "," + c) || "#fffaf3";
          grid.appendChild(cell);
        }
      }
      wrap.appendChild(name);
      wrap.appendChild(grid);
      stageEl.appendChild(wrap);
    });
  }

  function describe(current) {
    if (!current.chars.length) {
      const extra = current.skipped.length ? "这些字符还不能拼：" + current.skipped.join(" ") : "先输入 A–Z 或 0–9。";
      return { message: extra, warn: current.skipped.length > 0, ok: false };
    }
    let message = "将生成 " + current.chars.length + " 个字符、" + current.pieces + " 块。";
    if (current.skipped.length) message += " 已跳过：" + current.skipped.join(" ");
    return { message: message, warn: current.skipped.length > 0, ok: true };
  }

  function refresh() {
    model = buildModel(textInput.value);
    const info = describe(model);
    setStatus(info.message, info.warn);
    drawMini(model);
    const key = model.text + "|" + model.skipped.join("");
    if (key !== renderedKey) {
      pages = [];
      renderedKey = "";
      downloadBtn.disabled = true;
      sheetsEl.innerHTML = "";
    }
    previewBtn.disabled = !info.ok;
  }

  function showPages() {
    sheetsEl.innerHTML = "";
    pages.forEach((canvas) => sheetsEl.appendChild(canvas));
    if (pages[0]) pages[0].scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function ensurePages() {
    const key = model.text + "|" + model.skipped.join("");
    if (renderedKey === key && pages.length) return pages;
    setStatus("正在排版打印页…");
    await new Promise((resolve) => setTimeout(resolve, 30));
    pages = renderPages(model);
    renderedKey = key;
    downloadBtn.disabled = false;
    const cuts = pages.length - 1 - model.chars.length;
    setStatus("已生成 " + pages.length + " 页：说明 1 页，拼装 " + model.chars.length + " 页，零件 " + cuts + " 页。");
    return pages;
  }

  function crc32(bytes) {
    if (!crc32.table) {
      const table = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
      }
      crc32.table = table;
    }
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = crc32.table[(c ^ bytes[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function concat(parts) {
    const size = parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Uint8Array(size);
    let offset = 0;
    parts.forEach((part) => {
      out.set(part, offset);
      offset += part.length;
    });
    return out;
  }

  function u16(n) { return Uint8Array.of(n & 255, (n >>> 8) & 255); }
  function u32(n) { return Uint8Array.of(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255); }

  function buildZip(files) {
    const now = new Date();
    const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const locals = [];
    const centrals = [];
    let offset = 0;
    files.forEach((file) => {
      const name = new TextEncoder().encode(file.name);
      const crc = crc32(file.data);
      const local = concat([
        u32(0x04034b50), u16(20), u16(0), u16(0), u16(time), u16(date),
        u32(crc), u32(file.data.length), u32(file.data.length), u16(name.length), u16(0),
        name, file.data,
      ]);
      locals.push(local);
      centrals.push(concat([
        u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(time), u16(date),
        u32(crc), u32(file.data.length), u32(file.data.length), u16(name.length), u16(0),
        u16(0), u16(0), u16(0), u32(0), u32(offset), name,
      ]));
      offset += local.length;
    });
    const central = concat(centrals);
    const eocd = concat([
      u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
      u32(central.length), u32(offset), u16(0),
    ]);
    return concat(locals.concat([central, eocd]));
  }

  function xmlEscape(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function drawingXml(id, name, cx, cy) {
    return (
      '<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">' +
      '<wp:extent cx="' + cx + '" cy="' + cy + '"/>' +
      '<wp:effectExtent l="0" t="0" r="0" b="0"/>' +
      '<wp:docPr id="' + id + '" name="' + xmlEscape(name) + '"/>' +
      '<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>' +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic><pic:nvPicPr><pic:cNvPr id="' + id + '" name="' + xmlEscape(name) + '"/>' +
      '<pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId' + id + '"/>' +
      '<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm>' +
      '<a:off x="0" y="0"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm>' +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>' +
      '</a:graphicData></a:graphic></wp:inline></w:drawing>'
    );
  }

  function canvasPng(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(async (blob) => {
        if (!blob) {
          reject(new Error("png"));
          return;
        }
        resolve(new Uint8Array(await blob.arrayBuffer()));
      }, "image/png");
    });
  }

  async function makeDocx(canvases) {
    const cx = 11906 * 635;
    const cy = (16838 - 48) * 635;
    const pngs = [];
    for (let i = 0; i < canvases.length; i++) pngs.push(await canvasPng(canvases[i]));
    const encoder = new TextEncoder();
    let body = "";
    const rels = [];
    pngs.forEach((_, i) => {
      const id = i + 1;
      const breakBefore = i === 0 ? "" : "<w:pageBreakBefore/>";
      body += '<w:p><w:pPr>' + breakBefore +
        '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>' +
        '<w:rPr><w:sz w:val="2"/></w:rPr></w:pPr><w:r>' +
        drawingXml(id, "page" + id + ".png", cx, cy) +
        '</w:r></w:p>';
      rels.push('<Relationship Id="rId' + id + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page' + id + '.png"/>');
    });
    const documentXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
      'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
      'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<w:body>' + body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/>' +
      '<w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/>' +
      '</w:sectPr></w:body></w:document>';
    const files = [
      {
        name: "[Content_Types].xml",
        data: encoder.encode(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="png" ContentType="image/png"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
          '</Types>'
        ),
      },
      {
        name: "_rels/.rels",
        data: encoder.encode(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
          '</Relationships>'
        ),
      },
      { name: "word/document.xml", data: encoder.encode(documentXml) },
      {
        name: "word/_rels/document.xml.rels",
        data: encoder.encode(
          '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          rels.join("") + '</Relationships>'
        ),
      },
    ];
    pngs.forEach((png, i) => files.push({ name: "word/media/page" + (i + 1) + ".png", data: png }));
    return buildZip(files);
  }

  previewBtn.addEventListener("click", async () => {
    if (!model || !model.chars.length) return;
    previewBtn.disabled = true;
    try {
      await ensurePages();
      showPages();
    } catch (error) {
      setStatus("生成失败，请换一个浏览器再试。", true);
    }
    previewBtn.disabled = false;
  });

  downloadBtn.addEventListener("click", async () => {
    if (!model || !model.chars.length) return;
    downloadBtn.disabled = true;
    try {
      await ensurePages();
      showPages();
      const bytes = await makeDocx(pages);
      const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = model.text + "-tetris.docx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setStatus("已下载 " + model.text + "-tetris.docx。用 Word 或 WPS 打开，按实际大小打印。");
    } catch (error) {
      setStatus("Word 没有生成成功，请换一个浏览器再试。", true);
    }
    downloadBtn.disabled = false;
  });

  document.querySelectorAll("[data-sample]").forEach((button) => {
    button.addEventListener("click", () => {
      textInput.value = button.getAttribute("data-sample");
      refresh();
    });
  });

  textInput.addEventListener("input", refresh);
  textInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") previewBtn.click();
  });

  refresh();
})();
