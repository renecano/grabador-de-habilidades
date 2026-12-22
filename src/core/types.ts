/** Formato de una grabación. Lo produce la extensión y también la demo web. */
export interface Target {
  tag: string;
  role?: string;
  /** Nombre accesible, tal como lo leería un lector de pantalla. */
  name?: string;
  label?: string;
  placeholder?: string;
  testId?: { attr: string; value: string };
  inputType?: string;
  css: string;
  /** Fila o tarjeta que distingue a este elemento de otros iguales. */
  scope?: { css: string; text: string };
}

export type EventType =
  | "navigate" | "click" | "fill" | "select" | "check" | "press" | "upload" | "extract";

export interface RecordedEvent {
  /** Milisegundos desde el inicio de la grabación. */
  t: number;
  type: EventType;
  url: string;
  /** Orden en que apareció la pestaña: 0 es la inicial. */
  tab: number;
  target?: Target;
  value?: string;
  checked?: boolean;
  options?: string[];
  secret?: boolean;
  /** La dirección cambió sin recargar la página. */
  spa?: boolean;
}

export interface Utterance { t0: number; t1: number; text: string }

export interface Recording {
  version: 1;
  title: string;
  createdAt: string;
  events: RecordedEvent[];
  narration: Utterance[];
}

export type Action = "goto" | "click" | "fill" | "select" | "check" | "press" | "upload" | "extract";

export interface Step {
  id: string;
  t: number;
  action: Action;
  tab: number;
  url: string;
  title: string;
  /** Lo que la persona dijo mientras hacía este paso. */
  say: string;
  target?: Target;
  value?: string;
  checked?: boolean;
  options?: string[];
  secret?: boolean;
  /** Nombre del parámetro que sustituye a `value`. */
  param?: string;
  output?: string;
  navigates?: boolean;
  /** Paso con consecuencias: el agente debe pedir permiso antes. */
  confirm?: boolean;
}

export interface Param {
  name: string;
  description: string;
  default?: string;
  required: boolean;
  secret: boolean;
  options?: string[];
}

export interface Draft {
  name: string;
  title: string;
  description: string;
  goal: string;
  createdAt: string;
  steps: Step[];
  params: Param[];
}

/** Lo que se guarda en `scripts/steps.json` y leen los dos ejecutores. */
export interface Program {
  version: 1;
  name: string;
  params: (Param & { env?: string })[];
  steps: ProgramStep[];
}

export interface ProgramStep {
  id: string;
  action: Action;
  tab: number;
  title: string;
  say?: string;
  url?: string;
  target?: Target;
  value?: string;
  checked?: boolean;
  output?: string;
  navigates?: boolean;
  confirm?: boolean;
}
