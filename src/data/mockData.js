export const CURRENT_USER = {
  name: 'Dr. K. Arulmozhi',
  employeeCode: 'SEC-2019-CSE-418',
  department: 'Department of Computer Science & Engineering',
  designation: 'Associate Professor',
  institution: 'Sri Sairam College of Engineering',
  accreditation: "Autonomous Institution · Affiliated to Anna University · NAAC 'A++' Grade",
  email: 'arulmozhi.cse@sairamce.edu.in',
  phone: '+91 94432 81092',
  cabin: 'Dr. APJ Abdul Kalam Block, Room 308',
};

export const INITIAL_REQUESTS = [
  {
    id: 'req-201',
    referenceNumber: 'SEC-2026-OD-0941',
    category: 'OD',
    templateId: 'tpl-od-conference',
    reason: 'IEEE Paper Presentation',
    startDate: '2026-12-18',
    endDate: '2026-12-19',
    durationDays: 2,
    submittedAt: '2026-12-10',
    status: 'Active',
    currentStepIndex: 3,
    currentApprover: 'Dr. B. Shadaksharappa, Principal',
    statusSentence: 'Waiting for Principal approval',
    estimatedTime: '~24h',
    routeSummary: 'HoD → Dean Academics → Principal',
    steps: [
      {
        name: 'Submitted',
        role: 'Faculty',
        approverName: 'Dr. K. Arulmozhi',
        status: 'completed',
        date: '10 Dec 2026 · 09:15 AM',
        note: 'Submitted with IEEE paper acceptance copy.',
      },
      {
        name: 'HoD',
        role: 'Head of Department (CSE)',
        approverName: 'Dr. S. Radhakrishnan',
        status: 'completed',
        date: '10 Dec 2026 · 11:30 AM',
        note: 'Class arrangement verified. Recommended.',
      },
      {
        name: 'Dean Academics',
        role: 'Dean of Academic Affairs',
        approverName: 'Dr. C. Valarmathi',
        status: 'completed',
        date: '10 Dec 2026 · 03:20 PM',
        note: 'Endorsed and forwarded to Principal.',
      },
      {
        name: 'Principal',
        role: 'Head of Institution',
        approverName: 'Dr. B. Shadaksharappa',
        status: 'current',
        note: 'Under review at Principal Office.',
      },
    ],
    autoLetterText: `REF: SEC-2026-OD-0941
DATE: 10 Dec 2026

TO:
The Principal,
Sri Sairam College of Engineering,
Through: The Head, Department of Computer Science & Engineering.

FROM:
Dr. K. Arulmozhi,
Associate Professor,
Department of Computer Science & Engineering,
Employee ID: SEC-2019-CSE-418

SUBJECT: Requisition for On Duty (OD) Permission - IEEE Paper Presentation

Respected Sir,

I am writing to formally request On Duty (OD) permission for 2 day(s) from 18/12/2026 to 19/12/2026 to present our accepted research paper at the IEEE International Conference on Intelligent Cloud Architectures.

All departmental academic engagements, including IV Semester Data Structures lectures and laboratory sessions during this period, have been coordinated with designated alternative faculty members without disrupting student coursework.

I kindly request your approval for the requested On Duty tenure and authorization to record the relevant institutional duty credits.

Thanking you.

Yours faithfully,
Dr. K. Arulmozhi
Associate Professor, CSE
Sri Sairam College of Engineering`,
  },
  {
    id: 'req-202',
    referenceNumber: 'SEC-2026-LV-0814',
    category: 'Casual Leave',
    templateId: 'tpl-casual-medical',
    reason: 'Casual Leave with Class Arrangement',
    startDate: '2026-12-15',
    endDate: '2026-12-15',
    durationDays: 1,
    submittedAt: '2026-12-10',
    status: 'Active',
    currentStepIndex: 1,
    currentApprover: 'Dr. S. Radhakrishnan, HoD (CSE)',
    statusSentence: 'Waiting for HoD approval',
    estimatedTime: '~4h',
    routeSummary: 'HoD → Dean Academics',
    steps: [
      {
        name: 'Submitted',
        role: 'Faculty',
        approverName: 'Dr. K. Arulmozhi',
        status: 'completed',
        date: '10 Dec 2026 · 08:30 AM',
        note: 'Submitted 1-day casual leave with timetable proxy.',
      },
      {
        name: 'HoD',
        role: 'Head of Department (CSE)',
        approverName: 'Dr. S. Radhakrishnan',
        status: 'current',
        note: 'Waiting for departmental review.',
      },
      {
        name: 'Dean Academics',
        role: 'Dean of Academic Affairs',
        status: 'upcoming',
      },
    ],
    autoLetterText: `REF: SEC-2026-LV-0814
DATE: 10 Dec 2026

TO:
The Principal,
Sri Sairam College of Engineering,
Through: The Head, Department of Computer Science & Engineering.

FROM:
Dr. K. Arulmozhi,
Associate Professor,
Department of Computer Science & Engineering,
Employee ID: SEC-2019-CSE-418

SUBJECT: Requisition for Casual Leave

Respected Sir,

I respectfully submit this formal requisition seeking sanction for Casual Leave for 1 day on 15/12/2026.

Prior arrangements have been coordinated with colleagues in the Department of Computer Science & Engineering to supervise scheduled student contact hours.

I request you to kindly sanction the leave application as per institutional staff guidelines.

Thanking you.

Yours faithfully,
Dr. K. Arulmozhi
Associate Professor, CSE
Sri Sairam College of Engineering`,
  },
  {
    id: 'req-203',
    referenceNumber: 'SEC-2026-RND-0318',
    category: 'Publication Incentive',
    templateId: 'tpl-pub-incentive',
    reason: 'SCI/Scopus Q1 Journal Publication Incentive (₹25,000)',
    startDate: '2026-12-02',
    endDate: '2026-12-02',
    durationDays: 1,
    submittedAt: '2026-12-01',
    status: 'Approved',
    currentStepIndex: 3,
    currentApprover: 'Approved by Principal',
    statusSentence: 'Approved and sent to Accounts',
    estimatedTime: '~48h',
    routeSummary: 'Research Committee → Principal',
    steps: [
      {
        name: 'Submitted',
        role: 'Faculty',
        approverName: 'Dr. K. Arulmozhi',
        status: 'completed',
        date: '01 Dec 2026 · 11:00 AM',
        note: 'Submitted with published PDF and Scopus Q1 verification.',
      },
      {
        name: 'Research Committee',
        role: 'Dean R&D Cell',
        approverName: 'Dr. P. Mohan',
        status: 'completed',
        date: '02 Dec 2026 · 02:30 PM',
        note: 'Verified journal impact factor (IF: 4.8, Q1). Recommended for ₹25,000 incentive.',
      },
      {
        name: 'Principal',
        role: 'Head of Institution',
        approverName: 'Dr. B. Shadaksharappa',
        status: 'completed',
        date: '03 Dec 2026 · 10:15 AM',
        note: 'Approved for disbursement.',
      },
    ],
    autoLetterText: `REF: SEC-2026-RND-0318
DATE: 01 Dec 2026

TO:
The Principal & Dean (R&D),
Sri Sairam College of Engineering.

FROM:
Dr. K. Arulmozhi,
Associate Professor, CSE,
Employee ID: SEC-2019-CSE-418

SUBJECT: Application for Institutional Publication Incentive Claim (Q1 Journal)

Respected Authorities,

I submit herewith the claim for research publication incentive under institutional guidelines for our research paper titled "Federated Edge Intelligence for Resilient Industrial Cyber-Physical Networks", published in IEEE Transactions on Network Science (SCI-Indexed, Q1, Impact Factor 4.8).

Sri Sairam College of Engineering is listed as the primary affiliation for all contributing institutional authors.

I kindly request your sanction for the approved publication incentive of ₹25,000.

Thanking you.

Yours faithfully,
Dr. K. Arulmozhi
Associate Professor, CSE
Sri Sairam College of Engineering`,
  },
  {
    id: 'req-204',
    referenceNumber: 'SEC-2026-EV-0205',
    category: 'College Events',
    templateId: 'tpl-college-event',
    reason: 'Main Auditorium Booking for National Symposium',
    startDate: '2026-12-22',
    endDate: '2026-12-22',
    durationDays: 1,
    submittedAt: '2026-11-28',
    status: 'Approved',
    currentStepIndex: 3,
    currentApprover: 'Approved by Principal',
    statusSentence: 'Approved by Principal & Estate Office',
    estimatedTime: '~24h',
    routeSummary: 'HoD → Estate Officer → Principal',
    steps: [
      {
        name: 'Submitted',
        role: 'Faculty',
        approverName: 'Dr. K. Arulmozhi',
        status: 'completed',
        date: '28 Nov 2026 · 10:00 AM',
      },
      {
        name: 'HoD',
        role: 'Head of Department',
        approverName: 'Dr. S. Radhakrishnan',
        status: 'completed',
        date: '28 Nov 2026 · 02:00 PM',
      },
      {
        name: 'Estate Officer',
        role: 'Campus Facilities',
        approverName: 'Col. R. Sundaram (Retd.)',
        status: 'completed',
        date: '29 Nov 2026 · 11:30 AM',
      },
      {
        name: 'Principal',
        role: 'Head of Institution',
        approverName: 'Dr. B. Shadaksharappa',
        status: 'completed',
        date: '29 Nov 2026 · 04:15 PM',
      },
    ],
    autoLetterText: `REF: SEC-2026-EV-0205
DATE: 28 Nov 2026

TO:
The Principal & Estate Cell,
Sri Sairam College of Engineering.

SUBJECT: Venue Clearance and Auditorium Reservation Requisition

Respected Sir,

I write to formally request reservation and AV support for the Central Auditorium on 22/12/2026 for conducting the Annual CSE Department National Symposium 'SAIRAM TECHNOTHON 2026'.

All venue decorum and institutional fire-safety guidelines will be strictly maintained under student club faculty coordinators.

Thanking you.

Yours faithfully,
Dr. K. Arulmozhi
Associate Professor, CSE
Sri Sairam College of Engineering`,
  },
  {
    id: 'req-205',
    referenceNumber: 'SEC-2026-SAB-0092',
    category: 'Sabbatical',
    templateId: 'tpl-sabbatical',
    reason: 'Industrial Technology Immersion Fellowship',
    startDate: '2026-11-15',
    endDate: '2026-11-29',
    durationDays: 15,
    submittedAt: '2026-11-02',
    status: 'Declined',
    currentStepIndex: 2,
    currentApprover: 'Declined by Dean Academics',
    statusSentence: 'Declined due to NBA accreditation visit dates',
    estimatedTime: '~5-7d',
    routeSummary: 'HoD → Dean → Principal → CEO',
    steps: [
      {
        name: 'Submitted',
        role: 'Faculty',
        approverName: 'Dr. K. Arulmozhi',
        status: 'completed',
        date: '02 Nov 2026',
      },
      {
        name: 'HoD',
        role: 'Head of Department',
        approverName: 'Dr. S. Radhakrishnan',
        status: 'completed',
        date: '03 Nov 2026',
        note: 'Forwarded for institutional review.',
      },
      {
        name: 'Dean Academics',
        role: 'Dean of Academic Affairs',
        approverName: 'Dr. C. Valarmathi',
        status: 'rejected',
        date: '05 Nov 2026',
        note: 'NBA Peer Team Visit scheduled during these dates. Kindly reschedule.',
      },
    ],
    autoLetterText: `REF: SEC-2026-SAB-0092
DATE: 02 Nov 2026

TO:
The Principal & Management Council,
Sri Sairam College of Engineering.

SUBJECT: Requisition for Industrial Immersion Sabbatical Leave

Respected Sirs,

I formally request permission for a 15-day industrial research sabbatical at Samsung R&D Institute India from 15/11/2026 to 29/11/2026.

Thanking you.

Yours faithfully,
Dr. K. Arulmozhi
Associate Professor, CSE
Sri Sairam College of Engineering`,
  },
];

export const INITIAL_NOTIFICATIONS = [
  {
    id: 'notif-1',
    requestId: 'req-201',
    referenceNumber: 'SEC-2026-OD-0941',
    title: 'OD request forwarded to Principal',
    message: 'Dr. C. Valarmathi (Dean Academics) endorsed your IEEE Paper Presentation OD request and sent it to the Principal.',
    timestamp: 'Today · 03:20 PM',
    type: 'update',
    read: false,
  },
  {
    id: 'notif-2',
    requestId: 'req-202',
    referenceNumber: 'SEC-2026-LV-0814',
    title: 'Casual Leave received by HoD',
    message: 'Your Casual Leave request for 15 Dec 2026 is now waiting for review by Dr. S. Radhakrishnan (HoD, CSE).',
    timestamp: 'Today · 08:30 AM',
    type: 'update',
    read: false,
  },
  {
    id: 'notif-3',
    requestId: 'req-203',
    referenceNumber: 'SEC-2026-RND-0318',
    title: 'Publication Incentive approved (₹25,000)',
    message: 'Principal Dr. B. Shadaksharappa approved your Q1 journal publication incentive claim.',
    timestamp: '03 Dec 2026',
    type: 'approved',
    read: true,
  },
  {
    id: 'notif-4',
    requestId: 'req-204',
    referenceNumber: 'SEC-2026-EV-0205',
    title: 'Auditorium Booking approved',
    message: 'Central Auditorium has been reserved for CSE National Symposium on 22 Dec 2026.',
    timestamp: '29 Nov 2026',
    type: 'approved',
    read: true,
  },
  {
    id: 'notif-5',
    requestId: 'req-205',
    referenceNumber: 'SEC-2026-SAB-0092',
    title: 'Sabbatical request declined',
    message: 'Declined by Dean Academics due to the NBA inspection visit. Please choose alternate dates.',
    timestamp: '05 Nov 2026',
    type: 'declined',
    read: true,
  },
];
