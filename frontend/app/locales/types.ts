/*!
 * Dandelion
 * Copyright (c) 2026 Cliff Pyles
 * Released under the MIT License: https://opensource.org/license/mit
 * Original: https://codepen.io/editor/cliffpyles/pen/01a21e9d-6378-701a-94e8-4b1d03220c34
 */

export type Strings = {
  title: string;
  description: (attached: number, total: number) => string;
  breath: {
    press: string;
    remember: string;

    reading: (puffs: number) => string;
    asking: string;
    denied: string;
    unavailable: string;
  };
  regrow: string;
  status: {
    loading: string;
    failed: (detail: string) => string;
    interrupted: (detail: string) => string;
  };
};
