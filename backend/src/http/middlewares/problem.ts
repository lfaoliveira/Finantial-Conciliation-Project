import type { ErrorRequestHandler, RequestHandler } from "express";
import { z } from "zod";
import { type FieldError, HttpError } from "../../shared/exceptions.ts";

export const routeNotFound: RequestHandler = (req, _res, next) =>
    next(new HttpError(404, `Route ${req.method} ${req.path} does not exist.`));

/** ZodError -> one error per field. The path includes the item index in the batch: "3.grossAmountCents". */
function invalidFields(err: z.ZodError): FieldError[] {
    const byField = new Map<string, string>(); // field -> first message
    for (const issue of err.issues) {
        const path = issue.path.map(String);
        const unknown = issue.code === "unrecognized_keys";
        const fields = unknown ? issue.keys.map((k) => [...path, k].join(".")) : [path.join(".") || "(body)"];
        for (const field of fields) {
            if (!byField.has(field)) byField.set(field, unknown ? "field not defined in the contract" : issue.message);
        }
    }
    return [...byField].map(([field, message]) => ({ field, message }));
}

/** Every error is returned as application/problem+json (RFC 9457). A 500 exposes no stack or internal message. */
export const problem: ErrorRequestHandler = (err, req, res, _next) => {
    let error: HttpError;
    if (err instanceof HttpError) error = err;
    else if (err instanceof z.ZodError)
        error = new HttpError(400, "One or more fields violate the contract.", invalidFields(err));
    else if (err?.type === "entity.parse.failed") error = new HttpError(400, "Malformed JSON.");
    else if (err?.type === "entity.too.large")
        error = new HttpError(413, "Body larger than 1 MB: send batches of up to 500 items.");
    else {
        req.log.error({ err }, "unhandled error");
        error = new HttpError(500, "Internal error. Please try again.");
    }
    res.status(error.status)
        .type("application/problem+json")
        .json({
            type: "about:blank",
            title: error.title,
            status: error.status,
            detail: error.message,
            ...(error.errors && { errors: error.errors }),
        });
};
