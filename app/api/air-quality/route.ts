import { UNAVAILABLE_MESSAGE } from "../../../lib/air.ts";
import { AirError, fetchLiveAir } from "../../../lib/air-server.ts";
import { cityById, DEFAULT_CITY_ID } from "../../../lib/cities.ts";
import { parseCoords } from "../../../lib/geo.ts";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const wantsCoords = params.has("lat") || params.has("lon");
  const coords = wantsCoords ? parseCoords(params.get("lat"), params.get("lon")) : null;
  const city = params.get("city") ?? DEFAULT_CITY_ID;

  if (wantsCoords ? coords === null : cityById(city) === undefined) {
    return Response.json(
      { error: wantsCoords ? "Location is outside the supported area." : "Unknown city." },
      { status: 400 },
    );
  }

  try {
    return Response.json(await fetchLiveAir(coords ?? city), {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=120" },
    });
  } catch (error) {
    const status = error instanceof AirError ? error.status : 503;
    const message = error instanceof AirError ? error.message : UNAVAILABLE_MESSAGE;
    return Response.json({ error: message }, { status });
  }
}
