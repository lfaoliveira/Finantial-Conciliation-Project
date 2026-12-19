export type FieldError = { field: string; message: string };

const TITLES: Record<number, string> = {
    400: "Request violates the contract",
    401: "Unauthorized",
    404: "Resource not found",
    413: "Payload too large",
    422: "Business rule violated",
    500: "Internal error",
};

/** Error rendered as an application/problem+json response (RFC 9457). */
export class HttpError extends Error {
    status: number;
    errors?: FieldError[];

    constructor(status: number, detail?: string, errors?: FieldError[]) {
        super(detail ?? TITLES[status] ?? "Unknown error");
        this.status = status;
        this.errors = errors;
    }

    get title(): string {
        return TITLES[this.status] ?? "Unknown error";
    }
}

export const notFound = (detail: string) => new HttpError(404, detail);
