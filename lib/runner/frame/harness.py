"""Runs a fellow's Python inside Pyodide. Loaded once per worker by
worker-python.ts, which calls load() for each run and call() for each test.
Everything that goes back to the page is a plain string or number, as JSON."""

import asyncio
import builtins
import io
import json
import sys

# What interview problems use. Loaded up front, so _Clean knows them unchanged.
import bisect, collections, copy, datetime, functools, heapq, itertools, math, operator, random, re, string  # noqa: E401, F401

# Lists, dicts and sets in these are put back item by item. Pyodide keeps its own
# state in others, and that has to stay.
_WITH_ITEMS = (sys, builtins, bisect, collections, copy, datetime, functools, heapq, itertools, json, math, operator, random, re, string)

# Kept here, so code that sets json.dumps still gets its answer sent back.
_loads, _dumps = json.loads, json.dumps
_all_tasks, _get_event_loop = asyncio.all_tasks, asyncio.get_event_loop

FILE = "solution.py"
MAX_VALUE = 2_000
MAX_WRITE = 20_000


class _Output(io.TextIOBase):
    """Sends each write on straight away, so nothing is lost when a loop is stopped."""

    def __init__(self, emit, stream):
        self._emit = emit
        self._stream = stream

    def writable(self):
        return True

    def write(self, text):
        if not isinstance(text, str):
            raise TypeError(f"write() argument must be str, not {type(text).__name__}")
        self._emit(self._stream, text if len(text) <= MAX_WRITE else text[:MAX_WRITE] + "…\n")
        return len(text)


def _no_input(prompt=""):
    raise RuntimeError("input() doesn't work on this page. Put the value in your code instead.")


def _clip(text):
    return text if len(text) <= MAX_VALUE else f"{text[:MAX_VALUE]}… ({len(text) - MAX_VALUE} more characters)"


def _show(value):
    try:
        return _clip(repr(value))
    except Exception as error:
        return f"[value could not be shown: {type(error).__name__}]"


def _describe(error):
    line = None
    if isinstance(error, SyntaxError) and error.filename == FILE:
        line = error.lineno
        text = error.msg
    else:
        try:
            text = str(error)
        except BaseException:
            text = ""  # Their own exception, with a __str__ that crashes.
        step = error.__traceback__
        while step is not None:
            if step.tb_frame.f_code.co_filename == FILE:
                line = step.tb_lineno
            step = step.tb_next
    name = type(error).__name__
    return {"message": _clip(f"{name}: {text}" if text else name), "line": line}


def _same(got, expected):
    """One right answer, so a plain comparison. A tuple counts as a list, and
    True is not 1."""
    if isinstance(expected, bool) or isinstance(got, bool):
        return got is expected
    if isinstance(expected, list):
        return isinstance(got, (list, tuple)) and len(got) == len(expected) and all(map(_same, got, expected))
    if isinstance(expected, dict):
        return isinstance(got, dict) and got.keys() == expected.keys() and all(_same(got[k], expected[k]) for k in expected)
    return got == expected


class _Clean:
    """Puts modules back the way they were, because one Python serves many runs.
    "math.pi = 3" in one run must not be there in the next. A change inside a
    class of a module is the exception: it stays until Python starts again."""

    def __init__(self):
        self._builtins = vars(builtins)
        self._loaded = sys.modules
        self._modules = {name: module for name, module in sys.modules.items() if hasattr(module, "__dict__")}
        self._names = {name: dict(vars(module)) for name, module in self._modules.items()}
        self._items = [
            (value, value.copy())
            for module in _WITH_ITEMS
            for value in vars(module).values()
            if type(value) in (list, dict, set) and value is not sys.modules
        ]

    def restore(self):
        # First, and with no builtin of its own, because the lines after need them.
        self._builtins.update(self._names["builtins"])
        for name, before in self._names.items():
            module = self._loaded[name] = self._modules[name]
            now = vars(module)
            for key in [key for key in now if key not in before]:
                del now[key]
            for key, value in before.items():
                if now.get(key, _Clean) is not value:
                    now[key] = value
        for value, before in self._items:
            if value != before:
                value.clear()
                value.extend(before) if type(value) is list else value.update(before)
        # Python modules loaded by the last run load again when they're needed.
        for name in [name for name, module in self._loaded.items() if name not in self._names and (module is None or getattr(module, "__file__", None))]:
            del self._loaded[name]
        random.seed()


class Harness:
    def __init__(self, emit):
        self._emit = emit
        self._names = {}
        builtins.input = _no_input
        self._clean = _Clean()

    def load(self, source):
        """Runs the fellow's code from the top in an empty namespace."""
        self._clean.restore()
        sys.stdout = _Output(self._emit, "out")
        sys.stderr = _Output(self._emit, "err")
        self._names = {"__name__": "__main__", "__builtins__": builtins}
        try:
            exec(compile(source, FILE, "exec"), self._names)
        except SystemExit:
            pass
        except BaseException as error:
            return _dumps({"error": _describe(error)})
        return _dumps({"error": None})

    def call(self, name, args, expected):
        """Calls the fellow's function with fresh inputs, parsed from JSON each time."""
        expected = _loads(expected)
        result = {"expected": _show(expected)}
        function = self._names.get(name)
        if not callable(function):
            message = f"There's no function called {name}. Keep the name the problem gave it."
            result.update(status="error", error={"message": message, "line": None})
            return _dumps(result)
        try:
            got = function(*_loads(args))
            result.update(status="passed" if _same(got, expected) else "failed", got=_show(got))
        except BaseException as error:
            result.update(status="error", error=_describe(error))
        return _dumps(result)

    def finish(self):
        """Cancels the tasks the code left for later. One could loop forever after the run is over, with no clock on it.
        Safari keeps a Python like that busy after it's stopped, and a new frame can take half a minute to open then."""
        for task in _all_tasks(_get_event_loop()):
            task.cancel()

    def show(self, value):
        return _show(_loads(value))


Harness
