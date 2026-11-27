import type { AgendaSession } from "@/content/schema";

/**
 * Complete draft agenda in UAE time (GST) for Tuesday, 26 January 2027.
 */
export const agendaContent: AgendaSession[] = [
  {
    id: "session-01-registration",
    timeRange: "10:00 – 10:30",
    title: "Registration and coffee",
    category: "hospitality",
    highlighted: false,
  },
  {
    id: "session-02-welcome",
    timeRange: "10:30 – 10:40",
    title: "Welcome and introductions",
    speakerAttribution: "Andy Sutherland, IFS Copperleaf",
    speakerId: "andy-sutherland",
    category: "plenary",
    highlighted: true,
  },
  {
    id: "session-03-uae-landscape",
    timeRange: "10:40 – 11:00",
    title: "UAE investment landscape: Balancing ambition, risk and capital priorities",
    category: "plenary",
    highlighted: false,
  },
  {
    id: "session-04-capital-governance",
    timeRange: "11:00 – 11:15",
    title: "Strengthening capital governance: From strategy to execution",
    speakerAttribution: "Dylan Behrmann, IFS Copperleaf",
    speakerId: "dylan-behrmann",
    category: "plenary",
    highlighted: false,
  },
  {
    id: "session-05-investment-prioritisation",
    timeRange: "11:15 – 11:35",
    title: "Approaches to investment prioritisation and portfolio decisions",
    speakerAttribution: "Brad Hocking, IFS Copperleaf",
    speakerId: "brad-hocking",
    category: "plenary",
    highlighted: false,
  },
  {
    id: "session-06-break",
    timeRange: "11:35 – 11:50",
    title: "Break",
    category: "hospitality",
    highlighted: false,
  },
  {
    id: "session-07-peer-discussion",
    timeRange: "11:50 – 12:10",
    title: "Industry perspectives and peer discussion",
    category: "discussion",
    highlighted: false,
  },
  {
    id: "session-08-interactive-workshop",
    timeRange: "12:10 – 12:50",
    title: "Interactive workshop: How mature is your capital planning?",
    speakerAttribution: "Brad Hocking, IFS Copperleaf",
    speakerId: "brad-hocking",
    category: "workshop",
    highlighted: true,
  },
  {
    id: "session-09-closing",
    timeRange: "12:50 – 13:00",
    title: "Executive discussion, key takeaways and closing",
    speakerAttribution: "Dylan Behrmann, IFS Copperleaf",
    speakerId: "dylan-behrmann",
    category: "discussion",
    highlighted: false,
  },
  {
    id: "session-10-networking-lunch",
    timeRange: "From 13:00",
    title: "Networking lunch",
    category: "hospitality",
    highlighted: false,
  },
];
