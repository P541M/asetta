import { generateKeyPairSync, sign } from "node:crypto";
import { Agent } from "node:https";
import { Duplex } from "node:stream";
import { deleteApp, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isTokenFault, tokenCheckFailure } from "./tokenCheck";

const PROJECT = "demo-asetta";
// An absolute instant: the same moment in both zone runs
const NOW = new Date(Date.UTC(2026, 11, 22, 15, 0, 0));
const NOW_SECONDS = NOW.getTime() / 1000;

const newKeys = () =>
  generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
const google = newKeys();
const stranger = newKeys();

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

function idToken({ claims = {}, kid = "key-1", privateKey = google.privateKey } = {}): string {
  const content = [
    base64url({ alg: "RS256", typ: "JWT", kid }),
    base64url({
      aud: PROJECT,
      iss: `https://securetoken.google.com/${PROJECT}`,
      sub: "student-1",
      iat: NOW_SECONDS - 60,
      exp: NOW_SECONDS + 3600,
      ...claims,
    }),
  ].join(".");
  return `${content}.${sign("sha256", Buffer.from(content), privateKey).toString("base64url")}`;
}

/** Stands in for the connection to Google's signing keys, so nothing here reaches the network. */
class KeysAgent extends Agent {
  constructor(private readonly answer: { status: number; body: string } | Error) {
    super();
  }

  createConnection(): Duplex {
    const { answer } = this;
    if (answer instanceof Error) throw answer;
    const response = [
      `HTTP/1.1 ${answer.status} Answer`,
      "Content-Type: application/json",
      `Content-Length: ${Buffer.byteLength(answer.body)}`,
      "Connection: close",
      "",
      answer.body,
    ].join("\r\n");
    return new Duplex({
      read() {},
      write(_chunk, _encoding, done) {
        this.push(response);
        done();
      },
    });
  }
}

const keysUp = new KeysAgent({ status: 200, body: JSON.stringify({ "key-1": google.publicKey }) });
const keysUnreachable = new KeysAgent(
  Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" }),
);
const keysRefused = new KeysAgent({ status: 500, body: JSON.stringify({ error: "backend" }) });

let app: App | undefined;

/** The error the real SDK throws for the token, or null when it accepts it. */
async function checkError(token: string, httpAgent: Agent, checkRevoked = false): Promise<unknown> {
  const credential = {
    getAccessToken: () => Promise.reject(new Error("no access token")),
  };
  app = initializeApp({ projectId: PROJECT, httpAgent, credential }, "token-check");
  return getAuth(app)
    .verifyIdToken(token, checkRevoked)
    .then(
      () => null,
      (error: unknown) => error,
    );
}

const authError = (code: string, message = "") => Object.assign(new Error(message), { code });

beforeEach(() => {
  // Without this, a shell set up for the emulators would turn the signature checks off
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", undefined);
  // Only the date: the SDK's requests need real timers
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});

afterEach(async () => {
  if (app) await deleteApp(app);
  app = undefined;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// The SDK's own errors, because telling them apart depends on its wording: an update that
// rewords them fails here.
describe("isTokenFault with firebase-admin's errors", () => {
  it("has a token that passes, so the failures below are the ones they name", async () => {
    expect(await checkError(idToken(), keysUp)).toBeNull();
  });

  it.each([
    ["made up", "not-a-token", "auth/argument-error"],
    ["empty", "", "auth/argument-error"],
    ["from another project", idToken({ claims: { aud: "other" } }), "auth/argument-error"],
    ["with no user", idToken({ claims: { sub: "" } }), "auth/argument-error"],
    ["signed by someone else", idToken({ privateKey: stranger.privateKey }), "auth/argument-error"],
    ["signed with a retired key", idToken({ kid: "key-0" }), "auth/argument-error"],
    ["expired", idToken({ claims: { exp: NOW_SECONDS - 1 } }), "auth/id-token-expired"],
  ])("blames a token that is %s", async (_, token, code) => {
    const error = await checkError(token, keysUp);
    expect(error).toMatchObject({ code });
    expect(isTokenFault(error)).toBe(true);
  });

  it.each([
    ["can't be reached", keysUnreachable],
    ["answer with an error", keysRefused],
  ])("doesn't blame the token when Google's signing keys %s", async (_, agent) => {
    const error = await checkError(idToken(), agent);
    // The same code as a made-up token
    expect(error).toMatchObject({ code: "auth/argument-error" });
    expect(isTokenFault(error)).toBe(false);
  });

  it("doesn't blame the token when the check for revoked tokens can't sign in", async () => {
    const error = await checkError(idToken(), keysUp, true);
    expect(error).toMatchObject({ code: "app/invalid-credential" });
    expect(isTokenFault(error)).toBe(false);
  });
});

describe("isTokenFault", () => {
  it.each(["auth/id-token-revoked", "auth/user-disabled", "auth/user-not-found"])(
    "blames the token for %s",
    (code) => {
      expect(isTokenFault(authError(code))).toBe(true);
    },
  );

  it.each([
    "auth/internal-error",
    "auth/invalid-credential",
    "auth/insufficient-permission",
    "auth/quota-exceeded",
    "app/network-error",
    "app/network-timeout",
  ])("doesn't blame the token for %s", (code) => {
    expect(isTokenFault(authError(code))).toBe(false);
  });

  it.each([[new Error("ID token")], ["auth/id-token-expired"], [null], [undefined]])(
    "doesn't blame the token for an error with no code (%s)",
    (error) => {
      expect(isTokenFault(error)).toBe(false);
    },
  );
});

describe("tokenCheckFailure", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("answers a bad token with a 401 and logs nothing", () => {
    const failure = tokenCheckFailure("Upload", authError("auth/id-token-revoked"));
    expect(failure).toEqual({ status: 401, message: "Invalid authentication token" });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("answers our own failure with a 503 and logs its code, never its message", () => {
    const failure = tokenCheckFailure("Upload", authError("app/network-error", "secret.token"));
    expect(failure.status).toBe(503);
    expect(failure.message).toContain("try again");
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("Upload"), {
      code: "app/network-error",
    });
  });

  it("names the signing keys in the log, since their code is also a made-up token's", async () => {
    const error = await checkError(idToken(), keysUnreachable);
    expect(tokenCheckFailure("Upload", error).status).toBe(503);
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("signing keys"), {
      code: "auth/argument-error",
    });
  });

  it("still answers when what was thrown has no code", () => {
    expect(tokenCheckFailure("Upload", undefined).status).toBe(503);
    expect(consoleError).toHaveBeenCalledTimes(1);
  });
});
