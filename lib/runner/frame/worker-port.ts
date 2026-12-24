// Takes the worker's message functions away from the global scope before any
// code of the fellow's runs, so that code can't send results of its own by
// accident. This is not a security wall: a determined person can still fake a
// result on their own machine, which is why passing tests are never a grade.

type WorkerScope = {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
};

export function takeMessagePort<In, Out>(): { post(message: Out): void; listen(handler: (message: In) => void): void } {
  const scope = self as unknown as WorkerScope;
  const post = scope.postMessage.bind(scope);
  for (let owner: object | null = self; owner; owner = Object.getPrototypeOf(owner) as object | null) {
    if (Object.hasOwn(owner, "postMessage")) Reflect.deleteProperty(owner, "postMessage");
  }
  return {
    post: (message) => post(message),
    listen: (handler) => scope.addEventListener("message", (event) => handler(event.data as In)),
  };
}
