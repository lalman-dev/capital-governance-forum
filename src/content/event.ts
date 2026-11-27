import type {
  EventMetadata,
  IndustrySector,
  KeyTakeaway,
  WorkshopMetric,
} from "@/content/schema";

/**
 * Authoritative event copy reconciled verbatim against the reference screenshots
 * and source publication (eventsfirstgroup.com/ifscopperleaf).
 */
export const eventContent: EventMetadata = {
  title: "Capital Governance Forum UAE | IFS Copperleaf",
  shortTitle: "CGF UAE",
  heroEyebrow: "IFS Copperleaf · Executive Roundtable",
  heroTitlePrimary: "Capital Governance Forum",
  heroTitleRegion: "UAE",
  heroTagline: "From strategic ambition to investment decisions: Governing capital with confidence",
  primaryCtaLabel: "Request invitation",
  secondaryCtaLabel: "View agenda",
  dateDisplay: "Tuesday, 26 January 2027",
  timeDisplay: "10:00 – 13:00 GST (UTC+4)",
  locationDisplay: "Abu Dhabi, UAE",
  formatDisplay: "In-person, invitation-only",
  aboutEyebrow: "About the forum",
  aboutHeading: "A facilitated peer exchange on capital governance and investment decisions",
  aboutParagraphs: [
    "Across the UAE, organisations are balancing ambitious infrastructure plans, financial constraints and rising expectations for long-term value. This invitation-only forum brings senior executives from energy, water, transport, ports and oil and gas together to exchange perspectives on capital governance and investment decisions.",
    "Participants will explore how organisations connect strategy, risk and value to their capital plans. In an interactive capital planning maturity assessment, attendees will reflect on their current practices across eight planning areas and discuss practical opportunities to strengthen decision-making.",
  ],
  challengeIndex: "01",
  challengeHeading: "The challenge",
  challengeParagraphs: [
    "Capital-intensive organisations face competing investment priorities, limited resources and increasing expectations for transparent, defensible capital plans. It can be difficult to understand where existing planning processes are strong and where improvements would make the biggest difference.",
    "The forum combines peer exchange with a structured self-assessment to help participants identify gaps in their capital planning practices and explore what more mature approaches look like.",
  ],
  whyAttendIndex: "02",
  whyAttendHeading: "Why attend",
  whyAttendParagraphs: [
    "Exchange perspectives with senior peers and assess how your organisation approaches capital planning across eight key areas.",
    "Leave with an individual maturity profile, practical improvement ideas and a clearer view of what organisations at the next maturity stage do differently.",
  ],
  whyAttendCtaLabel: "Request your invitation",
  workshopEyebrow: "Interactive workshop",
  workshopHeading: "How mature is your capital planning?",
  workshopDescription:
    "Attendees reflect on their current practices across eight planning areas and leave with an individual capital planning maturity profile and an overall maturity stage.",
  workshopImagePath: "/images/workshop-boardroom.jpg",
  workshopImageAlt: "Senior executives in discussion around a boardroom table",
  takeawaysEyebrow: "Key takeaways",
  takeawaysHeading: "What you will leave with",
  agendaEyebrow: "Agenda · UAE time (GST)",
  agendaDateHeading: "Tuesday, 26 January 2027",
  agendaDraftNotice: "Draft timings. Final run-of-show to be confirmed.",
  speakersEyebrow: "Speakers",
  speakersHeading: "Leading the conversation",
  registrationEyebrow: "Request an invitation",
  registrationHeading: "Reserve your seat at the table",
  registrationDescription:
    "An in-person, invitation-only executive roundtable in Abu Dhabi. Submit your details and the event team will review your request and confirm your invitation.",
  registrationConsentText:
    "I agree to be contacted by Events First Group and IFS Copperleaf regarding this event and consent to my details being processed for this purpose.",
  registrationSubmitLabel: "Request invitation",
  privacyPolicyVersion: "v1.0",
  hostedByLabel: "Hosted by",
  initiativeByLabel: "An initiative by",
  initiativeOrgName: "Events First Group",
  initiativeOrgUrl: "https://www.eventsfirstgroup.com",
  initiativeLogoPath: "/images/logos/events-first-group.svg",
  footerSummaryLine: "Capital Governance Forum UAE · Abu Dhabi · 26 January 2027",
  copyrightText: "© 2026 Events First Group",
};

export const sectorsContent: IndustrySector[] = [
  { id: "energy", indexLabel: "01", name: "Energy" },
  { id: "water", indexLabel: "02", name: "Water" },
  { id: "transport", indexLabel: "03", name: "Transport" },
  { id: "ports", indexLabel: "04", name: "Ports" },
  { id: "oil-and-gas", indexLabel: "05", name: "Oil and gas" },
];

export const workshopMetricsContent: WorkshopMetric[] = [
  {
    id: "planning-areas",
    value: "8",
    label: "Planning areas assessed",
  },
  {
    id: "maturity-profile",
    value: "1",
    label: "Individual maturity profile",
  },
  {
    id: "peer-exchange",
    value: "3",
    unit: "h",
    label: "Facilitated peer exchange",
  },
];

export const takeawaysContent: KeyTakeaway[] = [
  {
    id: "takeaway-1",
    indexLabel: "01",
    text: "A clearer view of how capital planning practices connect strategy, value, risk and investment decisions.",
  },
  {
    id: "takeaway-2",
    indexLabel: "02",
    text: "Perspectives from senior peers on common capital governance and planning challenges.",
  },
  {
    id: "takeaway-3",
    indexLabel: "03",
    text: "An individual capital planning maturity profile covering eight areas and an overall maturity stage.",
  },
  {
    id: "takeaway-4",
    indexLabel: "04",
    text: "Practical insights into what organisations one maturity stage ahead do differently.",
  },
];
