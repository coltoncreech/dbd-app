export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export async function readJson<T>(request: Request): Promise<T> {
  return (await request.json()) as T;
}
