/** What the Go program runs: one function, from JSON to JSON. */
import { checkAddon } from "./addon";
import { createHost } from "./host";
import type { AddonRequest, Request, Response } from "./messages";
import { addCoders } from "./web";

addCoders(globalThis);
const host = createHost();

const failed = (error: unknown): Response => ({
  is: "failed",
  why: error instanceof Error ? error.message : String(error),
});

(
  globalThis as { splatscript?: (request: string) => string | Promise<string> }
).splatscript = (text) => {
  let response: Response;
  try {
    const request = JSON.parse(text) as Request | AddonRequest;
    if (request.do === "addon")
      return checkAddon(request)
        .catch(failed)
        .then((answer) => JSON.stringify(answer));
    response = host.ask(request);
  } catch (error) {
    response = failed(error);
  }
  return JSON.stringify(response);
};
