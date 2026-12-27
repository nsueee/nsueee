interface AssignmentState {
  headerDept: string;
  semester: string;
  assignmentNo: string;
  assignmentTopic: string;
  submissionDate: string;
  courseCode: string;
  courseTitle: string;
  section: string;
  studentName: string;
  studentId: string;
  studentDept: string;
  facultyName: string;
  facultyInitial: string;
  facultyDept: string;
}

const STORAGE_KEY = 'nsueee-assignment-cover-v1';

const REQUIRED_FIELDS: Array<{ key: keyof AssignmentState; label: string }> = [
  { key: 'headerDept', label: 'Department name' },
  { key: 'semester', label: 'Semester & year' },
  { key: 'assignmentNo', label: 'Assignment no.' },
  { key: 'assignmentTopic', label: 'Assignment topic' },
  { key: 'submissionDate', label: 'Date of submission' },
  { key: 'courseCode', label: 'Course code' },
  { key: 'courseTitle', label: 'Course title' },
  { key: 'section', label: 'Section' },
  { key: 'studentName', label: 'Student name' },
  { key: 'studentId', label: 'Student ID' },
  { key: 'studentDept', label: 'Student department' },
  { key: 'facultyName', label: 'Faculty name' },
  { key: 'facultyInitial', label: 'Faculty initial' },
  { key: 'facultyDept', label: 'Faculty department' }
];

function defaultState(): AssignmentState {
  return {
    headerDept: 'Electrical & Computer Engineering',
    semester: '',
    assignmentNo: '',
    assignmentTopic: '',
    submissionDate: '',
    courseCode: '',
    courseTitle: '',
    section: '',
    studentName: '',
    studentId: '',
    studentDept: '',
    facultyName: '',
    facultyInitial: '',
    facultyDept: ''
  };
}

function loadState(): AssignmentState {
  const base = defaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<AssignmentState>;
    const out = { ...base };
    for (const f of REQUIRED_FIELDS) {
      if (typeof parsed[f.key] === 'string') {
        out[f.key] = parsed[f.key]!;
      }
    }
    return out;
  } catch {
    return base;
  }
}

function saveState(state: AssignmentState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

function formatDate(iso: string): string {
  if (!iso) return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return iso;
  const dt = new Date(year, month, day);
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });
}

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/* Minimal zero-dependency ZIP (STORE method) builder for .docx export */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(files: Array<{ name: string; data: Uint8Array }>): Blob {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const data = file.data;
    const crc = crc32(data);

    const lh = new ArrayBuffer(30);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localParts.push(new Uint8Array(lh), nameBytes, data);

    const ch = new ArrayBuffer(46);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralParts.push(new Uint8Array(ch), nameBytes);

    offset += 30 + nameBytes.length + data.length;
  }

  let cdSize = 0;
  for (const p of centralParts) cdSize += p.length;

  const end = new ArrayBuffer(22);
  const ev = new DataView(end);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const all: Uint8Array[] = [...localParts, ...centralParts, new Uint8Array(end)];
  const total = all.reduce((sum, a) => sum + a.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of all) {
    out.set(part, pos);
    pos += part.length;
  }
  return new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  });
}

async function generateDocx(state: AssignmentState): Promise<Blob> {
  const enc = new TextEncoder();
  const dateLabel = formatDate(state.submissionDate);

  const logoResp = await fetch('/brand/nsu-logo.png');
  if (!logoResp.ok) throw new Error('Could not load NSU logo');
  const logoBytes = new Uint8Array(await logoResp.arrayBuffer());

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/nsu-logo.png"/>
</Relationships>`;

  const tableRow = (label: string, val: string) => `
    <w:tr>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="2850" w:type="dxa"/>
          <w:shd w:val="clear" w:color="auto" w:fill="F4F6FB"/>
          <w:tcMar><w:top w:w="160" w:type="dxa"/><w:left w:w="240" w:type="dxa"/><w:bottom w:w="160" w:type="dxa"/><w:right w:w="200" w:type="dxa"/></w:tcMar>
        </w:tcPr>
        <w:p><w:r><w:rPr><w:rFonts w:ascii="Inter" w:hAnsi="Inter"/><w:color w:val="4D5263"/><w:sz w:val="24"/></w:rPr><w:t>${xmlEscape(label)}</w:t></w:r></w:p>
      </w:tc>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="6650" w:type="dxa"/>
          <w:tcMar><w:top w:w="160" w:type="dxa"/><w:left w:w="240" w:type="dxa"/><w:bottom w:w="160" w:type="dxa"/><w:right w:w="200" w:type="dxa"/></w:tcMar>
        </w:tcPr>
        <w:p><w:r><w:rPr><w:rFonts w:ascii="Inter" w:hAnsi="Inter"/><w:b/><w:color w:val="171A35"/><w:sz w:val="24"/></w:rPr><w:t>${xmlEscape(val)}</w:t></w:r></w:p>
      </w:tc>
    </w:tr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
            xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    <w:p>
      <w:pPr><w:jc w:val="center"/><w:spacing w:after="160"/></w:pPr>
      <w:r>
        <w:drawing>
          <wp:inline distT="0" distB="0" distL="0" distR="0">
            <wp:extent cx="952500" cy="1152525"/>
            <wp:docPr id="1" name="NSU Logo"/>
            <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:pic>
                <pic:nvPicPr><pic:cNvPr id="0" name="nsu-logo.png"/><pic:cNvPicPr/></pic:nvPicPr>
                <pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
                <pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="952500" cy="1152525"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
              </pic:pic>
            </a:graphicData></a:graphic>
          </wp:inline>
        </w:drawing>
      </w:r>
    </w:p>

    <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="60"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:color w:val="201B4E"/><w:sz w:val="48"/></w:rPr><w:t>North South University</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="640"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Inter" w:hAnsi="Inter"/><w:color w:val="5B6070"/><w:sz w:val="24"/></w:rPr><w:t>Department of ${xmlEscape(state.headerDept)}</w:t></w:r>
    </w:p>

    <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="240"/></w:pPr>
      <w:r><w:rPr><w:color w:val="2A9FD8"/><w:b/><w:sz w:val="24"/></w:rPr><w:t>──────</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="140"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:b/><w:color w:val="201B4E"/><w:sz w:val="76"/></w:rPr><w:t>Assignment ${xmlEscape(state.assignmentNo)}</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="640"/></w:pPr>
      <w:r><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/><w:color w:val="5B6070"/><w:sz w:val="34"/></w:rPr><w:t>${xmlEscape(state.assignmentTopic)}</w:t></w:r>
    </w:p>

    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9500" w:type="dxa"/>
        <w:jc w:val="center"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="6" w:color="DFE2EC"/>
          <w:left w:val="single" w:sz="6" w:color="DFE2EC"/>
          <w:bottom w:val="single" w:sz="6" w:color="DFE2EC"/>
          <w:right w:val="single" w:sz="6" w:color="DFE2EC"/>
          <w:insideH w:val="single" w:sz="6" w:color="DFE2EC"/>
          <w:insideV w:val="single" w:sz="6" w:color="DFE2EC"/>
        </w:tblBorders>
      </w:tblPr>
      ${tableRow('Course code', state.courseCode)}
      ${tableRow('Course title', state.courseTitle)}
      ${tableRow('Section', state.section)}
      ${tableRow('Semester', state.semester)}
    </w:tbl>

    <w:p><w:pPr><w:spacing w:before="400" w:after="0"/></w:pPr></w:p>

    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9500" w:type="dxa"/>
        <w:jc w:val="center"/>
        <w:tblBorders>
          <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
          <w:insideH w:val="none"/><w:insideV w:val="none"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="4570" w:type="dxa"/>
            <w:tcBorders>
              <w:top w:val="single" w:sz="6" w:color="DFE2EC"/><w:left w:val="single" w:sz="6" w:color="DFE2EC"/>
              <w:bottom w:val="single" w:sz="6" w:color="DFE2EC"/><w:right w:val="single" w:sz="6" w:color="DFE2EC"/>
            </w:tcBorders>
            <w:tcMar><w:top w:w="220" w:type="dxa"/><w:left w:w="240" w:type="dxa"/><w:bottom w:w="220" w:type="dxa"/><w:right w:w="240" w:type="dxa"/></w:tcMar>
          </w:tcPr>
          <w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="6" w:color="DFE2EC"/></w:pBdr><w:spacing w:after="160"/></w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="201B4E"/><w:sz w:val="21"/></w:rPr><w:t>Submitted by</w:t></w:r></w:p>
          <w:p><w:pPr><w:spacing w:after="80"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="171A35"/><w:sz w:val="28"/></w:rPr><w:t>${xmlEscape(state.studentName)}</w:t></w:r></w:p>
          <w:p><w:pPr><w:spacing w:after="60"/></w:pPr><w:r><w:rPr><w:color w:val="5B6070"/><w:sz w:val="22"/></w:rPr><w:t>ID: ${xmlEscape(state.studentId)}</w:t></w:r></w:p>
          <w:p><w:r><w:rPr><w:color w:val="5B6070"/><w:sz w:val="22"/></w:rPr><w:t>Department of ${xmlEscape(state.studentDept)}</w:t></w:r></w:p>
        </w:tc>
        <w:tc><w:tcPr><w:tcW w:w="360" w:type="dxa"/></w:tcPr><w:p/></w:tc>
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="4570" w:type="dxa"/>
            <w:tcBorders>
              <w:top w:val="single" w:sz="6" w:color="DFE2EC"/><w:left w:val="single" w:sz="6" w:color="DFE2EC"/>
              <w:bottom w:val="single" w:sz="6" w:color="DFE2EC"/><w:right w:val="single" w:sz="6" w:color="DFE2EC"/>
            </w:tcBorders>
            <w:tcMar><w:top w:w="220" w:type="dxa"/><w:left w:w="240" w:type="dxa"/><w:bottom w:w="220" w:type="dxa"/><w:right w:w="240" w:type="dxa"/></w:tcMar>
          </w:tcPr>
          <w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="6" w:color="DFE2EC"/></w:pBdr><w:spacing w:after="160"/></w:pPr>
            <w:r><w:rPr><w:b/><w:color w:val="201B4E"/><w:sz w:val="21"/></w:rPr><w:t>Submitted to</w:t></w:r></w:p>
          <w:p><w:pPr><w:spacing w:after="80"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="171A35"/><w:sz w:val="28"/></w:rPr><w:t>${xmlEscape(state.facultyName)}</w:t></w:r></w:p>
          <w:p><w:pPr><w:spacing w:after="60"/></w:pPr><w:r><w:rPr><w:color w:val="5B6070"/><w:sz w:val="22"/></w:rPr><w:t>${xmlEscape(state.facultyInitial)}</w:t></w:r></w:p>
          <w:p><w:r><w:rPr><w:color w:val="5B6070"/><w:sz w:val="22"/></w:rPr><w:t>Department of ${xmlEscape(state.facultyDept)}</w:t></w:r></w:p>
        </w:tc>
      </w:tr>
    </w:tbl>

    <w:p><w:pPr><w:spacing w:before="1400" w:after="0"/><w:pBdr><w:top w:val="single" w:sz="6" w:space="12" w:color="DFE2EC"/></w:pBdr></w:pPr></w:p>
    <w:tbl>
      <w:tblPr><w:tblW w:w="9500" w:type="dxa"/><w:jc w:val="center"/>
        <w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>
      </w:tblPr>
      <w:tr>
        <w:tc><w:tcPr><w:tcW w:w="4750" w:type="dxa"/></w:tcPr>
          <w:p><w:r><w:rPr><w:color w:val="5B6070"/><w:sz w:val="24"/></w:rPr><w:t>Date of submission</w:t></w:r></w:p>
        </w:tc>
        <w:tc><w:tcPr><w:tcW w:w="4750" w:type="dxa"/></w:tcPr>
          <w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:b/><w:color w:val="171A35"/><w:sz w:val="26"/></w:rPr><w:t>${xmlEscape(dateLabel)}</w:t></w:r></w:p>
        </w:tc>
      </w:tr>
    </w:tbl>

    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="960" w:right="1200" w:bottom="960" w:left="1200"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  return buildZip([
    { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
    { name: '_rels/.rels', data: enc.encode(rootRels) },
    { name: 'word/_rels/document.xml.rels', data: enc.encode(docRels) },
    { name: 'word/document.xml', data: enc.encode(documentXml) },
    { name: 'word/media/nsu-logo.png', data: logoBytes }
  ]);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function initAssignmentMaker() {
  const paper = document.getElementById('amPaper');
  if (!paper) return;

  const state = loadState();
  const scaleBox = document.getElementById('amScaleBox');
  const scaler = document.getElementById('amScaler');
  const statusEl = document.getElementById('amStatus');
  const pdfBtn = document.getElementById('amDownloadPdf');
  const docxBtn = document.getElementById('amDownloadDocx') as HTMLButtonElement | null;
  const pngBtn = document.getElementById('amDownloadPng') as HTMLButtonElement | null;
  const clearBtn = document.getElementById('amClearBtn');
  const tabForm = document.getElementById('amTabForm');
  const tabPreview = document.getElementById('amTabPreview');
  const formPanel = document.getElementById('amFormPanel');
  const previewPanel = document.getElementById('amPreviewPanel');

  function setMode(mode: 'form' | 'preview') {
    const isForm = mode === 'form';
    if (formPanel) formPanel.hidden = !isForm;
    if (previewPanel) previewPanel.hidden = isForm;
    tabForm?.classList.toggle('is-active', isForm);
    tabForm?.setAttribute('aria-selected', String(isForm));
    tabPreview?.classList.toggle('is-active', !isForm);
    tabPreview?.setAttribute('aria-selected', String(!isForm));
    if (!isForm) {
      requestAnimationFrame(updateScale);
    }
  }

  const setText = (id: string, val: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  function setStatus(msg: string, isError = false) {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.classList.toggle('is-error', isError);
  }

  function updateScale() {
    if (!scaleBox || !scaler) return;
    const avail = scaleBox.clientWidth;
    if (avail <= 0) return;
    const scale = Math.min(1, avail / 794);
    scaler.style.transform = `scale(${scale})`;
    scaleBox.style.height = `${Math.round(1123 * scale)}px`;
  }

  function renderPreview() {
    setText(
      'pvHeaderDept',
      `Department of ${state.headerDept.trim() || '[Department]'}`
    );
    setText('pvTitle', `Assignment ${state.assignmentNo.trim() || '[No.]'}`);
    setText('pvTopic', state.assignmentTopic.trim() || '[Assignment topic]');
    setText('pvCourseCode', state.courseCode.trim() || '[Course code]');
    setText('pvCourseTitle', state.courseTitle.trim() || '[Course title]');
    setText('pvSection', state.section.trim() || '[Section]');
    setText('pvSemester', state.semester.trim() || '[Semester & year]');
    setText('pvStudentName', state.studentName.trim() || '[Your name]');
    setText('pvStudentId', `ID: ${state.studentId.trim() || '[Student ID]'}`);
    setText(
      'pvStudentDept',
      `Department of ${state.studentDept.trim() || '[Student department]'}`
    );
    setText('pvFacultyName', state.facultyName.trim() || '[Faculty name]');
    setText('pvFacultyInitial', state.facultyInitial.trim() || '[Faculty initial]');
    setText(
      'pvFacultyDept',
      `Department of ${state.facultyDept.trim() || '[Faculty department]'}`
    );
    setText('pvDate', formatDate(state.submissionDate) || '[DD Month YYYY]');
  }

  function confirmProceed(actionLabel: string): boolean {
    const missing: Array<{ key: keyof AssignmentState; label: string }> = [];
    for (const f of REQUIRED_FIELDS) {
      const input = document.querySelector(`[data-am-field="${f.key}"]`) as HTMLInputElement | null;
      const ok = state[f.key].trim().length > 0;
      input?.classList.toggle('is-invalid', !ok);
      if (!ok) missing.push(f);
    }
    if (missing.length > 0) {
      const list = missing.map((m) => m.label).join(', ');
      const ok = window.confirm(
        `These fields are not filled yet:\n${list}\n\nDo you want to ${actionLabel} without them?`
      );
      if (!ok) {
        if (window.innerWidth <= 960) setMode('form');
        const firstInput = document.querySelector(
          `[data-am-field="${missing[0].key}"]`
        ) as HTMLInputElement | null;
        firstInput?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        firstInput?.focus();
        setStatus('Cancelled — please fill in the highlighted fields.', true);
        return false;
      }
    }
    return true;
  }

  // Bind inputs
  for (const f of REQUIRED_FIELDS) {
    const input = document.querySelector(`[data-am-field="${f.key}"]`) as HTMLInputElement | null;
    if (!input) continue;
    input.value = state[f.key];
    input.addEventListener('input', () => {
      state[f.key] = input.value;
      input.classList.remove('is-invalid');
      saveState(state);
      renderPreview();
      if (statusEl?.classList.contains('is-error')) setStatus('');
    });
  }

  // Download PDF
  pdfBtn?.addEventListener('click', () => {
    if (!confirmProceed('print / save PDF')) return;
    if (window.innerWidth <= 960) setMode('preview');
    setStatus('Opening print dialog — select "Save as PDF" (scale 100%, margins None).');
    setTimeout(() => window.print(), 80);
  });

  // Download DOCX
  docxBtn?.addEventListener('click', async () => {
    if (!confirmProceed('download DOCX') || !docxBtn) return;
    docxBtn.disabled = true;
    setStatus('Generating DOCX...');
    try {
      const blob = await generateDocx(state);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = (state.courseCode || 'assignment').trim().replace(/[^a-zA-Z0-9_-]+/g, '-');
      a.download = `${slug}-assignment-${state.assignmentNo.trim() || 'cover'}.docx`;
      a.href = url;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('DOCX downloaded!');
    } catch {
      setStatus('Could not generate DOCX. Please try PDF or PNG.', true);
    } finally {
      docxBtn.disabled = false;
    }
  });

  // Download PNG
  pngBtn?.addEventListener('click', async () => {
    if (!confirmProceed('download PNG') || !pngBtn) return;
    pngBtn.disabled = true;
    setStatus('Generating PNG...');
    try {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      const scale = 2;
      const W = 794 * scale;
      const H = 1123 * scale;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      ctx.scale(scale, scale);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 794, 1123);

      const logoImg = document.getElementById('amLogoImg') as HTMLImageElement | null;
      if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
        ctx.drawImage(logoImg, (794 - 100) / 2, 64, 100, 121);
      }

      // Header
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#201B4E';
      ctx.font = '600 32px "Source Serif 4", Georgia, serif';
      ctx.fillText('North South University', 397, 199);

      ctx.fillStyle = '#5B6070';
      ctx.font = '400 16px "Inter", Arial, sans-serif';
      ctx.fillText(`Department of ${state.headerDept.trim()}`, 397, 243);

      // Blue rule + Title
      ctx.fillStyle = '#2A9FD8';
      ctx.fillRect((794 - 56) / 2, 318, 56, 3);

      ctx.fillStyle = '#201B4E';
      ctx.font = '600 54px "Source Serif 4", Georgia, serif';
      ctx.fillText(`Assignment ${state.assignmentNo.trim()}`, 397, 353);

      ctx.fillStyle = '#5B6070';
      ctx.font = '400 24px "Source Serif 4", Georgia, serif';
      const topicLines = wrapText(ctx, state.assignmentTopic.trim(), 634).slice(0, 2);
      let y = 425;
      for (const line of topicLines) {
        ctx.fillText(line, 397, y);
        y += 32;
      }

      // Details table
      const tx = 80;
      const tw = 634;
      const ty = Math.max(y + 44, 505);
      const rowH = 50;
      const rows = [
        ['Course code', state.courseCode.trim()],
        ['Course title', state.courseTitle.trim()],
        ['Section', state.section.trim()],
        ['Semester', state.semester.trim()]
      ];
      drawRoundedRect(ctx, tx, ty, tw, rowH * rows.length, 10);
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#F4F6FB';
      ctx.fillRect(tx, ty, 190, rowH * rows.length);
      rows.forEach(([k, v], i) => {
        const ry = ty + i * rowH;
        if (i > 0) {
          ctx.strokeStyle = '#DFE2EC';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(tx, ry);
          ctx.lineTo(tx + tw, ry);
          ctx.stroke();
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#4D5263';
        ctx.font = '400 17px "Inter", Arial, sans-serif';
        ctx.fillText(k, tx + 20, ry + rowH / 2);

        ctx.fillStyle = '#171A35';
        ctx.font = '500 17px "Inter", Arial, sans-serif';
        ctx.fillText(v, tx + 210, ry + rowH / 2, tw - 230);
      });
      ctx.restore();
      drawRoundedRect(ctx, tx, ty, tw, rowH * rows.length, 10);
      ctx.strokeStyle = '#DFE2EC';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Two cards
      const cy = ty + rowH * rows.length + 32;
      const cw = (tw - 24) / 2;
      const ch = 172;
      const drawCard = (
        x: number,
        heading: string,
        name: string,
        line1: string,
        line2: string
      ) => {
        drawRoundedRect(ctx, x, cy, cw, ch, 10);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#DFE2EC';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#201B4E';
        ctx.font = '600 14px "Inter", Arial, sans-serif';
        ctx.fillText(heading, x + 20, cy + 18);

        ctx.beginPath();
        ctx.moveTo(x + 20, cy + 44);
        ctx.lineTo(x + cw - 20, cy + 44);
        ctx.strokeStyle = '#DFE2EC';
        ctx.stroke();

        ctx.fillStyle = '#171A35';
        ctx.font = '600 20px "Inter", Arial, sans-serif';
        ctx.fillText(name, x + 20, cy + 58, cw - 40);

        ctx.fillStyle = '#5B6070';
        ctx.font = '400 15px "Inter", Arial, sans-serif';
        ctx.fillText(line1, x + 20, cy + 92, cw - 40);
        const deptLines = wrapText(ctx, line2, cw - 40).slice(0, 2);
        deptLines.forEach((dl, idx) => ctx.fillText(dl, x + 20, cy + 118 + idx * 24));
      };

      drawCard(
        tx,
        'Submitted by',
        state.studentName.trim(),
        `ID: ${state.studentId.trim()}`,
        `Department of ${state.studentDept.trim()}`
      );
      drawCard(
        tx + cw + 24,
        'Submitted to',
        state.facultyName.trim(),
        state.facultyInitial.trim(),
        `Department of ${state.facultyDept.trim()}`
      );

      // Footer pinned to bottom
      const fy = 1123 - 64 - 24;
      ctx.strokeStyle = '#DFE2EC';
      ctx.beginPath();
      ctx.moveTo(tx, fy - 20);
      ctx.lineTo(tx + tw, fy - 20);
      ctx.stroke();

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#5B6070';
      ctx.font = '400 16px "Inter", Arial, sans-serif';
      ctx.fillText('Date of submission', tx, fy);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#171A35';
      ctx.font = '600 19px "Inter", Arial, sans-serif';
      ctx.fillText(formatDate(state.submissionDate), tx + tw, fy);

      const link = document.createElement('a');
      const slug = (state.courseCode || 'assignment').trim().replace(/[^a-zA-Z0-9_-]+/g, '-');
      link.download = `${slug}-assignment-${state.assignmentNo.trim() || 'cover'}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      setStatus('PNG downloaded!');
    } catch {
      setStatus('Could not generate PNG. Please try PDF instead.', true);
    } finally {
      pngBtn.disabled = false;
    }
  });

  // Clear form
  clearBtn?.addEventListener('click', () => {
    if (!window.confirm('Clear all fields in the Assignment Cover Page Maker?')) return;
    const fresh = defaultState();
    Object.assign(state, fresh);
    saveState(state);
    for (const f of REQUIRED_FIELDS) {
      const input = document.querySelector(`[data-am-field="${f.key}"]`) as HTMLInputElement | null;
      if (input) {
        input.value = state[f.key];
        input.classList.remove('is-invalid');
      }
    }
    renderPreview();
    setStatus('Form cleared.');
  });

  // Mobile view toggle
  tabForm?.addEventListener('click', () => setMode('form'));
  tabPreview?.addEventListener('click', () => setMode('preview'));

  // Click any preview field to jump directly to its form input
  paper.querySelectorAll('[data-am-target]').forEach((el) => {
    el.addEventListener('click', () => {
      const key = el.getAttribute('data-am-target');
      if (!key) return;
      if (window.innerWidth <= 960) setMode('form');
      const input = document.querySelector(`[data-am-field="${key}"]`) as HTMLInputElement | null;
      if (!input) return;
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      input.focus();
      if (input.type !== 'date') {
        input.select?.();
      }
    });
  });

  renderPreview();
  if (window.innerWidth <= 960) {
    setMode('form');
  } else {
    updateScale();
  }
  window.addEventListener('resize', () => {
    if (window.innerWidth > 960 || (previewPanel && !previewPanel.hidden)) {
      updateScale();
    }
  });
}

initAssignmentMaker();
