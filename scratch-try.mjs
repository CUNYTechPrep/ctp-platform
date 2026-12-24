const base = "http://localhost:8787", origin = "http://localhost:8787";
const post = (email) => fetch(`${base}/api/dev/sign-in`, { method: "POST", redirect: "manual", headers: { origin }, body: new URLSearchParams({ email, next: "/homework" }) });
const page = await (await fetch(`${base}/sign-in`)).text();
const maya = await post("maya.okafor@example.com");
const cookie = maya.headers.get("set-cookie").split(";")[0];
const homework = await fetch(`${base}/homework`, { headers: { cookie } });
const results = { offered: page.includes("Maya Okafor"), signIn: maya.status, stranger: (await post("someone@example.com")).status, homework: homework.status, item: (await homework.text()).includes("Self-advocacy, week 1") };
console.log(results);
if (!results.offered || results.signIn !== 303 || results.stranger !== 422 || results.homework !== 200 || !results.item) process.exit(1);
