"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { firstNames, pickOne, yetToTakePart } from "@/lib/attendance/marks";
import { cn } from "@/lib/utils";

import { readClass, sendChange } from "../../send-change";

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
export function WheelView({ classId, week, people: first, pick = pickOne }: { classId: string; week: number; people: Name[]; /** Stories pass their own. */ pick?: (count: number) => number }) {
  const [all, setAll] = useState(first);
  /** Reads who's left. Offline or signed out, the wheel stays as it is. */
  const reads = useRef(0);
  const load = useCallback(async () => {
    const read = ++reads.current;
    const now = await readClass(classId);
    // An older answer can come after a newer one.
    if (now && read === reads.current) setAll(firstNames(yetToTakePart(now.people)).sort((a, b) => a.name.localeCompare(b.name)));
  }, [classId]);
  /** Who's out of it since this tab opened. */
  const [out, setOut] = useState<string[]>([]);
  /** Who was on it when it started to turn. It doesn't change under the pointer. */
  const [held, setHeld] = useState<Name[] | null>(null);
  const left = all.filter(({ userId }) => !out.includes(userId));
  const people = held ?? left;
  const [turned, setTurned] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [picked, setPicked] = useState<Name | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  // The class is marked in another tab, so whoever took part or left there comes off here too.
  useEffect(() => {
    const back = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [load]);

  function spin() {
    const people = left;
    // Spinning again is for someone else, so whoever just came up stays on the wheel and isn't picked.
    const others = people.filter(({ userId }) => userId !== picked?.userId);
    // Everyone took part in the other tab since the last time.
    if (others.length === 0) return without(null);
    const index = people.indexOf(others[pick(others.length)]!);
    const size = 360 / people.length;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // From where it is, a few times around, until the middle of their slice is at the pointer.
    const rest = (((360 - (index + 0.5) * size - turned) % 360) + 360) % 360;
    setProblem(null);
    setPicked(null);
    setHeld(people);
    // For the next time.
    void load();
    setTurned(turned + rest + (still ? 0 : 5 * 360));
    if (still) return setPicked(people[index]!);
    setSpinning(true);
    timer.current = setTimeout(() => {
      setSpinning(false);
      setPicked(people[index]!);
    }, SPIN_MS);
  }
  const without = (person: Name | null) => {
    if (person) setOut([...out, person.userId]);
    setHeld(null);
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
      {/* No link back: that page has reasons on it, and this one is on a shared screen. */}
      <p className="justify-self-start text-sm text-muted-foreground">Week {week}. Close this tab to go back to the class.</p>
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
            {(!picked || left.some(({ userId }) => userId !== picked.userId)) && (
              <Button type="button" size="lg" variant={picked ? "outline" : "default"} disabled={spinning || busy} onClick={spin}>
                {picked ? "Spin again" : spinning ? "Spinning…" : "Spin"}
              </Button>
            )}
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
