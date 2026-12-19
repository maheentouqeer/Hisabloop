import type React from 'react';

/**
 * For boxes that come pre-filled (a product's price, an AI-read amount):
 * select the whole value when the box gets focus, so typing replaces it
 * instead of adding digits to the end ("125.71" + "120" = "125.71120").
 * The select runs after the click finishes, which would otherwise undo it.
 */
export function selectOnFocus(e: React.FocusEvent<HTMLInputElement>) {
  const input = e.currentTarget;
  window.setTimeout(() => {
    if (document.activeElement === input) input.select();
  }, 0);
}
