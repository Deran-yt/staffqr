export function formatDateDisplay(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function buildTailoredLetterSections({
  user,
  category,
  subject,
  startDate,
  endDate,
  supportingDetails = '',
  extraDetails = [],
}) {
  const formattedStart = formatDateDisplay(startDate);
  const formattedEnd = formatDateDisplay(endDate);
  const dateText =
    startDate === endDate
      ? `on ${formattedStart}`
      : `from ${formattedStart} to ${formattedEnd}`;

  const cleanSubject = (subject || '').trim() || `Formal Requisition for ${category}`;
  const cleanDetails = (supportingDetails || '').trim();
  const filledExtras = (Array.isArray(extraDetails) ? extraDetails : []).filter(
    (item) => item && item.value && String(item.value).trim().length > 0
  );

  let openingParagraph = '';
  let closingParagraph = '';

  if (category === 'OD') {
    openingParagraph = `I am writing to formally request On-Duty (OD) permission ${dateText} regarding "${cleanSubject}".`;
    closingParagraph = `All departmental academic engagements, lecture schedules, and laboratory duties during this period have been properly coordinated with alternative faculty members without causing disruption to student coursework. I kindly request your approval for the requested On-Duty period and authorization to endorse the corresponding attendance credits in HRMS.`;
  } else if (category === 'Casual Leave' || category === 'Medical Leave' || category === 'Leave') {
    openingParagraph = `I respectfully submit this formal requisition seeking leave sanction ${dateText} regarding "${cleanSubject}".`;
    closingParagraph = `Prior arrangements have been coordinated with colleagues in the ${user.department} to cover scheduled student contact hours and departmental responsibilities during my absence. I kindly request you to sanction this leave application as per institutional guidelines.`;
  } else if (category === 'Sabbatical') {
    openingParagraph = `I am placing this formal requisition seeking institutional approval for sabbatical / deputation ${dateText} regarding "${cleanSubject}".`;
    closingParagraph = `All continuous assessment records, departmental portfolios, and student mentorship responsibilities have been formally handed over to the departmental committee in accordance with autonomous faculty statutes. I kindly request your sanction for the proposed tenure.`;
  } else if (
    category === 'Funded Project' ||
    category === 'Patent Filing' ||
    category === 'Publication Incentive'
  ) {
    openingParagraph = `I formally submit this ${category} requisition effective ${dateText} regarding "${cleanSubject}" for review and sanction by the R&D Office and the Principal.`;
    closingParagraph = `All necessary supporting documentation, policy compliance records, and institutional affiliation details are attached in accordance with ${user.institution} R&D guidelines. I kindly request your approval and further processing of this requisition.`;
  } else {
    openingParagraph = `I am writing to formally request institutional facility clearance and event permission ${dateText} regarding "${cleanSubject}".`;
    closingParagraph = `The schedule has been planned in alignment with the institutional academic calendar. All venue safety protocols, equipment handling standards, and student decorum guidelines will be strictly maintained under faculty supervision. I kindly request your approval.`;
  }

  const paragraphs = [openingParagraph];

  if (cleanDetails) {
    paragraphs.push(cleanDetails);
  }

  if (filledExtras.length > 0) {
    const formattedDetailsBlock = filledExtras
      .map((item) => `${item.label}: ${String(item.value).trim()}`)
      .join('\n');
    paragraphs.push(`Supporting Information:\n${formattedDetailsBlock}`);
  }

  paragraphs.push(closingParagraph);

  return {
    subjectLine: cleanSubject,
    paragraphs,
    filledExtras,
  };
}

export function generateLetterContent(
  user,
  category,
  subject,
  startDate,
  endDate,
  referenceNumber,
  todayStr,
  supportingDetails = '',
  extraDetails = []
) {
  const submissionDate = todayStr || formatDateDisplay(new Date().toISOString().split('T')[0]);
  const { subjectLine, paragraphs } = buildTailoredLetterSections({
    user,
    category,
    subject,
    startDate,
    endDate,
    supportingDetails,
    extraDetails,
  });

  return `REF: ${referenceNumber}
DATE: ${submissionDate}

FROM:
${user.name},
${user.designation},
${user.department},
${user.institution}.
Employee ID: ${user.employeeCode} · Email: ${user.email}

TO:
The Principal,
${user.institution}.
Through: The Head, ${user.department}

SUBJECT: ${subjectLine}

Respected Sir / Madam,

${paragraphs.join('\n\n')}

Thanking you.

Yours faithfully,

${user.name}
${user.designation}
${user.department}
${user.institution}`;
}
