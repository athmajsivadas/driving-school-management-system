"use client";
import { useState } from "react";
import { button, primary } from "../students/ui";
const cards = [
  [
    "Stop",
    "Come to a complete stop and check for traffic.",
    <g key="stop">
      <path d="M30 4H70L96 30V70L70 96H30L4 70V30Z" fill="#bc2028" />
      <text
        x="50"
        y="59"
        fontSize="26"
        fontWeight="bold"
        textAnchor="middle"
        fill="white"
      >
        STOP
      </text>
    </g>,
  ],
  [
    "Give way",
    "Yield to traffic with priority.",
    <path
      key="yield"
      d="M10 14H90L50 87Z"
      stroke="#bc2028"
      fill="white"
      strokeWidth="9"
      strokeLinejoin="round"
    />,
  ],
  [
    "No entry",
    "Do not enter from this direction.",
    <g key="entry">
      <circle cx="50" cy="50" r="45" fill="#bc2028" />
      <path stroke="white" strokeWidth="16" d="M17 50H83" />
    </g>,
  ],
  [
    "Parking",
    "This sign identifies a parking area.",
    <g key="park">
      <rect x="7" y="7" width="86" height="86" fill="#1652a0" rx="5" />
      <text
        x="50"
        y="77"
        textAnchor="middle"
        fontSize="74"
        fontWeight="bold"
        fill="white"
      >
        P
      </text>
    </g>,
  ],
  [
    "Speed limit",
    "This practice sign shows a maximum speed of 40 km/h.",
    <g key="speed">
      <circle
        cx="50"
        cy="50"
        r="42"
        fill="white"
        stroke="#bc2028"
        strokeWidth="9"
      />
      <text x="50" y="65" fontSize="44" textAnchor="middle" fontWeight="bold">
        40
      </text>
    </g>,
  ],
  [
    "Turn left",
    "Follow the direction shown by the arrow.",
    <g key="turn">
      <circle cx="50" cy="50" r="46" fill="#1652a0" />
      <path
        d="M39 28L18 50L39 72M19 50H82"
        fill="none"
        stroke="white"
        strokeWidth="10"
      />
    </g>,
  ],
] as const;
// Let learners revise individual questions and check their answers before a timed attempt.
export function Flashcards() {
  const [index, move] = useState(0),
    [shown, reveal] = useState(false);
  const [title, description, icon] = cards[index];
  return (
    <details>
      <summary className="cursor-pointer py-3 font-semibold">
        Study road signs · {cards.length} cards
      </summary>
      <div className="grid place-items-center gap-3 rounded-xl bg-slate-50 p-5 text-center">
        <svg
          viewBox="0 0 100 100"
          width="112"
          height="112"
          role="img"
          aria-label={title}
        >
          {icon}
        </svg>
        <div aria-live="polite">
          {shown ? (
            <>
              <h3>{title}</h3>
              <p>{description}</p>
            </>
          ) : (
            "What does this sign mean?"
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button className={primary} onClick={() => reveal(!shown)}>
            {shown ? "Hide" : "Reveal"}
          </button>
          <span>
            {index + 1} / {cards.length}
          </span>
          <button
            className={button}
            onClick={() => {
              move((index + 1) % cards.length);
              reveal(false);
            }}
          >
            Next card
          </button>
        </div>
      </div>
    </details>
  );
}
