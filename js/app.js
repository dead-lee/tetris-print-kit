/* 双击 index.html 即可用。按数量排出标准四连块，画成 A4，再装进 Word。 */
(function () {
  const CELL = 28;
  const PX = 6;
  const PAGE_W = 210;
  const PAGE_H = 297;
  const MAX_EACH = 40;
  const LAYOUT = {
    left: 12,
    right: 198,
    top: 22,
    bottom: 286,
    gap: 12,
    head: 8,
  };
  /* A4 是 11906×16838 twip，1 twip = 635 EMU。
     图片比页高少 48 twip，段落标记才放得下，于是一图一页。
     第一页之后用 pageBreakBefore。
     行高不要写成 exact 1，也不要「整页表格再跟一个分页符」，否则会叠成一页或变成两倍页数。 */
  const A4_W_TWIP = 11906;
  const A4_H_TWIP = 16838;
  const TWIP_TO_EMU = 635;
  const IMAGE_SHORT_TWIP = 48;
  const ORDER = ["I", "O", "T", "J", "L", "S", "Z"];
  const SHAPES = {
    I: [[0, 0], [0, 1], [0, 2], [0, 3]],
    O: [[0, 0], [0, 1], [1, 0], [1, 1]],
    T: [[0, 0], [0, 1], [0, 2], [1, 1]],
    J: [[0, 0], [1, 0], [1, 1], [1, 2]],
    L: [[0, 2], [1, 0], [1, 1], [1, 2]],
    S: [[0, 1], [0, 2], [1, 0], [1, 1]],
    Z: [[0, 0], [0, 1], [1, 1], [1, 2]],
  };
  const STYLE = {
    I: { fill: "#14C4D4", ink: "#06262B", pen: "#075860", name: "直线" },
    O: { fill: "#F0C400", ink: "#2A2200", pen: "#6A5600", name: "方块" },
    T: { fill: "#B44BD4", ink: "#FFFFFF", pen: "#6A2288", name: "T 形" },
    J: { fill: "#2C62F0", ink: "#FFFFFF", pen: "#1A3A9A", name: "J 形" },
    L: { fill: "#F08A12", ink: "#2A1600", pen: "#8A4A08", name: "L 形" },
    S: { fill: "#1EAE52", ink: "#FFFFFF", pen: "#0E6A32", name: "S 形" },
    Z: { fill: "#E23A32", ink: "#FFFFFF", pen: "#8E1C18", name: "Z 形" },
  };
  const FONT = '"PingFang SC","Hiragino Sans GB","Heiti SC","Microsoft YaHei","Noto Sans SC",sans-serif';

  const qtyRoot = document.getElementById("qty");
  const previewBtn = document.getElementById("preview");
  const downloadBtn = document.getElementById("download");
  const statusEl = document.getElementById("status");
  const sheetsEl = document.getElementById("sheets");
  const inputs = {};

  let model = null;
  let pages = [];
  let renderedKey = "";

  function mm(v) { return v * PX; }

  function setStatus(message, warn) {
    statusEl.textContent = message;
    statusEl.className = warn ? "status warn" : "status";
  }

  function shapeBox(cells) {
    const rows = Math.max.apply(null, cells.map((cell) => cell[0])) + 1;
    const cols = Math.max.apply(null, cells.map((cell) => cell[1])) + 1;
    return { cells: cells, rows: rows, cols: cols };
  }

  function buildCatalog() {
    ORDER.forEach((type) => {
      const card = document.createElement("label");
      card.className = "piece";
      const shape = document.createElement("div");
      shape.className = "shape";
      const box = shapeBox(SHAPES[type]);
      shape.style.gridTemplateColumns = "repeat(" + box.cols + ", 12px)";
      shape.style.gridTemplateRows = "repeat(" + box.rows + ", 12px)";
      const filled = new Set(box.cells.map((cell) => cell[0] + "," + cell[1]));
      for (let r = 0; r < box.rows; r++) {
        for (let c = 0; c < box.cols; c++) {
          const dot = document.createElement("i");
          const on = filled.has(r + "," + c);
          dot.dataset.on = on ? "1" : "0";
          if (on) {
            dot.style.setProperty("--c", STYLE[type].fill);
            dot.style.background = STYLE[type].fill;
          }
          shape.appendChild(dot);
        }
      }
      const meta = document.createElement("div");
      meta.className = "meta";
      const title = document.createElement("strong");
      title.textContent = type;
      const input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.max = String(MAX_EACH);
      input.step = "1";
      input.value = "1";
      input.setAttribute("aria-label", type + " 的数量");
      input.addEventListener("input", refresh);
      inputs[type] = input;
      meta.appendChild(title);
      meta.appendChild(input);
      card.appendChild(shape);
      card.appendChild(meta);
      qtyRoot.appendChild(card);
    });
  }

  function inkMode() {
    const picked = document.querySelector('input[name="ink"]:checked');
    return picked && picked.value === "solid" ? "solid" : "line";
  }

  function paintCatalog() {
    qtyRoot.classList.toggle("line", inkMode() === "line");
  }

  function counts() {
    const result = {};
    ORDER.forEach((type) => {
      const raw = Number(inputs[type].value);
      const value = Number.isFinite(raw) ? Math.floor(raw) : 0;
      result[type] = Math.max(0, Math.min(MAX_EACH, value));
    });
    return result;
  }

  function buildModel() {
    const chosen = counts();
    const groups = [];
    let total = 0;
    ORDER.forEach((type) => {
      const n = chosen[type];
      if (!n) return;
      const box = shapeBox(SHAPES[type]);
      const pieces = [];
      for (let i = 1; i <= n; i++) {
        pieces.push({
          t: type,
          cells: box.cells,
          rows: box.rows,
          cols: box.cols,
          index: i,
        });
      }
      groups.push({ type: type, name: STYLE[type].name, count: n, pieces: pieces });
      total += n;
    });
    return { groups: groups, counts: chosen, total: total, mode: inkMode() };
  }

  function groupTitle(group, continued) {
    const tail = continued ? "（续）" : "  ·  " + group.count + " 块";
    return group.type + "  " + group.name + tail;
  }

  function packCuts(groups) {
    const pages = [];
    let page = { items: [], y: LAYOUT.top };

    function flush() {
      if (page.items.length) pages.push(page);
      page = { items: [], y: LAYOUT.top };
    }

    function placeHead(group, continued) {
      page.items.push({ kind: "head", text: groupTitle(group, continued), y: page.y });
      page.y += LAYOUT.head;
    }

    groups.forEach((group) => {
      const firstH = group.pieces[0].rows * CELL;
      if (page.items.length && page.y + LAYOUT.head + firstH > LAYOUT.bottom) flush();
      placeHead(group, false);
      let x = LAYOUT.left;
      let rowH = 0;
      group.pieces.forEach((piece) => {
        const w = piece.cols * CELL;
        const h = piece.rows * CELL;
        if (x > LAYOUT.left && x + w > LAYOUT.right) {
          page.y += rowH + LAYOUT.gap;
          x = LAYOUT.left;
          rowH = 0;
        }
        if (page.y + h > LAYOUT.bottom) {
          flush();
          placeHead(group, true);
          x = LAYOUT.left;
          rowH = 0;
        }
        page.items.push({ kind: "piece", piece: piece, x: x, y: page.y });
        x += w + LAYOUT.gap;
        rowH = Math.max(rowH, h);
      });
      page.y += rowH + LAYOUT.gap + 3;
    });
    if (page.items.length) pages.push(page);
    return pages;
  }

  function contour(ctx, cells, ox, oy) {
    const set = new Set(cells.map((cell) => cell[0] + "," + cell[1]));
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

  function drawPiece(ctx, piece, ox, oy, mode) {
    const style = STYLE[piece.t];
    const cells = piece.cells;
    const lineMode = mode === "line";
    contour(ctx, cells, ox, oy);
    if (!lineMode) {
      ctx.fillStyle = style.fill;
      ctx.fill();
    }
    ctx.save();
    contour(ctx, cells, ox, oy);
    ctx.clip();
    ctx.strokeStyle = lineMode ? style.fill : "rgba(0,0,0,0.22)";
    ctx.lineWidth = lineMode ? mm(0.9) : 1;
    ctx.lineJoin = "miter";
    cells.forEach((cell) => {
      ctx.strokeRect(ox + cell[1] * mm(CELL), oy + cell[0] * mm(CELL), mm(CELL), mm(CELL));
    });
    contour(ctx, cells, ox, oy);
    ctx.strokeStyle = "#161616";
    ctx.lineWidth = mm(1.1);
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
    ctx.fillStyle = lineMode ? style.pen : style.ink;
    ctx.font = "700 " + mm(7) + "px " + FONT;
    ctx.fillText(piece.t, tx, ty - mm(3.2));
    ctx.font = "600 " + mm(3.6) + "px " + FONT;
    ctx.fillText(String(piece.index), tx, ty + mm(4));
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

  function drawCover(ctx, current, pageNo, pageCount) {
    ctx.fillStyle = "#1d1a16";
    ctx.font = "700 " + mm(8) + "px " + FONT;
    ctx.fillText("俄罗斯方块裁剪件", mm(14), mm(14));
    ctx.font = "500 " + mm(4.2) + "px " + FONT;
    const modeName = current.mode === "line" ? "彩色线条" : "整块填色";
    ctx.fillText("共 " + current.total + " 块。每格边长 " + CELL + "mm。画法：" + modeName + "。剪开后自己摆。", mm(14), mm(28));

    current.groups.forEach((group, index) => {
      const x = mm(14 + (index % 4) * 46);
      const y = mm(42 + Math.floor(index / 4) * 12);
      ctx.lineWidth = mm(0.8);
      ctx.strokeStyle = STYLE[group.type].fill;
      if (current.mode === "line") {
        ctx.strokeRect(x + mm(0.4), y + mm(0.4), mm(8) - mm(0.8), mm(8) - mm(0.8));
      } else {
        ctx.fillStyle = STYLE[group.type].fill;
        ctx.fillRect(x, y, mm(8), mm(8));
        ctx.strokeStyle = "#161616";
        ctx.lineWidth = mm(0.3);
        ctx.strokeRect(x, y, mm(8), mm(8));
      }
      ctx.fillStyle = "#1d1a16";
      ctx.font = "600 " + mm(4) + "px " + FONT;
      ctx.fillText(group.type + "  ×  " + group.count, x + mm(11), y + mm(1.4));
    });

    const barCells = 5;
    const barMm = CELL * barCells;
    const barY = mm(78);
    ctx.fillStyle = "#161616";
    ctx.fillRect(mm(14), barY, mm(barMm), mm(8));
    ctx.strokeStyle = "#161616";
    ctx.lineWidth = mm(0.4);
    for (let i = 0; i <= barCells; i++) {
      const x = mm(14 + CELL * i);
      ctx.beginPath();
      ctx.moveTo(x, barY - mm(2));
      ctx.lineTo(x, barY + mm(10));
      ctx.stroke();
    }
    ctx.font = "600 " + mm(3.6) + "px " + FONT;
    ctx.fillText("这根黑条应接近 " + (barMm / 10) + " 厘米，等于 " + barCells + " 格。差很多时，把打印缩放改成「实际大小」或 100%。", mm(14), mm(94));

    const innerLine = current.mode === "line" ? "里面的彩线只是四小格，不要剪散。" : "里面的浅线只是四小格，不要剪散。";
    const steps = [
      "1  彩色打印，纸张 A4。不要选「适合页面」，否则格子对不齐。",
      "2  建议 160 克以上的卡纸，剪的时候不容易皱。",
      "3  沿每块外圈黑线剪开。" + innerLine,
      "4  有字的一面朝上，不要翻面。翻面后 J 和 L、S 和 Z 会互换。",
      "5  方块上的数字只用来清点数量，不代表拼法。",
    ];
    ctx.font = "500 " + mm(4.2) + "px " + FONT;
    steps.forEach((line, i) => ctx.fillText(line, mm(14), mm(112 + i * 9)));
    ctx.fillStyle = "#6d6458";
    ctx.font = "500 " + mm(3.5) + "px " + FONT;
    ctx.fillText("Print on A4 at Actual size / 100%. The black bar is about " + (CELL * 5 / 10) + " cm.", mm(14), mm(166));
    footer(ctx, pageNo, pageCount);
  }

  function drawCut(ctx, page, pageNo, pageCount, modelMode) {
    ctx.fillStyle = "#1d1a16";
    ctx.font = "700 " + mm(6) + "px " + FONT;
    ctx.fillText("零件", mm(12), mm(12));
    page.items.forEach((item) => {
      if (item.kind === "head") {
        ctx.fillStyle = "#1d1a16";
        ctx.font = "700 " + mm(4) + "px " + FONT;
        ctx.fillText(item.text, mm(12), mm(item.y));
      } else {
        drawPiece(ctx, item.piece, mm(item.x), mm(item.y), modelMode);
      }
    });
    footer(ctx, pageNo, pageCount);
  }

  function renderPages(current) {
    const cuts = packCuts(current.groups);
    const total = 1 + cuts.length;
    const canvases = [];
    const cover = newCanvas();
    drawCover(cover.ctx, current, 1, total);
    canvases.push(cover.canvas);
    cuts.forEach((page, index) => {
      const sheet = newCanvas();
      drawCut(sheet.ctx, page, index + 2, total, current.mode);
      canvases.push(sheet.canvas);
    });
    return canvases;
  }

  function keyOf(current) {
    return current.mode + ORDER.map((type) => type + current.counts[type]).join("");
  }

  function fileName(current) {
    const part = current.groups.map((group) => group.type + group.count).join("-");
    const modeName = current.mode === "line" ? "线条" : "填色";
    return (part || "tetris") + "-" + modeName + ".docx";
  }

  function refresh() {
    model = buildModel();
    paintCatalog();
    if (!model.total) {
      setStatus("至少填一种方块的数量。每种最多 " + MAX_EACH + " 块。", true);
      previewBtn.disabled = true;
    } else {
      const summary = model.groups.map((group) => group.type + "×" + group.count).join("  ");
      setStatus("将生成 " + model.total + " 块：" + summary + "。");
      previewBtn.disabled = false;
    }
    if (keyOf(model) !== renderedKey) {
      pages = [];
      renderedKey = "";
      downloadBtn.disabled = true;
      sheetsEl.innerHTML = "";
    }
  }

  function showPages() {
    sheetsEl.innerHTML = "";
    pages.forEach((canvas) => sheetsEl.appendChild(canvas));
    if (pages[0]) pages[0].scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function ensurePages() {
    const key = keyOf(model);
    if (renderedKey === key && pages.length) return pages;
    setStatus("正在排版打印页…");
    await new Promise((resolve) => setTimeout(resolve, 30));
    pages = renderPages(model);
    renderedKey = key;
    downloadBtn.disabled = false;
    setStatus("已生成 " + pages.length + " 页：说明 1 页，零件 " + (pages.length - 1) + " 页。");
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
    const cx = A4_W_TWIP * TWIP_TO_EMU;
    const cy = (A4_H_TWIP - IMAGE_SHORT_TWIP) * TWIP_TO_EMU;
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
      '<w:sectPr><w:pgSz w:w="' + A4_W_TWIP + '" w:h="' + A4_H_TWIP + '"/>' +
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
    if (!model || !model.total) return;
    previewBtn.disabled = true;
    try {
      await ensurePages();
      showPages();
    } catch (error) {
      setStatus("生成失败，请换一个浏览器再试。", true);
    }
    previewBtn.disabled = !model.total;
  });

  downloadBtn.addEventListener("click", async () => {
    if (!model || !model.total) return;
    downloadBtn.disabled = true;
    try {
      await ensurePages();
      showPages();
      const bytes = await makeDocx(pages);
      const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const name = fileName(model);
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setStatus("已下载 " + name + "。用 Word 或 WPS 打开，按实际大小打印。");
    } catch (error) {
      setStatus("Word 没有生成成功，请换一个浏览器再试。", true);
    }
    downloadBtn.disabled = false;
  });

  document.querySelectorAll('input[name="ink"]').forEach((input) => {
    input.addEventListener("change", refresh);
  });

  document.querySelectorAll("[data-fill]").forEach((button) => {
    button.addEventListener("click", () => {
      const value = button.getAttribute("data-fill");
      ORDER.forEach((type) => { inputs[type].value = value; });
      refresh();
    });
  });

  buildCatalog();
  refresh();
})();
