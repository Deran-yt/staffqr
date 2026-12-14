import QRCode from 'qrcode';

const AUTH_SALT = 'LOOPIN-SSCE-OFFICIAL-AUTH-2026-V3';

let configuredOrigin = '';

/**
 * Allows the app to register the reachable dev/public server origin
 * (e.g., Cloud dev URL or LAN IP when opened via localhost) so QR codes
 * scanned by phones and external devices always open the live authority page.
 */
export function setQrBaseOrigin(origin) {
  if (typeof origin === 'string' && origin.trim()) {
    configuredOrigin = origin.trim().replace(/\/+$/, '');
    qrCache.clear();
  }
}

export function getQrBaseOrigin() {
  if (configuredOrigin) return configuredOrigin;
  if (typeof window !== 'undefined' && window.location && window.location.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

/**
 * Pure JavaScript synchronous SHA-256 implementation so every generated
 * QR signature and PDF document fingerprint is cryptographically deterministic
 * across all browsers, servers, and devices.
 */
function sha256Hex(message) {
  const utf8 = unescape(encodeURIComponent(message));
  const bytes = [];
  for (let i = 0; i < utf8.length; i++) {
    bytes.push(utf8.charCodeAt(i));
  }

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  let H0 = 0x6a09e667;
  let H1 = 0xbb67ae85;
  let H2 = 0x3c6ef372;
  let H3 = 0xa54ff53a;
  let H4 = 0x510e527f;
  let H5 = 0x9b05688c;
  let H6 = 0x1f83d9ab;
  let H7 = 0x5be0cd19;

  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) {
    bytes.push(0);
  }
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  bytes.push(
    (highBits >>> 24) & 0xff,
    (highBits >>> 16) & 0xff,
    (highBits >>> 8) & 0xff,
    highBits & 0xff,
    (lowBits >>> 24) & 0xff,
    (lowBits >>> 16) & 0xff,
    (lowBits >>> 8) & 0xff,
    lowBits & 0xff
  );

  const rotr = (n, x) => (x >>> n) | (x << (32 - n));

  const W = new Array(64);
  for (let i = 0; i < bytes.length; i += 64) {
    for (let t = 0; t < 16; t++) {
      W[t] =
        ((bytes[i + t * 4] << 24) |
          (bytes[i + t * 4 + 1] << 16) |
          (bytes[i + t * 4 + 2] << 8) |
          bytes[i + t * 4 + 3]) >>>
        0;
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, W[t - 15]) ^ rotr(18, W[t - 15]) ^ (W[t - 15] >>> 3);
      const s1 = rotr(17, W[t - 2]) ^ rotr(19, W[t - 2]) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }

    let a = H0;
    let b = H1;
    let c = H2;
    let d = H3;
    let e = H4;
    let f = H5;
    let g = H6;
    let h = H7;

    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H0 = (H0 + a) >>> 0;
    H1 = (H1 + b) >>> 0;
    H2 = (H2 + c) >>> 0;
    H3 = (H3 + d) >>> 0;
    H4 = (H4 + e) >>> 0;
    H5 = (H5 + f) >>> 0;
    H6 = (H6 + g) >>> 0;
    H7 = (H7 + h) >>> 0;
  }

  return [H0, H1, H2, H3, H4, H5, H6, H7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

export function summarizeRoutingInfo(request) {
  const steps = Array.isArray(request.steps) ? request.steps : [];
  const completedApprovers = steps
    .slice(1)
    .filter((s) => s.status === 'completed')
    .map((s) => (s.approverName ? `${s.approverName} (${s.name})` : s.name));

  const currentStep = steps.find((s) => s.status === 'current');
  const rejectedStep = steps.find((s) => s.status === 'rejected');

  let forwardedTo = request.currentApprover || 'Principal Office';
  if (request.status === 'Approved') {
    const finalStep = steps[steps.length - 1];
    forwardedTo = finalStep?.approverName
      ? `${finalStep.approverName} (${finalStep.name})`
      : request.currentApprover || 'Principal Office';
  } else if (rejectedStep) {
    forwardedTo = rejectedStep.approverName
      ? `${rejectedStep.approverName} (${rejectedStep.name})`
      : rejectedStep.name;
  } else if (currentStep) {
    forwardedTo = currentStep.approverName
      ? `${currentStep.approverName} (${currentStep.name})`
      : currentStep.name;
  }

  const lastCompleted = steps
    .slice(1)
    .filter((s) => s.status === 'completed')
    .pop();

  const forwardedBy = lastCompleted
    ? lastCompleted.approverName
      ? `${lastCompleted.approverName} (${lastCompleted.name})`
      : lastCompleted.name
    : 'Initiated directly by Faculty';

  const isDeclinedOrWithdrawn =
    request.status === 'Declined' || request.status === 'Withdrawn';

  const compactSteps = steps.map((s) => {
    let stepStatus = s.status || 'upcoming';
    let stepNote = s.note || '';
    if (isDeclinedOrWithdrawn && stepStatus === 'current') {
      stepStatus = 'rejected';
      if (!stepNote) {
        stepNote =
          request.status === 'Withdrawn'
            ? 'This request was withdrawn and is not valid.'
            : 'This request has been declined and is not valid.';
      }
    }
    return {
      n: s.name || '',
      a: s.approverName || s.role || '',
      st: stepStatus,
      dt: s.date || '',
      nt: stepNote.slice(0, 140),
    };
  });

  return {
    forwardedTo,
    forwardedBy,
    completedApprovers,
    compactSteps,
  };
}

/**
 * Signs the immutable document identity so a downloaded PDF's QR code
 * stays cryptographically valid even as the request advances live on the
 * server from Active (In Progress) -> Approved / Declined / Withdrawn.
 */
export function signDocumentIdentity(request, user) {
  const canonicalString = [
    AUTH_SALT,
    String(request.referenceNumber || '').trim().toUpperCase(),
    String(user?.name || '').trim(),
    String(user?.employeeCode || '').trim(),
    String(request.category || '').trim(),
    String(request.reason || '').trim().slice(0, 120),
    String(request.startDate || '').trim(),
    String(request.endDate || '').trim(),
    String(request.submittedAt || '').trim(),
  ].join('|');

  const fullHash = sha256Hex(canonicalString);
  const shortSig = fullHash.slice(0, 12).toUpperCase();
  const verifyCode = `SEC-AUTH-${shortSig.slice(0, 4)}-${shortSig.slice(4, 8)}-${shortSig.slice(8, 12)}`;
  return { fullHash, shortSig, verifyCode };
}

export function classifyClearanceState(status, facultyName, forwardedTo, statusSentence) {
  if (status === 'Approved') {
    return {
      clearanceState: 'COMPLETELY_VERIFIED',
      clearanceBadge: 'Completely Verified & Approved',
      title: 'Completely Verified Official Letter',
      reason: `This letter initiated by ${facultyName} has been completely verified and sanctioned through all required higher officials (${forwardedTo}).`,
    };
  }
  if (status === 'Declined' || status === 'Withdrawn') {
    return {
      clearanceState: 'DECLINED',
      clearanceBadge: status === 'Withdrawn' ? 'Withdrawn · Not Valid' : 'Declined · Not Valid',
      title: status === 'Withdrawn' ? 'Request Withdrawn — Not Valid' : 'Request Declined — Not Valid',
      reason:
        status === 'Withdrawn'
          ? `This request initiated by ${facultyName} has been withdrawn and is not valid.`
          : `This request initiated by ${facultyName} has been declined by ${forwardedTo} and is not valid. ${statusSentence || ''}`.trim(),
    };
  }
  return {
    clearanceState: 'FORWARDED',
    clearanceBadge: 'Active · In Progress (Forwarded)',
    title: 'Authentic Request — Active & In Progress',
    reason: `This authentic request was initiated by ${facultyName} and is currently active and forwarded to ${forwardedTo} for verification and approval.`,
  };
}

export function buildVerificationRecord(request, user) {
  const { fullHash, shortSig, verifyCode } = signDocumentIdentity(request, user);
  const routing = summarizeRoutingInfo(request);
  const classification = classifyClearanceState(
    request.status || 'Active',
    user?.name || 'Faculty Member',
    routing.forwardedTo,
    request.statusSentence || ''
  );

  return {
    isValid: true,
    ...classification,
    referenceNumber: request.referenceNumber,
    initiatedBy: user?.name || 'Faculty Member',
    initiatorDesignation: user?.designation || 'Faculty',
    employeeCode: user?.employeeCode || '',
    department: user?.department || '',
    institution: user?.institution || 'Sri Sairam College of Engineering',
    category: request.category || '',
    subject: request.reason || '',
    startDate: request.startDate || '',
    endDate: request.endDate || '',
    durationDays: Number(request.durationDays || 1),
    submittedAt: request.submittedAt || '',
    status: request.status || 'Active',
    forwardedTo: routing.forwardedTo,
    forwardedBy: routing.forwardedBy,
    statusSentence: request.statusSentence || '',
    routeSummary: request.routeSummary || 'HoD → Principal',
    steps: routing.compactSteps,
    verifyCode,
    shortSig,
    fullHash,
  };
}

export function verifyRequestAgainstRecord(refParam, sigParam, request, user) {
  if (!request) {
    return {
      isValid: false,
      clearanceState: 'NOT_FOUND',
      clearanceBadge: 'Not Found',
      title: 'Letter Not Found or Unauthenticated',
      reason: `No active institutional record matched "${refParam || 'Unknown'}". Ensure you scanned an official Loopin QR code from the active server.`,
      referenceNumber: refParam || 'Unknown',
      sigProvided: sigParam || '',
    };
  }

  const record = buildVerificationRecord(request, user);
  const providedSig = String(sigParam || '').trim().toUpperCase();

  if (providedSig && providedSig !== record.shortSig && !record.fullHash.toUpperCase().startsWith(providedSig)) {
    return {
      isValid: false,
      clearanceState: 'TAMPERED',
      clearanceBadge: 'Unauthenticated / Tampered',
      title: 'Unauthenticated / Tampered Letter',
      reason: 'Digital cryptographic signature verification failed. This QR link may have been altered or forged.',
      referenceNumber: record.referenceNumber,
      sigProvided: providedSig,
    };
  }

  return record;
}

export function getLetterAuthMeta(request, user, originOverride = '') {
  const { fullHash, shortSig, verifyCode } = signDocumentIdentity(request, user);
  const baseOrigin = (originOverride || getQrBaseOrigin()).replace(/\/+$/, '');

  // Compact URL (~90-120 chars) -> QR Version 5-6 with large, high-contrast modules
  // that every smartphone camera scans instantly from screen or downloaded PDF.
  const verifyUrl = `${baseOrigin}/verify/${encodeURIComponent(request.referenceNumber)}?sig=${shortSig}`;

  return {
    fullHash,
    shortSig,
    verifyCode,
    verifyUrl,
  };
}

const qrCache = new Map();

export async function generateLetterQRDataUrl(request, user, size = 320) {
  const { verifyUrl } = getLetterAuthMeta(request, user);
  const cacheKey = `${verifyUrl}|${size}`;
  if (qrCache.has(cacheKey)) {
    return qrCache.get(cacheKey);
  }
  const dataUrl = await QRCode.toDataURL(verifyUrl, {
    width: size,
    margin: 3,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
  qrCache.set(cacheKey, dataUrl);
  return dataUrl;
}

/**
 * Verifies query parameters (?verify=REF&sig=SIG) or manual Reference / Auth Code lookup
 * against local requests (used in-app alongside the live /verify/:ref server endpoint).
 */
export function verifyScannedParams(searchString, localRequests = [], currentUser = null) {
  const params = new URLSearchParams(searchString || '');
  const refParam = (params.get('verify') || '').trim();
  const sigParam = (params.get('sig') || '').trim().toUpperCase();

  if (!refParam) {
    return null;
  }

  const normalizedQuery = refParam.toUpperCase();
  const match = localRequests.find((r) => {
    if (String(r.referenceNumber || '').toUpperCase() === normalizedQuery) return true;
    if (currentUser) {
      const meta = signDocumentIdentity(r, currentUser);
      if (meta.verifyCode.toUpperCase() === normalizedQuery) return true;
    }
    return false;
  });

  if (match) {
    return verifyRequestAgainstRecord(refParam, sigParam, match, currentUser);
  }

  return {
    isValid: false,
    clearanceState: 'NOT_FOUND',
    clearanceBadge: 'Not Found',
    title: 'Letter Not Found or Unauthenticated',
    reason: `No authentic institutional record matched "${refParam}". Ensure you scanned an official Loopin QR code or entered a valid Reference Number.`,
    referenceNumber: refParam || 'Unknown',
    sigProvided: sigParam,
  };
}
