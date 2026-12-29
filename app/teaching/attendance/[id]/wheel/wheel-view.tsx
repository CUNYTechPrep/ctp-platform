"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { pickOne } from "@/lib/attendance/marks";
import { cn } from "@/lib/utils";

import { sendChange } from "../../send-change";

type Name = { userId: string; name: string };
const SPIN_MS = 3500;

const at = (degrees: number, radius: number) => {
  const angle = ((degrees - 90) * Math.PI) / 180;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius].map((number) => number.toFixed(2));
};

/** The pointer is at the top. Slices go around from there. */
function Wheel({ people, turned, moving }: { people: Name[]; turned: number; moving: boolean }) {
  const size = 360 / people.length;
  return (
    <svg viewBox="-104 -112 208 216" className="w-full max-w-xl" aria-hidden="true">
      <g style={{ transform: `rotate(${turned}deg)`, transition: moving ? `transform ${SPIN_MS}ms cubic-bezier(0.15, 0.7, 0.2, 1)` : "none" }}>
        {people.length === 1 ? (
          <circle r="100" className="fill-secondary stroke-border" />
        ) : (
          people.map(({ userId }, index) => {
            const [from, to] = [at(index * size, 100), at((index + 1) * size, 100)];
            return <path key={userId} d={`M0 0 L${from.join(" ")} A100 100 0 ${size > 180 ? 1 : 0} 1 ${to.join(" ")} Z`} className={cn("stroke-border", index % 2 === 0 ? "fill-secondary" : "fill-card")} />;
          })
        )}
        {people.map(({ userId, name }, index) => (
          <text key={userId} transform={`rotate(${(index + 0.5) * size - 90}) translate(94 0)`} textAnchor="end" dominantBaseline="middle" fontSize={people.length > 24 ? 5 : people.length > 14 ? 7 : 9} className={cn("font-medium", people.length === 1 || index % 2 === 0 ? "fill-secondary-foreground" : "fill-card-foreground")}>
            {name.length > 14 ? `${name.slice(0, 13)}…` : name}
          </text>
        ))}
      </g>
      <path d="M-7 -111 L7 -111 L0 -94 Z" className="fill-primary" />
    </svg>
  );
}

/** Picks who to call on, out of whoever's here and hasn't taken part. Each is as likely as the others. */
export function WheelView({ classId, week, people: all, pick = pickOne }: { classId: string; week: number; people: Name[]; /** Stories pass their own. */ pick?: (count: number) => number }) {
  const [people, setPeople] = useState(all);
  const [turned, setTurned] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [picked, setPicked] = useState<Name | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function spin() {
    const index = pick(people.length);
    const size = 360 / people.length;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // From where it is, a few times around, until the middle of their slice is at the pointer.
    const rest = (((360 - (index + 0.5) * size - turned) % 360) + 360) % 360;
    setProblem(null);
    setPicked(null);
    setTurned(turned + rest + (still ? 0 : 5 * 360));
    if (still) return setPicked(people[index]!);
    setSpinning(true);
    timer.current = setTimeout(() => {
      setSpinning(false);
      setPicked(people[index]!);
    }, SPIN_MS);
  }
  const without = ({ userId }: Name) => {
    setPeople(people.filter((one) => one.userId !== userId));
    setPicked(null);
  };
  async function tookPart(person: Name) {
    setBusy(true);
    const result = await sendChange(classId, { do: "took-part", userId: person.userId, tookPart: true });
    setBusy(false);
    if (result.ok) without(person);
    else setProblem(result.message);
  }

  return (
    <div className="grid justify-items-center gap-6 text-center">
      <Link href={`/teaching/attendance/${classId}`} className="flex items-center gap-1 justify-self-start text-sm font-medium text-link hover:underline hover:underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" /> Week {week}
      </Link>
      <h1 className="font-heading text-3xl font-semibold sm:text-4xl">Who&apos;s next?</h1>
      <p role="status" className="min-h-14 font-heading text-5xl font-semibold">
        {picked?.name}
      </p>
      {people.length > 0 ? (
        <>
          <div className="flex flex-wrap justify-center gap-2">
            {picked && (
              <Button type="button" size="lg" disabled={busy} onClick={() => void tookPart(picked)}>
                Took part
              </Button>
            )}
            <Button type="button" size="lg" variant={picked ? "outline" : "default"} disabled={spinning || busy} onClick={spin}>
              {picked ? "Spin again" : spinning ? "Spinning…" : "Spin"}
            </Button>
            {picked && (
              <Button type="button" size="lg" variant="outline" disabled={busy} onClick={() => without(picked)}>
                Skip for now
              </Button>
            )}
          </div>
          {problem && (
            <p role="alert" className="text-destructive">
              {problem}
            </p>
          )}
          <Wheel people={people} turned={turned} moving={spinning} />
          <p className="sr-only">On the wheel: {people.map(({ name }) => name).join(", ")}.</p>
        </>
      ) : (
        <p>{all.length === 0 ? "Nobody is on the wheel. It has who's marked here and hasn't taken part yet." : "That was everyone."}</p>
      )}
    </div>
  );
}
