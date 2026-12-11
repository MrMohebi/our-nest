import type { Page } from 'playwright';

/** What tests/e2e/smoke.ts hands each feature-*.ts file. `a` is Ali (light mode), `b` is Sara (dark mode), already paired. */
export interface E2E {
  step: (name: string, fn: () => Promise<void>) => void;
  a: Page;
  b: Page;
  base: string;
  shot: (page: Page, name: string, fullPage?: boolean) => Promise<void>;
  /** Lets a browser console error containing `text` through (an intentional failure); call the result to stop. */
  allowError: (text: string) => () => void;
}
