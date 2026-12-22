import type { CodeLanguage } from "../../generated/prisma/enums";
import type { RunnerLanguage } from "../runner/protocol";

export const toRunner = (language: CodeLanguage): RunnerLanguage => (language === "PYTHON" ? "python" : "typescript");
export const toDatabase = (language: RunnerLanguage): CodeLanguage => (language === "python" ? "PYTHON" : "TYPESCRIPT");
