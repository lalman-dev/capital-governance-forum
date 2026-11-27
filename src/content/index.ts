import { agendaContent } from "@/content/agenda";
import {
  eventContent,
  sectorsContent,
  takeawaysContent,
  workshopMetricsContent,
} from "@/content/event";
import { sponsorContent } from "@/content/partners";
import { forumContentBundleSchema, type ForumContentBundle } from "@/content/schema";
import { speakersContent } from "@/content/speakers";

export function getForumContent(): ForumContentBundle {
  return forumContentBundleSchema.parse({
    event: eventContent,
    sectors: sectorsContent,
    workshopMetrics: workshopMetricsContent,
    takeaways: takeawaysContent,
    agenda: agendaContent,
    speakers: speakersContent,
    sponsor: sponsorContent,
  });
}

export * from "@/content/schema";
