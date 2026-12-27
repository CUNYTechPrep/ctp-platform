// The voices of the stand-in router (stand-in-router.mjs), and an ElevenLabs account to pick from. All made up:
// a sample is a short tone, a different one for each voice.

const id = (name) => `made0up0${name}`.padEnd(20, "0");
const OWN = { voices: [{ name: "calm", id: id("calm") }, { name: "bright", id: id("bright") }], default: "calm" };
const ACCOUNT = ["Calm", "Bright", "Deep & slow", "Storyteller", "Radio host", "Whisper", "Señor Eco", "Robot", "Grandma", "Announcer", "Coach"].map((name) => ({ id: id(name.toLowerCase().replace(/[^a-z]/g, "")), name }));

let saved = null;
const show = () => ({ ...(saved ?? OWN), set: saved !== null, changed: null, setting: OWN, max: 20 });

/** Half a second of one tone, as a WAV file. */
function tone(hertz) {
  const [rate, count] = [8_000, 4_000];
  const file = Buffer.alloc(44 + count, 128);
  file.write("RIFF", 0);
  file.writeUInt32LE(36 + count, 4);
  file.write("WAVEfmt ", 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(rate, 28);
  file.writeUInt16LE(1, 32);
  file.writeUInt16LE(8, 34);
  file.write("data", 36);
  file.writeUInt32LE(count, 40);
  for (let at = 0; at < count; at += 1) file[44 + at] = 128 + Math.round(50 * Math.sin((2 * Math.PI * hertz * at) / rate) * (1 - at / count));
  return file;
}

/** Answers when it's about voices, and says whether it did. */
export function answerVoices(request, response, path, body) {
  const sample = /^\/voice-samples\/(\d+)\.wav$/.exec(path);
  if (request.method === "GET" && sample) {
    response.setHeader("content-type", "audio/wav");
    response.end(tone(220 + 40 * (Number(sample[1]) % ACCOUNT.length)));
    return true;
  }
  if (!["/admin/voices", "/admin/voices/account"].includes(path)) return false;
  if (!request.headers.authorization?.startsWith("Bearer ")) response.writeHead(401).end("{}");
  else if (request.method === "GET" && path === "/admin/voices/account") {
    const voices = ACCOUNT.map((voice, at) => ({ ...voice, sample: `http://${request.headers.host}/voice-samples/${at}.wav` }));
    response.end(JSON.stringify({ available: true, voices, more: false }));
  } else if (request.method === "GET") response.end(JSON.stringify(show()));
  else if (request.method === "PUT" && path === "/admin/voices") {
    const { voices, default: usual } = JSON.parse(body);
    if (voices !== null && !voices.some(({ name }) => name === usual)) response.writeHead(400).end("{}");
    else {
      saved = voices && { voices, default: usual };
      response.end(JSON.stringify(show()));
    }
  } else response.writeHead(405).end("{}");
  return true;
}
