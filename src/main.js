import {
  CURRENT_USER,
  INITIAL_REQUESTS,
  INITIAL_NOTIFICATIONS,
} from './data/mockData.js';
import { TEMPLATE_CATALOG } from './data/templateCatalog.js';
import { generateLetterContent, formatDateDisplay } from './utils/letterGenerator.js';
import { exportLetterToPDF } from './utils/pdfExport.js';
import {
  generateLetterQRDataUrl,
  getLetterAuthMeta,
  setQrBaseOrigin,
  verifyRequestAgainstRecord,
  verifyScannedParams,
} from './utils/qrAuth.js';

const STORAGE_KEY = 'loopin_faculty_portal_v2';

function loadPersistedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      Array.isArray(parsed.requests) &&
      Array.isArray(parsed.notifications) &&
      parsed.settings
    ) {
      return parsed;
    }
  } catch {
    // ignore storage read errors
  }
  return null;
}

const persisted = loadPersistedState();

// Application State
const state = {
  activeScreen: 'dashboard', // 'dashboard' | 'active' | 'templates' | 'notifications' | 'settings'
  isSidebarOpen: false,

  currentUser: { ...CURRENT_USER },
  requests: persisted ? persisted.requests : JSON.parse(JSON.stringify(INITIAL_REQUESTS)),
  notifications: persisted
    ? persisted.notifications
    : JSON.parse(JSON.stringify(INITIAL_NOTIFICATIONS)),

  // Dashboard Filters
  dashboardStatus: 'all', // 'all' | 'Active' | 'Approved' | 'Declined'
  dashboardSearch: '',

  // Templates Filters
  templatesGroup: 'all',
  templatesSearch: '',

  // Notifications Filter
  notifFilter: 'all', // 'all' | 'unread'

  // Request Detail Drawer
  selectedRequest: null,
  isPreviewOpen: false,
  previewTab: 'progress', // 'progress' | 'letter'
  confirmWithdrawId: null,

  // New Request Wizard Modal
  isModalOpen: false,
  modalStep: 1, // 1: Template | 2: Write Subject | 3: Supporting Details & Dates | 4: Done
  modalTemplate: TEMPLATE_CATALOG[0],
  modalSubject: '',
  modalSubjectError: '',
  modalSupportingDetails: '',
  modalSupportingDetailsError: '',
  modalExtraValues: {},
  modalStartDate: new Date().toISOString().split('T')[0],
  modalEndDate: new Date().toISOString().split('T')[0],
  modalDurationDays: 1,
  modalLetterExpanded: false,
  confirmedRequest: null,

  // QR Authenticity Verification Overlay
  verificationResult: null,
  verificationManualInput: '',
  qrDataUrls: {},

  // Profile Notification Preferences
  settings: persisted
    ? { emailNotif: true, smsNotif: true, autoSignature: true, ...persisted.settings }
    : {
        emailNotif: true,
        smsNotif: true,
        autoSignature: true,
      },
};

async function syncRequestsToServer() {
  try {
    await fetch('/api/qr/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user: state.currentUser,
        requests: state.requests,
      }),
    });
  } catch {
    // ignore offline/sync failures silently
  }
}

async function initLiveQrServer() {
  let originUpdated = false;
  try {
    const res = await fetch('/api/server-info');
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const info = await res.json();
      const currentHost = window.location.hostname;
      const isLocalhost = currentHost === 'localhost' || currentHost === '127.0.0.1';
      if (isLocalhost && info.publicOrigin && !info.publicOrigin.includes('localhost')) {
        setQrBaseOrigin(info.publicOrigin);
        state.qrDataUrls = {};
        originUpdated = true;
      } else if (window.location.origin) {
        setQrBaseOrigin(window.location.origin);
      }
    }
  } catch {
    // fallback to window.location.origin
  }

  await syncRequestsToServer();

  if (originUpdated && (state.isPreviewOpen || (state.isModalOpen && state.modalStep === 4))) {
    renderApp();
    return;
  }

  if (state.isPreviewOpen && state.selectedRequest) {
    ensureQRRenderedForRequest(state.selectedRequest);
  }
  if (state.isModalOpen && state.modalStep === 4 && state.confirmedRequest) {
    ensureQRRenderedForRequest(state.confirmedRequest);
  }
}

function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        requests: state.requests,
        notifications: state.notifications,
        settings: state.settings,
      })
    );
  } catch {
    // ignore storage write errors
  }
  syncRequestsToServer();
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getModalExtraDetailsList(tpl) {
  const fields = Array.isArray(tpl?.supportingFields) ? tpl.supportingFields : [];
  return fields
    .map((field) => ({
      key: field.key,
      label: field.label,
      value: (state.modalExtraValues[field.key] || '').trim(),
    }))
    .filter((item) => item.value.length > 0);
}

function ensureQRRenderedForRequest(req) {
  if (!req) return;
  const authMeta = getLetterAuthMeta(req, state.currentUser);
  const cacheKey = `${req.id}_${authMeta.shortSig}`;
  if (state.qrDataUrls[cacheKey]) {
    document.querySelectorAll(`[data-qr-key="${cacheKey}"]`).forEach((img) => {
      if (img.getAttribute('src') !== state.qrDataUrls[cacheKey]) {
        img.setAttribute('src', state.qrDataUrls[cacheKey]);
      }
    });
    return;
  }

  generateLetterQRDataUrl(req, state.currentUser, 320)
    .then((dataUrl) => {
      state.qrDataUrls[cacheKey] = dataUrl;
      document.querySelectorAll(`[data-qr-key="${cacheKey}"]`).forEach((img) => {
        img.setAttribute('src', dataUrl);
      });
    })
    .catch(() => {
      // ignore QR rendering failure
    });
}

function getGreetingAndClock() {
  const now = new Date();
  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const dateStr = now.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return { greeting, dateStr, timeStr };
}

function showToast(message) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className =
    'bg-[#13233A] text-white text-sm font-semibold px-4 py-3 rounded-xl shadow-lg flex items-center gap-2.5 transform transition-all duration-200 translate-y-2 opacity-0 border border-white/10';
  toast.innerHTML = `
    <i data-lucide="check-circle-2" class="w-4 h-4 text-[#60A5FA] shrink-0"></i>
    <span>${message}</span>
  `;
  container.appendChild(toast);
  refreshIcons();

  requestAnimationFrame(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  });

  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-y-2');
    setTimeout(() => toast.remove(), 250);
  }, 3200);
}

function navigateTo(screen) {
  state.activeScreen = screen;
  state.confirmWithdrawId = null;
  closeSidebar();
  renderApp();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openSidebar() {
  state.isSidebarOpen = true;
  const sidebar = document.getElementById('sidebar-drawer');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (sidebar && backdrop) {
    sidebar.classList.remove('-translate-x-full');
    sidebar.classList.add('translate-x-0');
    backdrop.classList.remove('hidden');
  }
}

function closeSidebar() {
  state.isSidebarOpen = false;
  const sidebar = document.getElementById('sidebar-drawer');
  const backdrop = document.getElementById('sidebar-backdrop');
  if (sidebar && backdrop) {
    sidebar.classList.add('-translate-x-full');
    sidebar.classList.remove('translate-x-0');
    backdrop.classList.add('hidden');
  }
}

// Loopin Semantic Status Chips (with blinking indicator strictly for Active)
function getStatusTextHtml(status) {
  if (status === 'Active') {
    return `
      <span class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] text-xs font-bold">
        <span class="relative flex h-2 w-2 shrink-0">
          <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#3B82F6] opacity-75"></span>
          <span class="relative inline-flex rounded-full h-2 w-2 bg-[#2563EB]"></span>
        </span>
        <span>Active</span>
      </span>
    `;
  }
  if (status === 'Approved') {
    return `
      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] text-xs font-bold">
        <i data-lucide="check-circle-2" class="w-3.5 h-3.5 text-[#16A34A] shrink-0"></i>
        <span>Approved</span>
      </span>
    `;
  }
  if (status === 'Declined') {
    return `
      <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] text-xs font-bold">
        <i data-lucide="x-circle" class="w-3.5 h-3.5 text-[#DC2626] shrink-0"></i>
        <span>Declined</span>
      </span>
    `;
  }
  return `
    <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0] text-xs font-semibold">
      <span>${status}</span>
    </span>
  `;
}

// Horizontal Step-by-Step Progress Bar
function getStepTrackerHtml(steps) {
  const stepsHtml = steps
    .map((step, idx) => {
      const isCompleted = step.status === 'completed';
      const isCurrent = step.status === 'current';
      const isRejected = step.status === 'rejected';

      let dotHtml = '';
      if (isCompleted) {
        dotHtml = `
          <div class="w-8 h-8 rounded-full bg-[#13233A] text-white flex items-center justify-center shrink-0">
            <i data-lucide="check" class="w-4 h-4"></i>
          </div>
        `;
      } else if (isCurrent) {
        dotHtml = `
          <div class="relative flex items-center justify-center w-8 h-8 shrink-0">
            <span class="animate-ping absolute inline-flex h-6 w-6 rounded-full bg-[#3B82F6]/35 opacity-75"></span>
            <div class="relative w-8 h-8 rounded-full bg-[#EFF6FF] border-2 border-[#2563EB] flex items-center justify-center">
              <span class="w-2.5 h-2.5 rounded-full bg-[#2563EB]"></span>
            </div>
          </div>
        `;
      } else if (isRejected) {
        dotHtml = `
          <div class="w-8 h-8 rounded-full bg-[#FEF2F2] border-2 border-[#DC2626] text-[#DC2626] flex items-center justify-center shrink-0">
            <i data-lucide="x" class="w-4 h-4"></i>
          </div>
        `;
      } else {
        dotHtml = `
          <div class="w-8 h-8 rounded-full bg-[#F8FAFC] border border-[#CBD5E1] text-[#94A3B8] flex items-center justify-center text-xs font-mono font-semibold shrink-0">
            ${idx + 1}
          </div>
        `;
      }

      const lineHtml =
        idx < steps.length - 1
          ? `<div class="flex-1 h-[2px] mx-2.5 ${isCompleted ? 'bg-[#13233A]' : 'bg-[#E2E8F0]'}"></div>`
          : '';

      const labelClass = isCurrent
        ? 'font-bold text-[#2563EB]'
        : isCompleted
        ? 'font-bold text-[#0F172A]'
        : 'font-medium text-[#64748B]';

      return `
        <div class="flex items-center ${idx < steps.length - 1 ? 'flex-1' : 'shrink-0'}">
          <div class="flex flex-col items-center">
            ${dotHtml}
            <span class="text-xs mt-2 whitespace-nowrap ${labelClass}">${step.name}</span>
          </div>
          ${lineHtml}
        </div>
      `;
    })
    .join('');

  return `<div class="flex items-start w-full pt-1">${stepsHtml}</div>`;
}

// =========================================================================
// 1. DASHBOARD VIEW — Separate Floating Loopin Cards + Circular Icons
// =========================================================================
function renderDashboard() {
  const { greeting, dateStr, timeStr } = getGreetingAndClock();
  const totalCount = state.requests.length;
  const activeCount = state.requests.filter((r) => r.status === 'Active').length;
  const approvedCount = state.requests.filter((r) => r.status === 'Approved').length;
  const declinedCount = state.requests.filter(
    (r) => r.status === 'Declined' || r.status === 'Withdrawn'
  ).length;

  const filtered = state.requests.filter((req) => {
    if (state.dashboardStatus === 'Active' && req.status !== 'Active') return false;
    if (state.dashboardStatus === 'Approved' && req.status !== 'Approved') return false;
    if (
      state.dashboardStatus === 'Declined' &&
      req.status !== 'Declined' &&
      req.status !== 'Withdrawn'
    ) {
      return false;
    }

    if (state.dashboardSearch.trim()) {
      const q = state.dashboardSearch.toLowerCase();
      return (
        req.reason.toLowerCase().includes(q) ||
        req.category.toLowerCase().includes(q) ||
        req.referenceNumber.toLowerCase().includes(q) ||
        req.currentApprover.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const rowsHtml = filtered
    .map((req) => {
      const dates =
        req.startDate === req.endDate
          ? formatDateDisplay(req.startDate)
          : `${formatDateDisplay(req.startDate)} – ${formatDateDisplay(req.endDate)}`;

      return `
        <tr class="hover:bg-[#F8FAFC] transition-colors">
          <td class="py-4 px-6 align-middle whitespace-nowrap">
            <span class="font-mono text-xs font-bold text-[#0F172A] tabular-nums">
              ${req.referenceNumber}
            </span>
          </td>
          <td class="py-4 px-6 align-middle">
            <button
              type="button"
              data-action="open-request"
              data-req-id="${req.id}"
              class="text-left group focus:outline-none cursor-pointer block"
            >
              <div class="text-sm font-bold text-[#0F172A] group-hover:text-[#2563EB] transition-colors leading-snug">
                ${escapeHtml(req.reason)}
              </div>
              <div class="text-xs text-[#64748B] font-medium mt-0.5">
                ${escapeHtml(req.category)}
              </div>
            </button>
          </td>
          <td class="py-4 px-6 align-middle whitespace-nowrap">
            <div class="text-sm font-medium text-[#334155] tabular-nums">${dates}</div>
            <div class="text-xs text-[#64748B] mt-0.5 tabular-nums">${req.durationDays} ${req.durationDays === 1 ? 'day' : 'days'}</div>
          </td>
          <td class="py-4 px-6 align-middle">
            <div class="text-sm font-semibold text-[#0F172A]">${req.currentApprover}</div>
            <div class="text-xs text-[#64748B] mt-0.5">${req.statusSentence}</div>
          </td>
          <td class="py-4 px-6 align-middle whitespace-nowrap">
            ${getStatusTextHtml(req.status)}
          </td>
          <td class="py-4 px-6 align-middle text-right whitespace-nowrap">
            <div class="inline-flex items-center gap-3">
              <button
                type="button"
                data-action="download-req-pdf"
                data-req-id="${req.id}"
                class="p-2 rounded-lg text-[#64748B] hover:text-[#13233A] hover:bg-[#EEF4FF] transition-colors cursor-pointer"
                title="Download PDF"
              >
                <i data-lucide="download" class="w-4 h-4"></i>
              </button>
              <button
                type="button"
                data-action="open-request"
                data-req-id="${req.id}"
                class="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB] hover:text-[#13233A] transition-colors cursor-pointer"
              >
                <i data-lucide="eye" class="w-4 h-4"></i>
                <span>Inspect</span>
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  const tableContentHtml =
    filtered.length === 0
      ? `
        <div class="py-16 px-6 text-center">
          <div class="w-12 h-12 rounded-2xl bg-[#F4F7FB] text-[#94A3B8] flex items-center justify-center mx-auto mb-3">
            <i data-lucide="file-text" class="w-6 h-6"></i>
          </div>
          <p class="text-base font-bold text-[#0F172A]">No requests found</p>
          <p class="text-sm text-[#64748B] mt-1">There are no requests matching this filter yet.</p>
          <button
            type="button"
            data-action="go-templates"
            class="mt-4 inline-flex items-center gap-1.5 text-sm font-bold text-[#2563EB] hover:underline cursor-pointer"
          >
            <i data-lucide="plus" class="w-4 h-4"></i>
            <span>Draft a New Letter Now</span>
          </button>
        </div>
      `
      : `
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead>
              <tr class="border-b border-[#E6EDF5] text-[11px] font-bold uppercase tracking-wider text-[#64748B] bg-[#FAFBFD]">
                <th class="py-3.5 px-6">Request ID</th>
                <th class="py-3.5 px-6">Template / Subject</th>
                <th class="py-3.5 px-6">Dates</th>
                <th class="py-3.5 px-6">Approval Stage & Signatory</th>
                <th class="py-3.5 px-6">Status</th>
                <th class="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[#EEF2F7]">
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      `;

  const kpiCard = ({ statusKey, label, count, caption, icon, iconBg, iconColor, captionColor, showPulse }) => {
    const isSelected = state.dashboardStatus === statusKey;
    return `
      <button
        type="button"
        data-action="set-dash-status"
        data-status="${statusKey}"
        class="loopin-card p-5 text-left transition-all flex items-center gap-4 focus:outline-none cursor-pointer ${
          isSelected
            ? '!border-[#60A5FA] ring-2 ring-[#3B82F6]/15'
            : 'hover:!border-[#BFDBFE]'
        }"
      >
        <div class="w-12 h-12 rounded-full ${iconBg} ${iconColor} flex items-center justify-center shrink-0 relative">
          <i data-lucide="${icon}" class="w-5 h-5"></i>
          ${
            showPulse && count > 0
              ? `
                <span class="absolute -top-0.5 -right-0.5 flex h-3 w-3">
                  <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#3B82F6] opacity-75"></span>
                  <span class="relative inline-flex rounded-full h-3 w-3 bg-[#2563EB] border-2 border-white"></span>
                </span>
              `
              : ''
          }
        </div>
        <div class="min-w-0">
          <div class="text-xs font-semibold text-[#64748B] truncate">${label}</div>
          <div class="text-2xl sm:text-3xl font-extrabold text-[#0F172A] font-mono tabular-nums leading-tight mt-0.5">
            ${count}
          </div>
          <div class="text-xs font-semibold mt-1 truncate ${captionColor}">${caption}</div>
        </div>
      </button>
    `;
  };

  return `
    <div class="space-y-6">
      <!-- 1. Separate Floating Greeting & My Requests Header Card -->
      <section class="loopin-card p-6 sm:p-7">
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div>
            <h1 class="text-2xl sm:text-[28px] font-extrabold text-[#0F172A] tracking-tight leading-tight">
              ${greeting}, ${state.currentUser.name}
            </h1>
            <p class="text-sm text-[#64748B] font-medium mt-1.5">
              ${state.currentUser.designation} · ${state.currentUser.department}
            </p>
          </div>

          <div class="flex items-center gap-4 flex-wrap">
            <div class="hidden sm:flex items-center gap-2.5 text-right pr-2">
              <div class="w-9 h-9 rounded-xl bg-[#F4F7FB] text-[#64748B] flex items-center justify-center">
                <i data-lucide="calendar" class="w-4 h-4"></i>
              </div>
              <div>
                <div class="text-xs font-bold text-[#0F172A]">${dateStr}</div>
                <div class="text-xs text-[#64748B] font-mono tabular-nums">${timeStr}</div>
              </div>
            </div>

            <button
              type="button"
              data-action="go-templates"
              class="px-5 py-2.5 rounded-xl bg-[#13233A] hover:bg-[#1E3554] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shadow-xs cursor-pointer"
            >
              <i data-lucide="plus" class="w-4 h-4"></i>
              <span>New Request Letter</span>
            </button>
          </div>
        </div>
      </section>

      <!-- 2. Four Separate Floating KPI Metric Cards -->
      <section class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        ${kpiCard({
          statusKey: 'all',
          label: 'Total Requests',
          count: totalCount,
          caption: 'All filed letters',
          icon: 'file-text',
          iconBg: 'bg-[#EEF4FF]',
          iconColor: 'text-[#2563EB]',
          captionColor: 'text-[#64748B]',
          showPulse: false,
        })}
        ${kpiCard({
          statusKey: 'Active',
          label: 'Active Requests',
          count: activeCount,
          caption: `${activeCount} in review`,
          icon: 'clock',
          iconBg: 'bg-[#EFF6FF]',
          iconColor: 'text-[#2563EB]',
          captionColor: 'text-[#2563EB]',
          showPulse: true,
        })}
        ${kpiCard({
          statusKey: 'Approved',
          label: 'Approved',
          count: approvedCount,
          caption: 'Sanctioned letters',
          icon: 'check-circle-2',
          iconBg: 'bg-[#ECFDF5]',
          iconColor: 'text-[#16A34A]',
          captionColor: 'text-[#15803D]',
          showPulse: false,
        })}
        ${kpiCard({
          statusKey: 'Declined',
          label: 'Declined / Closed',
          count: declinedCount,
          caption: 'Returned or withdrawn',
          icon: 'x-circle',
          iconBg: 'bg-[#FEF2F2]',
          iconColor: 'text-[#DC2626]',
          captionColor: 'text-[#64748B]',
          showPulse: false,
        })}
      </section>

      <!-- 3. Separate Floating Filter & Search Bar Card -->
      <section class="loopin-card px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div class="inline-flex items-center gap-1 p-1 bg-[#F4F7FB] rounded-xl self-start overflow-x-auto max-w-full">
          <button
            type="button"
            data-action="set-dash-status"
            data-status="all"
            class="px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              state.dashboardStatus === 'all'
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }"
          >
            All (${totalCount})
          </button>
          <button
            type="button"
            data-action="set-dash-status"
            data-status="Active"
            class="px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
              state.dashboardStatus === 'Active'
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }"
          >
            <span class="w-2 h-2 rounded-full bg-[#F59E0B] shrink-0"></span>
            <span>Active (${activeCount})</span>
          </button>
          <button
            type="button"
            data-action="set-dash-status"
            data-status="Approved"
            class="px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              state.dashboardStatus === 'Approved'
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }"
          >
            Approved (${approvedCount})
          </button>
          <button
            type="button"
            data-action="set-dash-status"
            data-status="Declined"
            class="px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              state.dashboardStatus === 'Declined'
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }"
          >
            Declined (${declinedCount})
          </button>
        </div>

        <div class="relative w-full sm:w-72">
          <i data-lucide="search" class="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94A3B8]"></i>
          <input
            type="text"
            id="dash-search-input"
            value="${state.dashboardSearch}"
            placeholder="Search my requests..."
            class="w-full pl-9 pr-3.5 py-2 text-sm rounded-xl bg-[#FAFBFD] border border-[#E2E8F0] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#3B82F6]"
          />
        </div>
      </section>

      <!-- 4. Separate Floating Requests Table Card -->
      <section class="loopin-card overflow-hidden">
        <div class="px-6 py-4 border-b border-[#E6EDF5] flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <h2 class="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight">
              My Submitted Requests
            </h2>
          </div>

          ${
            activeCount > 0
              ? `
                <button
                  type="button"
                  data-action="nav-screen"
                  data-screen="active"
                  class="text-xs sm:text-sm font-bold text-[#2563EB] hover:text-[#13233A] inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <span>Active Tracker</span>
                  <i data-lucide="arrow-right" class="w-4 h-4"></i>
                </button>
              `
              : ''
          }
        </div>

        ${tableContentHtml}
      </section>
    </div>
  `;
}


// =========================================================================
// 2. ACTIVE REQUESTS VIEW — Clean Live Progress Cards
// =========================================================================
function renderActiveRequests() {
  const activeRequests = state.requests.filter((r) => r.status === 'Active');

  const cardsHtml =
    activeRequests.length === 0
      ? `
        <div class="loopin-card p-14 text-center">
          <div class="w-12 h-12 rounded-2xl bg-[#ECFDF5] text-[#16A34A] flex items-center justify-center mx-auto mb-3">
            <i data-lucide="check-circle-2" class="w-6 h-6"></i>
          </div>
          <h2 class="text-lg font-bold text-[#0F172A]">No Active Requests</h2>
          <p class="text-sm text-[#64748B] mt-1">All your submitted requests have been cleared.</p>
          <button
            type="button"
            data-action="go-templates"
            class="mt-5 px-5 py-2.5 text-sm font-semibold rounded-xl bg-[#13233A] text-white hover:bg-[#1E3554] transition-colors cursor-pointer"
          >
            Browse Request Templates
          </button>
        </div>
      `
      : activeRequests
          .map((req) => {
            const dates =
              req.startDate === req.endDate
                ? formatDateDisplay(req.startDate)
                : `${formatDateDisplay(req.startDate)} – ${formatDateDisplay(req.endDate)}`;

            const isConfirming = state.confirmWithdrawId === req.id;

            return `
              <div class="loopin-card p-6 space-y-6">
                <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div class="space-y-2.5 flex-1 min-w-0">
                    <div class="flex items-center gap-2.5 flex-wrap">
                      ${getStatusTextHtml(req.status)}
                      <span class="font-mono text-xs font-bold text-[#64748B] tabular-nums">${escapeHtml(req.referenceNumber)}</span>
                      <button
                        type="button"
                        data-action="copy-ref"
                        data-ref="${escapeHtml(req.referenceNumber)}"
                        class="text-[#94A3B8] hover:text-[#2563EB] p-1 rounded-lg transition-colors cursor-pointer"
                        title="Copy reference number"
                      >
                        <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                      </button>
                    </div>

                    <h2 class="text-xl font-extrabold text-[#0F172A] leading-snug">
                      ${escapeHtml(req.reason)}
                    </h2>

                    <div class="text-sm text-[#64748B] flex items-center gap-3 flex-wrap">
                      <span class="inline-flex items-center gap-1.5 font-semibold text-[#334155]">
                        <i data-lucide="tag" class="w-3.5 h-3.5 text-[#2563EB]"></i>
                        ${escapeHtml(req.category)}
                      </span>
                      <span class="inline-flex items-center gap-1.5 tabular-nums">
                        <i data-lucide="calendar" class="w-3.5 h-3.5 text-[#2563EB]"></i>
                        ${dates} (${req.durationDays} ${req.durationDays === 1 ? 'day' : 'days'})
                      </span>
                    </div>
                  </div>

                  <div class="shrink-0 sm:text-right px-3.5 py-2.5 rounded-xl bg-[#EFF6FF]/60 border border-[#DBEAFE]">
                    <span class="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] block">Pending With</span>
                    <span class="text-xs sm:text-sm font-bold text-[#0F172A] mt-0.5 block">${escapeHtml(req.currentApprover)}</span>
                  </div>
                </div>

                <!-- Step Progress Bar -->
                <div class="p-4 rounded-xl bg-[#F8FAFC] border border-[#E6EDF5] overflow-x-auto">
                  ${getStepTrackerHtml(req.steps)}
                </div>

                <!-- Bottom Action Row (Letter Option + QR + PDF + Inspect) -->
                <div class="pt-4 border-t border-[#EEF2F7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span class="text-xs text-[#64748B] inline-flex items-center gap-1.5">
                    <i data-lucide="clock" class="w-3.5 h-3.5 text-[#94A3B8]"></i>
                    Submitted <span class="font-mono font-semibold text-[#334155] tabular-nums">${formatDateDisplay(req.submittedAt)}</span>
                    <span class="mx-1">·</span>
                    Est. <span class="font-mono font-semibold text-[#334155]">${escapeHtml(req.estimatedTime)}</span>
                  </span>

                  <div class="flex items-center gap-2 flex-wrap">
                    ${
                      isConfirming
                        ? `
                          <span class="text-xs font-semibold text-[#475569]">Withdraw this request?</span>
                          <button
                            type="button"
                            data-action="confirm-withdraw"
                            data-req-id="${req.id}"
                            class="px-3.5 py-1.5 text-xs font-bold rounded-xl bg-[#13233A] text-white hover:bg-[#1E3554] transition-colors cursor-pointer"
                          >
                            Yes, Withdraw
                          </button>
                          <button
                            type="button"
                            data-action="cancel-withdraw"
                            class="px-3.5 py-1.5 text-xs font-semibold rounded-xl border border-[#CBD5E1] text-[#475569] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                        `
                        : `
                          <button
                            type="button"
                            data-action="ask-withdraw"
                            data-req-id="${req.id}"
                            class="px-3 py-2 text-xs font-bold rounded-xl text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                          >
                            Withdraw
                          </button>
                          <button
                            type="button"
                            data-action="open-request-letter"
                            data-req-id="${req.id}"
                            class="px-3.5 py-2 text-xs font-bold rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:bg-[#DBEAFE] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
                            <span>View Letter</span>
                          </button>
                          <button
                            type="button"
                            data-action="download-req-pdf"
                            data-req-id="${req.id}"
                            class="px-3.5 py-2 text-xs font-bold rounded-xl border border-[#E2E8F0] text-[#334155] hover:bg-[#F4F7FB] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <i data-lucide="download" class="w-3.5 h-3.5"></i>
                            <span>PDF</span>
                          </button>
                          <button
                            type="button"
                            data-action="open-request"
                            data-req-id="${req.id}"
                            class="px-4 py-2 text-xs font-bold rounded-xl bg-[#13233A] text-white hover:bg-[#1E3554] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                            <span>Inspect</span>
                          </button>
                        `
                    }
                  </div>
                </div>
              </div>
            `;
          })
          .join('');

  return `
    <div class="space-y-6">
      <section class="loopin-card p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl sm:text-[28px] font-extrabold text-[#0F172A] tracking-tight">
            Active Requests
          </h1>
          <p class="text-sm text-[#64748B] font-medium mt-1">
            ${activeRequests.length} request${activeRequests.length === 1 ? '' : 's'} currently moving through institutional approval
          </p>
        </div>

        <button
          type="button"
          data-action="go-templates"
          class="self-start sm:self-auto px-5 py-2.5 rounded-xl bg-[#13233A] hover:bg-[#1E3554] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <i data-lucide="plus" class="w-4 h-4"></i>
          <span>New Request Letter</span>
        </button>
      </section>

      <div class="space-y-5">
        ${cardsHtml}
      </div>
    </div>
  `;
}

// =========================================================================
// 3. TEMPLATES VIEW — Adapted from Screenshot 2 (Bold Headings, NO Descriptions)
// =========================================================================
function renderTemplates() {
  const groups = ['Leave & OD', 'Research & Grants', 'Campus & Events'];

  const filtered = TEMPLATE_CATALOG.filter((tpl) => {
    if (state.templatesGroup !== 'all' && tpl.group !== state.templatesGroup) return false;
    if (state.templatesSearch.trim()) {
      const q = state.templatesSearch.toLowerCase();
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q) ||
        tpl.group.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const groupBadgeStyle = (grp) => {
    if (grp === 'Leave & OD') return 'bg-[#EFF6FF] text-[#2563EB]';
    if (grp === 'Research & Grants') return 'bg-[#ECFDF5] text-[#15803D]';
    return 'bg-[#F5F3FF] text-[#7C3AED]';
  };

  const cardsHtml = filtered
    .map((tpl) => {
      let iconName = 'file-text';
      if (tpl.category === 'OD') iconName = 'briefcase';
      else if (tpl.category === 'Casual Leave') iconName = 'calendar-check';
      else if (tpl.category === 'Sabbatical') iconName = 'graduation-cap';
      else if (tpl.category === 'Funded Project') iconName = 'microscope';
      else if (tpl.category === 'Patent Filing' || tpl.category === 'Publication Incentive') iconName = 'award';
      else if (tpl.category === 'College Events') iconName = 'building-2';

      return `
        <div class="loopin-card p-6 hover:!border-[#93C5FD] transition-all flex flex-col justify-between gap-6">
          <div class="space-y-3.5">
            <div class="flex items-start justify-between gap-3">
              <div class="w-10 h-10 rounded-full bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center shrink-0">
                <i data-lucide="${iconName}" class="w-5 h-5"></i>
              </div>
              <span class="text-xs font-mono font-semibold text-[#64748B] tabular-nums">
                ${tpl.estimatedTime}
              </span>
            </div>

            <h2 class="text-lg font-extrabold text-[#0F172A] leading-snug">
              ${tpl.name}
            </h2>

            <div class="text-xs font-medium text-[#64748B] flex items-center gap-1.5">
              <i data-lucide="route" class="w-3.5 h-3.5 text-[#94A3B8] shrink-0"></i>
              <span class="truncate">${tpl.route.join(' → ')}</span>
            </div>
          </div>

          <div class="pt-4 border-t border-[#EEF2F7] flex items-center justify-between gap-3">
            <span class="px-3 py-1 rounded-full text-xs font-semibold ${groupBadgeStyle(tpl.group)}">
              ${tpl.group}
            </span>

            <button
              type="button"
              data-action="apply-template"
              data-tpl-id="${tpl.id}"
              class="px-4 py-2 rounded-xl bg-[#13233A] hover:bg-[#1E3554] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <i data-lucide="send" class="w-3.5 h-3.5"></i>
              <span>Request Letter</span>
            </button>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="space-y-6">
      <!-- Soft Blue Gradient Header Banner (Matching Screenshot 2) -->
      <section class="bg-gradient-to-r from-[#F4F8FF] via-[#EDF4FF] to-[#E5EFFF] border border-[#DCE8FA] rounded-2xl p-6 sm:p-8 flex items-center justify-between gap-6 overflow-hidden">
        <div>
          <h1 class="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">
            Request Letter
          </h1>
          <p class="text-sm sm:text-base text-[#475569] font-medium mt-1.5">
            Choose a template and submit your official request.
          </p>
        </div>

        <!-- Clean Paper-Plane & Letter SVG Accent -->
        <div class="hidden sm:block shrink-0" aria-hidden="true">
          <svg width="132" height="72" viewBox="0 0 132 72" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 58C2 42 12 22 36 22C58 22 70 36 92 30C104 26 112 18 118 12" stroke="#93C5FD" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>
            <rect x="42" y="26" width="42" height="34" rx="6" fill="#2563EB"/>
            <rect x="48" y="14" width="30" height="26" rx="4" fill="#FFFFFF" stroke="#BFDBFE" stroke-width="1.5"/>
            <line x1="54" y1="22" x2="72" y2="22" stroke="#2563EB" stroke-width="2" stroke-linecap="round"/>
            <line x1="54" y1="28" x2="68" y2="28" stroke="#93C5FD" stroke-width="2" stroke-linecap="round"/>
            <path d="M42 32L63 45L84 32" stroke="#60A5FA" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M108 14L124 8L118 24L114 17L108 14Z" fill="#3B82F6"/>
          </svg>
        </div>
      </section>

      <!-- Separate Search & Category Filter Card -->
      <section class="loopin-card p-3.5 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3.5">
        <div class="relative flex-1">
          <i data-lucide="search" class="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94A3B8]"></i>
          <input
            type="text"
            id="tpl-search-input"
            value="${state.templatesSearch}"
            placeholder="Search for templates..."
            class="w-full pl-9 pr-3.5 py-2 text-sm rounded-xl bg-[#FAFBFD] border border-[#E2E8F0] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#3B82F6]"
          />
        </div>

        <div class="inline-flex items-center gap-1 p-1 bg-[#F4F7FB] rounded-xl overflow-x-auto max-w-full">
          <button
            type="button"
            data-action="set-tpl-group"
            data-group="all"
            class="px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              state.templatesGroup === 'all'
                ? 'bg-white text-[#0F172A] shadow-xs'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }"
          >
            All Categories (${TEMPLATE_CATALOG.length})
          </button>
          ${groups
            .map((grp) => {
              const count = TEMPLATE_CATALOG.filter((t) => t.group === grp).length;
              return `
                <button
                  type="button"
                  data-action="set-tpl-group"
                  data-group="${grp}"
                  class="px-3.5 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    state.templatesGroup === grp
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }"
                >
                  ${grp} (${count})
                </button>
              `;
            })
            .join('')}
        </div>
      </section>

      ${
        filtered.length === 0
          ? `<div class="loopin-card p-12 text-center text-sm text-[#64748B]">No matching templates found.</div>`
          : `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">${cardsHtml}</div>`
      }
    </div>
  `;
}

// =========================================================================
// 4. NOTIFICATIONS VIEW — Updates on Staff Requests
// =========================================================================
function renderNotifications() {
  const unreadCount = state.notifications.filter((n) => !n.read).length;
  const visible =
    state.notifFilter === 'unread'
      ? state.notifications.filter((n) => !n.read)
      : state.notifications;

  const listHtml =
    visible.length === 0
      ? `
        <div class="loopin-card p-14 text-center">
          <div class="w-12 h-12 rounded-2xl bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center mx-auto mb-3">
            <i data-lucide="bell" class="w-6 h-6"></i>
          </div>
          <p class="text-base font-bold text-[#0F172A]">You're all caught up</p>
          <p class="text-sm text-[#64748B] mt-1">Updates from HoD, Dean, and Principal will appear here.</p>
        </div>
      `
      : `
        <div class="loopin-card divide-y divide-[#EEF2F7] overflow-hidden">
          ${visible
            .map((notif) => {
              let iconName = 'bell';
              let iconStyle = 'bg-[#EEF4FF] text-[#2563EB]';
              if (notif.type === 'approved') {
                iconName = 'check-circle-2';
                iconStyle = 'bg-[#ECFDF5] text-[#16A34A]';
              } else if (notif.type === 'declined') {
                iconName = 'x-circle';
                iconStyle = 'bg-[#FEF2F2] text-[#DC2626]';
              } else if (notif.type === 'update') {
                iconName = 'arrow-right-circle';
                iconStyle = 'bg-[#EEF4FF] text-[#2563EB]';
              }

              return `
                <button
                  type="button"
                  data-action="open-notification"
                  data-notif-id="${notif.id}"
                  class="w-full text-left p-5 flex items-start gap-4 transition-colors hover:bg-[#F8FAFC] focus:outline-none cursor-pointer ${
                    notif.read ? 'bg-white' : 'bg-[#F8FBFF]'
                  }"
                >
                  <div class="w-10 h-10 rounded-full ${iconStyle} flex items-center justify-center shrink-0 mt-0.5">
                    <i data-lucide="${iconName}" class="w-5 h-5"></i>
                  </div>

                  <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between gap-3">
                      <span class="text-sm sm:text-base font-bold text-[#0F172A] leading-snug">
                        ${escapeHtml(notif.title)}
                      </span>
                      <span class="text-xs font-mono text-[#64748B] shrink-0 tabular-nums">
                        ${escapeHtml(notif.timestamp)}
                      </span>
                    </div>
                    <p class="text-sm text-[#475569] mt-1 leading-relaxed">
                      ${escapeHtml(notif.message)}
                    </p>
                    <div class="text-xs text-[#64748B] mt-2 flex items-center gap-2">
                      <span class="font-mono font-semibold text-[#2563EB]">${notif.referenceNumber}</span>
                      ${
                        !notif.read
                          ? `<span class="w-1.5 h-1.5 rounded-full bg-[#2563EB]"></span><span class="font-bold text-[#2563EB]">New</span>`
                          : ''
                      }
                    </div>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      `;

  return `
    <div class="space-y-6">
      <section class="loopin-card p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl sm:text-[28px] font-extrabold text-[#0F172A] tracking-tight">
            Notifications
          </h1>
          <p class="text-sm text-[#64748B] font-medium mt-1">
            Updates whenever an approving authority reviews or acts on your requests
          </p>
        </div>

        ${
          unreadCount > 0
            ? `
              <button
                type="button"
                data-action="mark-all-read"
                class="self-start sm:self-auto px-4 py-2 text-xs font-bold rounded-xl border border-[#CBD5E1] bg-white text-[#13233A] hover:bg-[#F4F7FB] transition-colors cursor-pointer"
              >
                Mark all as read
              </button>
            `
            : ''
        }
      </section>

      <section class="loopin-card px-5 py-3 flex items-center justify-between">
        <div class="inline-flex items-center gap-1 p-1 bg-[#F4F7FB] rounded-xl">
          <button
            type="button"
            data-action="set-notif-filter"
            data-filter="all"
            class="px-4 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              state.notifFilter === 'all' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B] hover:text-[#0F172A]'
            }"
          >
            All (${state.notifications.length})
          </button>
          <button
            type="button"
            data-action="set-notif-filter"
            data-filter="unread"
            class="px-4 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
              state.notifFilter === 'unread' ? 'bg-white text-[#0F172A] shadow-xs' : 'text-[#64748B] hover:text-[#0F172A]'
            }"
          >
            Unread (${unreadCount})
          </button>
        </div>
      </section>

      ${listHtml}
    </div>
  `;
}

// =========================================================================
// 5. PROFILE & SETTINGS VIEW
// =========================================================================
function renderSettings() {
  const u = state.currentUser;
  const s = state.settings;

  const toggleRow = (key, title, subtitle) => `
    <div class="flex items-center justify-between gap-4 py-4">
      <div>
        <div class="text-sm sm:text-base font-bold text-[#0F172A]">${title}</div>
        <div class="text-xs sm:text-sm text-[#64748B] mt-0.5">${subtitle}</div>
      </div>
      <button
        type="button"
        data-action="toggle-setting"
        data-key="${key}"
        class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${
          s[key] ? 'bg-[#13233A]' : 'bg-[#CBD5E1]'
        }"
        aria-pressed="${s[key]}"
      >
        <span class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
          s[key] ? 'translate-x-5' : 'translate-x-0'
        }"></span>
      </button>
    </div>
  `;

  return `
    <div class="space-y-6 max-w-4xl">
      <section class="loopin-card p-6 sm:p-7">
        <h1 class="text-2xl sm:text-[28px] font-extrabold text-[#0F172A] tracking-tight">
          Settings & Faculty Profile
        </h1>
        <p class="text-sm text-[#64748B] font-medium mt-1">
          Your institutional profile details auto-filled into every generated request letter
        </p>
      </section>

      <section class="loopin-card p-6 space-y-5">
        <div class="flex items-center gap-3 pb-4 border-b border-[#EEF2F7]">
          <div class="w-10 h-10 rounded-full bg-[#EEF4FF] text-[#2563EB] flex items-center justify-center">
            <i data-lucide="user" class="w-5 h-5"></i>
          </div>
          <h2 class="text-base font-extrabold text-[#0F172A]">Staff Information</h2>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
          <div>
            <span class="text-xs font-semibold text-[#64748B] block">Full Name</span>
            <span class="font-bold text-[#0F172A] text-base mt-0.5 block">${u.name}</span>
          </div>
          <div>
            <span class="text-xs font-semibold text-[#64748B] block">Employee ID</span>
            <span class="font-mono font-bold text-[#2563EB] text-base mt-0.5 block">${u.employeeCode}</span>
          </div>
          <div>
            <span class="text-xs font-semibold text-[#64748B] block">Designation</span>
            <span class="font-semibold text-[#0F172A] mt-0.5 block">${u.designation}</span>
          </div>
          <div>
            <span class="text-xs font-semibold text-[#64748B] block">Department</span>
            <span class="font-semibold text-[#0F172A] mt-0.5 block">${u.department}</span>
          </div>
          <div>
            <span class="text-xs font-semibold text-[#64748B] block">Official Email</span>
            <span class="font-medium text-[#334155] mt-0.5 block">${u.email}</span>
          </div>
          <div>
            <span class="text-xs font-semibold text-[#64748B] block">Room / Cabin</span>
            <span class="font-medium text-[#334155] mt-0.5 block">${u.cabin}</span>
          </div>
        </div>
      </section>

      <section class="loopin-card px-6 py-2 divide-y divide-[#EEF2F7]">
        ${toggleRow('emailNotif', 'Email Updates', 'Receive email notifications when your request is approved or updated')}
        ${toggleRow('smsNotif', 'SMS Alerts', 'Get instant SMS alerts for urgent approval changes')}
        ${toggleRow('autoSignature', 'Auto-Attach Faculty Signature', 'Include your verified digital sign-off on generated request PDFs')}
      </section>
    </div>
  `;
}

// =========================================================================
// REQUEST DETAIL SLIDE-OVER DRAWER
// =========================================================================
function renderPreviewDrawer() {
  const drawerContainer = document.getElementById('preview-drawer-container');
  if (!drawerContainer) return;

  if (!state.isPreviewOpen || !state.selectedRequest) {
    drawerContainer.innerHTML = '';
    return;
  }

  const req = state.selectedRequest;
  const user = state.currentUser;
  const dates =
    req.startDate === req.endDate
      ? formatDateDisplay(req.startDate)
      : `${formatDateDisplay(req.startDate)} – ${formatDateDisplay(req.endDate)}`;

  const timelineHtml = req.steps
    .map((step, idx) => {
      const isCompleted = step.status === 'completed';
      const isCurrent = step.status === 'current';
      const isRejected = step.status === 'rejected';

      return `
        <div class="flex gap-4">
          <div class="flex flex-col items-center">
            <div class="w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
              isCompleted
                ? 'bg-[#13233A] text-white'
                : isCurrent
                ? 'bg-[#EFF6FF] border-2 border-[#2563EB] text-[#2563EB]'
                : isRejected
                ? 'bg-[#FEF2F2] border-2 border-[#DC2626] text-[#DC2626]'
                : 'bg-[#F8FAFC] border border-[#CBD5E1] text-[#94A3B8]'
            }">
              ${
                isCompleted
                  ? `<i data-lucide="check" class="w-3.5 h-3.5"></i>`
                  : isRejected
                  ? `<i data-lucide="x" class="w-3.5 h-3.5"></i>`
                  : `<span class="text-xs font-mono font-bold">${idx + 1}</span>`
              }
            </div>
            ${idx < req.steps.length - 1 ? `<div class="w-[2px] flex-1 my-1 ${isCompleted ? 'bg-[#13233A]' : 'bg-[#E2E8F0]'}"></div>` : ''}
          </div>

          <div class="pb-6 flex-1 min-w-0">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <span class="text-sm font-bold text-[#0F172A]">${step.name}</span>
              ${step.date ? `<span class="text-xs font-mono text-[#64748B] tabular-nums">${step.date}</span>` : ''}
            </div>
            <p class="text-xs text-[#64748B] mt-0.5">
              ${step.approverName ? `${step.approverName} · ` : ''}${step.role}
            </p>
            ${step.note ? `<p class="text-sm text-[#334155] mt-2 bg-[#F8FAFC] p-3 rounded-xl border border-[#E6EDF5]">${step.note}</p>` : ''}
          </div>
        </div>
      `;
    })
    .join('');

  const authMeta = getLetterAuthMeta(req, user);
  const qrKey = `${req.id}_${authMeta.shortSig}`;
  const qrSrc = state.qrDataUrls[qrKey] || '';

  const bodyHtml =
    state.previewTab === 'progress'
      ? `
        <div class="space-y-6">
          <div class="grid grid-cols-2 gap-4 pb-5 border-b border-[#E6EDF5] text-sm">
            <div>
              <span class="text-xs font-semibold text-[#64748B] block">Category</span>
              <span class="font-bold text-[#0F172A] mt-0.5 block">${req.category}</span>
            </div>
            <div>
              <span class="text-xs font-semibold text-[#64748B] block">Dates</span>
              <span class="font-mono font-semibold text-[#0F172A] mt-0.5 block tabular-nums">${dates} (${req.durationDays}d)</span>
            </div>
            <div>
              <span class="text-xs font-semibold text-[#64748B] block">Initiated By</span>
              <span class="font-semibold text-[#0F172A] mt-0.5 block">${escapeHtml(user.name)}</span>
            </div>
            <div>
              <span class="text-xs font-semibold text-[#64748B] block">Current Stage</span>
              <span class="font-semibold text-[#2563EB] mt-0.5 block">${escapeHtml(req.currentApprover)}</span>
            </div>
          </div>

          <!-- Verification QR Card inside Inspect Drawer -->
          <div class="rounded-2xl bg-[#F8FAFC] border border-[#E6EDF5] p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div class="space-y-1.5 text-center sm:text-left min-w-0">
              <div class="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#13233A] uppercase tracking-wider">
                <i data-lucide="shield-check" class="w-4 h-4 text-[#2563EB] shrink-0"></i>
                <span>Letter QR Verification</span>
              </div>
              <p class="text-xs text-[#64748B] leading-relaxed">
                Scan or verify this QR code to inspect initiator, forwarding official, and live authenticity status.
              </p>
              <div class="text-xs font-mono font-bold text-[#2563EB]">
                ${escapeHtml(authMeta.verifyCode)}
              </div>
              <div class="pt-1 flex items-center justify-center sm:justify-start gap-2 flex-wrap">
                <button
                  type="button"
                  data-action="verify-request-qr"
                  data-req-id="${req.id}"
                  class="px-3.5 py-2 rounded-xl bg-[#13233A] hover:bg-[#1E3554] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>
                  <span>Verify QR</span>
                </button>
                <a
                  href="${escapeHtml(authMeta.verifyUrl)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white hover:bg-[#EFF6FF] hover:text-[#1D4ED8] text-[#334155] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                  <span>Authority Page</span>
                </a>
              </div>
            </div>

            <div class="shrink-0 bg-white p-2.5 rounded-xl border border-[#CBD5E1] shadow-xs flex flex-col items-center">
              <img
                data-qr-key="${qrKey}"
                src="${qrSrc}"
                alt="Verification QR Code for ${escapeHtml(req.referenceNumber)}"
                class="w-32 h-32 object-contain qr-crisp"
              />
              <span class="text-[10px] font-bold text-[#2563EB] tracking-wider uppercase mt-1">Scan on Any Phone</span>
            </div>
          </div>

          <div>
            <h3 class="text-sm font-bold text-[#0F172A] mb-4">Approval Steps</h3>
            <div>${timelineHtml}</div>
          </div>
        </div>
      `
      : (() => {
          return `
            <div id="letter-doc-${req.id}" class="print-sheet bg-white border border-[#E6EDF5] rounded-2xl p-6 space-y-5 text-sm text-[#334155] leading-relaxed">
              <div class="text-center border-b border-[#13233A] pb-4">
                <div class="text-base font-extrabold text-[#13233A] tracking-tight">${escapeHtml(user.institution)}</div>
                <div class="text-xs text-[#64748B] mt-0.5">${escapeHtml(user.accreditation)}</div>
              </div>

              <div class="flex items-center justify-between text-xs font-mono text-[#475569]">
                <span class="font-bold text-[#13233A]">REF: ${escapeHtml(req.referenceNumber)}</span>
                <span>DATE: ${formatDateDisplay(req.submittedAt)}</span>
              </div>

              <pre class="font-sans whitespace-pre-wrap text-sm text-[#334155] leading-relaxed">${escapeHtml(req.autoLetterText)}</pre>

              <!-- Embedded Scannable QR Authenticity Seal -->
              <div class="mt-6 pt-5 border-t border-[#E6EDF5] bg-[#F8FAFC] rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div class="space-y-1.5 text-center sm:text-left min-w-0">
                  <div class="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#13233A] uppercase tracking-wider">
                    <i data-lucide="shield-check" class="w-4 h-4 text-[#16A34A] shrink-0"></i>
                    <span>QR Letter Authenticity Seal</span>
                  </div>
                  <p class="text-xs text-[#64748B] leading-relaxed">
                    Scan this QR code to verify whether this letter is an authentic official requisition from ${escapeHtml(user.institution)}.
                  </p>
                  <div class="text-xs font-mono font-bold text-[#2563EB] pt-0.5">
                    ${escapeHtml(authMeta.verifyCode)}
                  </div>
                  <div class="pt-1 no-print flex items-center justify-center sm:justify-start gap-3 flex-wrap">
                    <button
                      type="button"
                      data-action="verify-request-qr"
                      data-req-id="${req.id}"
                      class="inline-flex items-center gap-1.5 text-xs font-bold text-[#13233A] hover:text-[#2563EB] transition-colors cursor-pointer"
                    >
                      <i data-lucide="qr-code" class="w-3.5 h-3.5"></i>
                      <span>Verify QR Authenticity</span>
                    </button>
                    <a
                      href="${escapeHtml(authMeta.verifyUrl)}"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 text-xs font-bold text-[#2563EB] hover:underline"
                    >
                      <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                      <span>Open Authority Page</span>
                    </a>
                  </div>
                </div>

                <div class="shrink-0 bg-white p-2.5 rounded-xl border border-[#CBD5E1] shadow-xs flex flex-col items-center">
                  <img
                    data-qr-key="${qrKey}"
                    src="${qrSrc}"
                    alt="Letter Verification QR Code"
                    class="w-32 h-32 object-contain qr-crisp"
                  />
                  <span class="text-[10px] font-bold text-[#2563EB] tracking-wider uppercase mt-1">Scan to Verify</span>
                </div>
              </div>
            </div>
          `;
        })();

  const isConfirming = state.confirmWithdrawId === req.id;

  drawerContainer.innerHTML = `
    <div class="fixed inset-0 z-50 flex justify-end">
      <div id="drawer-backdrop" class="fixed inset-0 bg-[#0F172A]/30 backdrop-blur-[2px] cursor-pointer"></div>

      <div class="relative w-full max-w-xl bg-white h-full shadow-2xl flex flex-col z-10 border-l border-[#E6EDF5]">
        <!-- Drawer Header -->
        <div class="px-6 py-5 border-b border-[#E6EDF5] flex items-start justify-between gap-4">
          <div class="min-w-0">
            <div class="flex items-center gap-2.5 flex-wrap">
              ${getStatusTextHtml(req.status)}
              <span class="text-xs font-mono font-semibold text-[#64748B]">${escapeHtml(req.referenceNumber)}</span>
            </div>
            <h2 class="text-lg font-extrabold text-[#0F172A] mt-2 leading-snug">${escapeHtml(req.reason)}</h2>
          </div>

          <button
            type="button"
            data-action="close-preview"
            class="p-2 rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-[#F4F7FB] transition-colors cursor-pointer"
            aria-label="Close"
          >
            <i data-lucide="x" class="w-5 h-5"></i>
          </button>
        </div>

        <!-- Tabs -->
        <div class="px-6 pt-3 border-b border-[#E6EDF5] flex items-center gap-6 text-sm">
          <button
            type="button"
            data-action="set-preview-tab"
            data-tab="progress"
            class="pb-3 font-bold border-b-2 transition-colors cursor-pointer ${
              state.previewTab === 'progress'
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }"
          >
            Approval Progress
          </button>
          <button
            type="button"
            data-action="set-preview-tab"
            data-tab="letter"
            class="pb-3 font-bold border-b-2 transition-colors cursor-pointer ${
              state.previewTab === 'letter'
                ? 'border-[#2563EB] text-[#2563EB]'
                : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
            }"
          >
            Official Letter & QR
          </button>
        </div>

        <!-- Content -->
        <div class="flex-1 overflow-y-auto p-6">
          ${bodyHtml}
        </div>

        <!-- Footer -->
        <div class="px-6 py-4 border-t border-[#E6EDF5] bg-[#FAFBFD] flex items-center justify-between gap-3 flex-wrap">
          ${
            req.status === 'Active'
              ? isConfirming
                ? `
                  <div class="flex items-center gap-2">
                    <span class="text-xs font-semibold text-[#475569]">Confirm withdraw?</span>
                    <button type="button" data-action="confirm-withdraw" data-req-id="${req.id}" class="px-3 py-1.5 text-xs font-bold rounded-lg bg-[#13233A] text-white cursor-pointer">Yes</button>
                    <button type="button" data-action="cancel-withdraw" class="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#CBD5E1] text-[#475569] cursor-pointer">No</button>
                  </div>
                `
                : `
                  <button type="button" data-action="ask-withdraw" data-req-id="${req.id}" class="text-xs font-bold text-[#64748B] hover:text-[#DC2626] cursor-pointer">
                    Withdraw Request
                  </button>
                `
              : `<span></span>`
          }

          <div class="flex items-center gap-2 flex-wrap">
            ${
              state.previewTab === 'letter'
                ? `
                  <button
                    type="button"
                    data-action="copy-letter-text"
                    class="px-3 py-2 text-xs font-bold rounded-xl border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F4F7FB] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    title="Copy letter text"
                  >
                    <i data-lucide="copy" class="w-3.5 h-3.5"></i>
                    <span>Copy Text</span>
                  </button>
                  <button
                    type="button"
                    data-action="print-letter"
                    class="px-3 py-2 text-xs font-bold rounded-xl border border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F4F7FB] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <i data-lucide="printer" class="w-3.5 h-3.5"></i>
                    <span>Print</span>
                  </button>
                `
                : ''
            }
            <button
              type="button"
              data-action="download-pdf"
              class="px-4 py-2 text-xs font-bold rounded-xl bg-[#13233A] text-white hover:bg-[#1E3554] transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <i data-lucide="download" class="w-4 h-4"></i>
              <span>Download PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  ensureQRRenderedForRequest(req);
}

// =========================================================================
// 3-STEP NEW REQUEST WIZARD MODAL (Custom Subject + Supporting Details + QR)
// =========================================================================
function renderWizardModal() {
  const modalContainer = document.getElementById('wizard-modal-container');
  if (!modalContainer) return;

  if (!state.isModalOpen) {
    modalContainer.innerHTML = '';
    return;
  }

  let stepBodyHtml = '';

  if (state.modalStep === 1) {
    const listHtml = TEMPLATE_CATALOG.map(
      (tpl) => `
        <button
          type="button"
          data-action="select-modal-tpl"
          data-tpl-id="${tpl.id}"
          class="w-full text-left p-4 rounded-xl border border-[#E6EDF5] hover:border-[#60A5FA] hover:bg-[#F8FBFF] transition-colors flex items-center justify-between gap-4 group cursor-pointer"
        >
          <div class="min-w-0">
            <div class="text-base font-bold text-[#0F172A] group-hover:text-[#2563EB]">${escapeHtml(tpl.name)}</div>
            <div class="text-xs text-[#64748B] mt-1">${escapeHtml(tpl.route.join(' → '))} · ${escapeHtml(tpl.estimatedTime)}</div>
          </div>
          <i data-lucide="arrow-right" class="w-4 h-4 text-[#94A3B8] group-hover:text-[#2563EB] shrink-0"></i>
        </button>
      `
    ).join('');

    stepBodyHtml = `
      <div class="space-y-3 max-h-[420px] overflow-y-auto pr-1">
        ${listHtml}
      </div>
    `;
  } else if (state.modalStep === 2) {
    const tpl = state.modalTemplate;

    stepBodyHtml = `
      <div class="space-y-5">
        <div class="flex items-center justify-between text-sm bg-[#F4F7FB] px-4 py-3 rounded-xl border border-[#E6EDF5]">
          <div class="min-w-0">
            <span class="font-bold text-[#0F172A] block truncate">${escapeHtml(tpl.name)}</span>
            <span class="text-xs text-[#64748B]">Route: ${escapeHtml(tpl.route.join(' → '))}</span>
          </div>
          <button type="button" data-action="set-modal-step" data-step="1" class="text-xs font-bold text-[#2563EB] hover:underline shrink-0 ml-3 cursor-pointer">Change</button>
        </div>

        <div class="space-y-2">
          <label for="modal-subject-input" class="block text-sm font-bold text-[#0F172A]">
            Write Letter Subject <span class="text-[#DC2626]">*</span>
          </label>
          <p class="text-xs text-[#64748B]">
            Enter the exact subject line that will appear at the top of your official letter.
          </p>
          <input
            type="text"
            id="modal-subject-input"
            value="${escapeHtml(state.modalSubject)}"
            placeholder="${escapeHtml(tpl.subjectPlaceholder || 'Enter your letter subject...')}"
            maxlength="140"
            class="w-full text-sm sm:text-[15px] py-3 px-4 rounded-xl bg-white border ${
              state.modalSubjectError ? 'border-[#DC2626] ring-2 ring-[#DC2626]/15' : 'border-[#CBD5E1]'
            } text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#3B82F6]"
          />
          <p id="modal-subject-error" class="text-xs font-semibold text-[#DC2626] ${state.modalSubjectError ? '' : 'hidden'}">
            ${escapeHtml(state.modalSubjectError)}
          </p>
        </div>

        <button
          type="button"
          data-action="proceed-to-details"
          class="w-full py-3 px-5 rounded-xl bg-[#13233A] hover:bg-[#1E3554] text-white font-bold text-sm sm:text-base transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>Continue to Supporting Details</span>
          <i data-lucide="arrow-right" class="w-4 h-4"></i>
        </button>
      </div>
    `;
  } else if (state.modalStep === 3) {
    const tpl = state.modalTemplate;
    const user = state.currentUser;
    const todayIso = new Date().toISOString().split('T')[0];

    const draftLetterText = generateLetterContent(
      user,
      tpl.category,
      state.modalSubject,
      state.modalStartDate,
      state.modalEndDate,
      'SEC-2026-DRAFT',
      todayIso,
      state.modalSupportingDetails
    );

    stepBodyHtml = `
      <div class="space-y-5 max-h-[75vh] overflow-y-auto pr-1">
        <!-- Written Subject Summary -->
        <div class="flex items-start justify-between gap-3 text-sm bg-[#F4F7FB] px-4 py-3 rounded-xl border border-[#E6EDF5]">
          <div class="min-w-0">
            <span class="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">${escapeHtml(tpl.name)}</span>
            <span class="font-bold text-[#0F172A] block mt-0.5 break-words">${escapeHtml(state.modalSubject)}</span>
          </div>
          <button type="button" data-action="set-modal-step" data-step="2" class="text-xs font-bold text-[#2563EB] hover:underline shrink-0 cursor-pointer">Edit</button>
        </div>

        <!-- Tailored Supporting Details -->
        <div>
          <label for="modal-supporting-details" class="block text-sm font-bold text-[#0F172A] mb-1">
            Supporting Details for Letter <span class="text-[#DC2626]">*</span>
          </label>
          <textarea
            id="modal-supporting-details"
            rows="4"
            placeholder="${escapeHtml(tpl.supportingDetailsPlaceholder || 'Write supporting details to be included directly in the letter body...')}"
            class="w-full text-sm py-2.5 px-3.5 rounded-xl bg-white border ${
              state.modalSupportingDetailsError ? 'border-[#DC2626] ring-2 ring-[#DC2626]/15' : 'border-[#CBD5E1]'
            } text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#3B82F6] resize-y"
          >${escapeHtml(state.modalSupportingDetails)}</textarea>
          <p id="modal-supporting-error" class="text-xs font-semibold text-[#DC2626] mt-1 ${state.modalSupportingDetailsError ? '' : 'hidden'}">
            ${escapeHtml(state.modalSupportingDetailsError)}
          </p>
        </div>

        <!-- Clean From & To Date Pickers -->
        <div class="space-y-2.5 pt-1">
          <div class="flex items-center justify-between">
            <span class="text-sm font-bold text-[#0F172A]">Select Dates</span>
            <span class="text-xs font-mono font-bold text-[#2563EB] tabular-nums">
              ${state.modalDurationDays} ${state.modalDurationDays === 1 ? 'day' : 'days'}
            </span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="modal-start-date" class="block text-xs font-semibold text-[#64748B] mb-1">From Date</label>
              <input type="date" id="modal-start-date" value="${state.modalStartDate}" class="w-full text-sm font-mono py-2.5 px-3 rounded-xl bg-white border border-[#E2E8F0] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#3B82F6]" />
            </div>
            <div>
              <label for="modal-end-date" class="block text-xs font-semibold text-[#64748B] mb-1">To Date</label>
              <input type="date" id="modal-end-date" value="${state.modalEndDate}" min="${state.modalStartDate}" class="w-full text-sm font-mono py-2.5 px-3 rounded-xl bg-white border border-[#E2E8F0] text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#3B82F6]" />
            </div>
          </div>
        </div>

        <!-- Tailored Letter Preview Toggle -->
        <div class="border border-[#E6EDF5] rounded-xl p-4 space-y-2 bg-[#FAFBFD]">
          <div class="flex items-center justify-between gap-2">
            <span class="text-sm font-bold text-[#0F172A] inline-flex items-center gap-1.5">
              <i data-lucide="qr-code" class="w-4 h-4 text-[#2563EB]"></i>
              <span>Tailored Letter + Verification QR Ready</span>
            </span>
            <button type="button" data-action="toggle-modal-letter" class="text-xs font-bold text-[#2563EB] hover:underline shrink-0 cursor-pointer">
              ${state.modalLetterExpanded ? 'Hide preview' : 'Preview letter'}
            </button>
          </div>
          <p class="text-xs text-[#64748B]">
            Route: <strong class="text-[#0F172A]">${escapeHtml(tpl.route.join(' → '))}</strong> · Unique verification QR embedded automatically
          </p>
          ${
            state.modalLetterExpanded
              ? `<pre id="modal-live-letter-pre" class="mt-3 p-3.5 bg-white rounded-xl border border-[#E6EDF5] font-sans text-xs text-[#334155] whitespace-pre-wrap leading-relaxed max-h-52 overflow-y-auto">${escapeHtml(draftLetterText)}</pre>`
              : ''
          }
        </div>

        <button
          type="button"
          data-action="submit-requisition"
          class="w-full py-3 px-5 rounded-xl bg-[#13233A] hover:bg-[#1E3554] text-white font-bold text-sm sm:text-base transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <i data-lucide="send" class="w-4 h-4"></i>
          <span>Submit Request Letter</span>
        </button>
      </div>
    `;
  } else if (state.modalStep === 4 && state.confirmedRequest) {
    const c = state.confirmedRequest;
    const authMeta = getLetterAuthMeta(c, state.currentUser);
    const qrKey = `${c.id}_${authMeta.shortSig}`;
    const qrSrc = state.qrDataUrls[qrKey] || '';

    stepBodyHtml = `
      <div class="text-center py-2 space-y-5">
        <div class="w-14 h-14 rounded-full bg-[#ECFDF5] text-[#16A34A] flex items-center justify-center mx-auto">
          <i data-lucide="check-circle-2" class="w-8 h-8"></i>
        </div>

        <div>
          <h3 class="text-xl font-extrabold text-[#0F172A]">Request Letter Submitted</h3>
          <p class="text-sm text-[#64748B] mt-1">
            Sent to <strong class="text-[#0F172A]">${escapeHtml(c.currentApprover)}</strong>
          </p>
        </div>

        <div class="bg-[#F4F7FB] border border-[#E6EDF5] rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4 text-left">
          <div class="shrink-0 bg-white p-2.5 rounded-xl border border-[#CBD5E1] flex flex-col items-center">
            <img
              data-qr-key="${qrKey}"
              src="${qrSrc}"
              alt="Letter Verification QR Code"
              class="w-32 h-32 object-contain qr-crisp"
            />
            <span class="text-[10px] font-bold text-[#2563EB] uppercase tracking-wider mt-1">Scan to Verify</span>
          </div>

          <div class="flex-1 min-w-0 space-y-2 text-sm w-full">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs text-[#64748B]">Reference No.</span>
              <span class="font-mono text-xs font-bold text-[#2563EB]">${escapeHtml(c.referenceNumber)}</span>
            </div>
            <div>
              <span class="text-xs text-[#64748B] block">Subject</span>
              <span class="font-bold text-[#0F172A] text-sm line-clamp-2">${escapeHtml(c.reason)}</span>
            </div>
            <div class="flex items-center justify-between gap-2 pt-1 border-t border-[#E2E8F0]">
              <span class="text-xs text-[#64748B]">Auth Code</span>
              <span class="font-mono text-xs font-bold text-[#13233A]">${escapeHtml(authMeta.verifyCode)}</span>
            </div>
          </div>
        </div>

        <!-- Primary Easy Download + Verification Actions -->
        <div class="flex flex-col sm:flex-row items-center justify-center gap-2.5">
          <button
            type="button"
            data-action="download-confirmed-pdf"
            class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#13233A] hover:bg-[#1E3554] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <i data-lucide="download" class="w-4 h-4"></i>
            <span>Download Letter (PDF)</span>
          </button>
          <button
            type="button"
            data-action="verify-request-qr"
            data-req-id="${c.id}"
            class="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#1D4ED8] text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <i data-lucide="shield-check" class="w-4 h-4"></i>
            <span>Verify QR</span>
          </button>
        </div>

        <div class="flex items-center justify-center gap-4 pt-1 text-xs font-bold">
          <button
            type="button"
            data-action="go-active-after-submit"
            class="text-[#2563EB] hover:underline cursor-pointer"
          >
            View in Active Requests
          </button>
          <span class="text-[#CBD5E1]">·</span>
          <button
            type="button"
            data-action="close-modal"
            class="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    `;
  }

  const stepTitles = {
    1: 'Choose Template',
    2: 'Write Letter Subject',
    3: 'Supporting Details & Dates',
    4: 'Letter Ready & Submitted',
  };

  modalContainer.innerHTML = `
    <div class="fixed inset-0 z-50 overflow-y-auto">
      <div id="modal-backdrop" class="fixed inset-0 bg-[#0F172A]/35 backdrop-blur-[2px] cursor-pointer"></div>
      <div class="flex min-h-full items-center justify-center p-4">
        <div class="relative w-full max-w-xl bg-white border border-[#E6EDF5] rounded-2xl shadow-2xl overflow-hidden">
          <div class="px-6 py-4 border-b border-[#E6EDF5] flex items-center justify-between gap-4">
            <div class="flex items-center gap-3">
              ${
                state.modalStep > 1 && state.modalStep < 4
                  ? `<button type="button" data-action="set-modal-step" data-step="${state.modalStep - 1}" class="p-1.5 rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-[#F4F7FB] cursor-pointer" aria-label="Back"><i data-lucide="arrow-left" class="w-4 h-4"></i></button>`
                  : ''
              }
              <div>
                <h2 class="text-lg font-extrabold text-[#0F172A]">${stepTitles[state.modalStep]}</h2>
                ${
                  state.modalStep < 4
                    ? `<p class="text-xs text-[#64748B]">Step ${state.modalStep} of 3</p>`
                    : ''
                }
              </div>
            </div>

            <button type="button" data-action="close-modal" class="p-1.5 rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-[#F4F7FB] cursor-pointer" aria-label="Close">
              <i data-lucide="x" class="w-5 h-5"></i>
            </button>
          </div>

          <div class="p-6">
            ${stepBodyHtml}
          </div>
        </div>
      </div>
    </div>
  `;

  if (state.modalStep === 4 && state.confirmedRequest) {
    ensureQRRenderedForRequest(state.confirmedRequest);
  }
}

// =========================================================================
// QR LETTER AUTHENTICITY VERIFICATION OVERLAY
// =========================================================================
function renderVerificationOverlay() {
  const container = document.getElementById('verification-overlay-container');
  if (!container) return;

  if (!state.verificationResult) {
    container.innerHTML = '';
    return;
  }

  const res = state.verificationResult;
  const isCompletelyVerified = res.isValid && res.clearanceState === 'COMPLETELY_VERIFIED';
  const isForwarded = res.isValid && res.clearanceState === 'FORWARDED';
  const isDeclined = res.isValid && res.clearanceState === 'DECLINED';

  const badgeBg = isCompletelyVerified
    ? 'bg-[#ECFDF5] border-[#BBF7D0]'
    : isForwarded
    ? 'bg-[#EFF6FF] border-[#BFDBFE]'
    : 'bg-[#FEF2F2] border-[#FECACA]';

  const iconWrap = isCompletelyVerified
    ? 'bg-[#16A34A] text-white'
    : isForwarded
    ? 'bg-[#2563EB] text-white'
    : 'bg-[#DC2626] text-white';

  const titleColor = isCompletelyVerified
    ? 'text-[#15803D]'
    : isForwarded
    ? 'text-[#1D4ED8]'
    : 'text-[#B91C1C]';

  const badgeIcon = isCompletelyVerified
    ? 'shield-check'
    : isForwarded
    ? 'send'
    : isDeclined
    ? 'x-circle'
    : 'shield-alert';

  const dateDisplay =
    res.startDate && res.endDate
      ? res.startDate === res.endDate
        ? formatDateDisplay(res.startDate)
        : `${formatDateDisplay(res.startDate)} – ${formatDateDisplay(res.endDate)}`
      : '';

  const stepsTrailHtml = Array.isArray(res.steps) && res.steps.length > 0
    ? res.steps
        .map((step, idx) => {
          const rawSt = step.st || 'upcoming';
          const st = isDeclined && rawSt === 'current' ? 'rejected' : rawSt;
          const pill =
            st === 'completed'
              ? '<span class="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#15803D] border border-[#BBF7D0] text-[11px] font-bold">Verified</span>'
              : st === 'current'
              ? '<span class="px-2.5 py-0.5 rounded-full bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] text-[11px] font-bold">Forwarded · Pending</span>'
              : st === 'rejected'
              ? '<span class="px-2.5 py-0.5 rounded-full bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] text-[11px] font-bold inline-flex items-center gap-1"><span>✕</span><span>Declined · Not Valid</span></span>'
              : '<span class="px-2.5 py-0.5 rounded-full bg-[#F1F5F9] text-[#64748B] border border-[#E2E8F0] text-[11px] font-semibold">Pending</span>';

          const dotClass =
            st === 'completed'
              ? 'bg-[#16A34A] text-white'
              : st === 'current'
              ? 'bg-[#2563EB] text-white'
              : st === 'rejected'
              ? 'bg-[#DC2626] text-white'
              : 'bg-[#E2E8F0] text-[#64748B]';

          const stepNoteText =
            step.nt ||
            (st === 'rejected'
              ? 'This request has been declined and is not valid.'
              : '');

          return `
            <div class="flex items-start gap-3 py-2.5 ${idx > 0 ? 'border-t border-[#EEF2F7]' : ''}">
              <div class="w-6 h-6 rounded-full ${dotClass} flex items-center justify-center text-xs font-mono font-bold shrink-0 mt-0.5">
                ${st === 'completed' ? '✓' : st === 'rejected' ? '✕' : idx + 1}
              </div>
              <div class="flex-1 min-w-0">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                  <div class="text-xs sm:text-sm font-bold ${st === 'rejected' ? 'text-[#B91C1C]' : 'text-[#0F172A]'}">
                    ${escapeHtml(step.n)}${step.a ? ` <span class="font-medium text-[#64748B]">· ${escapeHtml(step.a)}</span>` : ''}
                  </div>
                  ${pill}
                </div>
                ${step.dt ? `<div class="text-[11px] font-mono text-[#64748B] mt-0.5">${escapeHtml(step.dt)}</div>` : ''}
                ${stepNoteText ? `<div class="text-xs ${st === 'rejected' ? 'text-[#B91C1C] font-semibold' : 'text-[#475569]'} mt-1">${escapeHtml(stepNoteText)}</div>` : ''}
              </div>
            </div>
          `;
        })
        .join('')
    : '';

  container.innerHTML = `
    <div class="fixed inset-0 z-[60] bg-[#F4F7FB] overflow-y-auto">
      <div class="min-h-full flex flex-col items-center justify-center p-4 sm:p-8">
        <div class="w-full max-w-2xl space-y-5">
          <!-- Institutional Verification Header -->
          <div class="flex items-center justify-between gap-4">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-[#13233A] text-white flex items-center justify-center shrink-0">
                <i data-lucide="infinity" class="w-5 h-5"></i>
              </div>
              <div>
                <div class="text-base font-extrabold text-[#0F172A] leading-tight">Sri Sairam College of Engineering</div>
                <div class="text-xs font-semibold text-[#2563EB]">Loopin Official QR Letter Verification</div>
              </div>
            </div>

            <button
              type="button"
              data-action="close-verification"
              class="px-4 py-2 rounded-xl bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] text-xs font-bold text-[#13233A] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <i data-lucide="arrow-left" class="w-3.5 h-3.5"></i>
              <span>Back to Portal</span>
            </button>
          </div>

          <!-- Main Verification Verdict Card -->
          <div class="loopin-card overflow-hidden">
            <div class="p-6 sm:p-7 border-b ${badgeBg} flex items-start gap-4">
              <div class="w-12 h-12 rounded-2xl ${iconWrap} flex items-center justify-center shrink-0 shadow-xs">
                <i data-lucide="${badgeIcon}" class="w-6 h-6"></i>
              </div>
              <div class="min-w-0">
                <div class="text-xs font-extrabold uppercase tracking-wider ${titleColor}">
                  ${escapeHtml(res.clearanceBadge || 'Verification Result')}
                </div>
                <h1 class="text-xl sm:text-2xl font-extrabold text-[#0F172A] mt-0.5 leading-snug">
                  ${escapeHtml(res.title)}
                </h1>
                <p class="text-sm text-[#475569] mt-1.5 leading-relaxed">
                  ${escapeHtml(res.reason)}
                </p>
              </div>
            </div>

            ${
              res.isValid
                ? `
                  <div class="p-6 sm:p-7 space-y-5">
                    <!-- Key Routing Trio: Initiated By -> Forwarded To -> Verification Verdict -->
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                      <div class="p-4 rounded-xl bg-[#FAFBFD] border border-[#E6EDF5]">
                        <span class="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">Initiated By (From)</span>
                        <span class="font-extrabold text-[#0F172A] mt-1 block">${escapeHtml(res.initiatedBy)}</span>
                        <span class="text-xs text-[#475569] block mt-0.5">${escapeHtml(res.initiatorDesignation)} · ${escapeHtml(res.employeeCode)}</span>
                        <span class="text-xs text-[#64748B] block mt-0.5">${escapeHtml(res.department)}</span>
                      </div>
                      <div class="p-4 rounded-xl bg-[#EFF6FF]/60 border border-[#DBEAFE]">
                        <span class="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] block">
                          ${isCompletelyVerified ? 'Final Verifying Official' : isDeclined ? 'Declined By Official' : 'Forwarded To (Higher Official)'}
                        </span>
                        <span class="font-extrabold text-[#0F172A] mt-1 block">${escapeHtml(res.forwardedTo)}</span>
                        <span class="text-xs text-[#475569] block mt-0.5">Forwarded via: ${escapeHtml(res.forwardedBy)}</span>
                        <div class="mt-2">${getStatusTextHtml(res.status)}</div>
                      </div>
                    </div>

                    <!-- Subject & Metadata -->
                    <div class="p-4 rounded-xl bg-[#FAFBFD] border border-[#E6EDF5] space-y-2.5">
                      <div class="flex items-center justify-between gap-2 flex-wrap text-xs">
                        <span class="font-mono font-bold text-[#2563EB]">${escapeHtml(res.referenceNumber)}</span>
                        <span class="font-semibold text-[#475569]">${escapeHtml(res.category)} · ${escapeHtml(dateDisplay)} (${res.durationDays} ${res.durationDays === 1 ? 'day' : 'days'})</span>
                      </div>
                      <div>
                        <span class="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">Letter Subject</span>
                        <span class="text-sm sm:text-base font-bold text-[#0F172A] mt-0.5 block">${escapeHtml(res.subject)}</span>
                      </div>
                    </div>

                    <!-- Official Approval & Forwarding Trail -->
                    ${
                      stepsTrailHtml
                        ? `
                          <div class="p-4 rounded-xl bg-white border border-[#E6EDF5]">
                            <div class="text-xs font-extrabold uppercase tracking-wider text-[#64748B] mb-2">
                              Verification & Forwarding Trail
                            </div>
                            <div>${stepsTrailHtml}</div>
                          </div>
                        `
                        : ''
                    }

                    <!-- Cryptographic Verification Footer -->
                    <div class="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                      <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="font-semibold text-[#64748B]">Verification Code</span>
                        <span class="font-mono font-bold text-[#2563EB]">${escapeHtml(res.verifyCode)}</span>
                      </div>
                      <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="font-semibold text-[#64748B]">Institutional Route</span>
                        <span class="font-semibold text-[#0F172A]">${escapeHtml(res.routeSummary || 'Institutional Route')}</span>
                      </div>
                      <div class="text-[11px] font-mono text-[#64748B] break-all pt-1.5 border-t border-[#E2E8F0]">
                        SHA-256: ${escapeHtml(res.fullHash)}
                      </div>
                    </div>
                  </div>
                `
                : `
                  <div class="p-6 sm:p-7 space-y-3 text-sm text-[#475569]">
                    <div class="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-mono">
                      Reference Checked: ${escapeHtml(res.referenceNumber || 'None')}${res.sigProvided ? ` · Signature: ${escapeHtml(res.sigProvided)}` : ''}
                    </div>
                    <p class="text-xs text-[#64748B]">
                      If you received a printed or PDF letter, re-scan the original QR code on the official document or verify the Reference Number below.
                    </p>
                  </div>
                `
            }
          </div>

          <!-- Manual Verification Lookup -->
          <div class="loopin-card p-5 space-y-4">

            <div>
              <div class="text-xs font-bold uppercase tracking-wider text-[#64748B] mb-2">
                Verify Another Letter Reference or Auth Code
              </div>
              <div class="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  id="manual-verify-input"
                  value="${escapeHtml(state.verificationManualInput)}"
                  placeholder="Enter Reference No. (e.g., SEC-2026-OD-0941) or SEC-AUTH code..."
                  class="flex-1 text-sm font-mono py-2.5 px-3.5 rounded-xl bg-[#FAFBFD] border border-[#E2E8F0] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#3B82F6]"
                />
                <button
                  type="button"
                  data-action="run-manual-verify"
                  class="px-5 py-2.5 rounded-xl bg-[#13233A] hover:bg-[#1E3554] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <i data-lucide="shield-check" class="w-4 h-4"></i>
                  <span>Check Authenticity</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// =========================================================================
// MAIN RENDER FUNCTION
// =========================================================================
function renderApp() {
  const container = document.getElementById('view-container');
  if (!container) return;

  const titles = {
    dashboard: 'Dashboard',
    active: 'Active Requests',
    templates: 'Templates',
    notifications: 'Notifications',
    settings: 'Settings',
  };

  const headerTitle = document.getElementById('header-screen-title');
  if (headerTitle) {
    headerTitle.textContent = titles[state.activeScreen] || 'Dashboard';
  }

  // Update Unread Notification Counters
  const unreadCount = state.notifications.filter((n) => !n.read).length;
  document.querySelectorAll('.unread-badge').forEach((badge) => {
    if (unreadCount > 0) {
      badge.textContent = unreadCount;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  });

  // Update Sidebar Active Requests Counter & Pulse Visibility
  const activeCount = state.requests.filter((r) => r.status === 'Active').length;
  const sbActiveCount = document.getElementById('sb-active-count');
  const sbActivePulse = document.getElementById('sb-active-pulse');
  if (sbActiveCount) sbActiveCount.textContent = activeCount;
  if (sbActivePulse) {
    if (activeCount > 0) sbActivePulse.classList.remove('hidden');
    else sbActivePulse.classList.add('hidden');
  }

  // Highlight Active Link inside Dark Navy Loopin Sidebar
  document.querySelectorAll('.nav-link').forEach((link) => {
    const screen = link.getAttribute('data-screen');
    if (screen === state.activeScreen) {
      link.classList.add('bg-[#2B3D56]', 'text-white', 'font-semibold');
      link.classList.remove('text-[#B8C7DC]');
    } else {
      link.classList.remove('bg-[#2B3D56]', 'text-white', 'font-semibold');
      link.classList.add('text-[#B8C7DC]');
    }
  });

  // Render Current Screen
  if (state.activeScreen === 'dashboard') {
    container.innerHTML = renderDashboard();
  } else if (state.activeScreen === 'active') {
    container.innerHTML = renderActiveRequests();
  } else if (state.activeScreen === 'templates') {
    container.innerHTML = renderTemplates();
  } else if (state.activeScreen === 'notifications') {
    container.innerHTML = renderNotifications();
  } else if (state.activeScreen === 'settings') {
    container.innerHTML = renderSettings();
  }

  renderPreviewDrawer();
  renderWizardModal();
  renderVerificationOverlay();
  refreshIcons();
}

// =========================================================================
// EVENT HANDLERS
// =========================================================================
function setupApp() {
  // Check if app was opened by scanning a letter's verification QR code
  if (window.location.search && window.location.search.includes('verify=')) {
    state.verificationResult = verifyScannedParams(
      window.location.search,
      state.requests,
      state.currentUser
    );
  }

  renderApp();
  initLiveQrServer();

  document.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-action]');
    if (!target) return;

    const action = target.getAttribute('data-action');

    // Navigation
    if (action === 'open-sidebar') {
      openSidebar();
    } else if (action === 'close-sidebar') {
      closeSidebar();
    } else if (action === 'nav-screen') {
      const screen = target.getAttribute('data-screen');
      if (screen) navigateTo(screen);
    } else if (action === 'go-templates') {
      navigateTo('templates');
    } else if (action === 'go-notifications') {
      navigateTo('notifications');
    }

    // Dashboard Filters
    else if (action === 'set-dash-status') {
      state.dashboardStatus = target.getAttribute('data-status') || 'all';
      renderApp();
    } else if (action === 'clear-dashboard-filter') {
      state.dashboardStatus = 'all';
      state.dashboardSearch = '';
      renderApp();
    }

    // Copy Reference Number or Letter Text
    else if (action === 'copy-ref') {
      const ref = target.getAttribute('data-ref');
      if (ref && navigator.clipboard) {
        navigator.clipboard.writeText(ref);
        showToast(`Copied ${ref}`);
      }
    } else if (action === 'copy-letter-text') {
      if (state.selectedRequest && navigator.clipboard) {
        navigator.clipboard.writeText(state.selectedRequest.autoLetterText || '');
        showToast('Letter text copied to clipboard');
      }
    }

    // Request Detail Drawer
    else if (action === 'open-request') {
      const reqId = target.getAttribute('data-req-id');
      const req = state.requests.find((r) => r.id === reqId);
      if (req) {
        state.selectedRequest = req;
        state.previewTab = 'progress';
        state.confirmWithdrawId = null;
        state.isPreviewOpen = true;
        renderApp();
      }
    } else if (action === 'open-request-letter') {
      const reqId = target.getAttribute('data-req-id');
      const req = state.requests.find((r) => r.id === reqId);
      if (req) {
        state.selectedRequest = req;
        state.previewTab = 'letter';
        state.confirmWithdrawId = null;
        state.isPreviewOpen = true;
        renderApp();
      }
    } else if (action === 'close-preview') {
      state.isPreviewOpen = false;
      state.confirmWithdrawId = null;
      renderApp();
    } else if (action === 'set-preview-tab') {
      const tab = target.getAttribute('data-tab');
      if (tab) {
        state.previewTab = tab;
        renderApp();
      }
    }

    // Inline Withdraw Confirmation
    else if (action === 'ask-withdraw') {
      state.confirmWithdrawId = target.getAttribute('data-req-id');
      renderApp();
    } else if (action === 'cancel-withdraw') {
      state.confirmWithdrawId = null;
      renderApp();
    } else if (action === 'confirm-withdraw') {
      const reqId = target.getAttribute('data-req-id');
      state.requests = state.requests.map((r) =>
        r.id === reqId
          ? {
              ...r,
              status: 'Withdrawn',
              statusSentence: 'Withdrawn by faculty · Not valid',
              currentApprover: 'Withdrawn',
              steps: Array.isArray(r.steps)
                ? r.steps.map((s) =>
                    s.status === 'current'
                      ? {
                          ...s,
                          status: 'rejected',
                          note: 'This request was withdrawn and is not valid.',
                        }
                      : s
                  )
                : r.steps,
            }
          : r
      );
      if (state.selectedRequest && state.selectedRequest.id === reqId) {
        state.selectedRequest = state.requests.find((r) => r.id === reqId) || null;
      }
      state.confirmWithdrawId = null;
      saveState();
      showToast('Request withdrawn');
      renderApp();
    }

    // Print & Easy One-Click PDF Download
    else if (action === 'print-letter') {
      window.print();
    } else if (action === 'download-pdf') {
      if (state.selectedRequest) {
        showToast(`Downloading ${state.selectedRequest.referenceNumber}_Official_Letter.pdf`);
        await exportLetterToPDF(
          `letter-doc-${state.selectedRequest.id}`,
          state.selectedRequest,
          state.currentUser
        );
      }
    } else if (action === 'download-confirmed-pdf') {
      if (state.confirmedRequest) {
        showToast(`Downloading ${state.confirmedRequest.referenceNumber}_Official_Letter.pdf`);
        await exportLetterToPDF(
          `letter-doc-${state.confirmedRequest.id}`,
          state.confirmedRequest,
          state.currentUser
        );
      }
    } else if (action === 'download-req-pdf') {
      const reqId = target.getAttribute('data-req-id');
      const req = state.requests.find((r) => r.id === reqId);
      if (req) {
        showToast(`Downloading ${req.referenceNumber}_Official_Letter.pdf`);
        await exportLetterToPDF(`letter-doc-${req.id}`, req, state.currentUser);
      }
    }

    // QR Authenticity Verification Actions
    else if (action === 'verify-request-qr') {
      const reqId = target.getAttribute('data-req-id');
      const req =
        state.requests.find((r) => r.id === reqId) ||
        state.confirmedRequest ||
        state.selectedRequest;
      if (req) {
        const authMeta = getLetterAuthMeta(req, state.currentUser);
        state.verificationResult = verifyRequestAgainstRecord(
          req.referenceNumber,
          authMeta.shortSig,
          req,
          state.currentUser
        );
        state.verificationManualInput = '';
        renderApp();
      }
    } else if (action === 'close-verification') {
      state.verificationResult = null;
      if (window.location.search && window.location.search.includes('verify=')) {
        try {
          window.history.replaceState({}, document.title, window.location.pathname);
        } catch {
          // ignore history restrictions
        }
      }
      renderApp();
    } else if (action === 'run-manual-verify') {
      const inputEl = document.getElementById('manual-verify-input');
      const queryVal = (inputEl ? inputEl.value : state.verificationManualInput).trim();
      if (!queryVal) {
        showToast('Enter a Reference Number or Verification Code');
        return;
      }
      state.verificationManualInput = queryVal;
      try {
        const res = await fetch(`/api/qr/verify/${encodeURIComponent(queryVal)}`);
        if (res.ok) {
          state.verificationResult = await res.json();
        } else {
          state.verificationResult = verifyScannedParams(
            `?verify=${encodeURIComponent(queryVal)}`,
            state.requests,
            state.currentUser
          );
        }
      } catch {
        state.verificationResult = verifyScannedParams(
          `?verify=${encodeURIComponent(queryVal)}`,
          state.requests,
          state.currentUser
        );
      }
      renderApp();
    }

    // Templates
    else if (action === 'set-tpl-group') {
      state.templatesGroup = target.getAttribute('data-group') || 'all';
      renderApp();
    } else if (action === 'apply-template') {
      const tplId = target.getAttribute('data-tpl-id');
      const tpl = TEMPLATE_CATALOG.find((t) => t.id === tplId) || TEMPLATE_CATALOG[0];
      const todayIso = new Date().toISOString().split('T')[0];
      state.modalTemplate = tpl;
      state.modalSubject = '';
      state.modalSubjectError = '';
      state.modalSupportingDetails = '';
      state.modalSupportingDetailsError = '';
      state.modalExtraValues = {};
      state.modalStartDate = todayIso;
      state.modalEndDate = todayIso;
      state.modalDurationDays = 1;
      state.modalLetterExpanded = false;
      state.modalStep = 2;
      state.isModalOpen = true;
      renderApp();
      const subjInput = document.getElementById('modal-subject-input');
      if (subjInput) subjInput.focus();
    }

    // Wizard Modal
    else if (action === 'close-modal') {
      state.isModalOpen = false;
      renderApp();
    } else if (action === 'set-modal-step') {
      state.modalStep = parseInt(target.getAttribute('data-step') || '1', 10);
      state.modalSubjectError = '';
      state.modalSupportingDetailsError = '';
      renderApp();
    } else if (action === 'select-modal-tpl') {
      const tplId = target.getAttribute('data-tpl-id');
      const tpl = TEMPLATE_CATALOG.find((t) => t.id === tplId) || TEMPLATE_CATALOG[0];
      state.modalTemplate = tpl;
      state.modalSubject = '';
      state.modalSubjectError = '';
      state.modalSupportingDetails = '';
      state.modalSupportingDetailsError = '';
      state.modalExtraValues = {};
      state.modalStep = 2;
      renderApp();
      const subjInput = document.getElementById('modal-subject-input');
      if (subjInput) subjInput.focus();
    } else if (action === 'proceed-to-details') {
      const subjInput = document.getElementById('modal-subject-input');
      const subjectVal = (subjInput ? subjInput.value : state.modalSubject).trim();
      state.modalSubject = subjectVal;
      if (!subjectVal) {
        state.modalSubjectError = 'Please write a clear subject for your request letter.';
        renderApp();
        const el = document.getElementById('modal-subject-input');
        if (el) el.focus();
        return;
      }
      state.modalSubjectError = '';
      state.modalStep = 3;
      renderApp();
      const detailsEl = document.getElementById('modal-supporting-details');
      if (detailsEl) detailsEl.focus();
    } else if (action === 'toggle-modal-letter') {
      state.modalLetterExpanded = !state.modalLetterExpanded;
      renderApp();
    } else if (action === 'submit-requisition') {
      const tpl = state.modalTemplate;
      const user = state.currentUser;
      const cleanSubject = state.modalSubject.trim();
      const cleanDetails = state.modalSupportingDetails.trim();

      if (!cleanSubject) {
        state.modalStep = 2;
        state.modalSubjectError = 'Please write a subject before submitting.';
        renderApp();
        return;
      }

      if (!cleanDetails) {
        state.modalSupportingDetailsError =
          'Please enter supporting details to be tailored into your official letter.';
        renderApp();
        const detailsEl = document.getElementById('modal-supporting-details');
        if (detailsEl) detailsEl.focus();
        return;
      }

      state.modalSupportingDetailsError = '';

      const catCode =
        tpl.category === 'OD'
          ? 'OD'
          : tpl.category.includes('Leave')
          ? 'LV'
          : tpl.category === 'Sabbatical'
          ? 'SAB'
          : tpl.category === 'Funded Project'
          ? 'FND'
          : tpl.category === 'Patent Filing'
          ? 'IPR'
          : tpl.category === 'Publication Incentive'
          ? 'RND'
          : 'EV';

      const randomNum = Math.floor(1000 + Math.random() * 9000);
      const refNumber = `SEC-2026-${catCode}-${randomNum}`;
      const todayIso = new Date().toISOString().split('T')[0];

      const letterBody = generateLetterContent(
        user,
        tpl.category,
        cleanSubject,
        state.modalStartDate,
        state.modalEndDate,
        refNumber,
        todayIso,
        cleanDetails
      );

      const firstApproverRole = tpl.route[0] || 'HoD';
      const firstApproverName = firstApproverRole.includes('HoD')
        ? 'Dr. S. Radhakrishnan, HoD (CSE)'
        : firstApproverRole.includes('Research') || firstApproverRole.includes('IPR')
        ? 'Dr. P. Mohan, Dean (R&D)'
        : 'Dr. B. Shadaksharappa, Principal';

      const newReq = {
        id: `req-${Date.now()}`,
        referenceNumber: refNumber,
        category: tpl.category,
        templateId: tpl.id,
        reason: cleanSubject,
        supportingDetails: cleanDetails,
        startDate: state.modalStartDate,
        endDate: state.modalEndDate,
        durationDays: state.modalDurationDays,
        submittedAt: todayIso,
        status: 'Active',
        currentStepIndex: 1,
        currentApprover: firstApproverName,
        statusSentence: `Waiting for ${firstApproverRole} approval`,
        estimatedTime: tpl.estimatedTime,
        routeSummary: tpl.route.join(' → '),
        steps: [
          {
            name: 'Submitted',
            role: 'Faculty',
            approverName: user.name,
            status: 'completed',
            date: 'Just now',
            note: `Submitted under ${tpl.name} with QR authenticity seal.`,
          },
          ...tpl.route.map((stepName, idx) => ({
            name: stepName,
            role: stepName,
            approverName: idx === 0 ? firstApproverName : undefined,
            status: idx === 0 ? 'current' : 'upcoming',
          })),
        ],
        autoLetterText: letterBody,
      };

      state.requests.unshift(newReq);
      state.notifications.unshift({
        id: `notif-${Date.now()}`,
        requestId: newReq.id,
        referenceNumber: newReq.referenceNumber,
        title: `${newReq.category} request sent to ${firstApproverRole}`,
        message: `Your request "${newReq.reason}" has been submitted and is now waiting for ${newReq.currentApprover}.`,
        timestamp: 'Just now',
        type: 'update',
        read: false,
      });

      state.confirmedRequest = newReq;
      state.modalStep = 4;
      saveState();
      showToast(`Submitted ${newReq.referenceNumber}`);
      renderApp();
    } else if (action === 'go-active-after-submit') {
      state.isModalOpen = false;
      navigateTo('active');
    }

    // Notifications
    else if (action === 'set-notif-filter') {
      state.notifFilter = target.getAttribute('data-filter') || 'all';
      renderApp();
    } else if (action === 'mark-all-read') {
      state.notifications = state.notifications.map((n) => ({ ...n, read: true }));
      saveState();
      showToast('All notifications marked as read');
      renderApp();
    } else if (action === 'open-notification') {
      const notifId = target.getAttribute('data-notif-id');
      const notif = state.notifications.find((n) => n.id === notifId);
      if (notif) {
        notif.read = true;
        saveState();
        const req = state.requests.find(
          (r) => r.id === notif.requestId || r.referenceNumber === notif.referenceNumber
        );
        if (req) {
          state.selectedRequest = req;
          state.previewTab = 'progress';
          state.isPreviewOpen = true;
        }
        renderApp();
      }
    }

    // Settings Toggle
    else if (action === 'toggle-setting') {
      const key = target.getAttribute('data-key');
      if (key && typeof state.settings[key] === 'boolean') {
        state.settings[key] = !state.settings[key];
        saveState();
        renderApp();
      }
    }
  });

  // Search, Custom Subject, Supporting Details & Date Input Listeners
  document.addEventListener('input', (e) => {
    const id = e.target.id;

    const updateLiveLetterPreview = () => {
      const pre = document.getElementById('modal-live-letter-pre');
      if (!pre || !state.modalLetterExpanded) return;
      const tpl = state.modalTemplate;
      const todayIso = new Date().toISOString().split('T')[0];
      pre.textContent = generateLetterContent(
        state.currentUser,
        tpl.category,
        state.modalSubject,
        state.modalStartDate,
        state.modalEndDate,
        'SEC-2026-DRAFT',
        todayIso,
        state.modalSupportingDetails
      );
    };

    if (id === 'modal-subject-input') {
      state.modalSubject = e.target.value;
      if (state.modalSubjectError && e.target.value.trim()) {
        state.modalSubjectError = '';
        const errEl = document.getElementById('modal-subject-error');
        if (errEl) errEl.classList.add('hidden');
      }
    } else if (id === 'modal-supporting-details') {
      state.modalSupportingDetails = e.target.value;
      if (state.modalSupportingDetailsError && e.target.value.trim()) {
        state.modalSupportingDetailsError = '';
        const errEl = document.getElementById('modal-supporting-error');
        if (errEl) errEl.classList.add('hidden');
      }
      updateLiveLetterPreview();
    } else if (id === 'manual-verify-input') {
      state.verificationManualInput = e.target.value;
    } else if (id === 'dash-search-input') {
      state.dashboardSearch = e.target.value;
      renderApp();
      const input = document.getElementById('dash-search-input');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    } else if (id === 'tpl-search-input') {
      state.templatesSearch = e.target.value;
      renderApp();
      const input = document.getElementById('tpl-search-input');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    } else if (id === 'modal-start-date') {
      if (!e.target.value) return;
      state.modalStartDate = e.target.value;
      if (new Date(state.modalStartDate) > new Date(state.modalEndDate)) {
        state.modalEndDate = state.modalStartDate;
      }
      const diff =
        Math.round(
          (new Date(state.modalEndDate).getTime() - new Date(state.modalStartDate).getTime()) /
            (1000 * 3600 * 24)
        ) + 1;
      state.modalDurationDays = Number.isFinite(diff) && diff > 0 ? diff : 1;
      renderApp();
    } else if (id === 'modal-end-date') {
      if (!e.target.value) return;
      state.modalEndDate = e.target.value;
      if (new Date(state.modalEndDate) < new Date(state.modalStartDate)) {
        state.modalStartDate = state.modalEndDate;
      }
      const diff =
        Math.round(
          (new Date(state.modalEndDate).getTime() - new Date(state.modalStartDate).getTime()) /
            (1000 * 3600 * 24)
        ) + 1;
      state.modalDurationDays = Number.isFinite(diff) && diff > 0 ? diff : 1;
      renderApp();
    }
  });

  // Allow Enter key in Subject input and Manual Verify input
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'modal-subject-input') {
      e.preventDefault();
      const nextBtn = document.querySelector('[data-action="proceed-to-details"]');
      if (nextBtn) nextBtn.click();
    } else if (e.key === 'Enter' && e.target.id === 'manual-verify-input') {
      e.preventDefault();
      const verifyBtn = document.querySelector('[data-action="run-manual-verify"]');
      if (verifyBtn) verifyBtn.click();
    } else if (e.key === 'Escape') {
      if (state.verificationResult) {
        state.verificationResult = null;
        renderApp();
      } else if (state.isPreviewOpen) {
        state.isPreviewOpen = false;
        state.confirmWithdrawId = null;
        renderApp();
      } else if (state.isModalOpen) {
        state.isModalOpen = false;
        renderApp();
      } else if (state.isSidebarOpen) {
        closeSidebar();
      }
    }
  });

  // Backdrop clicks
  document.addEventListener('click', (e) => {
    if (e.target.id === 'drawer-backdrop') {
      state.isPreviewOpen = false;
      state.confirmWithdrawId = null;
      renderApp();
    } else if (e.target.id === 'modal-backdrop') {
      state.isModalOpen = false;
      renderApp();
    } else if (e.target.id === 'sidebar-backdrop') {
      closeSidebar();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupApp);
} else {
  setupApp();
}
