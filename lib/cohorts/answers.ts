import type { ZodError } from "zod";

import { errorResponse, fieldErrorsFrom, jsonResponse } from "../api/respond";
import type { CohortResult, SaveCohortResult } from "./service";

const CODES = { 403: "forbidden", 404: "not_found", 409: "conflict" } as const;

/** What every cohort route answers. */
export const cohortAnswer = (result: CohortResult | SaveCohortResult) => (result.ok ? jsonResponse(result) : errorResponse(result.status, CODES[result.status], result.message));
export const wrong = (error: ZodError) => errorResponse(422, "validation", error.issues[0]?.message ?? "Check what you typed.", fieldErrorsFrom(error));
