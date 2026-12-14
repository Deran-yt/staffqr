import express from 'express';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { CURRENT_USER, INITIAL_REQUESTS } from './src/data/mockData.js';
import {
  buildVerificationRecord,
  signDocumentIdentity,
  verifyRequestAgainstRecord,
} from './src/utils/qrAuth.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PREFERRED_PORT = Number(process.env.PORT_APP || 3000);
let activePort = PREFERRED_PORT;
const REGISTRY_FILE = path.join(__dirname, '.loopin-qr-registry.json');

interface RegistryEntry {
  request: any;
  user: any;
  updatedAt: string;
}

const registryByRef = new Map<string, RegistryEntry>();

function seedInitialRegistry() {
  for (const req of INITIAL_REQUESTS) {
    const key = String(req.referenceNumber || '').trim().toUpperCase();
    if (key) {
      registryByRef.set(key, {
        request: req,
        user: CURRENT_USER,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  try {
    if (fs.existsSync(REGISTRY_FILE)) {
      const raw = fs.readFileSync(REGISTRY_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const ref = String(item?.request?.referenceNumber || '').trim().toUpperCase();
          if (ref) {
            registryByRef.set(ref, {
              request: item.request,
              user: item.user || CURRENT_USER,
              updatedAt: item.updatedAt || new Date().toISOString(),
            });
          }
        }
      }
    }
  } catch (err) {
    console.warn('Could not load persisted QR registry:', err);
  }
}

function persistRegistryToDisk() {
  try {
    const list = Array.from(registryByRef.values());
    fs.writeFileSync(REGISTRY_FILE, JSON.stringify(list, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Could not persist QR registry:', err);
  }
}

function findRegistryEntry(queryRef: string): RegistryEntry | null {
  const normalized = String(queryRef || '').trim().toUpperCase();
  if (!normalized) return null;

  const direct = registryByRef.get(normalized);
  if (direct) return direct;

  for (const entry of registryByRef.values()) {
    const sig = signDocumentIdentity(entry.request, entry.user);
    if (sig.verifyCode.toUpperCase() === normalized) {
      return entry;
    }
  }
  return null;
}

function getLocalLanIp(): string | null {
  const interfaces = os.networkInterfaces();
  const virtualPattern = /(tailscale|virtualbox|vbox|vmware|hyper-v|vethernet|docker|wsl|zerotier|hamachi|loopback|isatap|teredo)/i;
  const candidates: Array<{ name: string; address: string; priority: number }> = [];

  for (const name of Object.keys(interfaces)) {
    const addrs = interfaces[name] || [];
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      // Skip APIPA / link-local addresses (169.254.x.x) that external devices cannot reach
      if (addr.address.startsWith('169.254.')) continue;

      const isVirtual =
        virtualPattern.test(name) ||
        addr.address.startsWith('192.168.56.') ||
        addr.address.startsWith('100.64.');
      const isWifi = /(wi-?fi|wlan|wireless)/i.test(name);
      const priority = isVirtual ? 3 : isWifi ? 1 : 2;
      candidates.push({ name, address: addr.address, priority });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates[0]?.address || null;
}

function resolvePublicOrigin(req?: express.Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl;
  }
  if (req) {
    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
    const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || '';
    if (host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1')) {
      return `${proto}://${host}`;
    }
  }
  const lanIp = getLocalLanIp();
  if (lanIp) {
    return `http://${lanIp}:${activePort}`;
  }
  return `http://localhost:${activePort}`;
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen({ port, host: '0.0.0.0', exclusive: true });
  });
}

async function findAvailablePort(startPort: number, maxAttempts = 15): Promise<number> {
  for (let offset = 0; offset < maxAttempts; offset++) {
    const candidate = startPort + offset;
    if (await isPortAvailable(candidate)) {
      return candidate;
    }
  }
  return startPort;
}

function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateDisplay(iso: string): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
  return `${parts[2]} ${months[monthIdx]} ${parts[0]}`;
}

function renderAuthorityVerificationPage(resObj: any, rawQuery: string, checkedAt: string): string {
  const isDeclined = resObj.clearanceState === 'DECLINED';
  const isApproved = resObj.clearanceState === 'COMPLETELY_VERIFIED';
  const isForwarded = resObj.clearanceState === 'FORWARDED';

  const bannerTheme = !resObj.isValid
    ? {
        bg: '#FEF2F2',
        border: '#FECACA',
        badgeBg: '#DC2626',
        badgeText: '#FFFFFF',
        titleColor: '#991B1B',
        subColor: '#B91C1C',
        icon: '✕',
        statusPill: 'INVALID / UNAUTHENTICATED',
      }
    : isDeclined
    ? {
        bg: '#FEF2F2',
        border: '#FECACA',
        badgeBg: '#DC2626',
        badgeText: '#FFFFFF',
        titleColor: '#991B1B',
        subColor: '#B91C1C',
        icon: '✕',
        statusPill: resObj.status === 'Withdrawn' ? 'WITHDRAWN · NOT VALID' : 'DECLINED · NOT VALID',
      }
    : isApproved
    ? {
        bg: '#ECFDF5',
        border: '#A7F3D0',
        badgeBg: '#16A34A',
        badgeText: '#FFFFFF',
        titleColor: '#14532D',
        subColor: '#166534',
        icon: '✓',
        statusPill: 'APPROVED · COMPLETELY VERIFIED',
      }
    : {
        bg: '#EFF6FF',
        border: '#BFDBFE',
        badgeBg: '#2563EB',
        badgeText: '#FFFFFF',
        titleColor: '#1E3A8A',
        subColor: '#1D4ED8',
        icon: '●',
        statusPill: 'ACTIVE · IN PROGRESS',
      };

  const stepsHtml =
    resObj.isValid && Array.isArray(resObj.steps) && resObj.steps.length > 0
      ? resObj.steps
          .map((step: any, idx: number) => {
            const rawSt = step.st || 'upcoming';
            const st = isDeclined && rawSt === 'current' ? 'rejected' : rawSt;

            let dotBg = '#F1F5F9';
            let dotBorder = '#CBD5E1';
            let dotText = '#64748B';
            let dotChar = String(idx + 1);
            let pillHtml =
              '<span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:#F1F5F9;color:#64748B;">Pending</span>';
            let titleColor = '#0F172A';
            let noteColor = '#475569';

            if (st === 'completed') {
              dotBg = '#16A34A';
              dotBorder = '#16A34A';
              dotText = '#FFFFFF';
              dotChar = '✓';
              pillHtml =
                '<span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:#ECFDF5;color:#15803D;">Verified</span>';
            } else if (st === 'current') {
              dotBg = '#2563EB';
              dotBorder = '#2563EB';
              dotText = '#FFFFFF';
              pillHtml =
                '<span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:#EFF6FF;color:#1D4ED8;">Active · In Progress</span>';
            } else if (st === 'rejected') {
              dotBg = '#DC2626';
              dotBorder = '#DC2626';
              dotText = '#FFFFFF';
              dotChar = '✕';
              titleColor = '#B91C1C';
              noteColor = '#B91C1C';
              pillHtml =
                '<span style="font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:#FEF2F2;color:#B91C1C;border:1px solid #FECACA;">✕ Declined · Not Valid</span>';
            }

            const noteText =
              step.nt ||
              (st === 'rejected' ? 'This request has been declined and is not valid.' : '');

            return `
              <div class="step-row ${idx > 0 ? 'step-border' : ''}">
                <div class="step-dot" style="background:${dotBg};border:1.5px solid ${dotBorder};color:${dotText};">${dotChar}</div>
                <div class="step-body">
                  <div class="step-top">
                    <div class="step-name" style="color:${titleColor};">
                      ${escapeHtml(step.n)}${step.a ? ` <span class="step-approver">· ${escapeHtml(step.a)}</span>` : ''}
                    </div>
                    ${pillHtml}
                  </div>
                  ${step.dt ? `<div class="step-date">${escapeHtml(step.dt)}</div>` : ''}
                  ${noteText ? `<div class="step-note" style="color:${noteColor};${st === 'rejected' ? 'font-weight:600;' : ''}">${escapeHtml(noteText)}</div>` : ''}
                </div>
              </div>
            `;
          })
          .join('')
      : '';

  const datesDisplay =
    resObj.startDate && resObj.endDate
      ? resObj.startDate === resObj.endDate
        ? formatDateDisplay(resObj.startDate)
        : `${formatDateDisplay(resObj.startDate)} – ${formatDateDisplay(resObj.endDate)}`
      : '—';

  const statusHeadingLabel = isApproved
    ? 'Final Approving Authority'
    : isDeclined
    ? 'Declined / Stopped At'
    : 'Forwarded To (Current Authority)';

  const bodyCardHtml = resObj.isValid
    ? `
      <div class="section">
        <div class="grid-2">
          <div class="info-box">
            <div class="label">Initiated By (From)</div>
            <div class="value-lg">${escapeHtml(resObj.initiatedBy)}</div>
            <div class="sub">${escapeHtml(resObj.initiatorDesignation)}${resObj.employeeCode ? ` · ${escapeHtml(resObj.employeeCode)}` : ''}</div>
            ${resObj.department ? `<div class="sub">${escapeHtml(resObj.department)}</div>` : ''}
          </div>
          <div class="info-box" style="background:${isDeclined ? '#FEF2F2' : isApproved ? '#ECFDF5' : '#EFF6FF'};border-color:${bannerTheme.border};">
            <div class="label" style="color:${bannerTheme.titleColor};">${statusHeadingLabel}</div>
            <div class="value-lg">${escapeHtml(resObj.forwardedTo)}</div>
            <div class="sub">Forwarded via: ${escapeHtml(resObj.forwardedBy || 'Initiated directly by Faculty')}</div>
            <div style="margin-top:8px;">
              <span class="status-chip" style="background:${bannerTheme.badgeBg};color:${bannerTheme.badgeText};">${escapeHtml(resObj.status)}</span>
            </div>
          </div>
        </div>

        <div class="subject-box">
          <div class="meta-bar">
            <span class="mono-ref">${escapeHtml(resObj.referenceNumber)}</span>
            <span class="meta-dates">${escapeHtml(resObj.category)} · ${escapeHtml(datesDisplay)} (${escapeHtml(resObj.durationDays)} ${Number(resObj.durationDays) === 1 ? 'day' : 'days'})</span>
          </div>
          <div class="label" style="margin-top:10px;">Official Letter Subject</div>
          <div class="subject-text">${escapeHtml(resObj.subject)}</div>
        </div>

        ${
          stepsHtml
            ? `
              <div class="trail-box">
                <div class="label" style="margin-bottom:8px;">Verification & Forwarding Trail</div>
                ${stepsHtml}
              </div>
            `
            : ''
        }

        <div class="crypto-box">
          <div class="crypto-row">
            <span class="crypto-label">Verification Code</span>
            <span class="crypto-code">${escapeHtml(resObj.verifyCode)}</span>
          </div>
          <div class="crypto-row">
            <span class="crypto-label">Institutional Route</span>
            <span class="crypto-val">${escapeHtml(resObj.routeSummary)}</span>
          </div>
          <div class="crypto-row">
            <span class="crypto-label">Live Checked At</span>
            <span class="crypto-val">${escapeHtml(checkedAt)}</span>
          </div>
          <div class="sha-line">SHA-256: ${escapeHtml(resObj.fullHash)}</div>
        </div>
      </div>
    `
    : `
      <div class="section">
        <div class="error-box">
          <strong>Reference Checked:</strong> ${escapeHtml(resObj.referenceNumber || rawQuery || 'None')}
          ${resObj.sigProvided ? `<br/><strong>Signature Provided:</strong> ${escapeHtml(resObj.sigProvided)}` : ''}
        </div>
        <p class="help-text">
          If you scanned a printed or downloaded PDF letter, verify that the official Loopin server is active or enter the Reference Number below to check authenticity.
        </p>
      </div>
    `;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Authority Verification · ${escapeHtml(resObj.referenceNumber || 'Loopin')}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #F4F7FB;
      color: #0F172A;
      min-height: 100vh;
      padding: 20px 14px 40px;
      line-height: 1.5;
    }
    .wrap { max-width: 680px; margin: 0 auto; }
    .header {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      flex-wrap: wrap; margin-bottom: 16px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand-icon {
      width: 42px; height: 42px; border-radius: 12px; background: #13233A; color: #FFFFFF;
      display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 18px;
      flex-shrink: 0;
    }
    .brand-title { font-size: 16px; font-weight: 800; color: #0F172A; line-height: 1.2; }
    .brand-sub { font-size: 12px; font-weight: 700; color: #2563EB; margin-top: 2px; }
    .live-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px;
      background: #FFFFFF; border: 1px solid #E2E8F0; font-size: 11px; font-weight: 700; color: #16A34A;
    }
    .live-dot { width: 8px; height: 8px; border-radius: 999px; background: #16A34A; display: inline-block; }
    .card {
      background: #FFFFFF; border: 1px solid #E6EDF5; border-radius: 18px;
      box-shadow: 0 4px 18px rgba(15, 23, 42, 0.05); overflow: hidden; margin-bottom: 16px;
    }
    .banner {
      padding: 22px 20px; border-bottom: 1px solid ${bannerTheme.border};
      background: ${bannerTheme.bg}; display: flex; align-items: flex-start; gap: 14px;
    }
    .banner-badge {
      width: 46px; height: 46px; border-radius: 14px; background: ${bannerTheme.badgeBg};
      color: ${bannerTheme.badgeText}; display: flex; align-items: center; justify-content: center;
      font-size: 22px; font-weight: 800; flex-shrink: 0;
    }
    .verdict-pill {
      display: inline-block; font-size: 11px; font-weight: 800; letter-spacing: 0.05em;
      text-transform: uppercase; padding: 3px 10px; border-radius: 999px;
      background: ${bannerTheme.badgeBg}; color: ${bannerTheme.badgeText}; margin-bottom: 6px;
    }
    .banner h1 { font-size: 20px; font-weight: 800; color: ${bannerTheme.titleColor}; line-height: 1.25; }
    .banner p { font-size: 13px; color: ${bannerTheme.subColor}; margin-top: 5px; font-weight: 500; }
    .section { padding: 20px; }
    .grid-2 { display: grid; grid-template-columns: 1fr; gap: 12px; margin-bottom: 14px; }
    @media (min-width: 560px) { .grid-2 { grid-template-columns: 1fr 1fr; } }
    .info-box {
      padding: 14px; border-radius: 14px; background: #FAFBFD; border: 1px solid #E6EDF5;
    }
    .label {
      font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #64748B;
    }
    .value-lg { font-size: 15px; font-weight: 800; color: #0F172A; margin-top: 4px; }
    .sub { font-size: 12px; color: #475569; margin-top: 2px; }
    .status-chip {
      display: inline-block; font-size: 11px; font-weight: 800; padding: 3px 10px; border-radius: 999px;
    }
    .subject-box {
      padding: 14px 16px; border-radius: 14px; background: #FFFFFF; border: 1px solid #E6EDF5; margin-bottom: 14px;
    }
    .meta-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
    }
    .mono-ref {
      font-family: 'IBM Plex Mono', monospace; font-size: 12px; font-weight: 700; color: #2563EB;
    }
    .meta-dates { font-size: 12px; font-weight: 600; color: #64748B; }
    .subject-text { font-size: 15px; font-weight: 800; color: #0F172A; margin-top: 4px; }
    .trail-box {
      padding: 14px 16px; border-radius: 14px; background: #FFFFFF; border: 1px solid #E6EDF5; margin-bottom: 14px;
    }
    .step-row { display: flex; align-items: flex-start; gap: 12px; padding: 10px 0; }
    .step-border { border-top: 1px solid #EEF2F7; }
    .step-dot {
      width: 24px; height: 24px; border-radius: 999px; display: flex; align-items: center;
      justify-content: center; font-size: 12px; font-weight: 800; font-family: 'IBM Plex Mono', monospace;
      flex-shrink: 0; margin-top: 2px;
    }
    .step-body { flex: 1; min-width: 0; }
    .step-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .step-name { font-size: 13px; font-weight: 800; }
    .step-approver { font-weight: 500; color: #64748B; }
    .step-date { font-family: 'IBM Plex Mono', monospace; font-size: 11px; color: #64748B; margin-top: 2px; }
    .step-note { font-size: 12px; margin-top: 4px; }
    .crypto-box {
      padding: 14px 16px; border-radius: 14px; background: #F8FAFC; border: 1px solid #E6EDF5;
    }
    .crypto-row {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      font-size: 12px; margin-bottom: 6px; flex-wrap: wrap;
    }
    .crypto-label { font-weight: 600; color: #64748B; }
    .crypto-code { font-family: 'IBM Plex Mono', monospace; font-weight: 700; color: #2563EB; }
    .crypto-val { font-weight: 700; color: #0F172A; }
    .sha-line {
      font-family: 'IBM Plex Mono', monospace; font-size: 11px; color: #64748B;
      word-break: break-all; padding-top: 8px; border-top: 1px solid #E2E8F0;
    }
    .error-box {
      padding: 14px; border-radius: 12px; background: #FEF2F2; border: 1px solid #FECACA;
      color: #991B1B; font-family: 'IBM Plex Mono', monospace; font-size: 12px; margin-bottom: 12px;
    }
    .help-text { font-size: 13px; color: #64748B; }
    .actions {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      margin-bottom: 14px;
    }
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      padding: 10px 16px; border-radius: 12px; font-size: 13px; font-weight: 700;
      text-decoration: none; cursor: pointer; border: none; font-family: inherit;
    }
    .btn-primary { background: #13233A; color: #FFFFFF; }
    .btn-secondary { background: #FFFFFF; color: #0F172A; border: 1px solid #CBD5E1; }
    .lookup-card { padding: 18px 20px; }
    .lookup-form { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
    .lookup-input {
      flex: 1; min-width: 200px; padding: 10px 14px; border-radius: 12px;
      border: 1px solid #CBD5E1; font-family: 'IBM Plex Mono', monospace; font-size: 13px;
      background: #FAFBFD; color: #0F172A;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="header">
      <div class="brand">
        <div class="brand-icon">∞</div>
        <div>
          <div class="brand-title">Sri Sairam College of Engineering</div>
          <div class="brand-sub">Loopin Official Authority QR Verification</div>
        </div>
      </div>
      <span class="live-pill"><span class="live-dot"></span>Live Server Verified</span>
    </div>

    <div class="card">
      <div class="banner">
        <div class="banner-badge">${bannerTheme.icon}</div>
        <div>
          <div class="verdict-pill">${escapeHtml(bannerTheme.statusPill)}</div>
          <h1>${escapeHtml(resObj.title)}</h1>
          <p>${escapeHtml(resObj.reason)}</p>
        </div>
      </div>
      ${bodyCardHtml}
    </div>

    <div class="actions">
      <a class="btn btn-secondary" href="" onclick="window.location.reload(); return false;">↻ Refresh Live Status</a>
      <a class="btn btn-primary" href="/">Open Loopin Staff Portal →</a>
    </div>

    <div class="card lookup-card">
      <div class="label">Verify Another Official Letter Reference or Auth Code</div>
      <form class="lookup-form" method="GET" action="/verify">
        <input class="lookup-input" type="text" name="ref" placeholder="e.g., SEC-2026-OD-0941" value="" required />
        <button class="btn btn-primary" type="submit">Check Authenticity</button>
      </form>
    </div>
  </div>
</body>
</html>`;
}

async function startServer() {
  seedInitialRegistry();

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '4mb' }));

  activePort = await findAvailablePort(PREFERRED_PORT);
  if (activePort !== PREFERRED_PORT) {
    console.warn(`Port ${PREFERRED_PORT} is already in use by another process; using port ${activePort} instead.`);
  }

  // 1. Server origin info so client QR codes always encode a reachable host
  app.get('/api/server-info', (req, res) => {
    res.json({
      publicOrigin: resolvePublicOrigin(req),
      lanIp: getLocalLanIp(),
      port: activePort,
      registeredCount: registryByRef.size,
    });
  });

  // 2. Live sync endpoint: keeps server QR registry up to date with client actions
  app.post('/api/qr/sync', (req, res) => {
    const { user, requests } = req.body || {};
    const activeUser = user && user.name ? user : CURRENT_USER;

    if (Array.isArray(requests)) {
      for (const item of requests) {
        const ref = String(item?.referenceNumber || '').trim().toUpperCase();
        if (ref) {
          registryByRef.set(ref, {
            request: item,
            user: activeUser,
            updatedAt: new Date().toISOString(),
          });
        }
      }
      persistRegistryToDisk();
    }

    res.json({
      ok: true,
      count: registryByRef.size,
      publicOrigin: resolvePublicOrigin(req),
    });
  });

  // 3. JSON verification API
  app.get('/api/qr/verify/:ref', (req, res) => {
    const refParam = String(req.params.ref || '').trim();
    const sigParam = String(req.query.sig || '').trim();
    const entry = findRegistryEntry(refParam);

    const verification = verifyRequestAgainstRecord(
      refParam,
      sigParam,
      entry?.request || null,
      entry?.user || CURRENT_USER
    );

    res.json({
      ...verification,
      checkedAt: new Date().toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    });
  });

  // 4. Mobile-first Authority Scanned Verification Page (/verify/:ref?sig=... and /verify?ref=...)
  const handleVerifyPage = (req: express.Request, res: express.Response) => {
    const refParam = String(req.params.ref || req.query.ref || req.query.verify || '').trim();
    const sigParam = String(req.query.sig || '').trim();
    const entry = findRegistryEntry(refParam);

    const verification = verifyRequestAgainstRecord(
      refParam,
      sigParam,
      entry?.request || null,
      entry?.user || CURRENT_USER
    );

    const checkedAt = new Date().toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(renderAuthorityVerificationPage(verification, refParam, checkedAt));
  };

  app.get('/verify', handleVerifyPage);
  app.get('/verify/:ref', handleVerifyPage);

  // 5. Vite middleware in dev OR static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(activePort, '0.0.0.0', () => {
    console.log(`Loopin Staff Portal & Live QR Verification Server running on http://localhost:${activePort} (0.0.0.0:${activePort})`);
    console.log(`Reachable QR Origin: ${resolvePublicOrigin()}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Loopin server:', err);
  process.exit(1);
});
