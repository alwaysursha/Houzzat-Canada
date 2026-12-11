/**
 * Shared composer lift used by the lead-profile chat overlay and the main
 * Chats thread. The extra 40px covers a keyboard suggestion row that some
 * Android keyboards draw above the reported inset.
 */
export function keyboardOverlapLift(input: {
  frameBottom: number;
  keyboardHeight: number;
  keyboardTop: number | null;
  windowHeight: number;
  screenHeight: number;
}): number {
  if (!(input.keyboardHeight > 0) || !(input.frameBottom > 0)) return 0;
  const overlap = Math.max(
    0,
    input.frameBottom - (input.windowHeight - input.keyboardHeight),
    input.frameBottom - (input.screenHeight - input.keyboardHeight),
    input.keyboardTop == null ? 0 : input.frameBottom - input.keyboardTop,
  );
  return Math.round(overlap + 40);
}
