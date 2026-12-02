const sanitizePdfAscii = (val) =>
  String(val ?? '')
    .replace(/₹/g, 'INR ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const wrapParagraph = (text, maxChars = 84) => {
  const out = [];
  const rawParagraphs = String(text || '').replace(/\r\n/g, '\n').split('\n');
  for (const para of rawParagraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
      } else if ((current.length + 1 + word.length) <= maxChars) {
        current += ` ${word}`;
      } else {
        out.push(current);
        current = word;
      }
      while (current.length > maxChars) {
        out.push(current.slice(0, maxChars));
        current = current.slice(maxChars);
      }
    }
    if (current) out.push(current);
  }
  return out;
};

const categoryDisplay = (cat) => {
  switch (String(cat || '').toLowerCase()) {
    case 'leave':
      return 'Leave Policy';
    case 'work':
      return 'Work Policy';
    case 'payroll':
      return 'Payroll Policy';
    default:
      return 'Company Policy';
  }
};

const formatPdfDate = (d) => {
  if (!d) return 'Not Published';
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return String(d);
  return dt.toISOString().slice(0, 10);
};

/**
 * Generates a multi-page A4 PDF buffer for a Company Policy with page numbers.
 */
export function generatePolicyPdfBuffer({
  companyName = 'Company',
  policyTitle = 'Company Policy',
  policyCategory = 'general',
  policyContent = '',
  version = 1,
  status = 'published',
  publishedAt = null,
  updatedAt = null,
}) {
  const entries = [];
  const pushLine = (text, { size = 10, bold = false, gap = 15 } = {}) => {
    entries.push({ text: sanitizePdfAscii(text), size, bold, gap });
  };

  pushLine(String(companyName || 'COMPANY').toUpperCase(), { size: 15, bold: true, gap: 20 });
  pushLine(`${categoryDisplay(policyCategory)}  |  Version v${version} (${String(status).toUpperCase()})`, {
    size: 10,
    bold: true,
    gap: 16,
  });
  pushLine('====================================================================================', {
    size: 9,
    gap: 16,
  });
  pushLine(policyTitle, { size: 14, bold: true, gap: 20 });
  pushLine(
    `Published Date: ${formatPdfDate(publishedAt)}    |    Last Updated: ${formatPdfDate(updatedAt)}`,
    { size: 9, gap: 18 },
  );
  pushLine('------------------------------------------------------------------------------------', {
    size: 9,
    gap: 18,
  });

  const wrapped = wrapParagraph(policyContent, 84);
  for (const line of wrapped) {
    if (!line) {
      pushLine(' ', { size: 10, gap: 10 });
    } else {
      pushLine(line, { size: 10, gap: 15 });
    }
  }

  // Paginate across A4 pages (MediaBox [0 0 595 842])
  const topY = 795;
  const bottomY = 58;
  const pages = [];
  let currentPage = [];
  let y = topY;

  for (const entry of entries) {
    if (y - entry.gap < bottomY && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      y = topY;
    }
    currentPage.push({ ...entry, y });
    y -= entry.gap;
  }
  if (currentPage.length > 0 || pages.length === 0) {
    pages.push(currentPage);
  }

  const totalPages = pages.length;
  const objects = [];
  // 1 = Catalog, 2 = Pages, 3 = F1 (/Courier), 4 = F2 (/Courier-Bold)
  // For each page i: pageObjId = 5 + i*2, streamObjId = 6 + i*2
  const pageObjIds = [];
  for (let i = 0; i < totalPages; i++) {
    pageObjIds.push(5 + i * 2);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`,
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>\nendobj\n');

  for (let i = 0; i < totalPages; i++) {
    const pageId = 5 + i * 2;
    const streamId = 6 + i * 2;
    const cmds = ['BT'];
    for (const item of pages[i]) {
      const font = item.bold ? '/F2' : '/F1';
      cmds.push(`${font} ${item.size} Tf`);
      cmds.push(`1 0 0 1 42 ${item.y} Tm`);
      cmds.push(`(${item.text}) Tj`);
    }
    // Footer with page number
    const footer = sanitizePdfAscii(
      `${companyName} - ${policyTitle} (v${version})    |    Page ${i + 1} of ${totalPages}`,
    );
    cmds.push('/F1 8.5 Tf');
    cmds.push('1 0 0 1 42 28 Tm');
    cmds.push(`(${footer}) Tj`);
    cmds.push('ET');

    const streamBody = cmds.join('\n');
    const streamLen = Buffer.byteLength(streamBody, 'utf8');

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${streamId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>\nendobj\n`,
    );
    objects.push(
      `${streamId} 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
