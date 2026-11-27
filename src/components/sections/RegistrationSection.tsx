import { InvitationForm } from "@/components/sections/InvitationForm";
import { EditorialSection, SectionEyebrow } from "@/components/ui/EditorialLayout";
import { EditorialReveal } from "@/components/ui/EditorialReveal";
import type { EventMetadata } from "@/content/schema";

export function RegistrationSection({ event }: { event: EventMetadata }) {
  return (
    <EditorialSection id="register" surface="plum">
      <EditorialReveal>
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <SectionEyebrow label={event.registrationEyebrow} tone="plum" />
            <h2 className="type-h2 mt-5 max-w-[15ch] text-white sm:max-w-none lg:max-w-[14ch]">
              {event.registrationHeading}
            </h2>
            <p className="mt-5 max-w-md text-base leading-[1.7] text-lavender/85">
              {event.registrationDescription}
            </p>

            <dl className="mt-10 grid grid-cols-1 divide-y divide-lavender/20 border-t border-b border-lavender/20 text-sm sm:grid-cols-2 sm:gap-x-8 sm:divide-y-0 lg:grid-cols-1 lg:gap-x-0 lg:divide-y">
              <div className="flex items-baseline justify-between gap-4 py-4 sm:flex-col sm:items-start sm:gap-1 sm:border-b sm:border-lavender/20 lg:flex-row lg:items-baseline lg:justify-between lg:gap-4 lg:border-b-0">
                <dt className="type-eyebrow text-lavender/80">Date</dt>
                <dd className="tabular-nums text-right text-white sm:text-left lg:text-right">
                  {event.dateDisplay}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-4 sm:flex-col sm:items-start sm:gap-1 sm:border-b sm:border-lavender/20 lg:flex-row lg:items-baseline lg:justify-between lg:gap-4 lg:border-b-0">
                <dt className="type-eyebrow text-lavender/80">Time</dt>
                <dd className="tabular-nums text-right text-white sm:text-left lg:text-right">
                  {event.timeDisplay}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-4 sm:flex-col sm:items-start sm:gap-1 lg:flex-row lg:items-baseline lg:justify-between lg:gap-4">
                <dt className="type-eyebrow text-lavender/80">Location</dt>
                <dd className="text-right text-white sm:text-left lg:text-right">
                  {event.locationDisplay}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-4 sm:flex-col sm:items-start sm:gap-1 lg:flex-row lg:items-baseline lg:justify-between lg:gap-4">
                <dt className="type-eyebrow text-lavender/80">Format</dt>
                <dd className="text-right text-white sm:text-left lg:text-right">
                  {event.formatDisplay}
                </dd>
              </div>
            </dl>
          </div>

          <div className="border-t-2 border-accent bg-surface p-5 text-ink sm:p-8 lg:col-span-7 lg:p-10">
            <InvitationForm
              consentText={event.registrationConsentText}
              submitLabel={event.registrationSubmitLabel}
            />
          </div>
        </div>
      </EditorialReveal>
    </EditorialSection>
  );
}
