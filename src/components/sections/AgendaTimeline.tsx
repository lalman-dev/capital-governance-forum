"use client";

import { useMemo, useState } from "react";
import type { AgendaSession } from "@/content/schema";

type FilterOption = "all" | "presentations" | "workshop_discussions";

const POST_FORUM_SESSION_ID = "session-10-networking-lunch";

function getSessionFormatLabel(session: AgendaSession): string {
  if (session.id === "session-02-welcome") return "Opening";
  if (session.id === "session-09-closing") return "Closing";
  switch (session.category) {
    case "workshop":
      return "Interactive Workshop";
    case "discussion":
      return "Peer Discussion";
    case "plenary":
      return "Briefing";
    case "hospitality":
      return "Interval";
  }
}

export function AgendaTimeline({ sessions }: { sessions: AgendaSession[] }) {
  const [filter, setFilter] = useState<FilterOption>("all");

  const { formalSessions, postForumSession } = useMemo(() => {
    const formal: Array<AgendaSession & { slotNumber: string }> = [];
    let postForum: AgendaSession | null = null;

    for (const session of sessions) {
      if (session.id === POST_FORUM_SESSION_ID) {
        postForum = session;
      } else {
        formal.push({
          ...session,
          slotNumber: String(formal.length + 1).padStart(2, "0"),
        });
      }
    }

    return { formalSessions: formal, postForumSession: postForum };
  }, [sessions]);

  const filterButtons = useMemo<Array<{ id: FilterOption; label: string }>>(
    () => [
      { id: "all", label: `Full Programme (${formalSessions.length})` },
      { id: "presentations", label: "Keynotes & Briefings" },
      { id: "workshop_discussions", label: "Workshop & Discussions" },
    ],
    [formalSessions.length],
  );

  const visibleSessions = useMemo(() => {
    if (filter === "all") return formalSessions;
    if (filter === "presentations") {
      return formalSessions.filter((s) => s.category === "plenary");
    }
    return formalSessions.filter(
      (s) => s.category === "workshop" || s.category === "discussion",
    );
  }, [filter, formalSessions]);

  return (
    <div>
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h3 className="text-xs font-semibold tracking-[0.14em] uppercase text-ink">
            Core Forum Programme
          </h3>
          <p className="mt-1 text-sm text-ink-secondary">
            10:00 – 13:00 · Formal three-hour executive programme
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between lg:justify-end lg:gap-5">
          <div
            role="group"
            aria-label="Filter core forum sessions"
            className="flex flex-wrap gap-2"
          >
            {filterButtons.map((btn) => {
              const active = filter === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(btn.id)}
                  className={`min-h-[38px] border px-3 py-2 text-[11px] font-medium tracking-[0.08em] uppercase transition-colors cursor-pointer sm:px-3.5 sm:text-xs ${
                    active
                      ? "border-plum bg-plum text-white"
                      : "border-control-border bg-surface text-ink hover:bg-lavender"
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>

          <p aria-live="polite" className="tabular-nums text-xs whitespace-nowrap text-ink-secondary">
            Showing {visibleSessions.length} of {formalSessions.length} sessions
          </p>
        </div>
      </div>

      <ol className="divide-y divide-hairline border-t border-b border-hairline-strong">
        {visibleSessions.map((session) => {
          const isHospitality = session.category === "hospitality";
          const isClosing = session.id === "session-09-closing";
          const formatLabel = getSessionFormatLabel(session);

          const rowTone = isHospitality
            ? "bg-canvas/60 py-4"
            : isClosing
              ? "bg-canvas/35 py-6"
              : "py-5 sm:py-6";

          return (
            <li
              key={session.id}
              tabIndex={0}
              className={`group grid grid-cols-1 gap-2 border-l-2 border-l-transparent pl-4 pr-3 transition-colors duration-200 hover:border-l-accent hover:bg-lavender/35 focus-visible:border-l-accent focus-visible:bg-lavender/35 focus-visible:outline-offset-[-2px] motion-reduce:transition-none sm:grid-cols-12 sm:items-baseline sm:gap-6 sm:pl-6 sm:pr-4 lg:gap-8 ${rowTone}`}
            >
              <div className="flex items-baseline justify-between gap-4 sm:col-span-4 sm:justify-start lg:col-span-3">
                <div className="flex items-baseline gap-4">
                  <span
                    aria-hidden="true"
                    className="tabular-nums w-6 shrink-0 text-xs font-medium tracking-[0.1em] text-ink-secondary transition-colors duration-200 group-hover:text-accent group-focus-visible:text-accent motion-reduce:transition-none"
                  >
                    {session.slotNumber}
                  </span>
                  <p
                    className={`tabular-nums whitespace-nowrap text-sm transition-colors duration-200 group-hover:text-accent group-focus-visible:text-accent motion-reduce:transition-none ${
                      isHospitality
                        ? "font-normal text-ink-secondary"
                        : "font-medium text-ink"
                    }`}
                  >
                    {session.timeRange}
                  </p>
                </div>

                <span className="shrink-0 text-[11px] font-medium tracking-[0.12em] uppercase text-ink-secondary transition-colors duration-200 group-hover:text-accent group-focus-visible:text-accent motion-reduce:transition-none sm:hidden">
                  {formatLabel}
                </span>
              </div>

              <div className="sm:col-span-8 lg:col-span-9">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
                  <h4
                    className={`text-base leading-snug tracking-[-0.01em] lg:text-[17px] ${
                      isHospitality
                        ? "font-normal text-ink-secondary"
                        : "font-medium text-ink"
                    }`}
                  >
                    {session.title}
                  </h4>
                  <span className="hidden shrink-0 text-[11px] font-medium tracking-[0.12em] uppercase text-ink-secondary transition-colors duration-200 group-hover:text-accent group-focus-visible:text-accent motion-reduce:transition-none sm:inline">
                    {formatLabel}
                  </span>
                </div>

                {session.speakerAttribution && (
                  <p className="mt-1.5 text-sm text-ink-secondary">
                    {session.speakerAttribution}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {postForumSession && (
        <div className="mt-10">
          <div className="mb-3 flex items-center gap-3">
            <span aria-hidden="true" className="h-px w-6 bg-ink-decorative" />
            <h3 className="text-xs font-semibold tracking-[0.14em] uppercase text-ink-secondary">
              Post-Forum Hospitality
            </h3>
          </div>

          <div className="grid grid-cols-1 gap-2 border border-hairline border-l-2 border-l-transparent bg-canvas py-5 pl-4 pr-3 sm:grid-cols-12 sm:items-baseline sm:gap-6 sm:pl-6 sm:pr-4 lg:gap-8">
            <div className="flex items-baseline justify-between gap-4 sm:col-span-4 sm:justify-start lg:col-span-3">
              <div className="flex items-baseline gap-4">
                <span
                  aria-hidden="true"
                  className="w-6 shrink-0 text-xs font-medium text-ink-secondary"
                >
                  —
                </span>
                <p className="tabular-nums whitespace-nowrap text-sm font-medium text-ink">
                  {postForumSession.timeRange}
                </p>
              </div>
              <span className="shrink-0 text-[11px] font-medium tracking-[0.12em] uppercase text-ink-secondary sm:hidden">
                Post-Forum
              </span>
            </div>

            <div className="flex flex-col gap-1 sm:col-span-8 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6 lg:col-span-9">
              <h4 className="text-base font-medium leading-snug tracking-[-0.01em] text-ink lg:text-[17px]">
                {postForumSession.title}
              </h4>
              <span className="hidden shrink-0 text-[11px] font-medium tracking-[0.12em] uppercase text-ink-secondary sm:inline">
                Following formal programme
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
