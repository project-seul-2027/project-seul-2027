/** Bound browser/SDK operations that may otherwise never settle. */
export class PushSetupError extends Error {}

export async function pushDeadline<T>(work: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new PushSetupError(message)), milliseconds); })
    ]);
  } finally { clearTimeout(timer); }
}
