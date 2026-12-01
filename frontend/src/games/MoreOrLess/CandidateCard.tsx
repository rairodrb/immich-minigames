import type { MoreOrLessGuess } from "../../api/types/moreOrLess"
import { Button } from "../shared/Button"
import { CountUpValueBadge } from "./CountUpValueBadge"
import { StatCard } from "./StatCard"
import { ValueBadge } from "./ValueBadge"

export type CandidatePhase = "guessing" | "counting" | "revealed"

interface CandidateCardProps {
  name: string
  thumbnailUrl: string
  phase: CandidatePhase
  // The revealed value: an asset count (animated up from 0, null until the guess's response
  // arrives) or an ISO birth date. Unused while "guessing".
  value: number | string | null
  valueKind: "count" | "date"
  subtitle: string
  // Which wire guess the primary (colored, up-arrow, left) button sends - the secondary
  // (down-arrow, right) button always sends the other one. Count modes keep "more" on the primary
  // button (More/Más); personBirthDate puts "less" there instead (Before/Antes) so the "primary,
  // up-arrow" slot reads as "more age", matching the count modes' own up-arrow-is-more intuition
  // (see modeConfig.ts's ModeConfig.primaryGuess).
  primaryGuess: MoreOrLessGuess
  primaryLabel: string
  secondaryLabel: string
  correct: boolean | null
  onGuess: (guess: MoreOrLessGuess) => void
  // Count modes only: the count-up animation reached the final value.
  onCountDone?: () => void
  // The guess whose request is in flight, if any - only reachable while still "guessing" in date
  // mode (count mode switches to "counting" the moment a guess is made). That button shows the
  // spinner, the other one is disabled.
  pendingGuess?: MoreOrLessGuess | null
}

export function CandidateCard({
  name,
  thumbnailUrl,
  phase,
  value,
  valueKind,
  subtitle,
  primaryGuess,
  primaryLabel,
  secondaryLabel,
  correct,
  onGuess,
  onCountDone = () => {},
  pendingGuess = null,
}: CandidateCardProps) {
  // Only the value itself changes color on reveal - the card border/badge stay neutral.
  const valueColorClass =
    phase === "revealed" ? (correct ? "text-emerald-600" : "text-rose-600") : "text-ink"
  const secondaryGuess: MoreOrLessGuess = primaryGuess === "more" ? "less" : "more"

  return (
    <StatCard thumbnailUrl={thumbnailUrl} name={name} subtitle={subtitle}>
      {phase === "guessing" ? (
        <div className="flex w-full gap-2.5">
          <Button
            variant="primary"
            className="flex-1 py-3 md:py-3 flex items-center justify-center gap-2"
            onClick={() => onGuess(primaryGuess)}
            disabled={pendingGuess !== null}
            loading={pendingGuess === primaryGuess}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 19V5M5 12l7-7 7 7" />
            </svg>
            {primaryLabel}
          </Button>
          <Button
            variant="secondary"
            className="flex-1 py-3 md:py-3 flex items-center justify-center gap-2"
            onClick={() => onGuess(secondaryGuess)}
            disabled={pendingGuess !== null}
            loading={pendingGuess === secondaryGuess}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 5v14M5 12l7 7 7-7" />
            </svg>
            {secondaryLabel}
          </Button>
        </div>
      ) : valueKind === "count" ? (
        <CountUpValueBadge
          target={value as number | null}
          colorClass={valueColorClass}
          onDone={onCountDone}
        />
      ) : (
        <ValueBadge value={value ?? ""} kind="date" colorClass={valueColorClass} />
      )}
    </StatCard>
  )
}
