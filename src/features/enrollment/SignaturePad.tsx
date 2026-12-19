"use client";
import { allowedSize } from "./documents";
import { useState, useRef, type PointerEvent } from "react";
import { button } from "../students/ui";
// The canvas holds the drawing. Pointer and keyboard controls let the learner move the pen.
export function SignaturePad({
  onChange,
}: {
  onChange: (value: HTMLCanvasElement | null) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pen = useRef({x:360,y:120,down:false});
  const [position,show] = useState("");
  // Translate keyboard events into pen movements so signing also works without a mouse.
  function keyboard(e: React.KeyboardEvent<HTMLCanvasElement>) {
    const c=e.currentTarget, p=pen.current;
    const next=stepPen(p,e.key);
    if(!next) return;
    e.preventDefault();
    if(p.down && (next.x!==p.x || next.y!==p.y)){
      const ctx=c.getContext("2d");
      if(!ctx)return;
      ctx.beginPath();
      ctx.moveTo(p.x,p.y);
      ctx.lineWidth=3;
      ctx.lineTo(next.x,next.y);
      ctx.stroke();
      onChange(c);
    }
    pen.current=next;
    show("Pen "+(next.down?"down":"up")+" at "+next.x+", "+next.y);
  }
  // Extend the current stroke using the pointer position on the canvas.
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
      show("Signature drawn");
      onChange(c);
    }
  }
  function clear() {
    canvas.current?.getContext("2d")?.clearRect(0, 0, 720, 240);
    pen.current={x:360,y:120,down:false};
    show("Cleared");
    onChange(null);
  }
  return (
    <div className="space-y-2">
      <p>Draw your signature below with your finger or mouse.</p>
      <p className="text-sm">Keyboard signing starts at the centre. Space lowers or lifts the pen. Use the arrow keys to move.</p>
      <span role="status">{position}</span>
      <canvas
        tabIndex={0}
        onKeyDown={keyboard}
        onBlur={()=>{pen.current.down=false;show("")}}
        aria-label="Sign enrollment here"
        width={720}
        height={240}
        className="w-full touch-none focus-visible:outline-2 focus-visible:outline-blue-700 rounded-xl border border-slate-400"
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
// Convert the drawing to an image file that the upload endpoint accepts.
export async function signatureFile(canvas: HTMLCanvasElement | null) {
  if (!canvas || !canvas.isConnected) throw Error("Sign inside the box first.");
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve),
  );
  if (!blob || !allowedSize(blob.size)) throw Error("Please sign again.");
  return blob;
}

// Calculate the pen's next position while keeping it within the drawing area.
export function stepPen(p:{x:number;y:number;down:boolean},key:string){
 const next={...p};
 switch(key){
   case " ": next.down=!p.down;break;
   case "ArrowUp": next.y=Math.max(1,p.y-6);break;
   case "ArrowDown": next.y=Math.min(239,p.y+6);break;
   case "ArrowLeft": next.x=Math.max(1,p.x-6);break;
   case "ArrowRight": next.x=Math.min(719,p.x+6);break;
   default:return null;
 }
 return next;
}
