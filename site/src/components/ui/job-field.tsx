"use client";

import { useInView, useReducedMotion } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { useEffect, useRef } from "react";

/** The grid of `.cells` in globals.css: one square of 4 px every 14 px, 5 px from the edge. */
const STEP = 14;
const SQUARE = 4;
const EDGE = 5;

const MS_PER_FRAME = 1000 / 30;
/** One job on its way for this many squares of the grid. */
const SQUARES_PER_JOB = 230;
/** How long a finished job stays lit, in seconds. */
const AFTERGLOW = 1.8;

type Job = { row: number; x: number; end: number; speed: number; tail: number };
type Finished = { row: number; column: number; age: number };

/** Jobs crossing the grid behind the page. Each one runs along its row and lights up when it is done. */
export function JobField({ className }: { className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const inView = useInView(box);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (inView && !reducedMotion && canvas.current) return play(canvas.current);
  }, [inView, reducedMotion]);

  return (
    <div ref={box} aria-hidden className={cn("cells pointer-events-none", className)}>
      <canvas ref={canvas} className="size-full" />
    </div>
  );
}

/** Draws until the returned function is called. */
function play(canvas: HTMLCanvasElement) {
  const pen = canvas.getContext("2d")!;
  let columns = 0;
  let rows = 0;
  let jobs: Job[] = [];
  let finished: Finished[] = [];

  function newJob(x = Math.random() * columns * 0.9 - 4): Job {
    return { row: Math.floor(Math.random() * rows), x, end: x + 14 + Math.random() * 40, speed: 9 + Math.random() * 20, tail: 6 + Math.random() * 10 };
  }

  const size = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = canvas;
    const scale = Math.min(2, devicePixelRatio);
    canvas.width = clientWidth * scale;
    canvas.height = clientHeight * scale;
    pen.scale(scale, scale);
    pen.fillStyle = "#fff";
    columns = Math.ceil(clientWidth / STEP);
    rows = Math.ceil(clientHeight / STEP);
    jobs = Array.from({ length: Math.round((columns * rows) / SQUARES_PER_JOB) }, () => newJob());
    finished = [];
  });
  size.observe(canvas);

  function square(column: number, row: number, light: number, grow = 0) {
    pen.globalAlpha = Math.max(0, light);
    pen.fillRect(column * STEP + EDGE - grow, row * STEP + EDGE - grow, SQUARE + 2 * grow, SQUARE + 2 * grow);
  }

  let last = 0;
  let frame = requestAnimationFrame(function draw(now) {
    frame = requestAnimationFrame(draw);
    if (now - last < MS_PER_FRAME - 1) return;
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    pen.clearRect(0, 0, canvas.width, canvas.height);

    jobs = jobs.map((job) => {
      const x = job.x + job.speed * seconds;
      const head = Math.floor(x);
      for (let i = 0; i < job.tail; i++) square(head - i, job.row, 0.6 * (1 - (i + x - head) / job.tail));
      if (x < job.end) return { ...job, x };
      finished.push({ row: job.row, column: head, age: 0 });
      return newJob();
    });

    finished = finished.filter((job) => (job.age += seconds) < AFTERGLOW);
    for (const { column, row, age } of finished) square(column, row, 1 - age / AFTERGLOW, Math.max(0, 1 - age * 3));
  });

  return () => {
    cancelAnimationFrame(frame);
    size.disconnect();
  };
}
