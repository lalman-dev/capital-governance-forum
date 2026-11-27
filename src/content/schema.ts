import { z } from "zod";

export const industrySectorSchema = z.object({
  id: z.string().min(1),
  indexLabel: z.string().min(1),
  name: z.string().min(1),
});

export const keyTakeawaySchema = z.object({
  id: z.string().min(1),
  indexLabel: z.string().min(1),
  text: z.string().min(1),
});

export const workshopMetricSchema = z.object({
  id: z.string().min(1),
  value: z.string().min(1),
  unit: z.string().optional(),
  label: z.string().min(1),
});

export const agendaSessionSchema = z.object({
  id: z.string().min(1),
  timeRange: z.string().min(1),
  title: z.string().min(1),
  speakerAttribution: z.string().optional(),
  speakerId: z.string().optional(),
  category: z.enum(["hospitality", "plenary", "workshop", "discussion"]),
  highlighted: z.boolean().default(false),
});

export const speakerSchema = z.object({
  id: z.string().min(1),
  slug: z.string().min(1),
  forumRole: z.string().min(1),
  name: z.string().min(1),
  jobTitle: z.string().min(1),
  company: z.string().min(1),
  portraitPath: z.string().min(1),
  portraitAlt: z.string().min(1),
  linkedinUrl: z.string().url(),
});

export const sponsorOrganizationSchema = z.object({
  eyebrow: z.string().min(1),
  name: z.string().min(1),
  leadStatement: z.string().min(1),
  description: z.string().min(1),
  ctaLabel: z.string().min(1),
  websiteUrl: z.string().url(),
  logoPath: z.string().min(1),
  logoAlt: z.string().min(1),
});

export const eventMetadataSchema = z.object({
  title: z.string().min(1),
  shortTitle: z.string().min(1),
  heroEyebrow: z.string().min(1),
  heroTitlePrimary: z.string().min(1),
  heroTitleRegion: z.string().min(1),
  heroTagline: z.string().min(1),
  primaryCtaLabel: z.string().min(1),
  secondaryCtaLabel: z.string().min(1),
  dateDisplay: z.string().min(1),
  timeDisplay: z.string().min(1),
  locationDisplay: z.string().min(1),
  formatDisplay: z.string().min(1),
  aboutEyebrow: z.string().min(1),
  aboutHeading: z.string().min(1),
  aboutParagraphs: z.array(z.string().min(1)).min(2),
  challengeIndex: z.string().min(1),
  challengeHeading: z.string().min(1),
  challengeParagraphs: z.array(z.string().min(1)).min(2),
  whyAttendIndex: z.string().min(1),
  whyAttendHeading: z.string().min(1),
  whyAttendParagraphs: z.array(z.string().min(1)).min(2),
  whyAttendCtaLabel: z.string().min(1),
  workshopEyebrow: z.string().min(1),
  workshopHeading: z.string().min(1),
  workshopDescription: z.string().min(1),
  workshopImagePath: z.string().min(1),
  workshopImageAlt: z.string().min(1),
  takeawaysEyebrow: z.string().min(1),
  takeawaysHeading: z.string().min(1),
  agendaEyebrow: z.string().min(1),
  agendaDateHeading: z.string().min(1),
  agendaDraftNotice: z.string().min(1),
  speakersEyebrow: z.string().min(1),
  speakersHeading: z.string().min(1),
  registrationEyebrow: z.string().min(1),
  registrationHeading: z.string().min(1),
  registrationDescription: z.string().min(1),
  registrationConsentText: z.string().min(1),
  registrationSubmitLabel: z.string().min(1),
  privacyPolicyVersion: z.string().min(1),
  hostedByLabel: z.string().min(1),
  initiativeByLabel: z.string().min(1),
  initiativeOrgName: z.string().min(1),
  initiativeOrgUrl: z.string().url(),
  initiativeLogoPath: z.string().min(1),
  footerSummaryLine: z.string().min(1),
  copyrightText: z.string().min(1),
});

export const forumContentBundleSchema = z.object({
  event: eventMetadataSchema,
  sectors: z.array(industrySectorSchema).length(5),
  workshopMetrics: z.array(workshopMetricSchema).length(3),
  takeaways: z.array(keyTakeawaySchema).length(4),
  agenda: z.array(agendaSessionSchema).length(10),
  speakers: z.array(speakerSchema).length(3),
  sponsor: sponsorOrganizationSchema,
});

export type IndustrySector = z.infer<typeof industrySectorSchema>;
export type KeyTakeaway = z.infer<typeof keyTakeawaySchema>;
export type WorkshopMetric = z.infer<typeof workshopMetricSchema>;
export type AgendaSession = z.infer<typeof agendaSessionSchema>;
export type SpeakerProfile = z.infer<typeof speakerSchema>;
export type SponsorOrganization = z.infer<typeof sponsorOrganizationSchema>;
export type EventMetadata = z.infer<typeof eventMetadataSchema>;
export type ForumContentBundle = z.infer<typeof forumContentBundleSchema>;
