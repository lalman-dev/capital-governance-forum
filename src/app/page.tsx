import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { AboutHostSection } from "@/components/sections/AboutHostSection";
import { AgendaSection } from "@/components/sections/AgendaSection";
import { ChallengeAndValueSection } from "@/components/sections/ChallengeAndValueSection";
import { ForumContextSection } from "@/components/sections/ForumContextSection";
import { HeroSection } from "@/components/sections/HeroSection";
import { MaturityWorkshopSection } from "@/components/sections/MaturityWorkshopSection";
import { RegistrationSection } from "@/components/sections/RegistrationSection";
import { SpeakersSection } from "@/components/sections/SpeakersSection";
import { TakeawaysSection } from "@/components/sections/TakeawaysSection";
import { getForumContent } from "@/content";
import { DecisionIntelligenceSection } from "@/components/sections/DecisionIntelligenceSection";

export default function HomePage() {
  const content = getForumContent();

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <SiteHeader
        logoPath={content.sponsor.logoPath}
        logoAlt={content.sponsor.logoAlt}
        ctaLabel={content.event.primaryCtaLabel}
      />

      <main id="main-content" className="flex-1">
        <HeroSection event={content.event} />
        <ForumContextSection event={content.event} sectors={content.sectors} />
        <ChallengeAndValueSection event={content.event} />
        <DecisionIntelligenceSection />
        <MaturityWorkshopSection event={content.event} metrics={content.workshopMetrics} />
        <TakeawaysSection event={content.event} takeaways={content.takeaways} />
        <AgendaSection event={content.event} sessions={content.agenda} />
        <SpeakersSection
          event={content.event}
          speakers={content.speakers}
          agenda={content.agenda}
        />
        <AboutHostSection sponsor={content.sponsor} />
        <RegistrationSection event={content.event} />
      </main>

      <SiteFooter event={content.event} sponsor={content.sponsor} />
    </div>
  );
}
