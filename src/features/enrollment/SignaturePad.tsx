"use client";
import { allowedSize } from "./documents";
import { useRef, type PointerEvent } from "react";
import { button } from "../students/ui";
export function SignaturePad({
  onChange,
}: {
  onChange: (value: HTMLCanvasElement | null) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  function draw(e: PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget,
      ctx = c.getContext("2d")!,
      r = c.getBoundingClientRect();
    const x = ((e.clientX - r.left) * c.width) / r.width,
      y = ((e.clientY - r.top) * c.height) / r.height;
    if (e.type === "pointerdown") {
      c.setPointerCapture(e.pointerId);
      ctx.beginPath();
      ctx.moveTo(x, y);
    } else if (c.hasPointerCapture(e.pointerId)) {
      ctx.lineWidth = 3;
      ctx.lineTo(x, y);
      ctx.stroke();
      onChange(c);
    }
  }
  function clear() {
    canvas.current?.getContext("2d")?.clearRect(0, 0, 720, 240);
    onChange(null);
  }
  return (
    <div className="space-y-2">
      <p>Draw your signature below with your finger or mouse.</p>
      <canvas
        aria-label="Sign enrollment here"
        width={720}
        height={240}
        className="w-full touch-none rounded-xl border border-slate-400"
        ref={canvas}
        onPointerDown={draw}
        onPointerMove={draw}
      />
      <button className={button} type="button" onClick={clear}>
        Clear
      </button>
    </div>
  );
}
export async function signatureFile(canvas: HTMLCanvasElement | null) {
  if (!canvas || !canvas.isConnected) throw Error("Sign inside the box first.");
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve),
  );
  if (!blob || !allowedSize(blob.size)) throw Error("Please sign again.");
  return blob;
}
