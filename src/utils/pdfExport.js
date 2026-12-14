import { jsPDF } from 'jspdf';
import { formatDateDisplay, buildTailoredLetterSections } from './letterGenerator.js';
import { generateLetterQRDataUrl, getLetterAuthMeta } from './qrAuth.js';

function extractBodyParagraphsFromLegacyLetter(autoLetterText) {
  if (!autoLetterText) return null;
  const salutationIdx = autoLetterText.search(/Respected\s+[^\n]+/i);
  if (salutationIdx === -1) return null;
  const afterSalutation = autoLetterText.slice(salutationIdx).replace(/^Respected[^\n]*\n+/, '');
  const closingIdx = afterSalutation.search(/\n\s*Thanking you/i);
  const bodyBlock =
    closingIdx !== -1 ? afterSalutation.slice(0, closingIdx).trim() : afterSalutation.trim();
  if (!bodyBlock) return null;
  return bodyBlock
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export async function exportLetterToPDF(_elementId, request, user) {
  const PDFClass = jsPDF || (window.jspdf && window.jspdf.jsPDF);
  if (!PDFClass) {
    console.warn('PDF generator is still loading.');
    return false;
  }

  // Ensure this letter is registered on the active dev server before embedding its live QR
  try {
    await fetch('/api/qr/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user, requests: [request] }),
    });
  } catch {
    // proceed with PDF download even if network sync is unavailable
  }

  const authMeta = getLetterAuthMeta(request, user);
  const qrDataUrl = await generateLetterQRDataUrl(request, user, 360);

  const doc = new PDFClass({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 18;
  const contentWidth = pageWidth - margin * 2; // 174mm
  let y = 16;

  const ensureSpace = (neededMm) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 18;
    }
  };

  // 1. Top Accreditation Sub-Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    "AUTONOMOUS INSTITUTION · AFFILIATED TO ANNA UNIVERSITY · ACCREDITED BY NAAC 'A++' GRADE",
    pageWidth / 2,
    y,
    { align: 'center' }
  );

  // 2. Institution Title
  y += 6;
  doc.setFontSize(15);
  doc.setTextColor(19, 35, 58); // #13233A
  doc.text(user.institution.toUpperCase(), pageWidth / 2, y, { align: 'center' });

  // 3. Department & Office
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Office of Academic Administration · Loopin Official Faculty Requisition System',
    pageWidth / 2,
    y,
    { align: 'center' }
  );

  // 4. Dividing Header Line
  y += 3.5;
  doc.setDrawColor(19, 35, 58);
  doc.setLineWidth(0.6);
  doc.line(margin, y, pageWidth - margin, y);

  // 5. Reference & Date Bar
  y += 6.5;
  doc.setFont('courier', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(19, 35, 58);
  doc.text(`REF NO: ${request.referenceNumber}`, margin, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`DATE: ${formatDateDisplay(request.submittedAt)}`, pageWidth - margin, y, {
    align: 'right',
  });

  // 6. FROM Block
  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(19, 35, 58);
  doc.text('FROM:', margin, y);

  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(`${user.name},`, margin + 4, y);
  y += 4;
  doc.text(`${user.designation}, ${user.department},`, margin + 4, y);
  y += 4;
  doc.text(`${user.institution}.`, margin + 4, y);
  y += 4;
  doc.setFont('courier', 'normal');
  doc.text(`Employee Code: ${user.employeeCode} · Email: ${user.email}`, margin + 4, y);

  // 7. TO Block
  y += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(19, 35, 58);
  doc.text('TO:', margin, y);

  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('The Principal,', margin + 4, y);
  y += 4;
  doc.text(`${user.institution}.`, margin + 4, y);
  y += 4;
  doc.setFont('helvetica', 'bold');
  doc.text(`Through: The Head, ${user.department}`, margin + 4, y);

  // 8. SUBJECT Banner (wraps gracefully for custom staff-written subjects)
  y += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  const subjectText = `SUBJECT: ${request.reason}`;
  const subjectLines = doc.splitTextToSize(subjectText, contentWidth - 6);
  const subjectBoxHeight = Math.max(8.5, subjectLines.length * 4.5 + 4);

  doc.setFillColor(244, 247, 251);
  doc.setDrawColor(219, 234, 254);
  doc.roundedRect(margin, y - 3.5, contentWidth, subjectBoxHeight, 1.5, 1.5, 'FD');

  doc.setTextColor(19, 35, 58);
  doc.text(subjectLines, margin + 3, y + 1.2);
  y += subjectBoxHeight + 3.5;

  // 9. Salutation & Tailored Body Paragraphs
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(30, 41, 59);
  doc.text('Respected Sir / Madam,', margin, y);
  y += 5.5;

  let paragraphs = null;
  if (
    (request.supportingDetails && request.supportingDetails.trim()) ||
    (Array.isArray(request.extraDetails) && request.extraDetails.length > 0)
  ) {
    const built = buildTailoredLetterSections({
      user,
      category: request.category,
      subject: request.reason,
      startDate: request.startDate,
      endDate: request.endDate,
      supportingDetails: request.supportingDetails || '',
      extraDetails: request.extraDetails || [],
    });
    paragraphs = built.paragraphs;
  } else {
    paragraphs =
      extractBodyParagraphsFromLegacyLetter(request.autoLetterText) ||
      buildTailoredLetterSections({
        user,
        category: request.category,
        subject: request.reason,
        startDate: request.startDate,
        endDate: request.endDate,
      }).paragraphs;
  }

  for (const para of paragraphs) {
    const lines = doc.splitTextToSize(para, contentWidth);
    const blockHeight = lines.length * 4.3 + 2.8;
    ensureSpace(blockHeight);

    if (para.startsWith('Supporting Information:')) {
      const boxLines = doc.splitTextToSize(para, contentWidth - 6);
      const boxH = boxLines.length * 4.3 + 4;
      ensureSpace(boxH + 3);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(margin, y - 3.2, contentWidth, boxH, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.6);
      doc.setTextColor(30, 41, 59);
      doc.text(boxLines, margin + 3, y + 0.8);
      y += boxH + 2.8;
      doc.setFontSize(9.2);
    } else {
      doc.text(lines, margin, y);
      y += blockHeight;
    }
  }

  ensureSpace(22);
  y += 1.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.text('Thanking you,', margin, y);
  y += 4.5;
  doc.text('Yours faithfully,', margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(19, 35, 58);
  doc.text(user.name, margin, y);
  y += 3.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`${user.designation} · ${user.department}`, margin, y);

  // 10. Official QR Code Authenticity & Cryptographic Verification Block
  y += 6;
  const certHeight = 40;
  ensureSpace(certHeight + 32);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(19, 35, 58);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, y, contentWidth, certHeight, 2, 2, 'FD');

  // Embedded Crisp Scannable & Clickable QR Code on Right Side
  const qrSize = 30.5;
  const qrX = margin + contentWidth - qrSize - 4;
  const qrY = y + 3.2;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(qrX - 1.2, qrY - 1.2, qrSize + 2.4, qrSize + 2.4, 1, 1, 'FD');
  doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);
  doc.link(qrX, qrY, qrSize, qrSize, { url: authMeta.verifyUrl });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(37, 99, 235);
  doc.text('SCAN TO VERIFY', qrX + qrSize / 2, qrY + qrSize + 3.6, { align: 'center' });

  // Left Metadata inside Verification Block
  const textMaxW = contentWidth - qrSize - 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(19, 35, 58);
  doc.text('LOOPIN QR AUTHENTICITY & DIGITAL VERIFICATION', margin + 4, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(51, 65, 85);
  doc.text(`Issued By: ${user.institution} (Loopin Portal)`, margin + 4, y + 11.2);
  doc.text(`Faculty Signer: ${user.name} (${user.employeeCode})`, margin + 4, y + 15.6);
  doc.text(`Verification Code: ${authMeta.verifyCode}`, margin + 4, y + 20);
  doc.text(
    `Document Status: ${request.status.toUpperCase()} · Route: ${request.routeSummary || 'HoD → Principal'}`,
    margin + 4,
    y + 24.4
  );

  doc.setFont('courier', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  const hashLine = doc.splitTextToSize(`SHA-256: ${authMeta.fullHash}`, textMaxW);
  doc.text(hashLine[0] || '', margin + 4, y + 29.2);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text('Scan the QR code on the right to verify whether this letter is authentic.', margin + 4, y + 33.4);

  // 11. Three Institutional Sign-Off Boxes
  y += certHeight + 4.5;
  const boxWidth = (contentWidth - 8) / 3;
  const boxHeight = 20;
  ensureSpace(boxHeight + 10);

  // Box 1: Faculty Applicant
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, y, boxWidth, boxHeight, 1.2, 1.2, 'FD');
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(37, 99, 235);
  doc.text('[DIGITALLY SIGNED]', margin + boxWidth / 2, y + 5.8, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(19, 35, 58);
  doc.text(user.name, margin + boxWidth / 2, y + 11.2, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text('Applicant Faculty', margin + boxWidth / 2, y + 15.8, { align: 'center' });

  // Box 2: Head of Department
  const hodX = margin + boxWidth + 4;
  doc.roundedRect(hodX, y, boxWidth, boxHeight, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(19, 35, 58);
  doc.text(
    request.steps?.[1]?.status === 'completed'
      ? 'RECOMMENDED'
      : request.steps?.[1]?.status === 'rejected'
      ? 'DECLINED'
      : 'PENDING REVIEW',
    hodX + boxWidth / 2,
    y + 5.8,
    { align: 'center' }
  );
  doc.setFontSize(8);
  doc.text('Head of Department', hodX + boxWidth / 2, y + 11.2, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text('Department of CSE', hodX + boxWidth / 2, y + 15.8, { align: 'center' });

  // Box 3: Principal Office
  const prinX = hodX + boxWidth + 4;
  doc.roundedRect(prinX, y, boxWidth, boxHeight, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(19, 35, 58);
  doc.text(
    request.status === 'Approved'
      ? 'APPROVED & SANCTIONED'
      : request.status === 'Declined' || request.status === 'Withdrawn'
      ? 'CLOSED'
      : 'EXECUTIVE CLEARANCE',
    prinX + boxWidth / 2,
    y + 5.8,
    { align: 'center' }
  );
  doc.setFontSize(8);
  doc.text('Principal Office', prinX + boxWidth / 2, y + 11.2, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  doc.text('Sri Sairam College of Engg.', prinX + boxWidth / 2, y + 15.8, { align: 'center' });

  // 12. Bottom Footer Line
  y += boxHeight + 4.5;
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Official Requisition Letter · ${user.institution} · Verification Code: ${authMeta.verifyCode}`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );

  // Clean, reliable direct download as a .pdf file
  const safeFileName = `${request.referenceNumber}_Official_Letter.pdf`;
  try {
    const pdfBlob = doc.output('blob');
    const blobUrl = URL.createObjectURL(pdfBlob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = safeFileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      link.remove();
      URL.revokeObjectURL(blobUrl);
    }, 2000);
  } catch {
    doc.save(safeFileName);
  }

  return true;
}
