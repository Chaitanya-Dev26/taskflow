import { SCENES } from "./scenes";
import type { View } from "./taskflow";

/** The clock of the demo. All times are in milliseconds. */
export const TICK = 50;

/** The time for one letter: the visitor types, and Claude answers faster. */
const TYPING = 38;
const ANSWERING = 14;

/** What happens when, counted from the moment the prompt is sent. */
export const CALL = 500;
/** The call reaches TaskFlow, and something changes there. */
export const CHANGE = 1300;
/** TaskFlow's reply is back, and Claude starts to answer. */
export const REPLY = 2700;
const NEXT_SCENE = 10_000;

export type Play = {
  scene: number;
  /** Counts from the first typed letter. */
  elapsed: number;
  /** The visitor chose something. The demo plays this scene to its end and then waits. */
  picked: boolean;
  /** The part of TaskFlow the visitor opened. Otherwise Claude decides what it shows. */
  view?: View;
};

/** A point in the story. `time` counts from the moment the prompt is sent; below zero, it's still being typed. */
export type Moment = { scene: number; time: number };

export const START: Play = { scene: 0, elapsed: 0, picked: false };

const typingTime = (scene: number) => SCENES[scene].prompt.length * TYPING + 400;

export const momentOf = ({ scene, elapsed }: Play): Moment => ({ scene, time: elapsed - typingTime(scene) });

/** What has been typed so far. */
export const typedAt = ({ scene, elapsed }: Play) => SCENES[scene].prompt.slice(0, Math.floor(elapsed / TYPING));

/** How many letters Claude has answered so far. */
export const answeredAt = ({ time }: Moment) => Math.max(0, Math.floor((time - REPLY) / ANSWERING));

/** The scenes follow each other until the visitor picks one. */
export function tick(play: Play): Play {
  if (momentOf(play).time < NEXT_SCENE) return { ...play, elapsed: play.elapsed + TICK };
  return play.picked ? play : { ...START, scene: (play.scene + 1) % SCENES.length };
}

/** The visitor presses the arrow: a prompt goes out at once, and after that the next one is typed. */
export function send(play: Play): Play {
  if (momentOf(play).time < 0) return { ...play, elapsed: typingTime(play.scene), picked: true };
  return { ...START, scene: (play.scene + 1) % SCENES.length, picked: true };
}
