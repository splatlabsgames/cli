/** What the Go program runs: one function, from JSON to JSON. */
import { createHost } from "./host";
import type { Response } from "./messages";

const host = createHost();

(globalThis as { splatscript?: (request: string) => string }).splatscript = (
  request,
) => {
  let response: Response;
  try {
    response = host.ask(JSON.parse(request));
  } catch (error) {
    response = {
      is: "failed",
      why: error instanceof Error ? error.message : String(error),
    };
  }
  return JSON.stringify(response);
};
